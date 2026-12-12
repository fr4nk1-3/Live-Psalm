/**
 * Presentation editor document model.
 *
 * Presentations are an independent document type from broadcast scenes and
 * service slides. Objects are stored in *logical slide coordinates* — the
 * canvas is 1920×1080 by default and every renderer scales that space to the
 * surface it paints. Nothing here depends on the current zoom or on screen
 * pixels, so a document looks identical in the editor, Preview, Program, the
 * Audience screen and an exported PNG.
 *
 * The format is versioned. `normalisePresentation()` in `defaults.ts` fills in
 * fields that older or hand-edited documents may be missing, which keeps saved
 * presentations forward-compatible when new object properties are introduced.
 */

export const PRESENTATION_VERSION = 1 as const;
export const DEFAULT_CANVAS_WIDTH = 1920;
export const DEFAULT_CANVAS_HEIGHT = 1080;

/* ────────────────────────────── objects ────────────────────────────── */

export type PresentationObjectType = 'text' | 'image' | 'shape' | 'video';

export type TextAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';
export type TextTransform = 'none' | 'uppercase' | 'lowercase' | 'capitalize';
export type ObjectFit = 'cover' | 'contain' | 'fill';
export type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'line' | 'arrow' | 'star';
export type BorderStyle = 'solid' | 'dashed' | 'dotted';

