import React from 'react';
import {
  ArrowUpRight,
  Crosshair,
  Lock,
  Magnet,
  MousePointer2,
  Move,
  RotateCw
} from 'lucide-react';
import { cn } from '../lib/utils';
import type { MediaAsset } from '../types/presentation';
import { PresentationSlideContent } from './PresentationSlideView';
import {
  PresentationObject,
  PresentationSlide,
  TextObject
} from './types';
import {
  expandSelectionForGroups,
  hitTest,
  selectedObjects,
  selectionBounds,
  snapMove,
  translateObjects,
  SnapGuide
} from './geometry';

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLES: { id: ResizeHandle; x: number; y: number; cursor: string }[] = [
  { id: 'nw', x: 0, y: 0, cursor: 'nwse-resize' },
  { id: 'n', x: 0.5, y: 0, cursor: 'ns-resize' },
  { id: 'ne', x: 1, y: 0, cursor: 'nesw-resize' },
  { id: 'e', x: 1, y: 0.5, cursor: 'ew-resize' },
  { id: 'se', x: 1, y: 1, cursor: 'nwse-resize' },
  { id: 's', x: 0.5, y: 1, cursor: 'ns-resize' },
  { id: 'sw', x: 0, y: 1, cursor: 'nesw-resize' },
  { id: 'w', x: 0, y: 0.5, cursor: 'ew-resize' }
];

const RESIZE_LABELS: Record<ResizeHandle, string> = {
  nw: 'top left',
  n: 'top',
  ne: 'top right',
  e: 'right',
  se: 'bottom right',
  s: 'bottom',
  sw: 'bottom left',
  w: 'left'
};

const GRID_SIZE = 40;
const SNAP_SCREEN_PX = 8;

interface EditorCanvasProps {
  slide: PresentationSlide;
  canvasWidth: number;
  canvasHeight: number;
  selectedIds: string[];
  zoom: number;
  fitMode: boolean;
  showGrid: boolean;
  snapToGrid: boolean;
  snapToObjects: boolean;
  showRulers: boolean;
  showGuides: boolean;
  editingTextId: string | null;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  onFitZoomChange: (zoom: number) => void;
  onZoomChange: (zoom: number, fit: boolean) => void;
  onSelect: (ids: string[], options?: { additive?: boolean; individual?: boolean }) => void;
  onPreviewObjects: (objects: PresentationObject[]) => void;
  onCommitObjects: (objects: PresentationObject[], label: string) => void;
  onEditText: (id: string | null) => void;
  onChangeText: (id: string, content: string) => void;
  onRequestMedia: (object: PresentationObject, kind: 'image' | 'video') => void;
  onContextMenu: (event: React.MouseEvent, object: PresentationObject | null) => void;
  onDropMedia: (asset: MediaAsset, x: number, y: number) => void;
  onDropFiles: (files: File[], x: number, y: number) => void | Promise<void>;
}

