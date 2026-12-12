import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Copy,
  Eye,
  EyeOff,
  Film,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Lock,
  PanelRight,
  Square,
  Trash2,
  Type as TypeIcon,
  Unlock
} from 'lucide-react';
import { cn } from '../lib/utils';
import type { MediaAsset } from '../types/presentation';
import type { CustomFont } from '../services/fontVault';
import { SYSTEM_FONTS } from '../services/fontLibrary';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  ColorField,
  ControlRow,
  InspectorSection,
  NumberField,
  Segmented,
  SliderField,
  SwitchField
} from './controls';
import { resolveMediaUrl } from './assets';
import { DEFAULT_PRESENTATION_THEMES } from './defaults';
import {
  AlignEdge,
  ArrangeAction,
  selectionBounds
} from './geometry';
import {
  PresentationBackground,
  PresentationDocument,
  PresentationObject,
  PresentationObjectPatch,
  PresentationSlide,
  PresentationTheme,
  TextObject
} from './types';

const FONT_OPTIONS = Array.from(
  new Set([
    'Inter',
    'Outfit',
    'Montserrat',
    'Cinzel',
    'Playfair Display',
    'Georgia',
    ...SYSTEM_FONTS
  ])
);

const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

export interface PresentationInspectorProps {
  document: PresentationDocument;
  slide: PresentationSlide;
  selected: PresentationObject[];
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  customFonts: CustomFont[];
  tab: 'design' | 'layers';
  onTabChange: (tab: 'design' | 'layers') => void;
  onPatchSlide: (patch: Partial<PresentationSlide>, coalesceKey?: string) => void;
  onPatchBackground: (patch: Partial<PresentationBackground>, coalesceKey?: string) => void;
  onPatchObject: (id: string, patch: PresentationObjectPatch, coalesceKey?: string) => void;
  onPatchSelection: (patch: PresentationObjectPatch, coalesceKey?: string) => void;
  onMoveSelection: (x: number, y: number) => void;
  onAlign: (edge: AlignEdge) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
  onArrange: (action: ArrangeAction) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSelectObject: (id: string, additive?: boolean) => void;
  onApplyLayout: () => void;
  onApplyTheme: (theme: PresentationTheme, restyle: boolean) => void;
  onCanvasResize: (width: number, height: number, scaleContent: boolean) => void;
  onOpenMediaForObject: (object: PresentationObject, kind: 'image' | 'video') => void;
  onOpenMediaForBackground: (kind: 'image' | 'video') => void;
  onClearBackground: () => void;
  onApplyBackgroundToAll: () => void;
  onSetSlideBackgroundFromObject: (object: PresentationObject) => void;
  onMoveLayer: (sourceId: string, targetId: string, position: 'above' | 'below') => void;
  onReorderLayer: (id: string, direction: 'up' | 'down') => void;
}

/* ────────────────────────────── helpers ────────────────────────────── */

function typeIcon(object: PresentationObject) {
  if (object.type === 'text') return <TypeIcon className="h-3 w-3" />;
  if (object.type === 'image') return <ImageIcon className="h-3 w-3" />;
  if (object.type === 'shape') return <Square className="h-3 w-3" />;
  return <Film className="h-3 w-3" />;
}

function typeLabel(object: PresentationObject): string {
  if (object.type === 'text') return 'Text';
  if (object.type === 'image') return 'Image';
  if (object.type === 'shape') return 'Shape';
  return 'Video';
}

const ObjectTransformSection: React.FC<{
  selected: PresentationObject[];
  single: PresentationObject | null;
  onPatchObject: PresentationInspectorProps['onPatchObject'];
  onPatchSelection: PresentationInspectorProps['onPatchSelection'];
  onMoveSelection: PresentationInspectorProps['onMoveSelection'];
  onArrange: PresentationInspectorProps['onArrange'];
  onGroup: PresentationInspectorProps['onGroup'];
  onUngroup: PresentationInspectorProps['onUngroup'];
  onDuplicate: PresentationInspectorProps['onDuplicate'];
  onDelete: PresentationInspectorProps['onDelete'];
}> = ({
  selected,
  single,
  onPatchObject,
  onPatchSelection,
  onMoveSelection,
  onArrange,
  onGroup,
  onUngroup,
  onDuplicate,
  onDelete
}) => {
  const bounds = selectionBounds(selected);
  const first = selected[0];
  if (!bounds || !first) return null;
  const patch = (field: 'x' | 'y' | 'width' | 'height' | 'rotation' | 'opacity', value: number) => {
    if (!single && field === 'x') {
      onMoveSelection(value, bounds.y);
      return;
    }
    if (!single && field === 'y') {
      onMoveSelection(bounds.x, value);
      return;
    }
    if (single) {
      onPatchObject(single.id, { [field]: value } as PresentationObjectPatch, `transform:${field}:${single.id}`);
      return;
    }
    onPatchSelection({ [field]: value } as PresentationObjectPatch, `transform:${field}:selection`);
  };
  return (
    <>
      <InspectorSection title="Position & size">
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="X"
            value={single ? Math.round(single.x) : Math.round(bounds.x)}
            onChange={value => patch('x', Math.round(value))}
          />
          <NumberField
            label="Y"
            value={single ? Math.round(single.y) : Math.round(bounds.y)}
            onChange={value => patch('y', Math.round(value))}
          />
          <NumberField
            label="W"
            value={single ? Math.round(single.width) : Math.round(bounds.width)}
            min={12}
            disabled={!single}
            onChange={value => patch('width', Math.max(12, Math.round(value)))}
          />
          <NumberField
            label="H"
            value={single ? Math.round(single.height) : Math.round(bounds.height)}
            min={12}
            disabled={!single}
            onChange={value => patch('height', Math.max(12, Math.round(value)))}
          />
        </div>
        <NumberField
          label="Rotation"
          value={Math.round(first.rotation)}
          step={1}
          suffix="°"
          onChange={value => patch('rotation', Math.round(value))}
        />
        <SliderField
          label="Opacity"
          value={Math.round(first.opacity * 100)}
          min={0}
          max={100}
          format={value => `${Math.round(value)}%`}
          onChange={value => patch('opacity', value / 100)}
        />
      </InspectorSection>

      <InspectorSection title="Arrange">
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="xs" variant="secondary" onClick={() => onArrange('forward')}>
            <ChevronUp className="h-3 w-3" /> Forward
          </Button>
          <Button size="xs" variant="secondary" onClick={() => onArrange('backward')}>
            <ChevronDown className="h-3 w-3" /> Backward
          </Button>
          <Button size="xs" variant="secondary" onClick={() => onArrange('front')}>
            <ChevronsUp className="h-3 w-3" /> To front
          </Button>
          <Button size="xs" variant="secondary" onClick={() => onArrange('back')}>
            <ChevronsDown className="h-3 w-3" /> To back
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="xs" variant="secondary" onClick={onGroup} disabled={selected.length < 2}>
            Group
          </Button>
          <Button
            size="xs"
            variant="secondary"
            onClick={onUngroup}
            disabled={!selected.some(object => object.groupId)}
          >
            Ungroup
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="xs" variant="secondary" onClick={onDuplicate}>
            <Copy className="h-3 w-3" /> Duplicate
          </Button>
          <Button size="xs" variant="destructive" onClick={onDelete}>
            <Trash2 className="h-3 w-3" /> Delete
          </Button>
        </div>
      </InspectorSection>
    </>
  );
};

