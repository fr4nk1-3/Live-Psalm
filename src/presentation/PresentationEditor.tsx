import React from 'react';
import {
  Check,
  Grid3x3,
  Magnet,
  Ruler,
  ScanLine
} from 'lucide-react';
import type { MediaAsset, Slide } from '../types/presentation';
import { cn } from '../lib/utils';
import { MediaVaultService } from '../services/mediaVault';
import type { CustomFont } from '../services/fontVault';
import { Button } from '../components/ui/button';
import { EditorToolbar, SaveStatus } from './EditorToolbar';
import { EditorCanvas } from './EditorCanvas';
import { PresentationInspector } from './PresentationInspector';
import { SlideNavigator } from './SlideNavigator';
import {
  MediaPickerDialog,
  LayoutPickerDialog,
  PresentationLibraryDialog,
  PresentationPreviewModal,
  ConfirmDialog,
  TextPromptDialog
} from './PresentationDialogs';
import {
  ContextMenuItem,
  PresentationContextMenu
} from './PresentationContextMenu';
import { usePresentationAssets } from './assets';
import {
  applyBackgroundToAllSlides,
  applyTheme,
  cloneSlide,
  createImageObject,
  createShapeObject,
  createSlide,
  createTextObject,
  createVideoObject,
  getPresentationTheme,
  resizeDocumentCanvas
} from './defaults';
import {
  PresentationBackground,
  PresentationDocument,
  PresentationLayoutId,
  PresentationObject,
  PresentationObjectPatch,
  PresentationSlide,
  PresentationTheme,
  ShapeKind
} from './types';
import { applyLayoutToSlide } from './layouts';
import { presentationLibrary, usePresentationLibrary } from './store';
import {
  AlignEdge,
  ArrangeAction,
  alignObjects,
  arrangeObjects,
  distributeObjects,
  duplicateObjects,
  expandSelectionForGroups,
  groupObjects,
  normaliseZOrder,
  reorderLayer,
  selectionBounds,
  ungroupObjects
} from './geometry';
import { toLiveSlide } from './bridge';
import {
  downloadBlob,
  exportPresentationPdf,
  exportSlidesAsPng,
  sanitiseFilename
} from './raster';

export interface PresentationEditorProps {
  open: boolean;
  mediaList: MediaAsset[];
  customFonts: CustomFont[];
  initialPresentationId?: string | null;
  onClose: () => void;
  onAddMedia: (asset: MediaAsset) => void;
  onSendToPreview: (slide: Slide) => void;
  onTakeLive: (slide: Slide) => void;
  /** Keeps a presentation that is already in the service list in sync. */
  onDocumentSaved?: (document: PresentationDocument) => void;
  onDocumentDeleted?: (presentationId: string) => void;
}

interface MediaRequest {
  target: 'object' | 'background' | 'new-image' | 'new-video';
  kind: 'image' | 'video';
  objectId?: string;
  title?: string;
}

interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => void;
}

interface PromptRequest {
  title: string;
  description?: string;
  label: string;
  initialValue: string;
  confirmLabel: string;
  onSubmit: (value: string) => void;
}

interface MenuState {
  x: number;
  y: number;
  kind: 'object' | 'slide' | 'canvas';
  objectId?: string;
  slideId?: string;
}

