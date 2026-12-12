import React from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Download,
  Eye,
  FileDown,
  FileJson,
  FilePlus2,
  FolderOpen,
  Group,
  Image as ImageIcon,
  LayoutTemplate,
  Maximize,
  MonitorPlay,
  PaintBucket,
  Play,
  Redo2,
  Save,
  Shapes,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  Video,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { cn } from '../lib/utils';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '../components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/ui/tooltip';
import type { AlignEdge, ArrangeAction } from './geometry';
import type { ShapeKind } from './types';

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

interface EditorToolbarProps {
  title: string;
  saveStatus: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  selectionCount: number;
  canUngroup: boolean;
  zoom: number;
  fitMode: boolean;
  onBack: () => void;
  onRenameTitle: (title: string) => void;
  onSave: () => void;
  onSaveAs: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onAddText: () => void;
  onInsertImage: () => void;
  onInsertVideo: () => void;
  onInsertShape: (kind: ShapeKind) => void;
  onOpenBackground: () => void;
  onAlign: (edge: AlignEdge) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
  onArrange: (action: ArrangeAction) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onDeleteSelection: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onZoomSet: (zoom: number) => void;
  onPreview: () => void;
  onSendToPreview: () => void;
  onTakeLive: () => void;
  onOpenLibrary: () => void;
  onNewPresentation: () => void;
  onExportPng: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
}