const AlignSection: React.FC<{
  onAlign: PresentationInspectorProps['onAlign'];
  onDistribute: PresentationInspectorProps['onDistribute'];
  multiple: boolean;
  canDistribute: boolean;
  onPatchSelection: PresentationInspectorProps['onPatchSelection'];
}> = ({ onAlign, onDistribute, multiple, canDistribute, onPatchSelection }) => (
  <InspectorSection title={multiple ? 'Align & distribute' : 'Align to slide'}>
    <div className="grid grid-cols-3 gap-1">
      {(
        [
          ['left', 'Left'],
          ['center', 'Centre'],
          ['right', 'Right'],
          ['top', 'Top'],
          ['middle', 'Middle'],
          ['bottom', 'Bottom']
        ] as [AlignEdge, string][]
      ).map(([edge, label]) => (
        <button
          key={edge}
          type="button"
          onClick={() => onAlign(edge)}
          className="h-7 rounded-sm border border-border bg-background/60 text-2xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title={`Align ${label.toLowerCase()}`}
        >
          {label}
        </button>
      ))}
    </div>
    <div className="grid grid-cols-2 gap-1.5">
      <Button size="xs" variant="secondary" disabled={!canDistribute} onClick={() => onDistribute('horizontal')}>
        Distribute H
      </Button>
      <Button size="xs" variant="secondary" disabled={!canDistribute} onClick={() => onDistribute('vertical')}>
        Distribute V
      </Button>
    </div>
    <div className="flex items-center gap-1.5">
      <Button size="xs" variant="ghost" onClick={() => onPatchSelection({ visible: true })}>
        <Eye className="h-3 w-3" /> Show all
      </Button>
      <Button size="xs" variant="ghost" onClick={() => onPatchSelection({ locked: true })}>
        <Lock className="h-3 w-3" /> Lock all
      </Button>
    </div>
  </InspectorSection>
);

/* ────────────────────────────── text ────────────────────────────── */