export interface ImageCrop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ShadowStyle {
  enabled: boolean;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

interface BaseObject {
  id: string;
  type: PresentationObjectType;
  /** Human label shown in the Layers panel. */
  name: string;
  /** Logical canvas coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise, around the object centre. */
  rotation: number;
  /** 0–1, applied to the whole object. */
  opacity: number;
  visible: boolean;
  locked: boolean;
  /** Paint order: larger draws later (on top). */
  zIndex: number;
  /** Objects sharing a group id select and move as one unit. */
  groupId?: string;
}

export interface TextObject extends BaseObject {
  type: 'text';
  content: string;
  fontFamily: string;
  /** Logical design pixels at the 1920×1080 canvas size. */
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  color: string;
  align: TextAlign;
  verticalAlign: VerticalAlign;
  /** Multiplier of the font size. */
  lineHeight: number;
  /** Extra tracking in logical pixels. */
  letterSpacing: number;
  textTransform: TextTransform;
  backgroundColor: string;
  /** 0–1 alpha for the text box background only. */
  backgroundOpacity: number;
  outlineColor: string;
  outlineWidth: number;
  shadow: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  /** Internal padding in logical pixels. */
  padding: number;
  wrap: boolean;
  /** Shrink the text until it fits its box. */
  autoFit: boolean;
  overflow: 'clip' | 'visible';
  /** Corner radius of the text box background. */
  radius: number;
}

export interface ImageObject extends BaseObject {
  type: 'image';
  src: string;
  /** MediaVault / media-library asset id; preferred over `src` so the image survives a restart. */
  assetId?: string;
  fit: ObjectFit;
  /** Percentage of the image trimmed from each edge (0–45). */
  crop: ImageCrop;
  radius: number;
  borderColor: string;
  borderWidth: number;
  borderStyle: BorderStyle;
  shadow: ShadowStyle;
  /** Preserve the intrinsic aspect ratio while resizing. */
  lockAspect: boolean;
}

export interface ShapeObject extends BaseObject {
  type: 'shape';
  shape: ShapeKind;
  fill: string;
  gradient: { enabled: boolean; from: string; to: string; angle: number };
  borderColor: string;
  borderWidth: number;
  borderStyle: BorderStyle;
  radius: number;
  shadow: ShadowStyle;
}

export interface VideoObject extends BaseObject {
  type: 'video';
  src: string;
  assetId?: string;
  /** Optional still shown before playback (and in thumbnails). */
  poster: string;
  fit: ObjectFit;
  radius: number;
  autoplay: boolean;
  loop: boolean;
  muted: boolean;
  /** 0–1. Ignored while muted. */
  volume: number;
  borderColor: string;
  borderWidth: number;
  shadow: ShadowStyle;
  lockAspect: boolean;
}

export type PresentationObject = TextObject | ImageObject | ShapeObject | VideoObject;

/**
 * Patch accepted by the editor. Intersecting every object's partial shape means
 * a caller can send type-specific properties without losing type checking; the
 * reducer only applies the fields that make sense for the live object.
 */
export type PresentationObjectPatch = Omit<Partial<TextObject>, 'shadow'> &
  Omit<Partial<ImageObject>, 'shadow'> &
  Omit<Partial<ShapeObject>, 'shadow'> &
  Omit<Partial<VideoObject>, 'shadow'> & {
    /** Text objects use a boolean; media and shapes use a full shadow style. */
    shadow?: boolean | ShadowStyle;
  };

/* ────────────────────────────── background ────────────────────────────── */

export type BackgroundType = 'color' | 'gradient' | 'image' | 'video';

export interface PresentationBackground {
  type: BackgroundType;
  color: string;
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number;
  /** Image or video source; prefer `assetId` for local media. */
  src: string;
  assetId?: string;
  /** Layer opacity 0–1. */
  opacity: number;
  fit: ObjectFit;
  /** Blur in logical pixels (images only). */
  blur: number;
}

/* ────────────────────────────── slides ────────────────────────────── */

export type PresentationTransition = 'cut' | 'fade' | 'dissolve' | 'slide' | 'zoom';

export interface PresentationSlide {
  id: string;
  name: string;
  background: PresentationBackground;
  objects: PresentationObject[];
  transition: PresentationTransition;
  transitionMs: number;
  /** Seconds before auto-advance when this presentation is played; 0 = manual. */
  autoAdvanceSeconds: number;
  notes: string;
}

/* ────────────────────────────── themes ────────────────────────────── */

export interface PresentationTheme {
  id: string;
  name: string;
  background: PresentationBackground;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  accentAltColor: string;
  headingFont: string;
  bodyFont: string;
  headingSize: number;
  bodySize: number;
}

/* ────────────────────────────── document ────────────────────────────── */

export interface PresentationMetadata {
  author?: string;
  description?: string;
  tags?: string[];
}

export interface PresentationDocument {
  version: typeof PRESENTATION_VERSION;
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  canvas: { width: number; height: number };
  slides: PresentationSlide[];
  /** Base theme id, for showing which preset seeded the document. */
  themeId: string;
  /** Full theme snapshot so the document is self-contained. */
  theme: PresentationTheme;
  metadata: PresentationMetadata;
}

/* ───────────────────────── shared output payload ───────────────────────── */

/**
 * The immutable snapshot attached to a `Slide` when a presentation slide is
 * sent to Preview or Program. Output windows are separate renderers (and
 * separate windows); they receive everything they need without reading the
 * editor's live state. Editing the document afterwards deliberately does not
 * change what is already on air.
 */
export interface PresentationSlidePayload {
  presentationId: string;
  presentationTitle: string;
  slideId: string;
  slideName: string;
  width: number;
  height: number;
  background: PresentationBackground;
  objects: PresentationObject[];
}

/* ────────────────────────────── layouts ────────────────────────────── */

export type PresentationLayoutId =
  | 'blank'
  | 'title'
  | 'title-content'
  | 'two-column'
  | 'image-caption'
  | 'full-image'
  | 'quote'
  | 'announcement'
  | 'scripture'
  | 'lower-third';

export interface PresentationLayout {
  id: PresentationLayoutId;
  name: string;
  description: string;
  /** Build layout objects for a document's canvas and theme. */
  build: (canvas: { width: number; height: number }, theme: PresentationTheme) => PresentationObject[];
}

export const MIN_OBJECT_SIZE = 12;
export const MAX_HISTORY = 80;