const IconTip: React.FC<{
  label: string;
  children: React.ReactElement;
}> = ({ label, children }) => (
  <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Unsaved changes'
};

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  title,
  saveStatus,
  canUndo,
  canRedo,
  selectionCount,
  canUngroup,
  zoom,
  fitMode,
  onBack,
  onRenameTitle,
  onSave,
  onSaveAs,
  onUndo,
  onRedo,
  onAddText,
  onInsertImage,
  onInsertVideo,
  onInsertShape,
  onOpenBackground,
  onAlign,
  onDistribute,
  onArrange,
  onGroup,
  onUngroup,
  onDeleteSelection,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onZoomSet,
  onPreview,
  onSendToPreview,
  onTakeLive,
  onOpenLibrary,
  onNewPresentation,
  onExportPng,
  onExportPdf,
  onExportJson,
  onImportJson
}) => {
  const [draftTitle, setDraftTitle] = React.useState(title);
  React.useEffect(() => setDraftTitle(title), [title]);

  const commitTitle = () => {
    const next = draftTitle.trim();
    if (next && next !== title) onRenameTitle(next);
    else setDraftTitle(title);
  };

  return (
    <TooltipProvider delayDuration={350}>
      <header className="flex h-12 shrink-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap border-b border-border bg-card px-2 [scrollbar-width:none] [&>*]:shrink-0">
        <IconTip label="Back to Live Psalms">
          <Button variant="ghost" size="icon-sm" aria-label="Back to Live Psalms" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </IconTip>

        <div className="flex min-w-0 items-center gap-1.5">
          <Input
            value={draftTitle}
            onChange={event => setDraftTitle(event.target.value)}
            onBlur={commitTitle}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              }
              if (event.key === 'Escape') {
                setDraftTitle(title);
                event.currentTarget.blur();
              }
            }}
            className="h-7 w-[190px] border-transparent bg-transparent px-1.5 text-xs font-medium hover:border-input focus-visible:border-input"
            aria-label="Presentation title"
          />
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[10px]',
              saveStatus === 'saved'
                ? 'text-muted-foreground'
                : saveStatus === 'saving'
                ? 'bg-warning/10 text-warning'
                : 'bg-warning/15 text-warning'
            )}
            aria-live="polite"
          >
            <span
              className={cn('h-1 w-1 rounded-full', saveStatus === 'saved' ? 'bg-muted-foreground/60' : 'bg-warning')}
            />
            {SAVE_LABEL[saveStatus]}
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="xs"
                className="gap-1.5"
                onClick={onOpenLibrary}
                aria-label="Presentation library"
                title="Presentation library — open, create or manage saved presentations (Ctrl+O)"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Library
              </Button>
            </TooltipTrigger>
            <TooltipContent>Saved presentations (Ctrl+O)</TooltipContent>
          </Tooltip>
        </div>

        <div className="mx-1 h-5 w-px bg-border" />

        <IconTip label="Undo (Ctrl+Z)">
          <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!canUndo} onClick={onUndo}>
            <Undo2 className="h-4 w-4" />
          </Button>
        </IconTip>
        <IconTip label="Redo (Ctrl+Shift+Z)">
          <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!canRedo} onClick={onRedo}>
            <Redo2 className="h-4 w-4" />
          </Button>
        </IconTip>

        <div className="mx-1 h-5 w-px bg-border" />

        <IconTip label="Add text">
          <Button variant="ghost" size="icon-sm" aria-label="Add text" onClick={onAddText}>
            <Type className="h-4 w-4" />
          </Button>
        </IconTip>
        <IconTip label="Insert image">
          <Button variant="ghost" size="icon-sm" aria-label="Insert image" onClick={onInsertImage}>
            <ImageIcon className="h-4 w-4" />
          </Button>
        </IconTip>
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Insert shape" title="Insert shape">
                  <Shapes className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Insert shape</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="start" className="w-44">
            {(
              [
                ['rect', 'Rectangle'],
                ['ellipse', 'Ellipse'],
                ['triangle', 'Triangle'],
                ['line', 'Line'],
                ['arrow', 'Arrow'],
                ['star', 'Star']
              ] as [ShapeKind, string][]
            ).map(([kind, label]) => (
              <DropdownMenuItem key={kind} onSelect={() => onInsertShape(kind)}>
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <IconTip label="Insert video">
          <Button variant="ghost" size="icon-sm" aria-label="Insert video" onClick={onInsertVideo}>
            <Video className="h-4 w-4" />
          </Button>
        </IconTip>
        <IconTip label="Background controls">
          <Button variant="ghost" size="icon-sm" aria-label="Background controls" onClick={onOpenBackground}>
            <PaintBucket className="h-4 w-4" />
          </Button>
        </IconTip>

        <div className="mx-1 h-5 w-px bg-border" />

        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1 px-2"
                  aria-label="Alignment controls"
                  title="Align, distribute and arrange objects"
                >
                  <Ungroup className="h-4 w-4" />
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Align and arrange</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuLabel>Align</DropdownMenuLabel>
            {(
              [
                ['left', 'Align left'],
                ['center', 'Centre horizontally'],
                ['right', 'Align right'],
                ['top', 'Align top'],
                ['middle', 'Centre vertically'],
                ['bottom', 'Align bottom']
              ] as [AlignEdge, string][]
            ).map(([edge, label]) => (
              <DropdownMenuItem key={edge} disabled={selectionCount === 0} onSelect={() => onAlign(edge)}>
                {label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Distribute</DropdownMenuLabel>
            <DropdownMenuItem disabled={selectionCount < 3} onSelect={() => onDistribute('horizontal')}>
              Distribute horizontally
            </DropdownMenuItem>
            <DropdownMenuItem disabled={selectionCount < 3} onSelect={() => onDistribute('vertical')}>
              Distribute vertically
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Order</DropdownMenuLabel>
            <DropdownMenuItem disabled={selectionCount === 0} onSelect={() => onArrange('forward')}>
              Bring forward
            </DropdownMenuItem>
            <DropdownMenuItem disabled={selectionCount === 0} onSelect={() => onArrange('backward')}>
              Send backward
            </DropdownMenuItem>
            <DropdownMenuItem disabled={selectionCount === 0} onSelect={() => onArrange('front')}>
              Bring to front
            </DropdownMenuItem>
            <DropdownMenuItem disabled={selectionCount === 0} onSelect={() => onArrange('back')}>
              Send to back
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <IconTip label="Group (Ctrl+G)">
          <Button variant="ghost" size="icon-sm" aria-label="Group" disabled={selectionCount < 2} onClick={onGroup}>
            <Group className="h-4 w-4" />
          </Button>
        </IconTip>
        <IconTip label="Ungroup (Ctrl+Shift+G)">
          <Button variant="ghost" size="icon-sm" aria-label="Ungroup" disabled={!canUngroup} onClick={onUngroup}>
            <Ungroup className="h-4 w-4" />
          </Button>
        </IconTip>
        <IconTip label="Delete selection (Delete)">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete selection"
            disabled={selectionCount === 0}
            onClick={onDeleteSelection}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </IconTip>

        <div className="mx-1 h-5 w-px bg-border" />

        <div className="flex items-center gap-0.5">
          <IconTip label="Zoom out">
            <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={onZoomOut}>
              <ZoomOut className="h-4 w-4" />
            </Button>
          </IconTip>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="tabular w-[64px] justify-center gap-1 px-1.5" title="Zoom level">
                {Math.round(zoom * 100)}%
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-32">
              <DropdownMenuItem onSelect={onZoomFit}>
                <Maximize className="h-3.5 w-3.5" /> Fit to screen
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {[0.25, 0.5, 0.75, 1, 1.5, 2].map(value => (
                <DropdownMenuItem key={value} onSelect={() => onZoomSet(value)}>
                  {value * 100}%
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <IconTip label="Zoom in">
            <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={onZoomIn}>
              <ZoomIn className="h-4 w-4" />
            </Button>
          </IconTip>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1 px-2">
                File
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={onNewPresentation}>
                <FilePlus2 className="h-3.5 w-3.5" /> New presentation
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onOpenLibrary}>
                <FolderOpen className="h-3.5 w-3.5" /> Open presentation…
                <span className="ml-auto text-2xs text-muted-foreground">Ctrl+O</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onSave}>
                <Save className="h-3.5 w-3.5" /> Save
                <span className="ml-auto text-2xs text-muted-foreground">Ctrl+S</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onSaveAs}>
                <CopyIcon /> Save as…
                <span className="ml-auto text-2xs text-muted-foreground">Ctrl+Shift+S</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onImportJson}>
                <FileJson className="h-3.5 w-3.5" /> Import presentation…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onExportJson}>
                <FileDown className="h-3.5 w-3.5" /> Export as JSON…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onExportPng}>
                <Download className="h-3.5 w-3.5" /> Export slides as PNG…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onExportPdf}>
                <Download className="h-3.5 w-3.5" /> Export as PDF…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <IconTip label="Presentation preview (F5)">
            <Button variant="secondary" size="icon-sm" aria-label="Presentation preview" onClick={onPreview}>
              <MonitorPlay className="h-4 w-4" />
            </Button>
          </IconTip>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={onSendToPreview} title="Send current slide to Preview">
            <Eye className="h-3.5 w-3.5" /> Preview
          </Button>
          <Button size="sm" variant="live" className="gap-1.5" onClick={onTakeLive} title="Take current slide to Program">
            <Play className="h-3.5 w-3.5" /> Take live
          </Button>
        </div>
      </header>
    </TooltipProvider>
  );
};

const CopyIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>
);

export default EditorToolbar;