const TextPanel: React.FC<{
  object: TextObject;
  customFonts: CustomFont[];
  onPatchObject: PresentationInspectorProps['onPatchObject'];
}> = ({ object, customFonts, onPatchObject }) => {
  const patch = (value: PresentationObjectPatch, key?: string) =>
    onPatchObject(object.id, value, key);
  const fonts = Array.from(new Set([...FONT_OPTIONS, ...customFonts.map(font => font.family)]));

  return (
    <>
      <InspectorSection title="Text">
        <Textarea
          value={object.content}
          onChange={event => patch({ content: event.target.value }, `text:${object.id}`)}
          rows={4}
          placeholder="Type the text for this object"
          className="min-h-[88px] font-normal"
        />
        <ControlRow label="Font">
          <Select value={object.fontFamily} onValueChange={value => patch({ fontFamily: value })}>
            <SelectTrigger className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {fonts.map(font => (
                <SelectItem key={font} value={font} className="text-xs" style={{ fontFamily: `"${font}"` }}>
                  {font}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ControlRow>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Size"
            value={Math.round(object.fontSize)}
            min={4}
            max={800}
            suffix="px"
            onChange={value => patch({ fontSize: Math.max(4, Math.round(value)) }, `text:size:${object.id}`)}
          />
          <ControlRow label="Weight">
            <Select
              value={String(object.fontWeight)}
              onValueChange={value => patch({ fontWeight: Number(value) })}
            >
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WEIGHTS.map(weight => (
                  <SelectItem key={weight} value={String(weight)} className="text-xs">
                    {weight}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ControlRow>
        </div>
        <div className="flex items-center gap-1">
          {(
            [
              ['bold', BoldGlyph, object.fontWeight >= 700, () => patch({ fontWeight: object.fontWeight >= 700 ? 400 : 700 })],
              ['italic', ItalicGlyph, object.italic, () => patch({ italic: !object.italic })],
              ['underline', UnderlineGlyph, object.underline, () => patch({ underline: !object.underline })],
              ['strike', StrikeGlyph, object.strikethrough, () => patch({ strikethrough: !object.strikethrough })]
            ] as [string, React.FC<{ active: boolean }>, boolean, () => void][]
          ).map(([key, Glyph, active, action]) => (
            <button
              key={key}
              type="button"
              onClick={action}
              aria-pressed={active}
              className={cn(
                'flex h-7 flex-1 items-center justify-center rounded-sm border text-xs transition-colors',
                active
                  ? 'border-preview/60 bg-preview/15 text-foreground'
                  : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
              )}
              title={key}
            >
              <Glyph active={active} />
            </button>
          ))}
        </div>
        <ColorField label="Colour" value={object.color} onChange={value => patch({ color: value })} />
      </InspectorSection>

      <InspectorSection title="Layout">
        <ControlRow label="Horizontal align">
          <Segmented
            value={object.align}
            options={[
              { value: 'left', icon: <AlignLeft className="h-3.5 w-3.5" />, title: 'Left' },
              { value: 'center', icon: <AlignCenter className="h-3.5 w-3.5" />, title: 'Centre' },
              { value: 'right', icon: <AlignRight className="h-3.5 w-3.5" />, title: 'Right' }
            ]}
            onChange={value => patch({ align: value })}
          />
        </ControlRow>
        <ControlRow label="Vertical align">
          <Segmented
            value={object.verticalAlign}
            options={[
              { value: 'top', label: 'Top' },
              { value: 'middle', label: 'Middle' },
              { value: 'bottom', label: 'Bottom' }
            ]}
            onChange={value => patch({ verticalAlign: value })}
          />
        </ControlRow>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Line height"
            value={object.lineHeight}
            min={0.6}
            max={4}
            step={0.05}
            onChange={value => patch({ lineHeight: value }, `text:lineHeight:${object.id}`)}
          />
          <NumberField
            label="Letter spacing"
            value={object.letterSpacing}
            min={-20}
            max={80}
            step={0.5}
            onChange={value => patch({ letterSpacing: value }, `text:letterSpacing:${object.id}`)}
          />
        </div>
        <ControlRow label="Text case">
          <Select
            value={object.textTransform}
            onValueChange={value => patch({ textTransform: value as TextObject['textTransform'] })}
          >
            <SelectTrigger className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Normal</SelectItem>
              <SelectItem value="uppercase">UPPERCASE</SelectItem>
              <SelectItem value="lowercase">lowercase</SelectItem>
              <SelectItem value="capitalize">Capitalise</SelectItem>
            </SelectContent>
          </Select>
        </ControlRow>
        <NumberField
          label="Padding"
          value={object.padding}
          min={0}
          max={400}
          suffix="px"
          onChange={value => patch({ padding: Math.max(0, Math.round(value)) }, `text:padding:${object.id}`)}
        />
        <div className="grid grid-cols-2 gap-2">
          <SwitchField label="Wrap" checked={object.wrap} onCheckedChange={checked => patch({ wrap: checked })} />
          <SwitchField
            label="Auto-fit"
            checked={object.autoFit}
            onCheckedChange={checked => patch({ autoFit: checked })}
          />
        </div>
        <ControlRow label="Overflow">
          <Segmented
            value={object.overflow}
            options={[
              { value: 'clip', label: 'Clip' },
              { value: 'visible', label: 'Visible' }
            ]}
            onChange={value => patch({ overflow: value })}
          />
        </ControlRow>
      </InspectorSection>

      <InspectorSection title="Background">
        <ColorField
          label="Box colour"
          value={object.backgroundColor}
          onChange={value => patch({ backgroundColor: value })}
        />
        <SliderField
          label="Background opacity"
          value={Math.round(object.backgroundOpacity * 100)}
          min={0}
          max={100}
          format={value => `${Math.round(value)}%`}
          onChange={value => patch({ backgroundOpacity: value / 100 })}
        />
        <NumberField
          label="Corner radius"
          value={object.radius}
          min={0}
          max={500}
          suffix="px"
          onChange={value => patch({ radius: Math.max(0, Math.round(value)) }, `text:radius:${object.id}`)}
        />
      </InspectorSection>

      <InspectorSection title="Outline & shadow">
        <ColorField
          label="Outline colour"
          value={object.outlineColor}
          onChange={value => patch({ outlineColor: value })}
        />
        <NumberField
          label="Outline width"
          value={object.outlineWidth}
          min={0}
          max={30}
          step={0.5}
          suffix="px"
          onChange={value => patch({ outlineWidth: Math.max(0, value) }, `text:outline:${object.id}`)}
        />
        <SwitchField label="Drop shadow" checked={object.shadow} onCheckedChange={checked => patch({ shadow: checked })} />
        {object.shadow && (
          <>
            <ColorField label="Shadow colour" value={object.shadowColor} onChange={value => patch({ shadowColor: value })} />
            <div className="grid grid-cols-3 gap-2">
              <NumberField
                label="Blur"
                value={object.shadowBlur}
                min={0}
                max={200}
                onChange={value => patch({ shadowBlur: value }, `text:shadowBlur:${object.id}`)}
              />
              <NumberField
                label="X"
                value={object.shadowOffsetX}
                min={-200}
                max={200}
                onChange={value => patch({ shadowOffsetX: value }, `text:shadowX:${object.id}`)}
              />
              <NumberField
                label="Y"
                value={object.shadowOffsetY}
                min={-200}
                max={200}
                onChange={value => patch({ shadowOffsetY: value }, `text:shadowY:${object.id}`)}
              />
            </div>
          </>
        )}
      </InspectorSection>
    </>
  );
};

const BoldGlyph: React.FC<{ active: boolean }> = () => <span className="font-bold">B</span>;
const ItalicGlyph: React.FC<{ active: boolean }> = () => <span className="italic">I</span>;
const UnderlineGlyph: React.FC<{ active: boolean }> = () => <span className="underline">U</span>;
const StrikeGlyph: React.FC<{ active: boolean }> = () => <span className="line-through">S</span>;

/* ────────────────────────────── image ────────────────────────────── */

const ImagePanel: React.FC<{
  object: Extract<PresentationObject, { type: 'image' }>;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  onPatchObject: PresentationInspectorProps['onPatchObject'];
  onOpenMediaForObject: PresentationInspectorProps['onOpenMediaForObject'];
  onSetSlideBackgroundFromObject: PresentationInspectorProps['onSetSlideBackgroundFromObject'];
}> = ({ object, assets, mediaList, onPatchObject, onOpenMediaForObject, onSetSlideBackgroundFromObject }) => {
  const patch = (value: PresentationObjectPatch, key?: string) => onPatchObject(object.id, value, key);
  const url = resolveMediaUrl(object.src, object.assetId, assets, mediaList);
  const setCrop = (edge: keyof typeof object.crop, value: number) => {
    const next = { ...object.crop, [edge]: Math.max(0, Math.min(45, value)) };
    if (next.left + next.right > 90) {
      if (edge === 'left') next.right = 90 - next.left;
      else next.left = 90 - next.right;
    }
    if (next.top + next.bottom > 90) {
      if (edge === 'top') next.bottom = 90 - next.top;
      else next.top = 90 - next.bottom;
    }
    patch({ crop: next }, `image:crop:${object.id}`);
  };
  return (
    <>
      <InspectorSection title="Image">
        <div className="overflow-hidden rounded-md border border-border bg-black">
          <div className="relative flex h-24 items-center justify-center">
            {url ? (
              <img src={url} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="text-2xs text-muted-foreground">No image selected</span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="xs" variant="secondary" onClick={() => onOpenMediaForObject(object, 'image')}>
            {url ? 'Replace…' : 'Choose image…'}
          </Button>
          <Button
            size="xs"
            variant="secondary"
            disabled={!url}
            onClick={() => onSetSlideBackgroundFromObject(object)}
          >
            Use as background
          </Button>
        </div>
        <ControlRow label="Image fit">
          <Segmented
            value={object.fit}
            options={[
              { value: 'cover', label: 'Fill' },
              { value: 'contain', label: 'Fit' },
              { value: 'fill', label: 'Stretch' }
            ]}
            onChange={value => patch({ fit: value })}
          />
        </ControlRow>
        <SwitchField label="Lock aspect ratio" checked={object.lockAspect} onCheckedChange={checked => patch({ lockAspect: checked })} />
      </InspectorSection>

      <InspectorSection title="Crop" action={
        <button
          type="button"
          onClick={() => patch({ crop: { top: 0, right: 0, bottom: 0, left: 0 } })}
          className="text-2xs text-muted-foreground hover:text-foreground"
        >
          Reset
        </button>
      }>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Top" value={object.crop.top} min={0} max={45} suffix="%" onChange={value => setCrop('top', value)} />
          <NumberField label="Bottom" value={object.crop.bottom} min={0} max={45} suffix="%" onChange={value => setCrop('bottom', value)} />
          <NumberField label="Left" value={object.crop.left} min={0} max={45} suffix="%" onChange={value => setCrop('left', value)} />
          <NumberField label="Right" value={object.crop.right} min={0} max={45} suffix="%" onChange={value => setCrop('right', value)} />
        </div>
      </InspectorSection>

      <InspectorSection title="Frame">
        <NumberField
          label="Corner radius"
          value={object.radius}
          min={0}
          max={500}
          suffix="px"
          onChange={value => patch({ radius: Math.max(0, Math.round(value)) }, `image:radius:${object.id}`)}
        />
        <ColorField label="Border colour" value={object.borderColor} onChange={value => patch({ borderColor: value })} />
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Border width"
            value={object.borderWidth}
            min={0}
            max={80}
            suffix="px"
            onChange={value => patch({ borderWidth: Math.max(0, Math.round(value)) }, `image:border:${object.id}`)}
          />
          <ControlRow label="Style">
            <Select value={object.borderStyle} onValueChange={value => patch({ borderStyle: value as typeof object.borderStyle })}>
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="solid">Solid</SelectItem>
                <SelectItem value="dashed">Dashed</SelectItem>
                <SelectItem value="dotted">Dotted</SelectItem>
              </SelectContent>
            </Select>
          </ControlRow>
        </div>
        <ShadowEditor shadow={object.shadow} onChange={shadow => patch({ shadow })} />
      </InspectorSection>
    </>
  );
};

/* ────────────────────────────── shape ────────────────────────────── */

const ShapePanel: React.FC<{
  object: Extract<PresentationObject, { type: 'shape' }>;
  onPatchObject: PresentationInspectorProps['onPatchObject'];
}> = ({ object, onPatchObject }) => {
  const patch = (value: PresentationObjectPatch, key?: string) => onPatchObject(object.id, value, key);
  return (
    <>
      <InspectorSection title="Shape">
        <ControlRow label="Type">
          <Select value={object.shape} onValueChange={value => patch({ shape: value as typeof object.shape })}>
            <SelectTrigger className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rect">Rectangle</SelectItem>
              <SelectItem value="ellipse">Ellipse</SelectItem>
              <SelectItem value="triangle">Triangle</SelectItem>
              <SelectItem value="line">Line</SelectItem>
              <SelectItem value="arrow">Arrow</SelectItem>
              <SelectItem value="star">Star</SelectItem>
            </SelectContent>
          </Select>
        </ControlRow>
        <ColorField label="Fill" value={object.fill} onChange={value => patch({ fill: value })} />
        <SwitchField
          label="Gradient fill"
          checked={object.gradient.enabled}
          onCheckedChange={checked => patch({ gradient: { ...object.gradient, enabled: checked } })}
        />
        {object.gradient.enabled && (
          <>
            <ColorField
              label="Gradient from"
              value={object.gradient.from}
              onChange={value => patch({ gradient: { ...object.gradient, from: value } })}
            />
            <ColorField
              label="Gradient to"
              value={object.gradient.to}
              onChange={value => patch({ gradient: { ...object.gradient, to: value } })}
            />
            <NumberField
              label="Angle"
              value={object.gradient.angle}
              min={0}
              max={360}
              suffix="°"
              onChange={value => patch({ gradient: { ...object.gradient, angle: value } }, `shape:angle:${object.id}`)}
            />
          </>
        )}
        <NumberField
          label="Corner radius"
          value={object.radius}
          min={0}
          max={500}
          suffix="px"
          onChange={value => patch({ radius: Math.max(0, Math.round(value)) }, `shape:radius:${object.id}`)}
        />
      </InspectorSection>

      <InspectorSection title="Border">
        <ColorField label="Border colour" value={object.borderColor} onChange={value => patch({ borderColor: value })} />
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Width"
            value={object.borderWidth}
            min={0}
            max={80}
            suffix="px"
            onChange={value => patch({ borderWidth: Math.max(0, Math.round(value)) }, `shape:border:${object.id}`)}
          />
          <ControlRow label="Style">
            <Select value={object.borderStyle} onValueChange={value => patch({ borderStyle: value as typeof object.borderStyle })}>
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="solid">Solid</SelectItem>
                <SelectItem value="dashed">Dashed</SelectItem>
                <SelectItem value="dotted">Dotted</SelectItem>
              </SelectContent>
            </Select>
          </ControlRow>
        </div>
        {['triangle', 'star', 'arrow'].includes(object.shape) && (
          <p className="text-2xs leading-snug text-muted-foreground">
            Clipped shapes (triangle, star, arrow) render the fill only; borders are drawn for rectangles,
            ellipses and lines.
          </p>
        )}
      </InspectorSection>

      <InspectorSection title="Shadow">
        <ShadowEditor shadow={object.shadow} onChange={shadow => patch({ shadow })} />
      </InspectorSection>
    </>
  );
};

/* ────────────────────────────── video ────────────────────────────── */

const VideoPanel: React.FC<{
  object: Extract<PresentationObject, { type: 'video' }>;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  onPatchObject: PresentationInspectorProps['onPatchObject'];
  onOpenMediaForObject: PresentationInspectorProps['onOpenMediaForObject'];
}> = ({ object, assets, mediaList, onPatchObject, onOpenMediaForObject }) => {
  const patch = (value: PresentationObjectPatch, key?: string) => onPatchObject(object.id, value, key);
  const url = resolveMediaUrl(object.src, object.assetId, assets, mediaList);
  return (
    <>
      <InspectorSection title="Video">
        <div className="overflow-hidden rounded-md border border-border bg-black">
          {url ? (
            <video
              key={url}
              src={url}
              poster={object.poster || undefined}
              controls
              playsInline
              className="max-h-32 w-full"
            />
          ) : (
            <div className="flex h-20 items-center justify-center text-2xs text-muted-foreground">
              No video selected
            </div>
          )}
        </div>
        <Button size="xs" variant="secondary" className="w-full" onClick={() => onOpenMediaForObject(object, 'video')}>
          {url ? 'Replace video…' : 'Choose video…'}
        </Button>
        <ControlRow label="Video fit">
          <Segmented
            value={object.fit}
            options={[
              { value: 'cover', label: 'Fill' },
              { value: 'contain', label: 'Fit' },
              { value: 'fill', label: 'Stretch' }
            ]}
            onChange={value => patch({ fit: value })}
          />
        </ControlRow>
        <SwitchField label="Play automatically" checked={object.autoplay} onCheckedChange={checked => patch({ autoplay: checked })} />
        <SwitchField label="Loop" checked={object.loop} onCheckedChange={checked => patch({ loop: checked })} />
        <SwitchField label="Mute" checked={object.muted} onCheckedChange={checked => patch({ muted: checked })} />
        <SliderField
          label="Volume"
          value={Math.round(object.volume * 100)}
          min={0}
          max={100}
          format={value => `${Math.round(value)}%`}
          onChange={value => patch({ volume: value / 100 })}
        />
        <p className="text-2xs leading-snug text-muted-foreground">
          In the editor the video shows its own transport controls. On Preview, Program and the Audience
          screen it follows the playback settings above.
        </p>
      </InspectorSection>

      <InspectorSection title="Frame">
        <NumberField
          label="Corner radius"
          value={object.radius}
          min={0}
          max={500}
          suffix="px"
          onChange={value => patch({ radius: Math.max(0, Math.round(value)) }, `video:radius:${object.id}`)}
        />
        <SwitchField label="Lock aspect ratio" checked={object.lockAspect} onCheckedChange={checked => patch({ lockAspect: checked })} />
        <ColorField label="Border colour" value={object.borderColor} onChange={value => patch({ borderColor: value })} />
        <NumberField
          label="Border width"
          value={object.borderWidth}
          min={0}
          max={80}
          suffix="px"
          onChange={value => patch({ borderWidth: Math.max(0, Math.round(value)) }, `video:border:${object.id}`)}
        />
        <ShadowEditor shadow={object.shadow} onChange={shadow => patch({ shadow })} />
      </InspectorSection>
    </>
  );
};

const ShadowEditor: React.FC<{
  shadow: Extract<PresentationObject, { type: 'image' }>['shadow'];
  onChange: (shadow: Extract<PresentationObject, { type: 'image' }>['shadow']) => void;
}> = ({ shadow, onChange }) => (
  <>
    <SwitchField label="Drop shadow" checked={shadow.enabled} onCheckedChange={enabled => onChange({ ...shadow, enabled })} />
    {shadow.enabled && (
      <>
        <ColorField label="Shadow colour" value={shadow.color} onChange={color => onChange({ ...shadow, color })} />
        <div className="grid grid-cols-3 gap-2">
          <NumberField label="Blur" value={shadow.blur} min={0} max={200} onChange={blur => onChange({ ...shadow, blur })} />
          <NumberField label="X" value={shadow.offsetX} min={-200} max={200} onChange={offsetX => onChange({ ...shadow, offsetX })} />
          <NumberField label="Y" value={shadow.offsetY} min={-200} max={200} onChange={offsetY => onChange({ ...shadow, offsetY })} />
        </div>
      </>
    )}
  </>
);

/* ────────────────────────────── slide ────────────────────────────── */

const SlidePanel: React.FC<{
  document: PresentationDocument;
  slide: PresentationSlide;
  assets: Record<string, string>;
  mediaList: MediaAsset[];
  onPatchSlide: PresentationInspectorProps['onPatchSlide'];
  onPatchBackground: PresentationInspectorProps['onPatchBackground'];
  onCanvasResize: PresentationInspectorProps['onCanvasResize'];
  onApplyLayout: PresentationInspectorProps['onApplyLayout'];
  onApplyTheme: PresentationInspectorProps['onApplyTheme'];
  onOpenMediaForBackground: PresentationInspectorProps['onOpenMediaForBackground'];
  onClearBackground: PresentationInspectorProps['onClearBackground'];
  onApplyBackgroundToAll: PresentationInspectorProps['onApplyBackgroundToAll'];
}> = ({
  document,
  slide,
  assets,
  mediaList,
  onPatchSlide,
  onPatchBackground,
  onCanvasResize,
  onApplyLayout,
  onApplyTheme,
  onOpenMediaForBackground,
  onClearBackground,
  onApplyBackgroundToAll
}) => {
  const background = slide.background;
  const [canvasWidth, setCanvasWidth] = React.useState(String(document.canvas.width));
  const [canvasHeight, setCanvasHeight] = React.useState(String(document.canvas.height));
  const [scaleContent, setScaleContent] = React.useState(true);
  const [themeId, setThemeId] = React.useState(document.themeId);
  const [restyle, setRestyle] = React.useState(true);
  const backgroundUrl = resolveMediaUrl(background.src, background.assetId, assets, mediaList);

  React.useEffect(() => {
    setCanvasWidth(String(document.canvas.width));
    setCanvasHeight(String(document.canvas.height));
  }, [document.canvas.width, document.canvas.height]);

  React.useEffect(() => {
    setThemeId(document.themeId);
  }, [document.themeId]);

  const applyCanvasSize = () => {
    const width = Number(canvasWidth);
    const height = Number(canvasHeight);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    onCanvasResize(Math.round(width), Math.round(height), scaleContent);
  };

  const selectedTheme =
    DEFAULT_PRESENTATION_THEMES.find(theme => theme.id === themeId) || document.theme;

  return (
    <>
      <InspectorSection title="Slide">
        <ControlRow label="Slide name">
          <Input
            value={slide.name}
            onChange={event => onPatchSlide({ name: event.target.value }, `slide:name:${slide.id}`)}
            className="h-7 text-xs"
          />
        </ControlRow>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="xs" variant="secondary" onClick={onApplyLayout}>
            Apply layout…
          </Button>
          <Button size="xs" variant="secondary" onClick={onClearBackground}>
            Clear background
          </Button>
        </div>
      </InspectorSection>

      <InspectorSection title="Canvas">
        <ControlRow label="Aspect ratio">
          <Select
            value={`${document.canvas.width}x${document.canvas.height}`}
            onValueChange={value => {
              const [width, height] = value.split('x').map(Number);
              onCanvasResize(width, height, scaleContent);
            }}
          >
            <SelectTrigger className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1920x1080">16:9 · 1920 × 1080</SelectItem>
              <SelectItem value="1920x1200">16:10 · 1920 × 1200</SelectItem>
              <SelectItem value="1440x1080">4:3 · 1440 × 1080</SelectItem>
              <SelectItem value="1080x1080">1:1 · 1080 × 1080</SelectItem>
              <SelectItem value="1080x1920">9:16 · 1080 × 1920</SelectItem>
              <SelectItem value="2560x1080">21:9 · 2560 × 1080</SelectItem>
            </SelectContent>
          </Select>
        </ControlRow>
        <div className="grid grid-cols-2 gap-2">
          <ControlRow label="Width">
            <Input
              type="number"
              value={canvasWidth}
              onChange={event => setCanvasWidth(event.target.value)}
              className="h-7 text-xs tabular"
            />
          </ControlRow>
          <ControlRow label="Height">
            <Input
              type="number"
              value={canvasHeight}
              onChange={event => setCanvasHeight(event.target.value)}
              className="h-7 text-xs tabular"
            />
          </ControlRow>
        </div>
        <SwitchField
          label="Scale objects with canvas"
          checked={scaleContent}
          onCheckedChange={setScaleContent}
          hint="Keeps the design proportional when the canvas size changes."
        />
        <Button size="xs" variant="secondary" className="w-full" onClick={applyCanvasSize}>
          Apply canvas size
        </Button>
      </InspectorSection>

      <InspectorSection title="Background">
        <Segmented
          value={background.type}
          options={[
            { value: 'color', label: 'Colour' },
            { value: 'gradient', label: 'Gradient' },
            { value: 'image', label: 'Image' },
            { value: 'video', label: 'Video' }
          ]}
          onChange={value => onPatchBackground({ type: value })}
        />
        {(background.type === 'color' || background.type === 'image' || background.type === 'video') && (
          <ColorField
            label={background.type === 'color' ? 'Background colour' : 'Base colour'}
            value={background.color}
            onChange={value => onPatchBackground({ color: value }, 'bg:color')}
          />
        )}
        {background.type === 'gradient' && (
          <>
            <ColorField
              label="Gradient from"
              value={background.gradientFrom}
              onChange={value => onPatchBackground({ gradientFrom: value }, 'bg:from')}
            />
            <ColorField
              label="Gradient to"
              value={background.gradientTo}
              onChange={value => onPatchBackground({ gradientTo: value }, 'bg:to')}
            />
            <NumberField
              label="Gradient angle"
              value={background.gradientAngle}
              min={0}
              max={360}
              suffix="°"
              onChange={value => onPatchBackground({ gradientAngle: value }, 'bg:angle')}
            />
          </>
        )}
        {(background.type === 'image' || background.type === 'video') && (
          <>
            <div className="overflow-hidden rounded-md border border-border bg-black">
              {backgroundUrl && background.type === 'image' ? (
                <img src={backgroundUrl} alt="" className="h-20 w-full object-cover" />
              ) : backgroundUrl && background.type === 'video' ? (
                <video src={backgroundUrl} muted loop autoPlay playsInline className="h-20 w-full object-cover" />
              ) : (
                <div className="flex h-16 items-center justify-center text-2xs text-muted-foreground">
                  No {background.type} selected
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                size="xs"
                variant="secondary"
                onClick={() => onOpenMediaForBackground(background.type === 'video' ? 'video' : 'image')}
              >
                Choose {background.type}…
              </Button>
              <Button size="xs" variant="ghost" onClick={onClearBackground}>
                Clear
              </Button>
            </div>
            <SliderField
              label="Opacity"
              value={Math.round(background.opacity * 100)}
              min={0}
              max={100}
              format={value => `${Math.round(value)}%`}
              onChange={value => onPatchBackground({ opacity: value / 100 }, 'bg:opacity')}
            />
            <ControlRow label="Fitting">
              <Segmented
                value={background.fit}
                options={[
                  { value: 'cover', label: 'Fill' },
                  { value: 'contain', label: 'Fit' },
                  { value: 'fill', label: 'Stretch' }
                ]}
                onChange={value => onPatchBackground({ fit: value })}
              />
            </ControlRow>
            {background.type === 'image' && (
              <SliderField
                label="Blur"
                value={background.blur}
                min={0}
                max={80}
                format={value => `${Math.round(value)}px`}
                onChange={value => onPatchBackground({ blur: value }, 'bg:blur')}
              />
            )}
          </>
        )}
        <Button size="xs" variant="ghost" className="w-full" onClick={onApplyBackgroundToAll}>
          Apply this background to all slides
        </Button>
      </InspectorSection>

      <InspectorSection title="Playback">
        <ControlRow label="Transition">
          <Select value={slide.transition} onValueChange={value => onPatchSlide({ transition: value as PresentationSlide['transition'] })}>
            <SelectTrigger className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="cut">Cut</SelectItem>
              <SelectItem value="fade">Fade</SelectItem>
              <SelectItem value="dissolve">Dissolve</SelectItem>
              <SelectItem value="slide">Slide</SelectItem>
              <SelectItem value="zoom">Zoom</SelectItem>
            </SelectContent>
          </Select>
        </ControlRow>
        <NumberField
          label="Transition duration"
          value={slide.transitionMs}
          min={0}
          max={10000}
          step={50}
          suffix="ms"
          onChange={value => onPatchSlide({ transitionMs: Math.max(0, Math.round(value)) }, `slide:transitionMs:${slide.id}`)}
        />
        <NumberField
          label="Auto-advance"
          value={slide.autoAdvanceSeconds}
          min={0}
          max={3600}
          suffix="s"
          onChange={value => onPatchSlide({ autoAdvanceSeconds: Math.max(0, Math.round(value)) }, `slide:auto:${slide.id}`)}
        />
        <p className="text-2xs text-muted-foreground">0 seconds keeps the slide until the operator advances.</p>
      </InspectorSection>

      <InspectorSection title="Notes">
        <Textarea
          value={slide.notes}
          onChange={event => onPatchSlide({ notes: event.target.value }, `slide:notes:${slide.id}`)}
          rows={4}
          placeholder="Speaker notes for this slide"
          className="min-h-[72px]"
        />
      </InspectorSection>

      <InspectorSection title="Theme">
        <ControlRow label="Presentation theme">
          <Select value={themeId} onValueChange={setThemeId}>
            <SelectTrigger className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DEFAULT_PRESENTATION_THEMES.map(theme => (
                <SelectItem key={theme.id} value={theme.id}>
                  {theme.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ControlRow>
        <div className="flex items-center gap-1">
          {[selectedTheme.accentColor, selectedTheme.accentAltColor, selectedTheme.textColor, selectedTheme.background.gradientTo].map(
            (color, index) => (
              <span
                key={`${color}-${index}`}
                className="h-4 flex-1 rounded-sm border border-white/10"
                style={{ background: color }}
              />
            )
          )}
        </div>
        <SwitchField
          label="Restyle existing slides"
          checked={restyle}
          onCheckedChange={setRestyle}
          hint="Replaces slide backgrounds and swaps the old palette colours for the new ones."
        />
        <Button size="xs" variant="secondary" className="w-full" onClick={() => onApplyTheme(selectedTheme, restyle)}>
          Apply theme
        </Button>
      </InspectorSection>
    </>
  );
};

/* ────────────────────────────── layers ────────────────────────────── */

const LayersPanel: React.FC<{
  slide: PresentationSlide;
  selected: PresentationObject[];
  onSelectObject: PresentationInspectorProps['onSelectObject'];
  onPatchObject: PresentationInspectorProps['onPatchObject'];
  onMoveLayer: PresentationInspectorProps['onMoveLayer'];
  onReorderLayer: PresentationInspectorProps['onReorderLayer'];
  onDeleteSelection: PresentationInspectorProps['onDelete'];
}> = ({ slide, selected, onSelectObject, onPatchObject, onMoveLayer, onReorderLayer, onDeleteSelection }) => {
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const [dragOver, setDragOver] = React.useState<{ id: string; position: 'above' | 'below' } | null>(null);
  const dragIdRef = React.useRef<string | null>(null);
  const ordered = [...slide.objects].sort((a, b) => b.zIndex - a.zIndex);

  const commitRename = () => {
    if (renamingId) {
      const name = draft.trim();
      if (name) onPatchObject(renamingId, { name });
    }
    setRenamingId(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-2xs text-muted-foreground">
          {slide.objects.length} {slide.objects.length === 1 ? 'layer' : 'layers'} · top to bottom
        </span>
        <div className="flex items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            title="Layer up"
            aria-label="Move layer up"
            disabled={!selected.length}
            onClick={() => selected.forEach(object => onReorderLayer(object.id, 'up'))}
          >
            <ChevronUp className="h-3 w-3" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            title="Layer down"
            aria-label="Move layer down"
            disabled={!selected.length}
            onClick={() => selected.forEach(object => onReorderLayer(object.id, 'down'))}
          >
            <ChevronDown className="h-3 w-3" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            title="Delete selected layers"
            aria-label="Delete selected layers"
            disabled={!selected.length}
            onClick={onDeleteSelection}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {ordered.length === 0 && (
          <p className="px-2 py-6 text-center text-2xs text-muted-foreground">
            No objects on this slide yet.
          </p>
        )}
        {ordered.map(object => {
          const isSelected = selected.some(item => item.id === object.id);
          const isDropTarget = dragOver?.id === object.id;
          return (
            <div
              key={object.id}
              draggable={renamingId !== object.id}
              onDragStart={event => {
                dragIdRef.current = object.id;
                event.dataTransfer.setData('application/livepsalms-layer-id', object.id);
                event.dataTransfer.effectAllowed = 'move';
                if (!isSelected) onSelectObject(object.id);
              }}
              onDragOver={event => {
                if (!event.dataTransfer.types.includes('application/livepsalms-layer-id')) return;
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                setDragOver({
                  id: object.id,
                  position: event.clientY < rect.top + rect.height / 2 ? 'above' : 'below'
                });
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={event => {
                event.preventDefault();
                const source = dragIdRef.current || event.dataTransfer.getData('application/livepsalms-layer-id');
                const rect = event.currentTarget.getBoundingClientRect();
                const position = event.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
                setDragOver(null);
                if (source && source !== object.id) onMoveLayer(source, object.id, position);
              }}
              onClick={event => onSelectObject(object.id, event.shiftKey || event.ctrlKey || event.metaKey)}
              onDoubleClick={() => {
                setRenamingId(object.id);
                setDraft(object.name);
              }}
              className={cn(
                'group relative flex items-center gap-1.5 rounded-sm border px-1.5 py-1 text-xs transition-colors',
                isSelected
                  ? 'border-preview/50 bg-preview/10 text-foreground'
                  : 'border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                isDropTarget && dragOver?.position === 'above' && 'before:absolute before:-top-0.5 before:left-0 before:right-0 before:h-0.5 before:bg-preview',
                isDropTarget && dragOver?.position === 'below' && 'after:absolute after:-bottom-0.5 after:left-0 after:right-0 after:h-0.5 after:bg-preview'
              )}
              role="option"
              aria-selected={isSelected}
            >
              <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground/50" />
              <span className={cn('shrink-0', !object.visible && 'opacity-40')}>{typeIcon(object)}</span>
              <span className="sr-only">{typeLabel(object)}</span>
              {renamingId === object.id ? (
                <Input
                  autoFocus
                  value={draft}
                  onChange={event => setDraft(event.target.value)}
                  onBlur={commitRename}
                  onClick={event => event.stopPropagation()}
                  onKeyDown={event => {
                    event.stopPropagation();
                    if (event.key === 'Enter') commitRename();
                    if (event.key === 'Escape') setRenamingId(null);
                  }}
                  className="h-6 flex-1 text-2xs"
                />
              ) : (
                <span className={cn('min-w-0 flex-1 truncate', !object.visible && 'opacity-40')}>
                  {object.name}
                </span>
              )}
              {object.groupId && <span className="text-[9px] text-preview">G</span>}
              <button
                type="button"
                title={object.visible ? 'Hide layer' : 'Show layer'}
                aria-label={object.visible ? 'Hide layer' : 'Show layer'}
                onClick={event => {
                  event.stopPropagation();
                  onPatchObject(object.id, { visible: !object.visible });
                }}
                className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                {object.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              </button>
              <button
                type="button"
                title={object.locked ? 'Unlock layer' : 'Lock layer'}
                aria-label={object.locked ? 'Unlock layer' : 'Lock layer'}
                onClick={event => {
                  event.stopPropagation();
                  onPatchObject(object.id, { locked: !object.locked });
                }}
                className={cn('rounded-sm p-0.5 hover:text-foreground', object.locked ? 'text-amber-400' : 'text-muted-foreground')}
              >
                {object.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              </button>
            </div>
          );
        })}
      </div>
      <p className="border-t border-border px-3 py-2 text-2xs leading-snug text-muted-foreground">
        Drag rows to restack. Double-click a name to rename. Shift-click selects multiple layers.
      </p>
    </div>
  );
};

/* ────────────────────────────── shell ────────────────────────────── */

export const PresentationInspector: React.FC<PresentationInspectorProps> = props => {
  const {
    document,
    slide,
    selected,
    assets,
    mediaList,
    customFonts,
    tab,
    onTabChange,
    onPatchObject,
    onPatchSelection,
    onMoveSelection,
    onPatchSlide,
    onPatchBackground,
    onAlign,
    onDistribute,
    onArrange,
    onGroup,
    onUngroup,
    onDuplicate,
    onDelete,
    onSelectObject,
    onApplyLayout,
    onApplyTheme,
    onCanvasResize,
    onOpenMediaForObject,
    onOpenMediaForBackground,
    onClearBackground,
    onApplyBackgroundToAll,
    onSetSlideBackgroundFromObject,
    onMoveLayer,
    onReorderLayer
  } = props;

  const single = selected.length === 1 ? selected[0] : null;
  const multiple = selected.length > 1;

  return (
    <aside className="flex w-[304px] shrink-0 flex-col border-l border-border bg-card">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-2.5">
        <PanelRight className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs font-medium text-foreground">Inspector</span>
        <span className="ml-auto truncate text-2xs text-muted-foreground">
          {single ? typeLabel(single) : multiple ? `${selected.length} selected` : 'Slide'}
        </span>
      </div>
      <Tabs
        value={tab}
        onValueChange={value => onTabChange(value as 'design' | 'layers')}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="shrink-0 px-2.5 pt-2">
          <TabsList className="w-full">
            <TabsTrigger value="design" className="gap-1">
              <PanelRight className="h-3 w-3" /> Design
            </TabsTrigger>
            <TabsTrigger value="layers" className="gap-1">
              <Layers className="h-3 w-3" /> Layers
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="design" className="min-h-0 flex-1 overflow-y-auto">
          {!single && !multiple && (
            <SlidePanel
              document={document}
              slide={slide}
              assets={assets}
              mediaList={mediaList}
              onPatchSlide={onPatchSlide}
              onPatchBackground={onPatchBackground}
              onCanvasResize={onCanvasResize}
              onApplyLayout={onApplyLayout}
              onApplyTheme={onApplyTheme}
              onOpenMediaForBackground={onOpenMediaForBackground}
              onClearBackground={onClearBackground}
              onApplyBackgroundToAll={onApplyBackgroundToAll}
            />
          )}

          {(single || multiple) && (
            <>
              <ObjectTransformSection
                selected={selected}
                single={single}
                onPatchObject={onPatchObject}
                onPatchSelection={onPatchSelection}
                onMoveSelection={onMoveSelection}
                onArrange={onArrange}
                onGroup={onGroup}
                onUngroup={onUngroup}
                onDuplicate={onDuplicate}
                onDelete={onDelete}
              />
              {single && (
                <InspectorSection title="State">
                  <div className="grid grid-cols-2 gap-2">
                    <SwitchField
                      label="Visible"
                      checked={single.visible}
                      onCheckedChange={visible => onPatchObject(single.id, { visible })}
                    />
                    <SwitchField
                      label="Locked"
                      checked={single.locked}
                      onCheckedChange={locked => onPatchObject(single.id, { locked })}
                    />
                  </div>
                </InspectorSection>
              )}
              <AlignSection
                onAlign={onAlign}
                onDistribute={onDistribute}
                multiple={multiple}
                canDistribute={selected.length >= 3}
                onPatchSelection={onPatchSelection}
              />
              {single?.type === 'text' && (
                <TextPanel object={single} customFonts={customFonts} onPatchObject={onPatchObject} />
              )}
              {single?.type === 'image' && (
                <ImagePanel
                  object={single}
                  assets={assets}
                  mediaList={mediaList}
                  onPatchObject={onPatchObject}
                  onOpenMediaForObject={onOpenMediaForObject}
                  onSetSlideBackgroundFromObject={onSetSlideBackgroundFromObject}
                />
              )}
              {single?.type === 'shape' && <ShapePanel object={single} onPatchObject={onPatchObject} />}
              {single?.type === 'video' && (
                <VideoPanel
                  object={single}
                  assets={assets}
                  mediaList={mediaList}
                  onPatchObject={onPatchObject}
                  onOpenMediaForObject={onOpenMediaForObject}
                />
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="layers" className="min-h-0 flex-1">
          <LayersPanel
            slide={slide}
            selected={selected}
            onSelectObject={onSelectObject}
            onPatchObject={onPatchObject}
            onMoveLayer={onMoveLayer}
            onReorderLayer={onReorderLayer}
            onDeleteSelection={onDelete}
          />
        </TabsContent>
      </Tabs>
    </aside>
  );
};

export default PresentationInspector;