type Interaction =
  | {
      kind: 'move';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startX: number;
      startY: number;
      ids: string[];
      initial: PresentationObject[];
      moved: boolean;
    }
  | {
      kind: 'resize';
      pointerId: number;
      handle: ResizeHandle;
      startClientX: number;
      startClientY: number;
      startX: number;
      startY: number;
      id: string;
      initialObject: PresentationObject;
      initialObjects: PresentationObject[];
      moved: boolean;
    }
  | {
      kind: 'rotate';
      pointerId: number;
      id: string;
      centerClientX: number;
      centerClientY: number;
      startAngle: number;
      initialRotation: number;
      initialObjects: PresentationObject[];
      moved: boolean;
    }
  | {
      kind: 'marquee';
      pointerId: number;
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
      baseIds: string[];
    };

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  slide,
  canvasWidth,
  canvasHeight,
  selectedIds,
  zoom,
  fitMode,
  showGrid,
  snapToGrid,
  snapToObjects,
  showRulers,
  showGuides,
  editingTextId,
  assets,
  mediaList,
  onFitZoomChange,
  onZoomChange,
  onSelect,
  onPreviewObjects,
  onCommitObjects,
  onEditText,
  onChangeText,
  onRequestMedia,
  onContextMenu,
  onDropMedia,
  onDropFiles
}) => {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const interactionRef = React.useRef<Interaction | null>(null);
  const previewObjectsRef = React.useRef<PresentationObject[] | null>(null);
  const lastObjectClickRef = React.useRef<{ id: string; at: number } | null>(null);
  const [guides, setGuides] = React.useState<SnapGuide[]>([]);
  const [marquee, setMarquee] = React.useState<{ x: number; y: number; width: number; height: number } | null>(
    null
  );
  const [dropHint, setDropHint] = React.useState(false);
  const [fitZoom, setFitZoom] = React.useState(0);

  const slideRef = React.useRef(slide);
  slideRef.current = slide;
  const selectedRef = React.useRef(selectedIds);
  selectedRef.current = selectedIds;
  const zoomRef = React.useRef(zoom);
  zoomRef.current = zoom;

  const selected = selectedObjects(slide.objects, selectedIds);
  const single = selected.length === 1 ? selected[0] : null;
  const editableSingle = single && !single.locked ? single : null;

  /* ── fit-to-window ───────────────────────────────────────────── */
  React.useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      // The workspace is hidden while the operator is back in the service;
      // keep the last fit instead of collapsing the zoom to its minimum.
      if (rect.width < 40 || rect.height < 40) return;
      const padding = 72 + (showRulers ? 22 : 0);
      const availableWidth = Math.max(80, rect.width - padding);
      const availableHeight = Math.max(80, rect.height - padding);
      const next = Math.max(
        0.05,
        Math.min(4, Math.min(availableWidth / canvasWidth, availableHeight / canvasHeight))
      );
      setFitZoom(previous => (Math.abs(previous - next) > 0.002 ? next : previous));
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [canvasWidth, canvasHeight, showRulers]);

  React.useEffect(() => {
    if (fitZoom > 0) onFitZoomChange(fitZoom);
  }, [fitZoom, onFitZoomChange]);

  const effectiveZoom = fitMode && fitZoom > 0 ? fitZoom : zoom;
  zoomRef.current = effectiveZoom;

  const logicalPoint = React.useCallback((event: { clientX: number; clientY: number }) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (event.clientX - rect.left) / zoomRef.current,
      y: (event.clientY - rect.top) / zoomRef.current
    };
  }, []);

  const hitObject = React.useCallback(
    (x: number, y: number, includeLocked = false) => hitTest(slideRef.current.objects, x, y, { includeLocked }),
    []
  );

  /**
   * Every transient hit of a drag goes through this helper. The latest frame is
   * kept in a ref so pointer-up commits exactly what the user sees, including
   * the snapped position, instead of recomputing from the raw pointer.
   */
  const preview = React.useCallback(
    (objects: PresentationObject[]) => {
      previewObjectsRef.current = objects;
      onPreviewObjects(objects);
    },
    [onPreviewObjects]
  );

  /* ── pointer move / up ───────────────────────────────────────── */
  React.useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== event.pointerId) return;

      if (interaction.kind === 'move') {
        const dx = (event.clientX - interaction.startClientX) / zoomRef.current;
        const dy = (event.clientY - interaction.startClientY) / zoomRef.current;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) interaction.moved = true;
        const snap = snapMove(interaction.ids, interaction.initial, dx, dy, {
          canvas: { width: canvasWidth, height: canvasHeight },
          others: interaction.initial.filter(object => !interaction.ids.includes(object.id)),
          snapToGrid,
          gridSize: GRID_SIZE,
          snapToObjects,
          threshold: SNAP_SCREEN_PX / zoomRef.current,
          equalSpacing: snapToObjects
        });
        setGuides(snap.guides);
        preview(translateObjects(interaction.initial, interaction.ids, snap.dx, snap.dy));
        return;
      }

      if (interaction.kind === 'resize') {
        const dx = (event.clientX - interaction.startClientX) / zoomRef.current;
        const dy = (event.clientY - interaction.startClientY) / zoomRef.current;
        if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) interaction.moved = true;
        const initial = interaction.initialObject;
        const angle = (-initial.rotation * Math.PI) / 180;
        const localDx = dx * Math.cos(angle) - dy * Math.sin(angle);
        const localDy = dx * Math.sin(angle) + dy * Math.cos(angle);
        const handle = interaction.handle;
        let width = initial.width;
        let height = initial.height;
        let x = initial.x;
        let y = initial.y;

        if (initial.rotation) {
          if (handle.includes('w')) width -= localDx;
          if (handle.includes('e')) width += localDx;
          if (handle.includes('n')) height -= localDy;
          if (handle.includes('s')) height += localDy;
        } else {
          if (handle.includes('w')) {
            x = initial.x + localDx;
            width = initial.width - localDx;
          }
          if (handle.includes('e')) width = initial.width + localDx;
          if (handle.includes('n')) {
            y = initial.y + localDy;
            height = initial.height - localDy;
          }
          if (handle.includes('s')) height = initial.height + localDy;
        }

        const keepAspect =
          (initial.type === 'image' || initial.type === 'video') && initial.lockAspect
            ? true
            : event.shiftKey;
        const corner = ['nw', 'ne', 'se', 'sw'].includes(handle);
        if (keepAspect && corner && initial.width > 0 && initial.height > 0) {
          const ratio = initial.width / initial.height;
          if (Math.abs(width - initial.width) >= Math.abs(height - initial.height)) {
            height = width / ratio;
          } else {
            width = height * ratio;
          }
          if (initial.rotation) {
            x = initial.x + initial.width / 2 - width / 2;
            y = initial.y + initial.height / 2 - height / 2;
          } else {
            if (handle.includes('w')) x = initial.x + initial.width - width;
            if (handle.includes('n')) y = initial.y + initial.height - height;
          }
        }

        width = Math.max(12, width);
        height = Math.max(12, height);
        if (initial.rotation) {
          x = initial.x + initial.width / 2 - width / 2;
          y = initial.y + initial.height / 2 - height / 2;
        } else if (handle.includes('w')) {
          x = initial.x + initial.width - width;
        }
        if (!initial.rotation && handle.includes('n')) y = initial.y + initial.height - height;

        if (snapToGrid) {
          if (!initial.rotation) {
            if (handle.includes('w') || handle.includes('e')) {
              const edge = handle.includes('w') ? x : x + width;
              const snapped = Math.round(edge / GRID_SIZE) * GRID_SIZE;
              if (handle.includes('w')) {
                width += x - snapped;
                x = snapped;
              } else {
                width = snapped - x;
              }
            }
            if (handle.includes('n') || handle.includes('s')) {
              const edge = handle.includes('n') ? y : y + height;
              const snapped = Math.round(edge / GRID_SIZE) * GRID_SIZE;
              if (handle.includes('n')) {
                height += y - snapped;
                y = snapped;
              } else {
                height = snapped - y;
              }
            }
          }
        }

        const nextObject: PresentationObject = {
          ...initial,
          x,
          y,
          width: Math.max(12, width),
          height: Math.max(12, height)
        };
        setGuides(snapToGrid ? [{ orientation: 'vertical', position: x, kind: 'grid' }] : []);
        preview(
          interaction.initialObjects.map(object =>
            object.id === interaction.id ? nextObject : object
          )
        );
        return;
      }

      if (interaction.kind === 'rotate') {
        const angle = (Math.atan2(event.clientY - interaction.centerClientY, event.clientX - interaction.centerClientX) * 180) / Math.PI;
        let next = interaction.initialRotation + (angle - interaction.startAngle);
        if (event.shiftKey) next = Math.round(next / 15) * 15;
        next = ((next % 360) + 360) % 360;
        interaction.moved = true;
        preview(
          interaction.initialObjects.map(object =>
            object.id === interaction.id ? { ...object, rotation: Math.round(next) } : object
          )
        );
        return;
      }

      if (interaction.kind === 'marquee') {
        const point = logicalPoint(event);
        interaction.currentX = point.x;
        interaction.currentY = point.y;
        const x = Math.min(interaction.startX, point.x);
        const y = Math.min(interaction.startY, point.y);
        const width = Math.abs(point.x - interaction.startX);
        const height = Math.abs(point.y - interaction.startY);
        setMarquee({ x, y, width, height });
        const hits = slideRef.current.objects
          .filter(object => object.visible)
          .filter(
            object =>
              object.x < x + width &&
              object.x + object.width > x &&
              object.y < y + height &&
              object.y + object.height > y
          )
          .map(object => object.id);
        onSelect(
          [...new Set([...interaction.baseIds, ...expandSelectionForGroups(slideRef.current.objects, hits)])],
          { individual: true }
        );
      }
    };

    const onUp = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== event.pointerId) return;
      interactionRef.current = null;
      const committed = previewObjectsRef.current;
      previewObjectsRef.current = null;
      setGuides([]);
      setMarquee(null);
      if (interaction.kind !== 'marquee' && interaction.moved && committed) {
        const label =
          interaction.kind === 'move'
            ? 'Move objects'
            : interaction.kind === 'resize'
            ? 'Resize object'
            : 'Rotate object';
        onCommitObjects(committed, label);
      }
      if (interaction.kind === 'marquee') {
        onSelect(
          selectionFromMarquee(interaction.startX, interaction.startY, interaction.currentX, interaction.currentY, slideRef.current.objects, interaction.baseIds),
          { individual: true }
        );
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [
    canvasWidth,
    canvasHeight,
    snapToGrid,
    snapToObjects,
    logicalPoint,
    onSelect,
    preview,
    onCommitObjects
  ]);

  /* ── zoom with Ctrl/⌘ + wheel ───────────────────────────────── */
  React.useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.08 : 0.92;
      const next = Math.max(0.05, Math.min(4, zoomRef.current * factor));
      onZoomChange(Number(next.toFixed(3)), false);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [onZoomChange]);

  /* ── object interaction ─────────────────────────────────────── */
  const startMove = (event: React.PointerEvent, object: PresentationObject) => {
    if (editingTextId) onEditText(null);
    const now = performance.now();
    const last = lastObjectClickRef.current;
    lastObjectClickRef.current = { id: object.id, at: now };
    if (last && last.id === object.id && now - last.at < 320 && !object.locked) {
      // Explicit double-click handling: pointerdown preventDefault suppresses the
      // browser's compatibility dblclick event, so detect the second press here.
      // The default action must be cancelled or the browser's focus change blurs
      // the inline editor the moment it mounts.
      event.preventDefault();
      event.stopPropagation();
      onSelect([object.id]);
      if (object.type === 'text') onEditText(object.id);
      else if (object.type === 'image' || object.type === 'video') onRequestMedia(object, object.type);
      return;
    }
    const additive = event.shiftKey;
    const current = selectedRef.current;
    const individually = event.altKey;
    let ids: string[];
    if (additive) {
      ids = current.includes(object.id)
        ? current.filter(id => id !== object.id)
        : [...current, object.id];
      onSelect(expandSelectionForGroups(slide.objects, ids, individually), { individual: individually });
      if (current.includes(object.id)) return;
    } else if (current.includes(object.id)) {
      ids = current;
    } else {
      ids = expandSelectionForGroups(slide.objects, [object.id], individually);
      onSelect(ids, { individual: individually });
    }
    if (object.locked) return;
    const initial = slideRef.current.objects;
    interactionRef.current = {
      kind: 'move',
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: logicalPoint(event).x,
      startY: logicalPoint(event).y,
      ids: ids.filter(id => {
        const target = initial.find(item => item.id === id);
        return target && !target.locked;
      }),
      initial,
      moved: false
    };
    event.preventDefault();
  };

  const onObjectPointerDown = (event: React.PointerEvent<HTMLDivElement>, object: PresentationObject) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    startMove(event, object);
  };

  const onObjectDoubleClick = (event: React.MouseEvent<HTMLDivElement>, object: PresentationObject) => {
    event.stopPropagation();
    if (object.locked) return;
    if (object.type === 'text') {
      onSelect([object.id]);
      onEditText(object.id);
    } else if (object.type === 'image' || object.type === 'video') {
      onRequestMedia(object, object.type);
    }
  };

  const onObjectContextMenu = (event: React.MouseEvent<HTMLDivElement>, object: PresentationObject) => {
    event.preventDefault();
    event.stopPropagation();
    if (!selectedRef.current.includes(object.id)) onSelect([object.id]);
    onContextMenu(event, object);
  };

  const onBackgroundPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    if (editingTextId) onEditText(null);
    const point = logicalPoint(event);
    const hit = hitObject(point.x, point.y, true);
    if (hit) {
      // A locked object is still selectable, but only from an explicit click.
      if (!event.shiftKey) onSelect([hit.id]);
      return;
    }
    const baseIds = event.shiftKey ? selectedRef.current : [];
    if (!event.shiftKey) onSelect([]);
    interactionRef.current = {
      kind: 'marquee',
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      currentX: point.x,
      currentY: point.y,
      baseIds
    };
    setMarquee({ x: point.x, y: point.y, width: 0, height: 0 });
  };

  const startResize = (event: React.PointerEvent, handle: ResizeHandle) => {
    if (!editableSingle) return;
    event.stopPropagation();
    event.preventDefault();
    interactionRef.current = {
      kind: 'resize',
      pointerId: event.pointerId,
      handle,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: 0,
      startY: 0,
      id: editableSingle.id,
      initialObject: editableSingle,
      initialObjects: slide.objects,
      moved: false
    };
  };

  const startRotate = (event: React.PointerEvent) => {
    if (!editableSingle) return;
    event.stopPropagation();
    event.preventDefault();
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const z = zoomRef.current;
    const centerClientX = rect.left + (editableSingle.x + editableSingle.width / 2) * z;
    const centerClientY = rect.top + (editableSingle.y + editableSingle.height / 2) * z;
    interactionRef.current = {
      kind: 'rotate',
      pointerId: event.pointerId,
      id: editableSingle.id,
      centerClientX,
      centerClientY,
      startAngle: (Math.atan2(event.clientY - centerClientY, event.clientX - centerClientX) * 180) / Math.PI,
      initialRotation: editableSingle.rotation,
      initialObjects: slide.objects,
      moved: false
    };
  };

  /* ── drop ───────────────────────────────────────────────────── */
  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDropHint(false);
    const point = logicalPoint(event);
    const raw = event.dataTransfer.getData('application/livepsalms-media');
    if (raw) {
      try {
        const asset = JSON.parse(raw) as MediaAsset;
        if (asset?.url) onDropMedia(asset, point.x, point.y);
        return;
      } catch {
        /* fall through to files */
      }
    }
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length > 0) void onDropFiles(files, point.x, point.y);
  };

  /* ── marquee ↔ selection helper ─────────────────────────────── */
  const editingObject =
    editingTextId && slide.objects.find(object => object.id === editingTextId)?.type === 'text'
      ? (slide.objects.find(object => object.id === editingTextId) as TextObject)
      : null;

  const frameWidth = canvasWidth * effectiveZoom;
  const frameHeight = canvasHeight * effectiveZoom;
  const gridStep = GRID_SIZE * effectiveZoom;

  return (
    <div
      ref={scrollRef}
      className="relative h-full w-full overflow-auto bg-[#08080a]"
      onDragOver={event => {
        event.preventDefault();
        if (!dropHint) setDropHint(true);
      }}
      onDragLeave={() => setDropHint(false)}
    >
      <div className="flex min-h-full min-w-full p-8">
        <div
          className="relative m-auto"
          style={{ paddingTop: showRulers ? 22 : 0, paddingLeft: showRulers ? 22 : 0 }}
        >
          {showRulers && (
            <>
              <Ruler
                orientation="horizontal"
                length={frameWidth}
                zoom={effectiveZoom}
                style={{ width: frameWidth, height: 22 }}
                className="absolute left-[22px] top-0"
              />
              <Ruler
                orientation="vertical"
                length={frameHeight}
                zoom={effectiveZoom}
                style={{ width: 22, height: frameHeight }}
                className="absolute left-0 top-[22px]"
              />
              <div className="absolute left-0 top-0 h-[22px] w-[22px] rounded-tl-sm border border-border bg-card" />
            </>
          )}

          <div
            ref={frameRef}
            className={cn(
              'relative bg-black shadow-[0_18px_60px_-12px_rgba(0,0,0,0.9)] ring-1 ring-white/10',
              dropHint && 'ring-2 ring-preview'
            )}
            style={{ width: frameWidth, height: frameHeight }}
            onPointerDown={onBackgroundPointerDown}
            onContextMenu={event => {
              event.preventDefault();
              onContextMenu(event, null);
            }}
            onDrop={handleDrop}
          >
            <div
              style={{
                width: canvasWidth,
                height: canvasHeight,
                transform: `scale(${effectiveZoom})`,
                transformOrigin: 'top left'
              }}
            >
              <PresentationSlideContent
                slide={{
                  width: canvasWidth,
                  height: canvasHeight,
                  background: slide.background,
                  objects: slide.objects
                }}
                assets={assets}
                mediaList={mediaList}
                interactive
                videoMode="editor"
                hiddenObjectIds={editingObject ? [editingObject.id] : []}
                onObjectPointerDown={onObjectPointerDown}
                onObjectDoubleClick={onObjectDoubleClick}
                onObjectContextMenu={onObjectContextMenu}
              />
            </div>

            {/* Grid */}
            {showGrid && gridStep >= 4 && (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.075) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.075) 1px, transparent 1px)',
                  backgroundSize: `${gridStep}px ${gridStep}px`
                }}
              />
            )}

            {/* Safe area and centre guides */}
            {showGuides && (
              <div className="pointer-events-none absolute inset-0">
                <div
                  className="absolute border border-dashed border-preview/45"
                  style={{
                    left: frameWidth * 0.05,
                    top: frameHeight * 0.05,
                    width: frameWidth * 0.9,
                    height: frameHeight * 0.9
                  }}
                />
                <div
                  className="absolute left-1/2 top-0 h-full w-px bg-preview/25"
                  style={{ transform: 'translateX(-0.5px)' }}
                />
                <div
                  className="absolute left-0 top-1/2 h-px w-full bg-preview/25"
                  style={{ transform: 'translateY(-0.5px)' }}
                />
              </div>
            )}

            {/* Alignment guides */}
            {guides.map((guide, index) =>
              guide.orientation === 'vertical' ? (
                <div
                  key={`v-${index}`}
                  className="pointer-events-none absolute top-0 h-full w-px bg-cyan-400/80"
                  style={{ left: guide.position * effectiveZoom }}
                >
                  <span className="absolute -top-0.5 left-1 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-cyan-400" />
                </div>
              ) : (
                <div
                  key={`h-${index}`}
                  className="pointer-events-none absolute left-0 w-full bg-cyan-400/80"
                  style={{ top: guide.position * effectiveZoom, height: 1 }}
                >
                  <span className="absolute -left-0.5 top-1 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-cyan-400" />
                </div>
              )
            )}

            {/* Selection outlines */}
            {selected.map(object => (
              <div
                key={`outline-${object.id}`}
                className={cn(
                  'pointer-events-none absolute border',
                  object.locked ? 'border-amber-400/80' : 'border-preview'
                )}
                style={{
                  left: object.x * effectiveZoom,
                  top: object.y * effectiveZoom,
                  width: object.width * effectiveZoom,
                  height: object.height * effectiveZoom,
                  transform: object.rotation ? `rotate(${object.rotation}deg)` : undefined,
                  transformOrigin: 'center center',
                  borderStyle: object.locked ? 'dashed' : 'solid',
                  borderWidth: 1
                }}
              >
                {object.locked && (
                  <span className="absolute -left-0.5 -top-5 flex items-center gap-1 rounded-sm bg-amber-500 px-1 py-0.5 text-[9px] font-semibold text-black">
                    <Lock className="h-2.5 w-2.5" /> Locked
                  </span>
                )}
              </div>
            ))}

            {/* Single-object handles */}
            {editableSingle && (
              <div
                className="pointer-events-none absolute"
                style={{
                  left: editableSingle.x * effectiveZoom,
                  top: editableSingle.y * effectiveZoom,
                  width: editableSingle.width * effectiveZoom,
                  height: editableSingle.height * effectiveZoom,
                  transform: editableSingle.rotation
                    ? `rotate(${editableSingle.rotation}deg)`
                    : undefined,
                  transformOrigin: 'center center'
                }}
              >
                <div
                  className="absolute left-1/2 h-5 w-px -translate-x-1/2 bg-preview"
                  style={{ top: -20 }}
                />
                <button
                  type="button"
                  aria-label="Rotate"
                  title="Rotate (hold Shift to snap to 15°)"
                  onPointerDown={startRotate}
                  className="pointer-events-auto absolute left-1/2 flex h-4 w-4 -translate-x-1/2 items-center justify-center rounded-full border border-preview bg-card text-preview shadow-sm hover:bg-preview hover:text-white"
                  style={{ top: -28 }}
                >
                  <RotateCw className="h-2.5 w-2.5" />
                </button>
                {HANDLES.map(handle => (
                  <button
                    key={handle.id}
                    type="button"
                    aria-label={`Resize ${handle.id}`}
                    title={`Resize ${RESIZE_LABELS[handle.id]}`}
                    onPointerDown={event => startResize(event, handle.id)}
                    className="pointer-events-auto absolute h-2.5 w-2.5 rounded-[1px] border border-preview bg-white shadow-sm"
                    style={{
                      left: `${handle.x * 100}%`,
                      top: `${handle.y * 100}%`,
                      transform: 'translate(-50%, -50%)',
                      cursor: handle.cursor
                    }}
                  />
                ))}
              </div>
            )}

            {/* Inline text editing */}
            {editingObject && (
              <div
                className="absolute left-0 top-0"
                style={{
                  width: canvasWidth,
                  height: canvasHeight,
                  transform: `scale(${effectiveZoom})`,
                  transformOrigin: 'top left'
                }}
              >
                <textarea
                  autoFocus
                  key={editingObject.id}
                  value={editingObject.content}
                  onChange={event => onChangeText(editingObject.id, event.target.value)}
                  onBlur={() => onEditText(null)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      onEditText(null);
                    }
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                      event.preventDefault();
                      onEditText(null);
                    }
                    // Let application shortcuts (save, undo, redo) through; plain
                    // typing and Escape stay inside the editor.
                    if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
                  }}
                  onPointerDown={event => event.stopPropagation()}
                  onFocus={event => {
                    // A brand-new text box starts with placeholder copy; typing
                    // should replace it rather than append to it.
                    if (event.currentTarget.value === 'Your text') event.currentTarget.select();
                  }}
                  spellCheck={false}
                  aria-label="Edit text"
                  style={{
                    position: 'absolute',
                    left: editingObject.x,
                    top: editingObject.y,
                    width: editingObject.width,
                    height: editingObject.height,
                    padding: editingObject.padding,
                    transform: editingObject.rotation
                      ? `rotate(${editingObject.rotation}deg)`
                      : undefined,
                    transformOrigin: 'center center',
                    fontFamily: `"${editingObject.fontFamily}", Inter, system-ui, sans-serif`,
                    fontSize: editingObject.fontSize,
                    fontWeight: editingObject.fontWeight,
                    fontStyle: editingObject.italic ? 'italic' : 'normal',
                    lineHeight: editingObject.lineHeight,
                    letterSpacing: `${editingObject.letterSpacing}px`,
                    textAlign: editingObject.align,
                    textTransform: editingObject.textTransform,
                    color: editingObject.color,
                    background: 'rgba(8,8,12,0.35)',
                    border: '1px dashed rgba(96,165,250,0.9)',
                    outline: 'none',
                    resize: 'none',
                    overflow: 'hidden',
                    boxSizing: 'border-box',
                    caretColor: '#93c5fd',
                    whiteSpace: 'pre-wrap'
                  }}
                />
              </div>
            )}

            {/* Marquee */}
            {marquee && (
              <div
                className="pointer-events-none absolute border border-preview bg-preview/15"
                style={{
                  left: marquee.x * effectiveZoom,
                  top: marquee.y * effectiveZoom,
                  width: marquee.width * effectiveZoom,
                  height: marquee.height * effectiveZoom
                }}
              />
            )}

            {slide.objects.length === 0 && !editingObject && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/45">
                <MousePointer2 className="h-6 w-6" />
                <p className="text-sm font-medium">This slide is empty</p>
                <p className="text-2xs">Add text, an image, a shape or a video from the toolbar.</p>
              </div>
            )}
          </div>

          {/* Floating canvas hints */}
          <div className="pointer-events-none absolute -bottom-7 right-0 flex items-center gap-3 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Crosshair className="h-3 w-3" /> {canvasWidth} × {canvasHeight}
            </span>
            <span className={cn('inline-flex items-center gap-1', snapToObjects && 'text-cyan-400')}>
              <Magnet className="h-3 w-3" /> {snapToObjects ? 'Snap on' : 'Snap off'}
            </span>
            <span className={cn('inline-flex items-center gap-1', showGrid && 'text-foreground')}>
              <Move className="h-3 w-3" /> Grid {GRID_SIZE}
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowUpRight className="h-3 w-3" /> {Math.round(effectiveZoom * 100)}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

