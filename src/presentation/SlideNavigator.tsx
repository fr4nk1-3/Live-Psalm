import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronsLeft,
  Copy,
  GripVertical,
  LayoutTemplate,
  Plus,
  Trash2
} from 'lucide-react';
import { cn } from '../lib/utils';
import type { MediaAsset } from '../types/presentation';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { PresentationSlideView } from './PresentationSlideView';
import { PresentationDocument, PresentationSlide } from './types';

interface SlideNavigatorProps {
  document: PresentationDocument;
  activeSlideId: string;
  selectedSlideIds: string[];
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  collapsed: boolean;
  slideClipboardCount: number;
  onToggleCollapsed: () => void;
  onSelectSlide: (id: string, options?: { additive?: boolean; range?: boolean }) => void;
  onSelectAllSlides: () => void;
  onAddSlide: () => void;
  onDuplicateSlides: (ids: string[]) => void;
  onDeleteSlides: (ids: string[]) => void;
  onRenameSlide: (id: string, name: string) => void;
  onReorderSlides: (ids: string[], targetId: string, position: 'before' | 'after') => void;
  onCopySlides: (ids: string[]) => void;
  onPasteSlides: () => void;
  onOpenContextMenu: (event: React.MouseEvent, slideId: string) => void;
  onApplyLayoutRequest: () => void;
}

interface SlideThumbnailProps {
  slide: PresentationSlide;
  canvasWidth: number;
  canvasHeight: number;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  width: number;
  height: number;
}

/**
 * Thumbnails are memoised by slide identity: dragging an object only replaces
 * the active slide's object, so every other thumbnail subtree is skipped during
 * pointer movement.
 */
const SlideThumbnail: React.FC<SlideThumbnailProps> = React.memo(
  ({ slide, canvasWidth, canvasHeight, assets, mediaList, width, height }) => (
    <div className="relative overflow-hidden rounded border border-border bg-black" style={{ width, height }}>
      <PresentationSlideView
        slide={{
          width: canvasWidth,
          height: canvasHeight,
          background: slide.background,
          objects: slide.objects
        }}
        assets={assets}
        mediaList={mediaList}
        videoMode="poster"
      />
    </div>
  )
);
SlideThumbnail.displayName = 'SlideThumbnail';

