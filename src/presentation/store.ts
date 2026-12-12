import { useEffect, useState } from 'react';
import {
  clonePresentation,
  createPresentation,
  getPresentationTheme,
  normalisePresentation
} from './defaults';
import { PresentationDocument } from './types';

const STORAGE_KEY = 'live_psalms_presentation_library_v1';
const MAX_RECENT = 12;

export interface PresentationLibraryState {
  presentations: PresentationDocument[];
  activePresentationId: string | null;
  /** Most recently opened first. */
  recentIds: string[];
}

type Listener = (state: PresentationLibraryState) => void;

function emptyLibrary(): PresentationLibraryState {
  return { presentations: [], activePresentationId: null, recentIds: [] };
}

function readStorage(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function loadLibrary(): PresentationLibraryState {
  try {
    const raw = readStorage();
    if (!raw) return emptyLibrary();
    const parsed = JSON.parse(raw) as Partial<PresentationLibraryState>;
    const presentations = (Array.isArray(parsed.presentations) ? parsed.presentations : [])
      .map(entry => normalisePresentation(entry))
      .filter((document, index, list) => list.findIndex(item => item.id === document.id) === index);
    const ids = new Set(presentations.map(document => document.id));
    const active =
      typeof parsed.activePresentationId === 'string' && ids.has(parsed.activePresentationId)
        ? parsed.activePresentationId
        : presentations[0]?.id || null;
    const recentIds = (Array.isArray(parsed.recentIds) ? parsed.recentIds : [])
      .filter((id): id is string => typeof id === 'string' && ids.has(id))
      .slice(0, MAX_RECENT);
    if (active && !recentIds.includes(active)) recentIds.unshift(active);
    return { presentations, activePresentationId: active, recentIds };
  } catch {
    return emptyLibrary();
  }
}

/**
 * Presentation library.
 *
 * Documents are stored in localStorage next to the service data. Large binary
 * media is never embedded: image and video objects store a MediaVault asset id,
 * and the renderer resolves that id to a fresh object URL on every launch. This
 * keeps the library small and preserves local media across restarts.
 */
class PresentationLibraryStore {
  private state: PresentationLibraryState = loadLibrary();
  private listeners = new Set<Listener>();
  private lastError: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', event => {
        if (event.key === STORAGE_KEY) {
          this.state = loadLibrary();
          this.notify();
        }
      });
    }
  }

  get(): PresentationLibraryState {
    return this.state;
  }

  get error(): string | null {
    return this.lastError;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach(listener => listener(this.state));
  }

  private persist(): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError =
        error instanceof Error ? error.message : 'Presentation library could not be saved locally.';
      return false;
    }
  }

  private commit(next: PresentationLibraryState): boolean {
    this.state = next;
    const saved = this.persist();
    this.notify();
    return saved;
  }

  private touch(recentIds: string[], id: string): string[] {
    return [id, ...recentIds.filter(value => value !== id)].slice(0, MAX_RECENT);
  }

  create(title?: string, themeId?: string): PresentationDocument {
    const theme = getPresentationTheme(themeId);
    const document = createPresentation(this.uniqueTitle(title || 'Untitled presentation'), theme);
    this.commit({
      presentations: [...this.state.presentations, document],
      activePresentationId: document.id,
      recentIds: this.touch(this.state.recentIds, document.id)
    });
    return document;
  }

  /** Persist a full document snapshot (used by the editor's debounced autosave). */
  saveDocument(document: PresentationDocument): boolean {
    const exists = this.state.presentations.some(item => item.id === document.id);
    if (!exists) {
      return this.commit({
        presentations: [...this.state.presentations, document],
        activePresentationId: document.id,
        recentIds: this.touch(this.state.recentIds, document.id)
      });
    }
    return this.commit({
      ...this.state,
      presentations: this.state.presentations.map(item => (item.id === document.id ? document : item)),
      activePresentationId: document.id,
      recentIds: this.touch(this.state.recentIds, document.id)
    });
  }

  duplicate(id: string, title?: string): PresentationDocument | null {
    const source = this.state.presentations.find(document => document.id === id);
    if (!source) return null;
    const copy = clonePresentation(source, this.uniqueTitle(title || `${source.title} copy`));
    this.commit({
      presentations: [...this.state.presentations, copy],
      activePresentationId: copy.id,
      recentIds: this.touch(this.state.recentIds, copy.id)
    });
    return copy;
  }

  rename(id: string, title: string): boolean {
    const trimmed = title.trim();
    if (!trimmed) return false;
    const document = this.state.presentations.find(item => item.id === id);
    if (!document) return false;
    return this.commit({
      ...this.state,
      presentations: this.state.presentations.map(item =>
        item.id === id ? { ...item, title: trimmed, updatedAt: Date.now() } : item
      )
    });
  }

  delete(id: string): PresentationDocument | null {
    if (!this.state.presentations.some(document => document.id === id)) return null;
    const remaining = this.state.presentations.filter(document => document.id !== id);
    const active =
      this.state.activePresentationId === id
        ? remaining[0]?.id || null
        : this.state.activePresentationId;
    this.commit({
      presentations: remaining,
      activePresentationId: active,
      recentIds: this.state.recentIds.filter(value => value !== id)
    });
    return remaining[0] || null;
  }

  setActive(id: string | null): void {
    if (id && !this.state.presentations.some(document => document.id === id)) return;
    this.commit({
      ...this.state,
      activePresentationId: id,
      recentIds: id ? this.touch(this.state.recentIds, id) : this.state.recentIds
    });
  }

  /** Import a native presentation file or a shared single document. */
  importDocument(input: unknown, fallbackTitle?: string): PresentationDocument | null {
    if (!input || typeof input !== 'object') return null;
    const candidate = input as { slides?: unknown; canvas?: unknown };
    if (!Array.isArray(candidate.slides) || candidate.slides.length === 0) return null;
    const normalised = normalisePresentation(input);
    const title = this.uniqueTitle(fallbackTitle || normalised.title || 'Imported presentation');
    const document: PresentationDocument = {
      ...normalised,
      id: `${normalised.id}-imported-${Math.random().toString(36).slice(2, 6)}`,
      title,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    this.commit({
      presentations: [...this.state.presentations, document],
      activePresentationId: document.id,
      recentIds: this.touch(this.state.recentIds, document.id)
    });
    return document;
  }

  private uniqueTitle(base: string): string {
    const cleaned = base.trim() || 'Untitled presentation';
    const titles = new Set(this.state.presentations.map(document => document.title.toLowerCase()));
    if (!titles.has(cleaned.toLowerCase())) return cleaned;
    let index = 2;
    while (titles.has(`${cleaned} ${index}`.toLowerCase())) index += 1;
    return `${cleaned} ${index}`;
  }
}

export const presentationLibrary = new PresentationLibraryStore();

export function usePresentationLibrary(): PresentationLibraryState {
  const [state, setState] = useState<PresentationLibraryState>(() => presentationLibrary.get());
  useEffect(() => presentationLibrary.subscribe(setState), []);
  return state;
}