function selectionFromMarquee(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  objects: PresentationObject[],
  baseIds: string[]
): string[] {
  const x = Math.min(startX, endX);
  const y = Math.min(startY, endY);
  const width = Math.abs(endX - startX);
  const height = Math.abs(endY - startY);
  if (width < 2 && height < 2) return baseIds;
  const hits = objects
    .filter(object => object.visible)
    .filter(
      object =>
        object.x < x + width &&
        object.x + object.width > x &&
        object.y < y + height &&
        object.y + object.height > y
    )
    .map(object => object.id);
  return [...new Set([...baseIds, ...expandSelectionForGroups(objects, hits)])];
}

const Ruler: React.FC<{
  orientation: 'horizontal' | 'vertical';
  length: number;
  zoom: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ orientation, length, zoom, className, style }) => {
  const step = zoom >= 0.9 ? 100 : zoom >= 0.45 ? 200 : zoom >= 0.22 ? 400 : 800;
  const ticks: { position: number; label: string; major: boolean }[] = [];
  for (let value = 0; value <= length / zoom + step; value += step / 2) {
    const position = value * zoom;
    if (position > length + 1) break;
    ticks.push({ position, label: String(Math.round(value)), major: value % step === 0 });
  }
  return (
    <div
      className={cn(
        'absolute overflow-hidden border border-border bg-card text-[8px] text-muted-foreground',
        orientation === 'horizontal' ? 'rounded-tr-sm' : 'rounded-bl-sm',
        className
      )}
      style={style}
      aria-hidden
    >
      {ticks.map(tick => (
        <div
          key={tick.position}
          className="absolute"
          style={
            orientation === 'horizontal'
              ? {
                  left: tick.position,
                  top: tick.major ? 8 : 14,
                  height: tick.major ? 13 : 7,
                  width: 1,
                  background: tick.major ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.16)'
                }
              : {
                  top: tick.position,
                  left: tick.major ? 8 : 14,
                  width: tick.major ? 13 : 7,
                  height: 1,
                  background: tick.major ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.16)'
                }
      }
        />
      ))}
      {ticks
        .filter(tick => tick.major)
        .map(tick => (
          <span
            key={`label-${tick.position}`}
            className="absolute tabular leading-none"
            style={
              orientation === 'horizontal'
                ? { left: tick.position + 2, top: 1 }
                : {
                    top: tick.position + 2,
                    left: 1,
                    writingMode: 'vertical-rl',
                    transform: 'rotate(180deg)'
                  }
            }
          >
            {tick.label}
          </span>
        ))}
    </div>
  );
};

export default EditorCanvas;