export const SlideNavigator: React.FC<SlideNavigatorProps> = ({
  document,
  activeSlideId,
  selectedSlideIds,
  assets,
  mediaList,
  collapsed,
  slideClipboardCount,
  onToggleCollapsed,
  onSelectSlide,
  onSelectAllSlides,
  onAddSlide,
  onDuplicateSlides,
  onDeleteSlides,
  onRenameSlide,
  onReorderSlides,
  onCopySlides,
  onPasteSlides,
  onOpenContextMenu,
  onApplyLayoutRequest
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [dragOver, setDragOver] = useState<{ id: string; position: 'before' | 'after' } | null>(null);
  const dragIdsRef = useRef<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  if (collapsed) {
    return (
      <div className="flex w-12 shrink-0 flex-col items-center gap-2 border-r border-border bg-card py-2">
        <Button
          size="icon-sm"
          variant="ghost"
          title="Show slides"
          aria-label="Show slide navigator"
          onClick={onToggleCollapsed}
        >
          <ChevronLeft className="h-4 w-4 rotate-180" />
        </Button>
        <div className="my-1 h-px w-6 bg-border" />
        <span className="tabular text-[10px] text-muted-foreground">{document.slides.length}</span>
        <Button size="icon-sm" variant="ghost" title="Add slide" aria-label="Add slide" onClick={onAddSlide}>
          <Plus className="h-4 w-4" />
        </Button>
        <Button size="icon-sm" variant="ghost" title="Apply layout" aria-label="Apply layout" onClick={onApplyLayoutRequest}>
          <LayoutTemplate className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  const beginRename = (slideId: string, currentName: string) => {
    setRenamingId(slideId);
    setDraftName(currentName);
  };

  const commitRename = () => {
    if (renamingId) onRenameSlide(renamingId, draftName);
    setRenamingId(null);
  };

  const numbered = document.slides.map((slide, index) => ({ slide, number: index + 1 }));

  return (
    <aside className="flex w-[216px] shrink-0 flex-col border-r border-border bg-card">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-2.5">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className="text-xs font-medium text-foreground">Slides</span>
          <span className="tabular text-2xs text-muted-foreground">{document.slides.length}</span>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            title="Add slide"
            aria-label="Add slide"
            onClick={onAddSlide}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            title="Collapse navigator"
            aria-label="Collapse slide navigator"
            onClick={onToggleCollapsed}
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div
        ref={listRef}
        className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2 outline-none"
        tabIndex={0}
        role="listbox"
        aria-label="Slides"
        aria-multiselectable
        onKeyDown={event => {
          if (event.target !== event.currentTarget && !(event.target as HTMLElement).closest('[data-slide-row]')) {
            return;
          }
          const index = document.slides.findIndex(slide => slide.id === activeSlideId);
          const modifier = event.ctrlKey || event.metaKey;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            event.stopPropagation();
            const next = document.slides[Math.min(document.slides.length - 1, index + 1)];
            if (next) onSelectSlide(next.id, { additive: event.shiftKey });
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            const previous = document.slides[Math.max(0, index - 1)];
            if (previous) onSelectSlide(previous.id, { additive: event.shiftKey });
          } else if (modifier && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            onSelectAllSlides();
          } else if (modifier && event.key.toLowerCase() === 'c') {
            event.preventDefault();
            event.stopPropagation();
            onCopySlides(selectedSlideIds.length ? selectedSlideIds : [activeSlideId]);
          } else if (modifier && event.key.toLowerCase() === 'v') {
            event.preventDefault();
            event.stopPropagation();
            onPasteSlides();
          } else if ((event.key === 'Delete' || event.key === 'Backspace') && document.slides.length > 1) {
            event.preventDefault();
            event.stopPropagation();
            onDeleteSlides(selectedSlideIds.length ? selectedSlideIds : [activeSlideId]);
          }
        }}
      >
        {numbered.map(({ slide, number }) => {
          const isActive = slide.id === activeSlideId;
          const isSelected = selectedSlideIds.includes(slide.id);
          const thumbWidth = 180;
          const thumbHeight = Math.round((document.canvas.height / document.canvas.width) * thumbWidth);
          const isDropTarget = dragOver?.id === slide.id;
          return (
            <div
              key={slide.id}
              data-slide-row
              className={cn(
                'group relative rounded-md border p-1 transition-colors',
                isActive
                  ? 'border-preview bg-preview/10'
                  : isSelected
                  ? 'border-preview/40 bg-accent/50'
                  : 'border-transparent hover:border-border hover:bg-accent/40',
                isDropTarget && dragOver?.position === 'before' && 'before:absolute before:-top-1 before:left-0 before:right-0 before:h-0.5 before:bg-preview',
                isDropTarget && dragOver?.position === 'after' && 'after:absolute after:-bottom-1 after:left-0 after:right-0 after:h-0.5 after:bg-preview'
              )}
              onClick={event =>
                onSelectSlide(slide.id, {
                  additive: event.ctrlKey || event.metaKey,
                  range: event.shiftKey
                })
              }
              onContextMenu={event => onOpenContextMenu(event, slide.id)}
              onDoubleClick={() => beginRename(slide.id, slide.name)}
              draggable={renamingId !== slide.id}
              onDragStart={event => {
                const ids = selectedSlideIds.includes(slide.id)
                  ? selectedSlideIds
                  : [slide.id];
                dragIdsRef.current = ids;
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData(
                  'application/livepsalms-slide-ids',
                  JSON.stringify(ids)
                );
                if (!selectedSlideIds.includes(slide.id)) onSelectSlide(slide.id);
              }}
              onDragOver={event => {
                if (!event.dataTransfer.types.includes('application/livepsalms-slide-ids')) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const rect = event.currentTarget.getBoundingClientRect();
                const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                setDragOver({ id: slide.id, position });
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={event => {
                event.preventDefault();
                let ids = dragIdsRef.current;
                try {
                  const raw = event.dataTransfer.getData('application/livepsalms-slide-ids');
                  if (raw) ids = JSON.parse(raw) as string[];
                } catch {
                  /* use the remembered ids */
                }
                const rect = event.currentTarget.getBoundingClientRect();
                const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                setDragOver(null);
                if (ids.length > 0) onReorderSlides(ids, slide.id, position);
              }}
              role="option"
              aria-selected={isSelected}
              aria-label={`${number}. ${slide.name}`}
            >
              <div className="flex items-start gap-1.5">
                <span className="mt-0.5 w-3 shrink-0 pt-0.5 text-center">
                  <GripVertical className="mx-auto h-3 w-3 text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100" />
                </span>
                <div
                  className="relative overflow-hidden rounded border border-border bg-black"
                  style={{ width: thumbWidth, height: thumbHeight }}
                >
                  <SlideThumbnail
                    slide={slide}
                    canvasWidth={document.canvas.width}
                    canvasHeight={document.canvas.height}
                    assets={assets}
                    mediaList={mediaList}
                    width={thumbWidth}
                    height={thumbHeight}
                  />
                  <span
                    className={cn(
                      'absolute bottom-1 left-1 rounded-sm px-1 py-0.5 text-[9px] font-medium tabular',
                      isActive ? 'bg-preview text-white' : 'bg-black/70 text-white/80'
                    )}
                  >
                    {number}
                  </span>
                  {slide.notes.trim() ? (
                    <span
                      className="absolute bottom-1 right-1 rounded-sm bg-black/60 px-1 text-[9px] text-white/70"
                      title="This slide has speaker notes"
                    >
                      notes
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-1 flex items-center gap-1 pl-[18px]">
                {renamingId === slide.id ? (
                  <Input
                    autoFocus
                    value={draftName}
                    onChange={event => setDraftName(event.target.value)}
                    onBlur={commitRename}
                    onClick={event => event.stopPropagation()}
                    onKeyDown={event => {
                      event.stopPropagation();
                      if (event.key === 'Enter') commitRename();
                      if (event.key === 'Escape') setRenamingId(null);
                    }}
                    className="h-6 text-2xs"
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground group-hover:text-foreground">
                    {slide.name}
                  </span>
                )}
                <button
                  type="button"
                  title="Duplicate slide"
                  aria-label="Duplicate slide"
                  onClick={event => {
                    event.stopPropagation();
                    onDuplicateSlides([slide.id]);
                  }}
                  className="rounded-sm p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="Delete slide"
                  aria-label="Delete slide"
                  disabled={document.slides.length <= 1}
                  onClick={event => {
                    event.stopPropagation();
                    onDeleteSlides([slide.id]);
                  }}
                  className="rounded-sm p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 disabled:pointer-events-none disabled:opacity-30"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="shrink-0 space-y-1.5 border-t border-border p-2">
        <Button size="xs" variant="secondary" className="w-full justify-start gap-1.5" onClick={onAddSlide}>
          <Plus className="h-3.5 w-3.5" /> Add slide
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="w-full justify-start gap-1.5"
          onClick={onApplyLayoutRequest}
        >
          <LayoutTemplate className="h-3.5 w-3.5" /> Apply layout
        </Button>
        {slideClipboardCount > 0 && (
          <Button size="xs" variant="ghost" className="w-full justify-start gap-1.5" onClick={onPasteSlides}>
            <Copy className="h-3.5 w-3.5" /> Paste {slideClipboardCount}
            {slideClipboardCount === 1 ? ' slide' : ' slides'}
          </Button>
        )}
      </div>
    </aside>
  );
};

export default SlideNavigator;
