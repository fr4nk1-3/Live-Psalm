import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  LayoutTemplate,
  MonitorPlay,
  Pencil,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { cn } from '../lib/utils';
import type { MediaAsset } from '../types/presentation';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../components/ui/dialog';
import { Switch } from '../components/ui/switch';
import { Label } from '../components/ui/label';
import { PresentationSlideView } from './PresentationSlideView';
import { PRESENTATION_LAYOUTS, getLayout } from './layouts';
import type { PresentationLibraryState } from './store';
import {
  PresentationDocument,
  PresentationLayoutId,
  PresentationSlide
} from './types';

/* ────────────────────────────── confirm ────────────────────────────── */

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ open, title, description, confirmLabel = 'Confirm', danger, onConfirm, onClose }) => (
  <Dialog open={open} onOpenChange={next => !next && onClose()}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant={danger ? 'destructive' : 'default'}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

/* ────────────────────────────── prompt ────────────────────────────── */

export const TextPromptDialog: React.FC<{
  open: boolean;
  title: string;
  description?: string;
  label: string;
  initialValue: string;
  confirmLabel: string;
  onSubmit: (value: string) => void;
  onClose: () => void;
}> = ({ open, title, description, label, initialValue, confirmLabel, onSubmit, onClose }) => {
  const [value, setValue] = React.useState(initialValue);
  React.useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);
  const submit = () => {
    if (!value.trim()) return;
    onSubmit(value.trim());
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="px-5 py-4">
          <Label className="mb-1.5 block">{label}</Label>
          <Input
            autoFocus
            value={value}
            onChange={event => setValue(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') submit();
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!value.trim()}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/* ────────────────────────────── layouts ────────────────────────────── */

export const LayoutPickerDialog: React.FC<{
  open: boolean;
  document: PresentationDocument;
  slide: PresentationSlide;
  onApply: (layoutId: PresentationLayoutId, replace: boolean) => void;
  onClose: () => void;
}> = ({ open, document, slide, onApply, onClose }) => {
  const [selected, setSelected] = React.useState<PresentationLayoutId>('title-content');
  const [replace, setReplace] = React.useState(false);

  const previews = React.useMemo(
    () =>
      PRESENTATION_LAYOUTS.map(layout => ({
        layout,
        surface: {
          width: document.canvas.width,
          height: document.canvas.height,
          background: slide.background,
          objects: layout.build(document.canvas, document.theme)
        }
      })),
    [document.canvas, document.theme, slide.background]
  );

  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Apply a layout</DialogTitle>
          <DialogDescription>
            Layouts add ready-made objects that stay fully editable. Keep the slide&apos;s current
            content or replace it.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {previews.map(({ layout, surface }) => (
              <button
                key={layout.id}
                type="button"
                onClick={() => setSelected(layout.id)}
                className={cn(
                  'overflow-hidden rounded-md border text-left transition-colors',
                  selected === layout.id
                    ? 'border-preview ring-1 ring-preview/50'
                    : 'border-border hover:border-ring/60'
                )}
              >
                <div className="relative aspect-video bg-black">
                  <PresentationSlideView slide={surface} videoMode="poster" />
                </div>
                <div className="space-y-0.5 bg-card px-2 py-1.5">
                  <p className="text-2xs font-medium text-foreground">{layout.name}</p>
                  <p className="line-clamp-2 text-[10px] leading-snug text-muted-foreground">
                    {layout.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-2.5">
          <label className={cn('flex items-center gap-2 text-xs', slide.objects.length === 0 && 'opacity-50')}>
            <Switch checked={replace} onCheckedChange={setReplace} disabled={slide.objects.length === 0} />
            Replace existing objects
          </label>
          <span className="text-2xs text-muted-foreground">
            {getLayout(selected).name}
          </span>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onApply(selected, replace);
              onClose();
            }}
          >
            <LayoutTemplate className="h-3.5 w-3.5" /> Apply layout
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/* ────────────────────────────── media ────────────────────────────── */

export const MediaPickerDialog: React.FC<{
  open: boolean;
  kind: 'image' | 'video';
  mediaList: MediaAsset[];
  assets: Record<string, string>;
  title?: string;
  onSelect: (asset: MediaAsset) => void;
  onSelectUrl: (url: string) => void;
  onUpload: (file: File) => Promise<MediaAsset | null>;
  onClose: () => void;
}> = ({ open, kind, mediaList, assets, title, onSelect, onSelectUrl, onUpload, onClose }) => {
  const [search, setSearch] = React.useState('');
  const [url, setUrl] = React.useState('');
  const [uploading, setUploading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setSearch('');
      setUrl('');
      setUploading(false);
    }
  }, [open]);

  const items = mediaList.filter(asset => {
    const matchesKind =
      kind === 'video' ? asset.type === 'video' : asset.type === 'image' || asset.type === 'logo';
    return matchesKind && (!search.trim() || asset.name.toLowerCase().includes(search.toLowerCase()));
  });

  const previewUrl = (asset: MediaAsset) => assets[asset.id] || asset.url;

  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title || `Choose ${kind === 'video' ? 'a video' : 'an image'}`}</DialogTitle>
          <DialogDescription>
            Pick from the media library, upload a new file, or use a direct URL.
          </DialogDescription>
        </DialogHeader>
        <div className="flex shrink-0 items-center gap-2 px-5 pt-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search media"
              className="h-8 pl-7 text-xs"
            />
          </div>
          <Button size="xs" onClick={() => inputRef.current?.click()} disabled={uploading}>
            <Upload className="h-3.5 w-3.5" /> {uploading ? 'Uploading…' : 'Upload'}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={kind === 'video' ? 'video/*' : 'image/*'}
            className="hidden"
            onChange={async event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setUploading(true);
              try {
                const asset = await onUpload(file);
                if (asset) onSelect(asset);
              } finally {
                setUploading(false);
              }
            }}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border py-10 text-center">
              <ImageIcon className="h-5 w-5 text-muted-foreground" />
              <p className="text-xs text-foreground">No {kind === 'video' ? 'videos' : 'images'} found</p>
              <p className="text-2xs text-muted-foreground">Upload a file or paste a URL below.</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {items.map(asset => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    onSelect(asset);
                    onClose();
                  }}
                  className="group overflow-hidden rounded-md border border-border bg-black text-left transition-colors hover:border-preview"
                  title={asset.name}
                >
                  <div className="relative flex aspect-video items-center justify-center overflow-hidden">
                    {asset.type === 'video' ? (
                      <video
                        src={previewUrl(asset)}
                        muted
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <img src={previewUrl(asset)} alt="" className="h-full w-full object-cover" />
                    )}
                    {asset.type === 'video' && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                        <ChevronRight className="h-5 w-5" />
                      </span>
                    )}
                  </div>
                  <p className="truncate px-1.5 py-1 text-[10px] text-muted-foreground group-hover:text-foreground">
                    {asset.name}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-border px-5 py-3">
          <Label className="mb-1.5 block">Direct URL</Label>
          <div className="flex items-center gap-2">
            <Input
              value={url}
              onChange={event => setUrl(event.target.value)}
              placeholder={kind === 'video' ? 'https://…/clip.mp4' : 'https://…/image.jpg'}
              className="h-8 text-xs"
            />
            <Button
              size="sm"
              disabled={!url.trim()}
              onClick={() => {
                onSelectUrl(url.trim());
                onClose();
              }}
            >
              Use URL
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/* ────────────────────────────── presentation library ────────────────────────────── */

export const PresentationLibraryDialog: React.FC<{
  open: boolean;
  library: PresentationLibraryState;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  onOpenPresentation: (id: string) => void;
  onNewPresentation: () => void;
  onImportPresentation: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onClose: () => void;
}> = ({
  open,
  library,
  assets,
  mediaList,
  onOpenPresentation,
  onNewPresentation,
  onImportPresentation,
  onDuplicate,
  onDelete,
  onRename,
  onClose
}) => {
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const recent = new Set(library.recentIds.slice(0, 3));

  React.useEffect(() => {
    if (open) {
      setRenamingId(null);
      setConfirmDeleteId(null);
    }
  }, [open]);

  const commitRename = () => {
    if (renamingId) onRename(renamingId, draft);
    setRenamingId(null);
  };

  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Presentations</DialogTitle>
          <DialogDescription>
            Open, create or manage presentation documents. Everything is stored locally on this
            computer.
          </DialogDescription>
        </DialogHeader>
        <div className="flex shrink-0 items-center gap-2 px-5 pt-3">
          <Button size="xs" onClick={onNewPresentation}>
            <FilePlus2 className="h-3.5 w-3.5" /> New presentation
          </Button>
          <Button size="xs" variant="secondary" onClick={onImportPresentation}>
            <FolderOpen className="h-3.5 w-3.5" /> Import…
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {library.presentations.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border py-12 text-center">
              <LayoutTemplate className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">No presentations yet</p>
              <p className="text-2xs text-muted-foreground">Create one to start designing slides.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {[...library.presentations]
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .map(presentation => {
                  const first = presentation.slides[0];
                  const isActive = library.activePresentationId === presentation.id;
                  const confirming = confirmDeleteId === presentation.id;
                  return (
                    <div
                      key={presentation.id}
                      className={cn(
                        'flex items-center gap-3 rounded-md border p-2 transition-colors',
                        isActive ? 'border-preview/50 bg-preview/5' : 'border-border hover:border-ring/50'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPresentation(presentation.id);
                          onClose();
                        }}
                        className="relative w-32 shrink-0 overflow-hidden rounded border border-border bg-black"
                        style={{ aspectRatio: `${presentation.canvas.width} / ${presentation.canvas.height}` }}
                      >
                        {first ? (
                          <PresentationSlideView
                            slide={{
                              width: presentation.canvas.width,
                              height: presentation.canvas.height,
                              background: first.background,
                              objects: first.objects
                            }}
                            assets={assets}
                            mediaList={mediaList}
                            videoMode="poster"
                          />
                        ) : null}
                      </button>
                      <div className="min-w-0 flex-1">
                        {renamingId === presentation.id ? (
                          <Input
                            autoFocus
                            value={draft}
                            onChange={event => setDraft(event.target.value)}
                            onBlur={commitRename}
                            onKeyDown={event => {
                              if (event.key === 'Enter') commitRename();
                              if (event.key === 'Escape') setRenamingId(null);
                            }}
                            className="h-7 text-xs"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenPresentation(presentation.id);
                              onClose();
                            }}
                            className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:underline"
                          >
                            {presentation.title}
                          </button>
                        )}
                        <p className="mt-0.5 text-2xs text-muted-foreground">
                          {recent.has(presentation.id) ? (
                            <span className="mr-1 rounded-sm bg-preview/15 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-preview">
                              Recent
                            </span>
                          ) : null}
                          {presentation.slides.length}{' '}
                          {presentation.slides.length === 1 ? 'slide' : 'slides'} ·{' '}
                          {new Intl.DateTimeFormat(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short'
                          }).format(new Date(presentation.updatedAt))}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1">
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              onOpenPresentation(presentation.id);
                              onClose();
                            }}
                          >
                            Open
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            title="Rename"
                            aria-label="Rename presentation"
                            onClick={() => {
                              setRenamingId(presentation.id);
                              setDraft(presentation.title);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            title="Duplicate"
                            aria-label="Duplicate presentation"
                            onClick={() => onDuplicate(presentation.id)}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                          {confirming ? (
                            <span className="flex items-center gap-1 pl-1">
                              <span className="text-2xs text-destructive">Delete?</span>
                              <Button
                                size="xs"
                                variant="destructive"
                                onClick={() => {
                                  onDelete(presentation.id);
                                  setConfirmDeleteId(null);
                                }}
                              >
                                Delete
                              </Button>
                              <Button size="xs" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                                No
                              </Button>
                            </span>
                          ) : (
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              title="Delete"
                              aria-label="Delete presentation"
                              onClick={() => setConfirmDeleteId(presentation.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/* ────────────────────────────── preview player ────────────────────────────── */

export const PresentationPreviewModal: React.FC<{
  open: boolean;
  document: PresentationDocument;
  index: number;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  onIndexChange: (index: number) => void;
  onSendToPreview: (slide: PresentationSlide) => void;
  onTakeLive: (slide: PresentationSlide) => void;
  onClose: () => void;
}> = ({ open, document, index, assets, mediaList, onIndexChange, onSendToPreview, onTakeLive, onClose }) => {
  const slide = document.slides[Math.min(document.slides.length - 1, Math.max(0, index))];

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        onIndexChange(Math.min(document.slides.length - 1, index + 1));
      }
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        onIndexChange(Math.max(0, index - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, index, document.slides.length, onIndexChange, onClose]);

  React.useEffect(() => {
    if (!open || !slide) return;
    if (slide.autoAdvanceSeconds <= 0 || index >= document.slides.length - 1) return;
    const timer = window.setTimeout(() => onIndexChange(index + 1), slide.autoAdvanceSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [open, index, slide?.id, slide?.autoAdvanceSeconds, document.slides.length, onIndexChange]);

  if (!open || !slide) return null;

  const transitionClass =
    slide.transition === 'cut'
      ? ''
      : slide.transition === 'dissolve'
      ? 'animate-transition-dissolve'
      : slide.transition === 'slide'
      ? 'animate-transition-slide'
      : slide.transition === 'zoom'
      ? 'animate-transition-zoom'
      : 'animate-transition-fade';

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#050506]">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-card px-4">
        <span className="text-sm font-medium text-foreground">{document.title}</span>
        <span className="text-2xs text-muted-foreground">
          {index + 1} / {document.slides.length} · {slide.name}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => onSendToPreview(slide)}>
            <MonitorPlay className="h-3.5 w-3.5" /> Send to preview
          </Button>
          <Button size="sm" variant="live" onClick={() => onTakeLive(slide)}>
            Take live
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Close preview" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-6">
        <Button
          size="icon"
          variant="secondary"
          aria-label="Previous slide"
          title="Previous slide (←)"
          disabled={index <= 0}
          onClick={() => onIndexChange(Math.max(0, index - 1))}
          className="absolute left-3 top-1/2 z-10 -translate-y-1/2"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div
          key={slide.id}
          className={cn('relative h-full w-full max-w-[min(100%,160vh)]', transitionClass)}
          style={{
            aspectRatio: `${document.canvas.width} / ${document.canvas.height}`,
            maxHeight: '100%',
            animationDuration: `${slide.transitionMs}ms`
          }}
        >
          <PresentationSlideView
            slide={{
              width: document.canvas.width,
              height: document.canvas.height,
              background: slide.background,
              objects: slide.objects
            }}
            assets={assets}
            mediaList={mediaList}
            videoMode="live"
            className="rounded border border-white/10"
          />
        </div>
        <Button
          size="icon"
          variant="secondary"
          aria-label="Next slide"
          title="Next slide (→)"
          disabled={index >= document.slides.length - 1}
          onClick={() => onIndexChange(Math.min(document.slides.length - 1, index + 1))}
          className="absolute right-3 top-1/2 z-10 -translate-y-1/2"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <footer className="flex h-24 shrink-0 items-center gap-2 overflow-x-auto border-t border-border bg-card px-3 py-2">
        {document.slides.map((item, itemIndex) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onIndexChange(itemIndex)}
            className={cn(
              'relative h-full shrink-0 overflow-hidden rounded border bg-black transition-colors',
              itemIndex === index ? 'border-preview' : 'border-border hover:border-ring'
            )}
            style={{ aspectRatio: `${document.canvas.width} / ${document.canvas.height}` }}
            title={item.name}
          >
            <PresentationSlideView
              slide={{
                width: document.canvas.width,
                height: document.canvas.height,
                background: item.background,
                objects: item.objects
              }}
              assets={assets}
              mediaList={mediaList}
              videoMode="poster"
            />
            <span className="absolute bottom-0.5 left-0.5 rounded-sm bg-black/70 px-1 text-[9px] text-white/80">
              {itemIndex + 1}
            </span>
          </button>
        ))}
      </footer>
    </div>
  );
};