const COALESCE_MS = 900;
const AUTOSAVE_MS = 650;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const PresentationEditor: React.FC<PresentationEditorProps> = ({
  open,
  mediaList,
  customFonts,
  initialPresentationId,
  onClose,
  onAddMedia,
  onSendToPreview,
  onTakeLive,
  onDocumentSaved,
  onDocumentDeleted
}) => {
  const assets = usePresentationAssets(mediaList);
  const library = usePresentationLibrary();

  const [documentState, setDocumentState] = React.useState<PresentationDocument | null>(null);
  const docRef = React.useRef<PresentationDocument | null>(null);
  const loadedRef = React.useRef(false);
  const openRef = React.useRef(open);
  openRef.current = open;

  const [slideId, setSlideId] = React.useState('');
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [activeSlideIds, setActiveSlideIds] = React.useState<string[]>([]);
  const [zoom, setZoom] = React.useState(0.5);
  const [fitZoom, setFitZoom] = React.useState(0.5);
  const [fitMode, setFitMode] = React.useState(true);
  const [showGrid, setShowGrid] = React.useState(false);
  const [snapGrid, setSnapGrid] = React.useState(false);
  const [snapObjects, setSnapObjects] = React.useState(true);
  const [showRulers, setShowRulers] = React.useState(true);
  const [showGuides, setShowGuides] = React.useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [inspectorTab, setInspectorTab] = React.useState<'design' | 'layers'>('design');
  const [editingTextId, setEditingTextId] = React.useState<string | null>(null);
  const [saveStatus, setSaveStatus] = React.useState<SaveStatus>('saved');
  const [historyVersion, setHistoryVersion] = React.useState(0);
  const [slideClipboard, setSlideClipboard] = React.useState<PresentationSlide[]>([]);
  const [objectClipboard, setObjectClipboard] = React.useState<PresentationObject[]>([]);
  const [clipboardKind, setClipboardKind] = React.useState<'objects' | 'slides' | null>(null);
  const [menu, setMenu] = React.useState<MenuState | null>(null);
  const [layoutDialogOpen, setLayoutDialogOpen] = React.useState(false);
  const [libraryOpen, setLibraryOpen] = React.useState(false);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewIndex, setPreviewIndex] = React.useState(0);
  const [confirmRequest, setConfirmRequest] = React.useState<ConfirmRequest | null>(null);
  const [promptRequest, setPromptRequest] = React.useState<PromptRequest | null>(null);
  const [mediaRequest, setMediaRequest] = React.useState<MediaRequest | null>(null);
  const [busyMessage, setBusyMessage] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const toastTimer = React.useRef<number | null>(null);
  const importInputRef = React.useRef<HTMLInputElement>(null);

  const pastRef = React.useRef<PresentationDocument[]>([]);
  const futureRef = React.useRef<PresentationDocument[]>([]);
  const lastCommitRef = React.useRef<{ key: string; at: number } | null>(null);
  const objectTxRef = React.useRef<{ base: PresentationDocument } | null>(null);
  const saveTimerRef = React.useRef<number | null>(null);

  const document = documentState;
  const slide =
    document?.slides.find(item => item.id === slideId) || document?.slides[0] || null;
  const slideIndex = document && slide ? document.slides.findIndex(item => item.id === slide.id) : 0;
  const selected = slide
    ? slide.objects.filter(object => selectedIds.includes(object.id))
    : [];
  const selectedSingle = selected.length === 1 ? selected[0] : null;
  const effectiveZoom = fitMode ? fitZoom : zoom;
  const slideCount = document?.slides.length || 0;

  /* ────────────────────────────── helpers ────────────────────────────── */

  const showToast = React.useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const historyCanUndo = () => pastRef.current.length > 0;
  const historyCanRedo = () => futureRef.current.length > 0;

  const pushHistory = React.useCallback((snapshot: PresentationDocument, coalesceKey?: string) => {
    const now = Date.now();
    if (
      coalesceKey &&
      lastCommitRef.current?.key === coalesceKey &&
      now - lastCommitRef.current.at < COALESCE_MS
    ) {
      lastCommitRef.current = { key: coalesceKey, at: now };
      futureRef.current = [];
      setHistoryVersion(version => version + 1);
      return;
    }
    pastRef.current = [...pastRef.current, snapshot].slice(-60);
    futureRef.current = [];
    lastCommitRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    setHistoryVersion(version => version + 1);
  }, []);

  const scheduleSave = React.useCallback(
    (next: PresentationDocument) => {
      setSaveStatus('unsaved');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        setSaveStatus('saving');
        const ok = presentationLibrary.saveDocument(next);
        setSaveStatus(ok ? 'saved' : 'unsaved');
        if (ok) onDocumentSaved?.(next);
        else showToast('The presentation could not be saved to local storage.');
      }, AUTOSAVE_MS);
    },
    [onDocumentSaved, showToast]
  );

  const flushSave = React.useCallback((): boolean => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const current = docRef.current;
    if (!current) return true;
    setSaveStatus('saving');
    const ok = presentationLibrary.saveDocument(current);
    setSaveStatus(ok ? 'saved' : 'unsaved');
    if (ok) onDocumentSaved?.(current);
    else showToast('The presentation could not be saved to local storage.');
    return ok;
  }, [onDocumentSaved, showToast]);

  const applyDocument = React.useCallback(
    (
      updater: (current: PresentationDocument) => PresentationDocument,
      options: { record?: boolean; coalesceKey?: string; transient?: boolean } = {}
    ) => {
      const previous = docRef.current;
      if (!previous) return;
      const updated = updater(previous);
      if (updated === previous) return;
      const next: PresentationDocument = { ...updated, updatedAt: Date.now() };
      if (options.record !== false) pushHistory(previous, options.coalesceKey);
      docRef.current = next;
      setDocumentState(next);
      if (options.transient) {
        setSaveStatus('unsaved');
      } else {
        scheduleSave(next);
      }
    },
    [pushHistory, scheduleSave]
  );

  const applyToSlide = React.useCallback(
    (
      updater: (current: PresentationSlide) => PresentationSlide,
      options?: { record?: boolean; coalesceKey?: string }
    ) => {
      const targetId = slideId;
      applyDocument(
        current => ({
          ...current,
          slides: current.slides.map(item => (item.id === targetId ? updater(item) : item))
        }),
        options
      );
    },
    [applyDocument, slideId]
  );

  const replaceObjects = React.useCallback(
    (current: PresentationDocument, targetSlideId: string, objects: PresentationObject[]) => ({
      ...current,
      updatedAt: Date.now(),
      slides: current.slides.map(item => (item.id === targetSlideId ? { ...item, objects } : item))
    }),
    []
  );

  const patchObjects = React.useCallback(
    (ids: string[], patch: PresentationObjectPatch, coalesceKey?: string) => {
      if (ids.length === 0) return;
      const { id: _id, type: _type, ...rest } = patch as Record<string, unknown>;
      applyToSlide(
        current => ({
          ...current,
          objects: current.objects.map(object =>
            ids.includes(object.id)
              ? ({ ...object, ...rest, id: object.id, type: object.type } as PresentationObject)
              : object
          )
        }),
        { coalesceKey }
      );
    },
    [applyToSlide]
  );

  const patchObject = React.useCallback(
    (id: string, patch: PresentationObjectPatch, coalesceKey?: string) => {
      patchObjects([id], patch, coalesceKey);
    },
    [patchObjects]
  );

  const patchBackground = React.useCallback(
    (patch: Partial<PresentationBackground>, coalesceKey?: string) => {
      applyToSlide(
        current => ({ ...current, background: { ...current.background, ...patch } }),
        { coalesceKey }
      );
    },
    [applyToSlide]
  );

  /** Move the whole multi-selection so its bounding box starts at x/y. */
  const moveSelectionTo = React.useCallback(
    (x: number, y: number) => {
      const bounds = selectionBounds(selected);
      if (!bounds || selectedIds.length === 0) return;
      const dx = x - bounds.x;
      const dy = y - bounds.y;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
      applyToSlide(
        current => ({
          ...current,
          objects: current.objects.map(object =>
            selectedIds.includes(object.id) && !object.locked
              ? { ...object, x: object.x + dx, y: object.y + dy }
              : object
          )
        }),
        { coalesceKey: 'selection:move' }
      );
    },
    [selected, selectedIds, applyToSlide]
  );

  /* ────────────────────────────── document loading ────────────────────────────── */

  const loadDocument = React.useCallback(
    (next: PresentationDocument) => {
      docRef.current = next;
      setDocumentState(next);
      pastRef.current = [];
      futureRef.current = [];
      lastCommitRef.current = null;
      objectTxRef.current = null;
      setHistoryVersion(version => version + 1);
      const firstSlide = next.slides[0];
      setSlideId(firstSlide?.id || '');
      setActiveSlideIds(firstSlide ? [firstSlide.id] : []);
      setSelectedIds([]);
      setEditingTextId(null);
      setFitMode(true);
      setSaveStatus('saved');
      presentationLibrary.setActive(next.id);
    },
    []
  );

  const initialLoad = React.useCallback(() => {
    const state = presentationLibrary.get();
    const target =
      (initialPresentationId
        ? state.presentations.find(item => item.id === initialPresentationId)
        : null) ||
      state.presentations.find(item => item.id === state.activePresentationId) ||
      state.presentations[0];
    if (target) {
      loadDocument(target);
    } else {
      const created = presentationLibrary.create();
      loadDocument(created);
    }
  }, [initialPresentationId, loadDocument]);

  React.useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    initialLoad();
  }, [open, initialLoad]);

  React.useEffect(() => {
    if (!open || !initialPresentationId) return;
    if (docRef.current?.id === initialPresentationId) return;
    const target = presentationLibrary.get().presentations.find(item => item.id === initialPresentationId);
    if (target) loadDocument(target);
  }, [open, initialPresentationId, loadDocument]);

  React.useEffect(() => {
    if (!open) setPreviewOpen(false);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const onVisibility = () => {
      if (window.document.visibilityState === 'hidden') flushSave();
    };
    window.addEventListener('pagehide', flushSave);
    window.document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      window.document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [open, flushSave]);

  // Sending a slide to Preview/Program closes the workspace without unmounting
  // it, so persist the latest document as soon as the workspace is hidden.
  React.useEffect(() => {
    if (!open) flushSave();
  }, [open, flushSave]);

  React.useEffect(
    () => () => {
      if (docRef.current) presentationLibrary.saveDocument(docRef.current);
    },
    []
  );

  /* ────────────────────────────── undo / redo ────────────────────────────── */

  const ensureSelectionValid = React.useCallback((next: PresentationDocument) => {
    const nextSlide =
      next.slides.find(item => item.id === slideId) || next.slides[0] || null;
    if (!nextSlide) return;
    if (nextSlide.id !== slideId) setSlideId(nextSlide.id);
    setActiveSlideIds(ids => {
      const valid = ids.filter(id => next.slides.some(item => item.id === id));
      return valid.length ? valid : [nextSlide.id];
    });
    setSelectedIds(ids =>
      ids.filter(id => nextSlide.objects.some(object => object.id === id))
    );
    setEditingTextId(null);
  }, [slideId]);

  const undo = React.useCallback(() => {
    const past = pastRef.current;
    if (past.length === 0 || !docRef.current) return;
    const previous = past[past.length - 1];
    pastRef.current = past.slice(0, -1);
    futureRef.current = [...futureRef.current, docRef.current];
    lastCommitRef.current = null;
    docRef.current = previous;
    setDocumentState(previous);
    ensureSelectionValid(previous);
    setHistoryVersion(version => version + 1);
    scheduleSave(previous);
  }, [ensureSelectionValid, scheduleSave]);

  const redo = React.useCallback(() => {
    const future = futureRef.current;
    if (future.length === 0 || !docRef.current) return;
    const next = future[future.length - 1];
    futureRef.current = future.slice(0, -1);
    pastRef.current = [...pastRef.current, docRef.current];
    lastCommitRef.current = null;
    docRef.current = next;
    setDocumentState(next);
    ensureSelectionValid(next);
    setHistoryVersion(version => version + 1);
    scheduleSave(next);
  }, [ensureSelectionValid, scheduleSave]);

  /* ────────────────────────────── canvas mutations ────────────────────────────── */

  const previewObjects = React.useCallback(
    (objects: PresentationObject[]) => {
      const current = docRef.current;
      if (!current) return;
      if (!objectTxRef.current) objectTxRef.current = { base: current };
      const next = replaceObjects(current, slideId, objects);
      docRef.current = next;
      setDocumentState(next);
      setSaveStatus('unsaved');
    },
    [replaceObjects, slideId]
  );

  const commitObjects = React.useCallback(
    (objects: PresentationObject[], label: string) => {
      const current = docRef.current;
      if (!current) return;
      const transaction = objectTxRef.current;
      objectTxRef.current = null;
      const next = replaceObjects(current, slideId, objects);
      if (transaction) {
        pushHistory(transaction.base);
      } else {
        pushHistory(current);
      }
      docRef.current = next;
      setDocumentState(next);
      scheduleSave(next);
      setHistoryVersion(version => version + 1);
      void label;
    },
    [pushHistory, replaceObjects, scheduleSave, slideId]
  );

  /* ────────────────────────────── selection ────────────────────────────── */

  const selectObjects = React.useCallback(
    (ids: string[], options?: { additive?: boolean; individual?: boolean }) => {
      if (!slide) return;
      let next = ids;
      if (options?.additive) {
        next = [...new Set([...selectedIds, ...ids])];
      }
      setSelectedIds(expandSelectionForGroups(slide.objects, next, options?.individual));
    },
    [slide, selectedIds]
  );

  const selectObjectFromLayers = React.useCallback(
    (id: string, additive = false) => {
      if (!slide) return;
      const exists = selectedIds.includes(id);
      const raw = additive
        ? exists
          ? selectedIds.filter(value => value !== id)
          : [...selectedIds, id]
        : [id];
      setSelectedIds(expandSelectionForGroups(slide.objects, raw.length ? raw : [id]));
    },
    [slide, selectedIds]
  );

  const selectSlide = React.useCallback(
    (id: string, options?: { additive?: boolean; range?: boolean }) => {
      if (!document) return;
      const list = document.slides;
      let next: string[];
      if (options?.range) {
        const anchor = activeSlideIds[0] || slideId;
        const start = list.findIndex(item => item.id === anchor);
        const end = list.findIndex(item => item.id === id);
        if (start >= 0 && end >= 0) {
          const [from, to] = start < end ? [start, end] : [end, start];
          next = list.slice(from, to + 1).map(item => item.id);
        } else {
          next = [id];
        }
      } else if (options?.additive) {
        next = activeSlideIds.includes(id)
          ? activeSlideIds.filter(value => value !== id)
          : [...activeSlideIds, id];
        if (next.length === 0) next = [id];
      } else {
        next = [id];
      }
      setActiveSlideIds(next);
      setSlideId(id);
      setSelectedIds([]);
      setEditingTextId(null);
    },
    [document, activeSlideIds, slideId]
  );

  const selectAllSlides = React.useCallback(() => {
    if (!document) return;
    setActiveSlideIds(document.slides.map(item => item.id));
  }, [document]);

  const selectAllObjects = React.useCallback(() => {
    if (!slide) return;
    setSelectedIds(slide.objects.filter(object => object.visible).map(object => object.id));
  }, [slide]);

  /* ────────────────────────────── object operations ────────────────────────────── */

  const addObjects = React.useCallback(
    (objects: PresentationObject[], label = 'Add objects') => {
      if (!slide || objects.length === 0) return;
      const maxZ = slide.objects.reduce((max, object) => Math.max(max, object.zIndex), -1);
      const placed = objects.map((object, index) => ({ ...object, zIndex: maxZ + 1 + index }));
      applyToSlide(current => ({ ...current, objects: [...current.objects, ...placed] }), {
        record: true
      });
      setSelectedIds(placed.map(object => object.id));
      setActiveSlideIds([slide.id]);
      void label;
    },
    [slide, applyToSlide]
  );

  const deleteSelection = React.useCallback(() => {
    if (!slide || selectedIds.length === 0) return;
    const removable = slide.objects.filter(object => selectedIds.includes(object.id) && !object.locked);
    if (removable.length === 0) {
      showToast('The selected objects are locked. Unlock them to delete.');
      return;
    }
    const ids = new Set(removable.map(object => object.id));
    applyToSlide(current => ({
      ...current,
      objects: normaliseZOrder(current.objects.filter(object => !ids.has(object.id)))
    }));
    setSelectedIds(current => current.filter(id => !ids.has(id)));
    setEditingTextId(null);
  }, [slide, selectedIds, applyToSlide, showToast]);

  const duplicateSelection = React.useCallback(() => {
    if (!slide || selectedIds.length === 0) return;
    const { objects, newIds } = duplicateObjects(slide.objects, selectedIds);
    applyToSlide(current => ({ ...current, objects }));
    setSelectedIds(newIds);
  }, [slide, selectedIds, applyToSlide]);

  const copySelection = React.useCallback(() => {
    if (selected.length === 0) return;
    setObjectClipboard(selected.map(object => JSON.parse(JSON.stringify(object)) as PresentationObject));
    setClipboardKind('objects');
    showToast(`${selected.length} object${selected.length === 1 ? '' : 's'} copied`);
  }, [selected, showToast]);

  const cutSelection = React.useCallback(() => {
    if (selected.length === 0) return;
    setObjectClipboard(selected.map(object => JSON.parse(JSON.stringify(object)) as PresentationObject));
    setClipboardKind('objects');
    const ids = new Set(selected.filter(object => !object.locked).map(object => object.id));
    applyToSlide(current => ({
      ...current,
      objects: normaliseZOrder(current.objects.filter(object => !ids.has(object.id)))
    }));
    setSelectedIds(current => current.filter(id => !ids.has(id)));
  }, [selected, applyToSlide]);

  const pasteObjects = React.useCallback(() => {
    if (!slide || objectClipboard.length === 0) return;
    const maxZ = slide.objects.reduce((max, object) => Math.max(max, object.zIndex), -1);
    const groupMap = new Map<string, string>();
    const copies = objectClipboard.map((source, index) => {
      const copy: PresentationObject = JSON.parse(JSON.stringify(source));
      copy.id = `obj-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`;
      copy.x += 32;
      copy.y += 32;
      copy.zIndex = maxZ + 1 + index;
      if (source.groupId) {
        if (!groupMap.has(source.groupId)) {
          groupMap.set(source.groupId, `group-${Math.random().toString(36).slice(2, 8)}`);
        }
        copy.groupId = groupMap.get(source.groupId);
      }
      return copy;
    });
    applyToSlide(current => ({ ...current, objects: [...current.objects, ...copies] }));
    setSelectedIds(copies.map(copy => copy.id));
    showToast(`${copies.length} object${copies.length === 1 ? '' : 's'} pasted`);
  }, [slide, objectClipboard, applyToSlide, showToast]);

  const groupSelection = React.useCallback(() => {
    if (!slide || selectedIds.length < 2) return;
    applyToSlide(current => ({ ...current, objects: groupObjects(current.objects, selectedIds) }));
    showToast('Objects grouped');
  }, [slide, selectedIds, applyToSlide, showToast]);

  const ungroupSelection = React.useCallback(() => {
    if (!slide) return;
    applyToSlide(current => ({ ...current, objects: ungroupObjects(current.objects, selectedIds) }));
    showToast('Objects ungrouped');
  }, [slide, selectedIds, applyToSlide, showToast]);

  const alignSelection = React.useCallback(
    (edge: AlignEdge) => {
      if (!slide || selectedIds.length === 0) return;
      const reference = selected.length > 1 ? 'selection' : 'canvas';
      applyToSlide(current => ({
        ...current,
        objects: alignObjects(
          current.objects,
          selectedIds,
          { width: document?.canvas.width || 1920, height: document?.canvas.height || 1080 },
          edge,
          reference
        )
      }));
    },
    [slide, selectedIds, selected.length, document, applyToSlide]
  );

  const distributeSelection = React.useCallback(
    (axis: 'horizontal' | 'vertical') => {
      if (!slide || selectedIds.length < 3) return;
      applyToSlide(current => ({
        ...current,
        objects: distributeObjects(current.objects, selectedIds, axis)
      }));
    },
    [slide, selectedIds, applyToSlide]
  );

  const arrangeSelection = React.useCallback(
    (action: ArrangeAction) => {
      if (!slide || selectedIds.length === 0) return;
      applyToSlide(current => ({
        ...current,
        objects: arrangeObjects(current.objects, selectedIds, action)
      }));
    },
    [slide, selectedIds, applyToSlide]
  );

  const reorderLayerById = React.useCallback(
    (id: string, direction: 'up' | 'down') => {
      if (!slide) return;
      applyToSlide(current => ({
        ...current,
        objects: arrangeObjects(current.objects, [id], direction === 'up' ? 'forward' : 'backward')
      }));
    },
    [slide, applyToSlide]
  );

  const moveLayer = React.useCallback(
    (sourceId: string, targetId: string, position: 'above' | 'below') => {
      if (!slide) return;
      applyToSlide(current => ({
        ...current,
        objects: reorderLayer(current.objects, sourceId, targetId, position)
      }));
      setSelectedIds([sourceId]);
    },
    [slide, applyToSlide]
  );

  /* ────────────────────────────── text editing ────────────────────────────── */

  const changeText = React.useCallback(
    (id: string, content: string) => {
      const current = docRef.current;
      if (!current) return;
      const targetSlide = current.slides.find(item => item.id === slideId);
      if (!targetSlide) return;
      applyDocument(
        doc => ({
          ...doc,
          slides: doc.slides.map(item =>
            item.id === slideId
              ? {
                  ...item,
                  objects: item.objects.map(object =>
                    object.id === id && object.type === 'text'
                      ? ({ ...object, content } as PresentationObject)
                      : object
                  )
                }
              : item
          )
        }),
        { coalesceKey: `text:${id}` }
      );
    },
    [applyDocument, slideId]
  );

  /* ────────────────────────────── slides ────────────────────────────── */

  const addSlide = React.useCallback(() => {
    if (!document) return;
    const index = document.slides.findIndex(item => item.id === slideId);
    const template = document.slides[index >= 0 ? index : document.slides.length - 1];
    const created: PresentationSlide = {
      ...createSlide(document.slides.length, document.theme),
      background: template ? { ...template.background } : { ...document.theme.background }
    };
    const insertAt = (index >= 0 ? index : document.slides.length - 1) + 1;
    applyDocument(current => {
      const slides = [...current.slides];
      slides.splice(insertAt, 0, created);
      return { ...current, slides };
    });
    setSlideId(created.id);
    setActiveSlideIds([created.id]);
    setSelectedIds([]);
  }, [document, slideId, applyDocument]);

  const duplicateSlides = React.useCallback(
    (ids: string[]) => {
      if (!document || ids.length === 0) return;
      const ordered = document.slides.filter(item => ids.includes(item.id));
      if (ordered.length === 0) return;
      const copies = ordered.map(cloneSlide);
      const lastIndex = Math.max(...ordered.map(item => document.slides.findIndex(entry => entry.id === item.id)));
      applyDocument(current => {
        const slides = [...current.slides];
        slides.splice(lastIndex + 1, 0, ...copies);
        return { ...current, slides };
      });
      setActiveSlideIds(copies.map(item => item.id));
      setSlideId(copies[0].id);
      setSelectedIds([]);
      showToast(`${copies.length} slide${copies.length === 1 ? '' : 's'} duplicated`);
    },
    [document, applyDocument, showToast]
  );

  const deleteSlides = React.useCallback(
    (ids: string[]) => {
      if (!document) return;
      if (document.slides.length - ids.length < 1) {
        showToast('A presentation needs at least one slide.');
        return;
      }
      const remaining = document.slides.filter(item => !ids.includes(item.id));
      const nextActive = remaining.find(item => item.id === slideId) || remaining[0];
      const activeId = nextActive?.id || '';
      applyDocument(current => ({ ...current, slides: remaining }));
      setActiveSlideIds([activeId]);
      if (!remaining.some(item => item.id === slideId)) {
        setSlideId(activeId);
        setSelectedIds([]);
      }
      showToast(`${ids.length} slide${ids.length === 1 ? '' : 's'} deleted`);
    },
    [document, applyDocument, showToast]
  );

  const requestDeleteSlides = React.useCallback(
    (ids: string[]) => {
      if (!document || ids.length === 0) return;
      const hasContent = document.slides.some(
        item => ids.includes(item.id) && item.objects.length > 0
      );
      setConfirmRequest({
        title: ids.length === 1 ? 'Delete this slide?' : `Delete ${ids.length} slides?`,
        description: hasContent
          ? 'The slides and their objects will be removed. You can undo this with Ctrl+Z.'
          : 'The empty slides will be removed. You can undo this with Ctrl+Z.',
        confirmLabel: 'Delete',
        danger: true,
        action: () => deleteSlides(ids)
      });
    },
    [document, deleteSlides]
  );

  const renameSlide = React.useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      applyDocument(current => ({
        ...current,
        slides: current.slides.map(item => (item.id === id ? { ...item, name: trimmed } : item))
      }));
    },
    [applyDocument]
  );

  const reorderSlides = React.useCallback(
    (ids: string[], targetId: string, position: 'before' | 'after') => {
      if (!document) return;
      if (ids.includes(targetId)) return;
      const moving = document.slides.filter(item => ids.includes(item.id));
      const rest = document.slides.filter(item => !ids.includes(item.id));
      const targetIndex = rest.findIndex(item => item.id === targetId);
      if (targetIndex < 0 || moving.length === 0) return;
      const insertAt = position === 'before' ? targetIndex : targetIndex + 1;
      const slides = [...rest.slice(0, insertAt), ...moving, ...rest.slice(insertAt)];
      applyDocument(current => ({ ...current, slides }));
    },
    [document, applyDocument]
  );

  const copySlides = React.useCallback(
    (ids: string[]) => {
      if (!document) return;
      const copies = document.slides.filter(item => ids.includes(item.id));
      if (copies.length === 0) return;
      setSlideClipboard(copies.map(item => JSON.parse(JSON.stringify(item)) as PresentationSlide));
      setClipboardKind('slides');
      showToast(`${copies.length} slide${copies.length === 1 ? '' : 's'} copied`);
    },
    [document, showToast]
  );

  const pasteSlides = React.useCallback(() => {
    if (!document || slideClipboard.length === 0) return;
    const index = document.slides.findIndex(item => item.id === slideId);
    const copies = slideClipboard.map(cloneSlide);
    const insertAt = index >= 0 ? index + 1 : document.slides.length;
    applyDocument(current => {
      const slides = [...current.slides];
      slides.splice(insertAt, 0, ...copies);
      return { ...current, slides };
    });
    setActiveSlideIds(copies.map(item => item.id));
    setSlideId(copies[0].id);
    showToast(`${copies.length} slide${copies.length === 1 ? '' : 's'} pasted`);
  }, [document, slideClipboard, slideId, applyDocument, showToast]);

  const cutSlides = React.useCallback(
    (ids: string[]) => {
      copySlides(ids);
      if (document && document.slides.length > ids.length) deleteSlides(ids);
    },
    [copySlides, deleteSlides, document]
  );

  /* ────────────────────────────── objects from toolbar ────────────────────────────── */

  const addTextObject = React.useCallback(() => {
    if (!document) return;
    const object = createTextObject(
      {
        name: 'Text',
        x: Math.round(document.canvas.width * 0.15),
        y: Math.round(document.canvas.height * 0.4),
        width: Math.round(document.canvas.width * 0.7),
        height: Math.round(document.canvas.height * 0.2),
        content: 'Your text',
        fontFamily: document.theme.bodyFont,
        fontSize: document.theme.bodySize,
        color: document.theme.textColor,
        align: 'left',
        verticalAlign: 'middle'
      },
      document.theme
    );
    addObjects([object]);
    setEditingTextId(object.id);
  }, [document, addObjects]);

  const addShape = React.useCallback(
    (kind: ShapeKind) => {
      if (!document) return;
      const { width, height } = document.canvas;
      const sizes: Record<ShapeKind, { width: number; height: number }> = {
        rect: { width: Math.round(width * 0.3), height: Math.round(height * 0.2) },
        ellipse: { width: Math.round(height * 0.35), height: Math.round(height * 0.35) },
        triangle: { width: Math.round(height * 0.3), height: Math.round(height * 0.28) },
        line: { width: Math.round(width * 0.35), height: 8 },
        arrow: { width: Math.round(width * 0.3), height: Math.round(height * 0.12) },
        star: { width: Math.round(height * 0.32), height: Math.round(height * 0.32) }
      };
      const size = sizes[kind];
      const object = createShapeObject(
        {
          name:
            kind === 'rect'
              ? 'Rectangle'
              : kind === 'ellipse'
              ? 'Ellipse'
              : kind === 'line'
              ? 'Line'
              : kind.charAt(0).toUpperCase() + kind.slice(1),
          shape: kind,
          x: Math.round((width - size.width) / 2),
          y: Math.round((height - size.height) / 2),
          width: size.width,
          height: size.height,
          fill: document.theme.accentColor,
          gradient: { enabled: false, from: document.theme.accentColor, to: document.theme.accentAltColor, angle: 90 },
          borderWidth: kind === 'line' ? 6 : 0
        },
        document.theme
      );
      addObjects([object]);
    },
    [document, addObjects]
  );

  const openNewMediaPicker = React.useCallback((kind: 'image' | 'video') => {
    setMediaRequest({
      target: kind === 'image' ? 'new-image' : 'new-video',
      kind,
      title: kind === 'image' ? 'Insert an image' : 'Insert a video'
    });
  }, []);

  /* ────────────────────────────── media ────────────────────────────── */

  const uploadMediaFile = React.useCallback(
    async (file: File): Promise<MediaAsset | null> => {
      try {
        const isVideo = file.type.startsWith('video/');
        const asset = await MediaVaultService.saveMediaFile(file, isVideo ? 'foreground' : 'background');
        onAddMedia(asset);
        return asset;
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'The file could not be imported.');
        return null;
      }
    },
    [onAddMedia, showToast]
  );

  const insertMediaObject = React.useCallback(
    (asset: MediaAsset, kind: 'image' | 'video', x?: number, y?: number) => {
      if (!document) return;
      const width = kind === 'video' ? Math.round(document.canvas.width * 0.5) : Math.round(document.canvas.width * 0.35);
      const height = kind === 'video' ? Math.round(width * (9 / 16)) : Math.round(document.canvas.height * 0.4);
      const left = x === undefined ? Math.round((document.canvas.width - width) / 2) : Math.round(x - width / 2);
      const top = y === undefined ? Math.round((document.canvas.height - height) / 2) : Math.round(y - height / 2);
      const object =
        kind === 'video'
          ? createVideoObject(
              {
                name: asset.name,
                src: asset.url,
                assetId: asset.id,
                x: left,
                y: top,
                width,
                height,
                fit: 'contain'
              },
              document.theme
            )
          : createImageObject(
              {
                name: asset.name,
                src: asset.url,
                assetId: asset.id,
                x: left,
                y: top,
                width,
                height,
                fit: 'cover'
              },
              document.theme
            );
      addObjects([object]);
    },
    [document, addObjects]
  );

  const handleMediaSelect = React.useCallback(
    (asset: MediaAsset) => {
      const request = mediaRequest;
      if (!request) return;
      if (request.target === 'background') {
        patchBackground({
          type: request.kind === 'video' ? 'video' : 'image',
          src: asset.url,
          assetId: asset.id,
          opacity: 1,
          fit: 'cover',
          blur: 0
        });
      } else if (request.target === 'new-image' || request.target === 'new-video') {
        insertMediaObject(asset, request.kind);
      } else if (request.objectId && slide) {
        const object = slide.objects.find(item => item.id === request.objectId);
        if (!object) return;
        patchObject(
          object.id,
          request.kind === 'video'
            ? { src: asset.url, assetId: asset.id, name: asset.name }
            : { src: asset.url, assetId: asset.id, name: asset.name }
        );
      }
      setMediaRequest(null);
    },
    [mediaRequest, patchBackground, insertMediaObject, patchObject, slide]
  );

  const handleMediaUrl = React.useCallback(
    (url: string) => {
      const request = mediaRequest;
      if (!request) return;
      if (request.target === 'background') {
        patchBackground({
          type: request.kind === 'video' ? 'video' : 'image',
          src: url,
          assetId: undefined,
          opacity: 1,
          fit: 'cover',
          blur: 0
        });
      } else if (request.target === 'new-image' || request.target === 'new-video') {
        if (!document) return;
        const width = Math.round(document.canvas.width * 0.4);
        const height = Math.round(width * (9 / 16));
        const base =
          request.kind === 'video'
            ? createVideoObject({ src: url, width, height, fit: 'contain' }, document.theme)
            : createImageObject({ src: url, width, height, fit: 'cover' }, document.theme);
        base.x = Math.round((document.canvas.width - width) / 2);
        base.y = Math.round((document.canvas.height - height) / 2);
        addObjects([base]);
      } else if (request.objectId) {
        patchObject(request.objectId, { src: url, assetId: undefined });
      }
      setMediaRequest(null);
    },
    [mediaRequest, patchBackground, document, addObjects, patchObject]
  );

  const dropMedia = React.useCallback(
    (asset: MediaAsset, x: number, y: number) => {
      const kind = asset.type === 'video' ? 'video' : 'image';
      insertMediaObject(asset, kind, x, y);
    },
    [insertMediaObject]
  );

  const dropFiles = React.useCallback(
    async (files: File[], x: number, y: number) => {
      let offset = 0;
      for (const file of files) {
        if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) continue;
        const asset = await uploadMediaFile(file);
        if (!asset) continue;
        insertMediaObject(asset, asset.type === 'video' ? 'video' : 'image', x + offset, y + offset);
        offset += 24;
      }
    },
    [uploadMediaFile, insertMediaObject]
  );

  /* ────────────────────────────── theme / layout / canvas ────────────────────────────── */

  const applyLayout = React.useCallback(
    (layoutId: PresentationLayoutId, replace: boolean) => {
      if (!document) return;
      applyToSlide(current =>
        applyLayoutToSlide(current, layoutId, document.canvas, document.theme, replace)
      );
      setSelectedIds([]);
      showToast(`${layoutId === 'blank' ? 'Blank slide' : 'Layout applied'}`);
    },
    [document, applyToSlide, showToast]
  );

  const applyPresentationTheme = React.useCallback(
    (theme: PresentationTheme, restyle: boolean) => {
      applyDocument(current => applyTheme(current, theme, restyle));
      showToast(restyle ? `Theme “${theme.name}” applied to all slides` : `Theme “${theme.name}” selected`);
    },
    [applyDocument, showToast]
  );

  const resizeCanvas = React.useCallback(
    (width: number, height: number, scaleContent: boolean) => {
      applyDocument(current => resizeDocumentCanvas(current, width, height, scaleContent));
    },
    [applyDocument]
  );

  const clearBackground = React.useCallback(() => {
    const theme = getPresentationTheme(document?.themeId);
    patchBackground({
      ...theme.background,
      type: theme.background.type,
      src: '',
      assetId: undefined,
      opacity: 1,
      blur: 0
    });
  }, [document, patchBackground]);

  const applyBackgroundEverywhere = React.useCallback(() => {
    if (!document || !slide) return;
    applyDocument(current => applyBackgroundToAllSlides(current, slide.background));
    showToast('Background applied to all slides');
  }, [document, slide, applyDocument, showToast]);

  const setBackgroundFromObject = React.useCallback(
    (object: PresentationObject) => {
      if (object.type !== 'image' && object.type !== 'video') return;
      patchBackground({
        type: object.type === 'video' ? 'video' : 'image',
        src: object.src,
        assetId: object.assetId,
        opacity: 1,
        fit: object.fit,
        blur: 0
      });
      showToast('Slide background updated');
    },
    [patchBackground, showToast]
  );

  /* ────────────────────────────── preview / program ────────────────────────────── */

  const sendSlideToPreview = React.useCallback(
    (target: PresentationSlide) => {
      if (!document) return;
      setPreviewOpen(false);
      flushSave();
      onSendToPreview(toLiveSlide(document, target));
      showToast(`“${target.name}” sent to Preview`);
    },
    [document, flushSave, onSendToPreview, showToast]
  );

  const takeSlideLive = React.useCallback(
    (target: PresentationSlide) => {
      if (!document) return;
      setPreviewOpen(false);
      flushSave();
      onTakeLive(toLiveSlide(document, target));
      showToast(`“${target.name}” is now live`);
    },
    [document, flushSave, onTakeLive, showToast]
  );

  /* ────────────────────────────── document management ────────────────────────────── */

  const saveNow = React.useCallback(() => {
    if (flushSave()) showToast('Presentation saved');
  }, [flushSave, showToast]);

  const openSaveAs = React.useCallback(() => {
    if (!document) return;
    flushSave();
    setPromptRequest({
      title: 'Save presentation as',
      description: 'Creates a new presentation document with a copy of every slide.',
      label: 'Presentation title',
      initialValue: `${document.title} copy`,
      confirmLabel: 'Save as copy',
      onSubmit: value => {
        flushSave();
        const copy = presentationLibrary.duplicate(document.id, value);
        if (copy) {
          loadDocument(copy);
          showToast(`Saved as “${copy.title}”`);
        } else {
          showToast('The presentation could not be duplicated.');
        }
      }
    });
  }, [document, flushSave, loadDocument, showToast]);

  const openNewPresentation = React.useCallback(() => {
    setPromptRequest({
      title: 'New presentation',
      description: 'Create a new, empty presentation document.',
      label: 'Presentation title',
      initialValue: 'Untitled presentation',
      confirmLabel: 'Create',
      onSubmit: value => {
        flushSave();
        const created = presentationLibrary.create(value);
        loadDocument(created);
        setLibraryOpen(false);
      }
    });
  }, [flushSave, loadDocument]);

  const openPresentation = React.useCallback(
    (id: string) => {
      if (docRef.current?.id === id) {
        setLibraryOpen(false);
        return;
      }
      flushSave();
      const target = presentationLibrary.get().presentations.find(item => item.id === id);
      if (!target) {
        showToast('That presentation could not be found.');
        return;
      }
      loadDocument(target);
      setLibraryOpen(false);
    },
    [flushSave, loadDocument, showToast]
  );

  const duplicatePresentation = React.useCallback(
    (id: string) => {
      flushSave();
      const copy = presentationLibrary.duplicate(id);
      if (copy) {
        loadDocument(copy);
        showToast(`“${copy.title}” created`);
      }
    },
    [flushSave, loadDocument, showToast]
  );

  const deletePresentation = React.useCallback(
    (id: string) => {
      const wasActive = docRef.current?.id === id;
      const next = presentationLibrary.delete(id);
      onDocumentDeleted?.(id);
      if (!wasActive) return;
      const fallback = next || presentationLibrary.get().presentations[0] || presentationLibrary.create();
      loadDocument(fallback);
      showToast('Presentation deleted');
    },
    [loadDocument, onDocumentDeleted, showToast]
  );

  const renamePresentationInLibrary = React.useCallback(
    (id: string, title: string) => {
      presentationLibrary.rename(id, title);
      if (docRef.current?.id === id) {
        applyDocument(current => ({ ...current, title: title.trim() || current.title }));
      }
    },
    [applyDocument]
  );

  /* ────────────────────────────── import / export ────────────────────────────── */

  const exportJson = React.useCallback(() => {
    if (!document) return;
    flushSave();
    const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${sanitiseFilename(document.title)}.lppresentation.json`);
    showToast('Presentation exported as JSON');
  }, [document, flushSave, showToast]);

  const importJson = React.useCallback(() => {
    importInputRef.current?.click();
  }, []);

  const handleImportFile = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const imported = presentationLibrary.importDocument(parsed, file.name.replace(/\.json$/i, ''));
        if (!imported) throw new Error('The file is not a presentation document.');
        loadDocument(imported);
        showToast(`Imported “${imported.title}”`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'The presentation could not be imported.');
      }
    },
    [loadDocument, showToast]
  );

  const exportPng = React.useCallback(async () => {
    if (!document || busyMessage) return;
    try {
      setBusyMessage('Preparing PNG export…');
      const total = await exportSlidesAsPng(document, assets, mediaList, (done, count) =>
        setBusyMessage(`Exporting slide ${done} / ${count}…`)
      );
      showToast(`Exported ${total} PNG slide${total === 1 ? '' : 's'}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The PNG export failed.');
    } finally {
      setBusyMessage(null);
    }
  }, [document, assets, mediaList, busyMessage, showToast]);

  const exportPdf = React.useCallback(async () => {
    if (!document || busyMessage) return;
    try {
      setBusyMessage('Preparing PDF export…');
      await exportPresentationPdf(document, assets, mediaList, (done, count) =>
        setBusyMessage(`Rendering page ${done} / ${count}…`)
      );
      showToast('Presentation exported as PDF');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The PDF export failed.');
    } finally {
      setBusyMessage(null);
    }
  }, [document, assets, mediaList, busyMessage, showToast]);

  /* ────────────────────────────── menus ────────────────────────────── */

  const openObjectMenu = React.useCallback(
    (event: React.MouseEvent, object: PresentationObject | null) => {
      if (!object) {
        setMenu({ x: event.clientX, y: event.clientY, kind: 'canvas' });
      } else {
        setMenu({
          x: event.clientX,
          y: event.clientY,
          kind: 'object',
          objectId: object.id
        });
      }
    },
    []
  );

  const openSlideMenu = React.useCallback(
    (event: React.MouseEvent, targetId: string) => {
      event.preventDefault();
      if (!activeSlideIds.includes(targetId)) selectSlide(targetId);
      setMenu({ x: event.clientX, y: event.clientY, kind: 'slide', slideId: targetId });
    },
    [activeSlideIds, selectSlide]
  );

  const menuItems = React.useMemo<ContextMenuItem[]>(() => {
    if (!menu) return [];
    if (menu.kind === 'object' && menu.objectId) {
      const object = slide?.objects.find(item => item.id === menu.objectId);
      return [
        { id: 'duplicate', label: 'Duplicate', shortcut: 'Ctrl+D' },
        { id: 'copy', label: 'Copy', shortcut: 'Ctrl+C' },
        { id: 'cut', label: 'Cut', shortcut: 'Ctrl+X' },
        {
          id: 'paste',
          label: 'Paste',
          shortcut: 'Ctrl+V',
          disabled: objectClipboard.length === 0
        },
        { id: 'separator-arrange', label: 'Bring to front', shortcut: 'Ctrl+Shift+]', separatorBefore: true },
        { id: 'forward', label: 'Bring forward' },
        { id: 'backward', label: 'Send backward' },
        { id: 'back', label: 'Send to back' },
        { id: 'separator-group', label: 'Group', separatorBefore: true, disabled: false },
        {
          id: 'ungroup',
          label: 'Ungroup',
          disabled: !object?.groupId
        },
        {
          id: 'lock',
          label: object?.locked ? 'Unlock' : 'Lock',
          separatorBefore: true
        },
        {
          id: 'hide',
          label: 'Hide'
        },
        ...(object && (object.type === 'image' || object.type === 'video')
          ? [{ id: 'background', label: 'Use as slide background', separatorBefore: true }]
          : []),
        { id: 'delete', label: 'Delete', danger: true, separatorBefore: true }
      ];
    }
    if (menu.kind === 'slide' && menu.slideId) {
      return [
        { id: 'add-slide', label: 'Add slide after' },
        { id: 'duplicate-slide', label: 'Duplicate', shortcut: 'Ctrl+D' },
        { id: 'copy-slide', label: 'Copy', shortcut: 'Ctrl+C' },
        {
          id: 'paste-slide',
          label: 'Paste slides',
          shortcut: 'Ctrl+V',
          disabled: slideClipboard.length === 0
        },
        { id: 'rename-slide', label: 'Rename…' },
        { id: 'layout', label: 'Apply layout…', separatorBefore: true },
        {
          id: 'delete-slide',
          label: 'Delete',
          danger: true,
          separatorBefore: true,
          disabled: (document?.slides.length || 0) <= 1
        }
      ];
    }
    return [
      {
        id: 'paste-object',
        label: 'Paste objects',
        shortcut: 'Ctrl+V',
        disabled: objectClipboard.length === 0
      },
      { id: 'select-all', label: 'Select all objects', shortcut: 'Ctrl+A' },
      { id: 'add-text', label: 'Add text', separatorBefore: true },
      { id: 'add-slide', label: 'Add slide' },
      { id: 'layout', label: 'Apply layout…' }
    ];
  }, [menu, slide, objectClipboard.length, slideClipboard.length, document?.slides.length]);

  const handleMenuSelect = React.useCallback(
    (id: string) => {
      if (!menu) return;
      const object = menu.objectId ? slide?.objects.find(item => item.id === menu.objectId) : null;
      switch (id) {
        case 'duplicate':
          duplicateSelection();
          break;
        case 'copy':
          copySelection();
          break;
        case 'cut':
          cutSelection();
          break;
        case 'paste':
        case 'paste-object':
          pasteObjects();
          break;
        case 'forward':
          arrangeSelection('forward');
          break;
        case 'backward':
          arrangeSelection('backward');
          break;
        case 'back':
          arrangeSelection('back');
          break;
        case 'separator-arrange':
          arrangeSelection('front');
          break;
        case 'separator-group':
          groupSelection();
          break;
        case 'ungroup':
          ungroupSelection();
          break;
        case 'lock':
          if (object) patchObject(object.id, { locked: !object.locked });
          break;
        case 'hide':
          if (object) patchObject(object.id, { visible: false });
          break;
        case 'background':
          if (object) setBackgroundFromObject(object);
          break;
        case 'delete':
          deleteSelection();
          break;
        case 'add-slide':
          addSlide();
          break;
        case 'duplicate-slide':
          duplicateSlides(
            menu.slideId && activeSlideIds.includes(menu.slideId) && activeSlideIds.length > 1
              ? activeSlideIds
              : menu.slideId
              ? [menu.slideId]
              : activeSlideIds
          );
          break;
        case 'copy-slide':
          copySlides(
            menu.slideId && activeSlideIds.includes(menu.slideId) && activeSlideIds.length > 1
              ? activeSlideIds
              : menu.slideId
              ? [menu.slideId]
              : activeSlideIds
          );
          break;
        case 'paste-slide':
          pasteSlides();
          break;
        case 'rename-slide': {
          const targetId = menu.slideId || slideId;
          const target = document?.slides.find(item => item.id === targetId);
          if (target) {
            setPromptRequest({
              title: 'Rename slide',
              label: 'Slide name',
              initialValue: target.name,
              confirmLabel: 'Rename',
              onSubmit: value => renameSlide(target.id, value)
            });
          }
          break;
        }
        case 'delete-slide':
          requestDeleteSlides(
            menu.slideId && activeSlideIds.includes(menu.slideId) && activeSlideIds.length > 1
              ? activeSlideIds
              : menu.slideId
              ? [menu.slideId]
              : activeSlideIds
          );
          break;
        case 'layout':
          setLayoutDialogOpen(true);
          break;
        case 'select-all':
          selectAllObjects();
          break;
        case 'add-text':
          addTextObject();
          break;
        default:
          break;
      }
    },
    [
      menu,
      slide,
      duplicateSelection,
      copySelection,
      cutSelection,
      pasteObjects,
      arrangeSelection,
      groupSelection,
      ungroupSelection,
      patchObject,
      setBackgroundFromObject,
      deleteSelection,
      addSlide,
      duplicateSlides,
      activeSlideIds,
      copySlides,
      pasteSlides,
      document,
      slideId,
      renameSlide,
      requestDeleteSlides,
      selectAllObjects,
      addTextObject
    ]
  );

  /* ────────────────────────────── keyboard ────────────────────────────── */

  const keyHandlerRef = React.useRef<(event: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (event: KeyboardEvent) => {
    if (!openRef.current) return;
    const target = event.target as HTMLElement | null;
    // Modal dialogs, the preview player and open menus own their keyboard
    // handling. Letting editor shortcuts run underneath them would advance two
    // slides at once or undo the document while the operator types in a prompt.
    if (
      previewOpen ||
      libraryOpen ||
      layoutDialogOpen ||
      Boolean(mediaRequest) ||
      Boolean(promptRequest) ||
      Boolean(confirmRequest) ||
      Boolean(menu)
    ) {
      return;
    }
    if (target?.closest('[role="dialog"], [role="menu"]')) return;
    const inField =
      !!target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (modifier && key === 's') {
      event.preventDefault();
      if (event.shiftKey) openSaveAs();
      else saveNow();
      return;
    }
    if (modifier && key === 'o' && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      flushSave();
      setLibraryOpen(true);
      return;
    }
    if (modifier && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (modifier && key === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    if (inField || event.defaultPrevented) return;

    if (event.key === 'Escape') {
      if (editingTextId) setEditingTextId(null);
      else if (previewOpen) setPreviewOpen(false);
      else if (selectedIds.length > 0) setSelectedIds([]);
      return;
    }
    if (event.key === 'F5') {
      event.preventDefault();
      if (document) {
        setPreviewIndex(Math.max(0, slideIndex));
        setPreviewOpen(true);
      }
      return;
    }
    if (selectedIds.length === 0 && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
      const next = document?.slides[clamp(slideIndex + (forward ? 1 : -1), 0, slideCount - 1)];
      if (next && next.id !== slideId) selectSlide(next.id);
      return;
    }
    if (selectedIds.length === 0 && event.key === 'Home') {
      event.preventDefault();
      const first = document?.slides[0];
      if (first) selectSlide(first.id);
      return;
    }
    if (selectedIds.length === 0 && event.key === 'End') {
      event.preventDefault();
      const last = document?.slides[slideCount - 1];
      if (last) selectSlide(last.id);
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.length > 0) {
      event.preventDefault();
      deleteSelection();
      return;
    }
    if (event.key.startsWith('Arrow') && selectedIds.length > 0) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      if (dx === 0 && dy === 0) return;
      applyToSlide(
        current => ({
          ...current,
          objects: current.objects.map(object =>
            selectedIds.includes(object.id) && !object.locked
              ? { ...object, x: object.x + dx, y: object.y + dy }
              : object
          )
        }),
        { coalesceKey: 'nudge' }
      );
      return;
    }
    if (modifier && key === 'a') {
      event.preventDefault();
      selectAllObjects();
      return;
    }
    if (modifier && key === 'c') {
      event.preventDefault();
      if (selectedIds.length > 0) copySelection();
      else copySlides(activeSlideIds);
      return;
    }
    if (modifier && key === 'x') {
      event.preventDefault();
      if (selectedIds.length > 0) cutSelection();
      else cutSlides(activeSlideIds);
      return;
    }
    if (modifier && key === 'v') {
      event.preventDefault();
      if (clipboardKind === 'slides') pasteSlides();
      else pasteObjects();
      return;
    }
    if (modifier && key === 'd') {
      event.preventDefault();
      if (selectedIds.length > 0) duplicateSelection();
      else duplicateSlides(activeSlideIds);
      return;
    }
    if (modifier && key === 'g') {
      event.preventDefault();
      if (event.shiftKey) ungroupSelection();
      else groupSelection();
      return;
    }
    if (event.key === 'PageDown') {
      event.preventDefault();
      const next = document?.slides[Math.min(slideCount - 1, slideIndex + 1)];
      if (next) selectSlide(next.id);
      return;
    }
    if (event.key === 'PageUp') {
      event.preventDefault();
      const previous = document?.slides[Math.max(0, slideIndex - 1)];
      if (previous) selectSlide(previous.id);
    }
  };

  React.useEffect(() => {
    const handler = (event: KeyboardEvent) => keyHandlerRef.current(event);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  /* ────────────────────────────── render ────────────────────────────── */

  if (!document || !slide) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background text-sm text-muted-foreground">
        Loading presentation…
      </div>
    );
  }

  const selectionInfo =
    selected.length === 0
      ? 'No selection'
      : selected.length === 1
      ? `${selected[0].name}`
      : `${selected.length} objects selected`;
  const canvasBounds = selectionBounds(selected);
  const canUngroup = selected.some(object => object.groupId);

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background font-sans text-foreground"
      data-presentation-editor
    >
      <EditorToolbar
        title={document.title}
        saveStatus={saveStatus}
        canUndo={historyCanUndo()}
        canRedo={historyCanRedo()}
        selectionCount={selected.length}
        canUngroup={canUngroup}
        zoom={effectiveZoom}
        fitMode={fitMode}
        onBack={() => {
          flushSave();
          onClose();
        }}
        onRenameTitle={title =>
          applyDocument(current => ({ ...current, title }), { coalesceKey: 'document:title' })
        }
        onSave={saveNow}
        onSaveAs={openSaveAs}
        onUndo={undo}
        onRedo={redo}
        onAddText={addTextObject}
        onInsertImage={() => openNewMediaPicker('image')}
        onInsertVideo={() => openNewMediaPicker('video')}
        onInsertShape={addShape}
        onOpenBackground={() => {
          setSelectedIds([]);
          setInspectorTab('design');
        }}
        onAlign={alignSelection}
        onDistribute={distributeSelection}
        onArrange={arrangeSelection}
        onGroup={groupSelection}
        onUngroup={ungroupSelection}
        onDeleteSelection={deleteSelection}
        onZoomIn={() => {
          setZoom(clamp(effectiveZoom * 1.15, 0.05, 4));
          setFitMode(false);
        }}
        onZoomOut={() => {
          setZoom(clamp(effectiveZoom / 1.15, 0.05, 4));
          setFitMode(false);
        }}
        onZoomFit={() => setFitMode(true)}
        onZoomSet={value => {
          setZoom(value);
          setFitMode(false);
        }}
        onPreview={() => {
          setPreviewIndex(Math.max(0, slideIndex));
          setPreviewOpen(true);
        }}
        onSendToPreview={() => sendSlideToPreview(slide)}
        onTakeLive={() => takeSlideLive(slide)}
        onOpenLibrary={() => {
          flushSave();
          setLibraryOpen(true);
        }}
        onNewPresentation={openNewPresentation}
        onExportPng={exportPng}
        onExportPdf={exportPdf}
        onExportJson={exportJson}
        onImportJson={importJson}
      />

      <div className="flex min-h-0 min-w-0 flex-1">
        <SlideNavigator
          document={document}
          activeSlideId={slide.id}
          selectedSlideIds={activeSlideIds}
          assets={assets}
          mediaList={mediaList}
          collapsed={sidebarCollapsed}
          slideClipboardCount={slideClipboard.length}
          onToggleCollapsed={() => setSidebarCollapsed(value => !value)}
          onSelectSlide={selectSlide}
          onSelectAllSlides={selectAllSlides}
          onAddSlide={addSlide}
          onDuplicateSlides={duplicateSlides}
          onDeleteSlides={requestDeleteSlides}
          onRenameSlide={renameSlide}
          onReorderSlides={reorderSlides}
          onCopySlides={copySlides}
          onPasteSlides={pasteSlides}
          onOpenContextMenu={openSlideMenu}
          onApplyLayoutRequest={() => setLayoutDialogOpen(true)}
        />

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <EditorCanvas
            slide={slide}
            canvasWidth={document.canvas.width}
            canvasHeight={document.canvas.height}
            selectedIds={selectedIds}
            zoom={zoom}
            fitMode={fitMode}
            showGrid={showGrid}
            snapToGrid={snapGrid}
            snapToObjects={snapObjects}
            showRulers={showRulers}
            showGuides={showGuides}
            editingTextId={editingTextId}
            assets={assets}
            mediaList={mediaList}
            onFitZoomChange={setFitZoom}
            onZoomChange={(value, fit) => {
              setZoom(value);
              setFitMode(fit);
            }}
            onSelect={selectObjects}
            onPreviewObjects={previewObjects}
            onCommitObjects={commitObjects}
            onEditText={setEditingTextId}
            onChangeText={changeText}
            onRequestMedia={(object, kind) =>
              setMediaRequest({
                target: 'object',
                objectId: object.id,
                kind,
                title: kind === 'video' ? 'Replace video' : 'Replace image'
              })
            }
            onContextMenu={openObjectMenu}
            onDropMedia={dropMedia}
            onDropFiles={dropFiles}
          />
        </main>

        <PresentationInspector
          document={document}
          slide={slide}
          selected={selected}
          assets={assets}
          mediaList={mediaList}
          customFonts={customFonts}
          tab={inspectorTab}
          onTabChange={setInspectorTab}
          onPatchSlide={(patch, key) =>
            applyToSlide(current => ({ ...current, ...patch }), { coalesceKey: key })
          }
          onPatchBackground={patchBackground}
          onPatchObject={patchObject}
          onPatchSelection={(patch, key) => patchObjects(selectedIds, patch, key)}
          onMoveSelection={moveSelectionTo}
          onAlign={alignSelection}
          onDistribute={distributeSelection}
          onArrange={arrangeSelection}
          onGroup={groupSelection}
          onUngroup={ungroupSelection}
          onDuplicate={duplicateSelection}
          onDelete={deleteSelection}
          onSelectObject={selectObjectFromLayers}
          onApplyLayout={() => setLayoutDialogOpen(true)}
          onApplyTheme={applyPresentationTheme}
          onCanvasResize={resizeCanvas}
          onOpenMediaForObject={(object, kind) =>
            setMediaRequest({
              target: 'object',
              objectId: object.id,
              kind,
              title: kind === 'video' ? 'Replace video' : 'Replace image'
            })
          }
          onOpenMediaForBackground={kind =>
            setMediaRequest({
              target: 'background',
              kind,
              title: kind === 'video' ? 'Choose a background video' : 'Choose a background image'
            })
          }
          onClearBackground={clearBackground}
          onApplyBackgroundToAll={applyBackgroundEverywhere}
          onSetSlideBackgroundFromObject={setBackgroundFromObject}
          onMoveLayer={moveLayer}
          onReorderLayer={reorderLayerById}
        />
      </div>

      <footer className="flex h-7 shrink-0 items-center gap-3 border-t border-border bg-card px-2.5 text-[10px] text-muted-foreground">
        <span className="tabular">
          Slide {slideIndex + 1} / {slideCount}
        </span>
        <span className="tabular">
          {document.canvas.width} × {document.canvas.height}
        </span>
        <span className="tabular">{Math.round(effectiveZoom * 100)}%</span>
        <div className="flex items-center gap-0.5">
          <StatusToggle
            active={showGrid}
            label="Grid"
            title="Show design grid"
            icon={<Grid3x3 className="h-3 w-3" />}
            onClick={() => setShowGrid(value => !value)}
          />
          <StatusToggle
            active={snapGrid}
            label={`Snap ${40}`}
            title="Snap to grid"
            icon={<ScanLine className="h-3 w-3" />}
            onClick={() => setSnapGrid(value => !value)}
          />
          <StatusToggle
            active={snapObjects}
            label="Objects"
            title="Snap to objects and guides"
            icon={<Magnet className="h-3 w-3" />}
            onClick={() => setSnapObjects(value => !value)}
          />
          <StatusToggle
            active={showGuides}
            label="Guides"
            title="Show safe-area and centre guides"
            icon={<Ruler className="h-3 w-3" />}
            onClick={() => setShowGuides(value => !value)}
          />
          <StatusToggle
            active={showRulers}
            label="Rulers"
            title="Show rulers"
            icon={<Ruler className="h-3 w-3 rotate-90" />}
            onClick={() => setShowRulers(value => !value)}
          />
        </div>
        <span className="min-w-0 truncate">
          {selectionInfo}
          {canvasBounds && selected.length > 1
            ? ` · ${Math.round(canvasBounds.width)} × ${Math.round(canvasBounds.height)}`
            : ''}
        </span>
        <button
          type="button"
          onClick={() => setFitMode(true)}
          className={cn(
            'ml-auto rounded-sm px-1.5 py-0.5 transition-colors hover:bg-accent hover:text-foreground',
            fitMode && 'bg-accent text-foreground'
          )}
          title="Fit the slide to the available space"
        >
          Fit
        </button>
        <span className="inline-flex items-center gap-1">
          {saveStatus === 'saved' ? (
            <Check className="h-3 w-3 text-success" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-warning" />
          )}
          {saveStatus === 'saved' ? 'Saved' : saveStatus === 'saving' ? 'Saving…' : 'Unsaved'}
        </span>
      </footer>

      {/* Dialogs */}
      <LayoutPickerDialog
        open={layoutDialogOpen}
        document={document}
        slide={slide}
        onApply={applyLayout}
        onClose={() => setLayoutDialogOpen(false)}
      />
      <PresentationLibraryDialog
        open={libraryOpen}
        library={library}
        assets={assets}
        mediaList={mediaList}
        onOpenPresentation={openPresentation}
        onNewPresentation={openNewPresentation}
        onImportPresentation={() => {
          setLibraryOpen(false);
          importJson();
        }}
        onDuplicate={duplicatePresentation}
        onDelete={deletePresentation}
        onRename={renamePresentationInLibrary}
        onClose={() => setLibraryOpen(false)}
      />
      <PresentationPreviewModal
        open={previewOpen}
        document={document}
        index={previewIndex}
        assets={assets}
        mediaList={mediaList}
        onIndexChange={setPreviewIndex}
        onSendToPreview={target => {
          sendSlideToPreview(target);
          setSlideId(target.id);
          setActiveSlideIds([target.id]);
          setSelectedIds([]);
        }}
        onTakeLive={target => {
          takeSlideLive(target);
          setSlideId(target.id);
          setActiveSlideIds([target.id]);
          setSelectedIds([]);
        }}
        onClose={() => setPreviewOpen(false)}
      />
      <MediaPickerDialog
        open={!!mediaRequest}
        kind={mediaRequest?.kind || 'image'}
        mediaList={mediaList}
        assets={assets}
        title={mediaRequest?.title}
        onSelect={handleMediaSelect}
        onSelectUrl={handleMediaUrl}
        onUpload={uploadMediaFile}
        onClose={() => setMediaRequest(null)}
      />
      <ConfirmDialog
        open={!!confirmRequest}
        title={confirmRequest?.title || ''}
        description={confirmRequest?.description || ''}
        confirmLabel={confirmRequest?.confirmLabel}
        danger={confirmRequest?.danger}
        onConfirm={() => confirmRequest?.action()}
        onClose={() => setConfirmRequest(null)}
      />
      <TextPromptDialog
        open={!!promptRequest}
        title={promptRequest?.title || ''}
        description={promptRequest?.description}
        label={promptRequest?.label || 'Name'}
        initialValue={promptRequest?.initialValue || ''}
        confirmLabel={promptRequest?.confirmLabel || 'OK'}
        onSubmit={value => promptRequest?.onSubmit(value)}
        onClose={() => setPromptRequest(null)}
      />

      {menu && (
        <PresentationContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onSelect={handleMenuSelect}
          onClose={() => setMenu(null)}
        />
      )}

      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />

      {busyMessage && (
        <div className="fixed bottom-10 left-1/2 z-[85] -translate-x-1/2 rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-overlay">
          {busyMessage}
        </div>
      )}
      {toast && (
        <div className="pointer-events-none fixed bottom-10 right-3 z-[85] max-w-sm rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-overlay">
          {toast}
        </div>
      )}
    </div>
  );
};

const StatusToggle: React.FC<{
  active: boolean;
  label: string;
  title: string;
  icon: React.ReactNode;
  onClick: () => void;
}> = ({ active, label, title, icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-pressed={active}
    className={cn(
      'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 transition-colors',
      active ? 'bg-accent text-foreground' : 'hover:bg-accent/60 hover:text-foreground'
    )}
  >
    {icon}
    {label}
  </button>
);

export default PresentationEditor;
