import {
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  ImageCrop,
  ImageObject,
  MIN_OBJECT_SIZE,
  PresentationBackground,
  PresentationDocument,
  PresentationLayoutId,
  PresentationLayout,
  PresentationObject,
  PresentationSlide,
  PresentationTheme,
  PRESENTATION_VERSION,
  ShapeObject,
  ShadowStyle,
  TextObject,
  VideoObject
} from './types';

/* ────────────────────────────── helpers ────────────────────────────── */

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const int = (value: unknown, fallback: number): number => Math.round(num(value, fallback));
const str = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

export function emptyShadow(enabled = false): ShadowStyle {
  return { enabled, color: 'rgba(0,0,0,0.55)', blur: 18, offsetX: 0, offsetY: 10 };
}

export function defaultCrop(): ImageCrop {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

export function makeBackground(patch: Partial<PresentationBackground> = {}): PresentationBackground {
  return {
    type: 'gradient',
    color: '#0b1120',
    gradientFrom: '#0f172a',
    gradientTo: '#020617',
    gradientAngle: 135,
    src: '',
    assetId: undefined,
    opacity: 1,
    fit: 'cover',
    blur: 0,
    ...patch
  };
}

/* ────────────────────────────── themes ────────────────────────────── */

const baseTheme = (id: string, name: string, patch: Partial<PresentationTheme>): PresentationTheme => ({
  id,
  name,
  background: makeBackground(),
  textColor: '#f8fafc',
  mutedColor: '#94a3b8',
  accentColor: '#6366f1',
  accentAltColor: '#22d3ee',
  headingFont: 'Inter',
  bodyFont: 'Inter',
  headingSize: 96,
  bodySize: 52,
  ...patch
});

export const DEFAULT_PRESENTATION_THEMES: PresentationTheme[] = [
  baseTheme('midnight', 'Midnight', {
    background: makeBackground({ gradientFrom: '#0f172a', gradientTo: '#020617' })
  }),
  baseTheme('grace', 'Grace', {
    background: makeBackground({ gradientFrom: '#1c1917', gradientTo: '#0c0a09' }),
    textColor: '#faf5ef',
    mutedColor: '#d6c7b0',
    accentColor: '#d4a853',
    accentAltColor: '#b45309',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter'
  }),
  baseTheme('aurora', 'Aurora', {
    background: makeBackground({ gradientFrom: '#1e1b4b', gradientTo: '#0f172a' }),
    accentColor: '#a855f7',
    accentAltColor: '#38bdf8',
    headingFont: 'Outfit',
    bodyFont: 'Inter'
  }),
  baseTheme('slate', 'Slate', {
    background: makeBackground({ gradientFrom: '#1f2937', gradientTo: '#0b1120' }),
    accentColor: '#38bdf8',
    accentAltColor: '#f472b6'
  }),
  baseTheme('sunrise', 'Sunrise', {
    background: makeBackground({ gradientFrom: '#431407', gradientTo: '#1c1917' }),
    textColor: '#fff7ed',
    mutedColor: '#fdba74',
    accentColor: '#fb923c',
    accentAltColor: '#fbbf24',
    headingFont: 'Montserrat',
    bodyFont: 'Inter'
  }),
  baseTheme('forest', 'Forest', {
    background: makeBackground({ gradientFrom: '#052e16', gradientTo: '#021a0d' }),
    textColor: '#f0fdf4',
    mutedColor: '#86efac',
    accentColor: '#22c55e',
    accentAltColor: '#a3e635',
    headingFont: 'Outfit',
    bodyFont: 'Inter'
  }),
  baseTheme('parchment', 'Parchment', {
    background: makeBackground({ gradientFrom: '#f5f0e6', gradientTo: '#e7dfd0' }),
    textColor: '#1c1917',
    mutedColor: '#57534e',
    accentColor: '#b45309',
    accentAltColor: '#047857',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter'
  })
];

export const DEFAULT_PRESENTATION_THEME = DEFAULT_PRESENTATION_THEMES[0];

export function getPresentationTheme(themeId: string | undefined | null): PresentationTheme {
  return (
    DEFAULT_PRESENTATION_THEMES.find(theme => theme.id === themeId) || DEFAULT_PRESENTATION_THEME
  );
}

/* ────────────────────────────── object factories ────────────────────────────── */

export function createTextObject(
  patch: Partial<TextObject> = {},
  theme: PresentationTheme = DEFAULT_PRESENTATION_THEME
): TextObject {
  return {
    id: createId('obj'),
    type: 'text',
    name: 'Text',
    x: 260,
    y: 400,
    width: 1400,
    height: 280,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 1,
    content: 'Your text',
    fontFamily: theme.bodyFont,
    fontSize: theme.bodySize,
    fontWeight: 500,
    italic: false,
    underline: false,
    strikethrough: false,
    color: theme.textColor,
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.3,
    letterSpacing: 0,
    textTransform: 'none',
    backgroundColor: '#000000',
    backgroundOpacity: 0,
    outlineColor: '#000000',
    outlineWidth: 0,
    shadow: false,
    shadowColor: 'rgba(0,0,0,0.65)',
    shadowBlur: 18,
    shadowOffsetX: 0,
    shadowOffsetY: 8,
    padding: 24,
    wrap: true,
    autoFit: true,
    overflow: 'clip',
    radius: 0,
    ...patch
  };
}

export function createImageObject(
  patch: Partial<ImageObject> = {},
  theme: PresentationTheme = DEFAULT_PRESENTATION_THEME
): ImageObject {
  return {
    id: createId('obj'),
    type: 'image',
    name: 'Image',
    x: 560,
    y: 260,
    width: 800,
    height: 560,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 1,
    src: '',
    assetId: undefined,
    fit: 'cover',
    crop: defaultCrop(),
    radius: 12,
    borderColor: theme.accentColor,
    borderWidth: 0,
    borderStyle: 'solid',
    shadow: emptyShadow(false),
    lockAspect: true,
    ...patch
  };
}

export function createShapeObject(
  patch: Partial<ShapeObject> = {},
  theme: PresentationTheme = DEFAULT_PRESENTATION_THEME
): ShapeObject {
  return {
    id: createId('obj'),
    type: 'shape',
    name: 'Shape',
    x: 660,
    y: 720,
    width: 600,
    height: 14,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 0,
    shape: 'rect',
    fill: theme.accentColor,
    gradient: { enabled: false, from: theme.accentColor, to: theme.accentAltColor, angle: 90 },
    borderColor: '#ffffff',
    borderWidth: 0,
    borderStyle: 'solid',
    radius: 4,
    shadow: emptyShadow(false),
    ...patch
  };
}

export function createVideoObject(
  patch: Partial<VideoObject> = {},
  theme: PresentationTheme = DEFAULT_PRESENTATION_THEME
): VideoObject {
  return {
    id: createId('obj'),
    type: 'video',
    name: 'Video',
    x: 560,
    y: 260,
    width: 800,
    height: 450,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 1,
    src: '',
    assetId: undefined,
    poster: '',
    fit: 'contain',
    radius: 12,
    autoplay: true,
    loop: true,
    muted: true,
    volume: 1,
    borderColor: theme.accentColor,
    borderWidth: 0,
    shadow: emptyShadow(false),
    lockAspect: true,
    ...patch
  };
}

/* ────────────────────────────── slides & documents ────────────────────────────── */

export function createSlide(
  index: number,
  theme: PresentationTheme = DEFAULT_PRESENTATION_THEME
): PresentationSlide {
  return {
    id: createId('slide'),
    name: `Slide ${index + 1}`,
    background: { ...theme.background },
    objects: [],
    transition: 'fade',
    transitionMs: 400,
    autoAdvanceSeconds: 0,
    notes: ''
  };
}

export function createPresentation(
  title = 'Untitled presentation',
  theme: PresentationTheme = DEFAULT_PRESENTATION_THEME
): PresentationDocument {
  const now = Date.now();
  return {
    version: PRESENTATION_VERSION,
    id: createId('pres'),
    title,
    createdAt: now,
    updatedAt: now,
    canvas: { width: DEFAULT_CANVAS_WIDTH, height: DEFAULT_CANVAS_HEIGHT },
    slides: [createSlide(0, theme)],
    themeId: theme.id,
    theme: { ...theme, background: { ...theme.background } },
    metadata: {}
  };
}

/* ────────────────────────────── normalisation ────────────────────────────── */

function normaliseBackground(input: unknown): PresentationBackground {
  const raw = (input || {}) as Partial<PresentationBackground>;
  const types: PresentationBackground['type'][] = ['color', 'gradient', 'image', 'video'];
  return makeBackground({
    type: types.includes(raw.type as PresentationBackground['type'])
      ? (raw.type as PresentationBackground['type'])
      : 'color',
    color: str(raw.color, '#0b1120'),
    gradientFrom: str(raw.gradientFrom, '#0f172a'),
    gradientTo: str(raw.gradientTo, '#020617'),
    gradientAngle: num(raw.gradientAngle, 135),
    src: str(raw.src, ''),
    assetId: typeof raw.assetId === 'string' ? raw.assetId : undefined,
    opacity: clamp(num(raw.opacity, 1), 0, 1),
    fit: raw.fit === 'contain' || raw.fit === 'fill' ? raw.fit : 'cover',
    blur: clamp(num(raw.blur, 0), 0, 80)
  });
}

function normaliseShadow(input: unknown): ShadowStyle {
  const raw = (input || {}) as Partial<ShadowStyle>;
  return {
    enabled: bool(raw.enabled, false),
    color: str(raw.color, 'rgba(0,0,0,0.55)'),
    blur: clamp(num(raw.blur, 18), 0, 200),
    offsetX: clamp(num(raw.offsetX, 0), -200, 200),
    offsetY: clamp(num(raw.offsetY, 10), -200, 200)
  };
}

function normaliseCrop(input: unknown): ImageCrop {
  const raw = (input || {}) as Partial<ImageCrop>;
  return {
    top: clamp(num(raw.top, 0), 0, 45),
    right: clamp(num(raw.right, 0), 0, 45),
    bottom: clamp(num(raw.bottom, 0), 0, 45),
    left: clamp(num(raw.left, 0), 0, 45)
  };
}

function baseObject(input: Record<string, unknown>, fallbackName: string) {
  const width = Math.max(MIN_OBJECT_SIZE, num(input.width, 400));
  const height = Math.max(MIN_OBJECT_SIZE, num(input.height, 200));
  return {
    id: str(input.id, createId('obj')),
    name: str(input.name, fallbackName),
    x: num(input.x, 0),
    y: num(input.y, 0),
    width,
    height,
    rotation: num(input.rotation, 0),
    opacity: clamp(num(input.opacity, 1), 0, 1),
    visible: bool(input.visible, true),
    locked: bool(input.locked, false),
    zIndex: int(input.zIndex, 0),
    ...(typeof input.groupId === 'string' && input.groupId ? { groupId: input.groupId } : {})
  };
}

export function normaliseObject(input: unknown, theme: PresentationTheme): PresentationObject | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const type = raw.type;
  const base = baseObject(raw, type === 'image' ? 'Image' : type === 'shape' ? 'Shape' : type === 'video' ? 'Video' : 'Text');

  if (type === 'text') {
    return {
      ...base,
      type: 'text',
      content: str(raw.content, ''),
      fontFamily: str(raw.fontFamily, theme.bodyFont),
      fontSize: clamp(num(raw.fontSize, theme.bodySize), 4, 800),
      fontWeight: clamp(int(raw.fontWeight, 500), 100, 900),
      italic: bool(raw.italic, false),
      underline: bool(raw.underline, false),
      strikethrough: bool(raw.strikethrough, false),
      color: str(raw.color, theme.textColor),
      align: raw.align === 'left' || raw.align === 'right' ? raw.align : 'center',
      verticalAlign:
        raw.verticalAlign === 'top' || raw.verticalAlign === 'bottom' ? raw.verticalAlign : 'middle',
      lineHeight: clamp(num(raw.lineHeight, 1.3), 0.6, 4),
      letterSpacing: clamp(num(raw.letterSpacing, 0), -20, 80),
      textTransform:
        raw.textTransform === 'uppercase' || raw.textTransform === 'lowercase' || raw.textTransform === 'capitalize'
          ? raw.textTransform
          : 'none',
      backgroundColor: str(raw.backgroundColor, '#000000'),
      backgroundOpacity: clamp(num(raw.backgroundOpacity, 0), 0, 1),
      outlineColor: str(raw.outlineColor, '#000000'),
      outlineWidth: clamp(num(raw.outlineWidth, 0), 0, 30),
      shadow: bool(raw.shadow, false),
      shadowColor: str(raw.shadowColor, 'rgba(0,0,0,0.65)'),
      shadowBlur: clamp(num(raw.shadowBlur, 18), 0, 200),
      shadowOffsetX: clamp(num(raw.shadowOffsetX, 0), -200, 200),
      shadowOffsetY: clamp(num(raw.shadowOffsetY, 8), -200, 200),
      padding: clamp(num(raw.padding, 24), 0, 400),
      wrap: bool(raw.wrap, true),
      autoFit: bool(raw.autoFit, true),
      overflow: raw.overflow === 'visible' ? 'visible' : 'clip',
      radius: clamp(num(raw.radius, 0), 0, 500)
    };
  }

  if (type === 'image') {
    return {
      ...base,
      type: 'image',
      src: str(raw.src, ''),
      assetId: typeof raw.assetId === 'string' ? raw.assetId : undefined,
      fit: raw.fit === 'contain' || raw.fit === 'fill' ? raw.fit : 'cover',
      crop: normaliseCrop(raw.crop),
      radius: clamp(num(raw.radius, 12), 0, 500),
      borderColor: str(raw.borderColor, theme.accentColor),
      borderWidth: clamp(num(raw.borderWidth, 0), 0, 80),
      borderStyle:
        raw.borderStyle === 'dashed' || raw.borderStyle === 'dotted' ? raw.borderStyle : 'solid',
      shadow: normaliseShadow(raw.shadow),
      lockAspect: bool(raw.lockAspect, true)
    };
  }

  if (type === 'shape') {
    const shapes: ShapeObject['shape'][] = ['rect', 'ellipse', 'triangle', 'line', 'arrow', 'star'];
    return {
      ...base,
      type: 'shape',
      shape: shapes.includes(raw.shape as ShapeObject['shape']) ? (raw.shape as ShapeObject['shape']) : 'rect',
      fill: str(raw.fill, theme.accentColor),
      gradient: {
        enabled: bool((raw.gradient as Partial<ShapeObject['gradient']>)?.enabled, false),
        from: str((raw.gradient as Partial<ShapeObject['gradient']>)?.from, theme.accentColor),
        to: str((raw.gradient as Partial<ShapeObject['gradient']>)?.to, theme.accentAltColor),
        angle: num((raw.gradient as Partial<ShapeObject['gradient']>)?.angle, 90)
      },
      borderColor: str(raw.borderColor, '#ffffff'),
      borderWidth: clamp(num(raw.borderWidth, 0), 0, 80),
      borderStyle:
        raw.borderStyle === 'dashed' || raw.borderStyle === 'dotted' ? raw.borderStyle : 'solid',
      radius: clamp(num(raw.radius, 4), 0, 500),
      shadow: normaliseShadow(raw.shadow)
    };
  }

  if (type === 'video') {
    return {
      ...base,
      type: 'video',
      src: str(raw.src, ''),
      assetId: typeof raw.assetId === 'string' ? raw.assetId : undefined,
      poster: str(raw.poster, ''),
      fit: raw.fit === 'cover' || raw.fit === 'fill' ? raw.fit : 'contain',
      radius: clamp(num(raw.radius, 12), 0, 500),
      autoplay: bool(raw.autoplay, true),
      loop: bool(raw.loop, true),
      muted: bool(raw.muted, true),
      volume: clamp(num(raw.volume, 1), 0, 1),
      borderColor: str(raw.borderColor, theme.accentColor),
      borderWidth: clamp(num(raw.borderWidth, 0), 0, 80),
      shadow: normaliseShadow(raw.shadow),
      lockAspect: bool(raw.lockAspect, true)
    };
  }

  return null;
}

export function normaliseTheme(input: unknown): PresentationTheme {
  const raw = (input || {}) as Partial<PresentationTheme>;
  const fallback = getPresentationTheme(raw.id);
  if (!raw.id && !raw.name) return { ...fallback, background: { ...fallback.background } };
  return {
    ...fallback,
    ...raw,
    id: str(raw.id, fallback.id),
    name: str(raw.name, fallback.name),
    background: normaliseBackground(raw.background || fallback.background),
    textColor: str(raw.textColor, fallback.textColor),
    mutedColor: str(raw.mutedColor, fallback.mutedColor),
    accentColor: str(raw.accentColor, fallback.accentColor),
    accentAltColor: str(raw.accentAltColor, fallback.accentAltColor),
    headingFont: str(raw.headingFont, fallback.headingFont),
    bodyFont: str(raw.bodyFont, fallback.bodyFont),
    headingSize: clamp(num(raw.headingSize, fallback.headingSize), 8, 400),
    bodySize: clamp(num(raw.bodySize, fallback.bodySize), 8, 400)
  };
}

export function normaliseSlide(input: unknown, index: number, theme: PresentationTheme): PresentationSlide {
  const raw = (input || {}) as Partial<PresentationSlide>;
  const seen = new Set<string>();
  const objects: PresentationObject[] = [];
  (Array.isArray(raw.objects) ? raw.objects : []).forEach(item => {
    const object = normaliseObject(item, theme);
    if (!object) return;
    if (seen.has(object.id)) object.id = createId('obj');
    seen.add(object.id);
    objects.push(object);
  });
  objects.sort((a, b) => a.zIndex - b.zIndex);
  objects.forEach((object, order) => {
    object.zIndex = order;
  });
  const transitions = ['cut', 'fade', 'dissolve', 'slide', 'zoom'] as const;
  return {
    id: str(raw.id, createId('slide')),
    name: str(raw.name, `Slide ${index + 1}`),
    background: normaliseBackground(raw.background || theme.background),
    objects,
    transition: transitions.includes(raw.transition as (typeof transitions)[number])
      ? (raw.transition as PresentationSlide['transition'])
      : 'fade',
    transitionMs: clamp(num(raw.transitionMs, 400), 0, 10000),
    autoAdvanceSeconds: clamp(num(raw.autoAdvanceSeconds, 0), 0, 3600),
    notes: str(raw.notes, '')
  };
}

export function normalisePresentation(input: unknown): PresentationDocument {
  const raw = (input || {}) as Partial<PresentationDocument>;
  const theme = normaliseTheme(raw.theme || getPresentationTheme(raw.themeId));
  const width = clamp(num(raw.canvas?.width, DEFAULT_CANVAS_WIDTH), 320, 7680);
  const height = clamp(num(raw.canvas?.height, DEFAULT_CANVAS_HEIGHT), 240, 4320);
  const slides = (Array.isArray(raw.slides) ? raw.slides : []).map((slide, index) =>
    normaliseSlide(slide, index, theme)
  );
  if (slides.length === 0) slides.push(createSlide(0, theme));
  const seenSlides = new Set<string>();
  slides.forEach(slide => {
    if (seenSlides.has(slide.id)) slide.id = createId('slide');
    seenSlides.add(slide.id);
  });
  const now = Date.now();
  return {
    version: PRESENTATION_VERSION,
    id: str(raw.id, createId('pres')),
    title: str(raw.title, 'Untitled presentation').trim() || 'Untitled presentation',
    createdAt: num(raw.createdAt, now),
    updatedAt: num(raw.updatedAt, now),
    canvas: { width: Math.round(width), height: Math.round(height) },
    slides,
    themeId: str(raw.themeId, theme.id),
    theme,
    metadata: {
      author: typeof raw.metadata?.author === 'string' ? raw.metadata.author : undefined,
      description:
        typeof raw.metadata?.description === 'string' ? raw.metadata.description : undefined,
      tags: Array.isArray(raw.metadata?.tags)
        ? raw.metadata?.tags.filter((tag): tag is string => typeof tag === 'string')
        : undefined
    }
  };
}

/* ────────────────────────────── cloning ────────────────────────────── */

export function clonePresentation(source: PresentationDocument, title?: string): PresentationDocument {
  const now = Date.now();
  const groupMap = new Map<string, string>();
  return {
    ...source,
    id: createId('pres'),
    title: title ?? `${source.title} copy`,
    createdAt: now,
    updatedAt: now,
    theme: { ...source.theme, background: { ...source.theme.background } },
    slides: source.slides.map(slide => ({
      ...slide,
      id: createId('slide'),
      background: { ...slide.background },
      objects: slide.objects.map(object => {
        const next = { ...object, id: createId('obj') } as PresentationObject;
        if (object.groupId) {
          if (!groupMap.has(object.groupId)) groupMap.set(object.groupId, createId('group'));
          next.groupId = groupMap.get(object.groupId);
        }
        if (next.type === 'image' || next.type === 'video') {
          next.shadow = { ...next.shadow };
          if (next.type === 'image') next.crop = { ...next.crop };
        }
        if (next.type === 'shape') next.gradient = { ...next.gradient };
        return next;
      })
    }))
  };
}

export function cloneSlide(source: PresentationSlide): PresentationSlide {
  const groupMap = new Map<string, string>();
  return {
    ...source,
    id: createId('slide'),
    background: { ...source.background },
    objects: source.objects.map(object => {
      const next: PresentationObject = JSON.parse(JSON.stringify(object));
      next.id = createId('obj');
      if (object.groupId) {
        if (!groupMap.has(object.groupId)) groupMap.set(object.groupId, createId('group'));
        next.groupId = groupMap.get(object.groupId);
      }
      return next;
    })
  };
}

/* ────────────────────────────── canvas & theme operations ────────────────────────────── */

export function resizeDocumentCanvas(
  document: PresentationDocument,
  width: number,
  height: number,
  scaleContent = true
): PresentationDocument {
  const nextWidth = clamp(Math.round(width), 320, 7680);
  const nextHeight = clamp(Math.round(height), 240, 4320);
  const sx = nextWidth / document.canvas.width;
  const sy = nextHeight / document.canvas.height;
  if (!scaleContent) {
    return { ...document, canvas: { width: nextWidth, height: nextHeight } };
  }
  const fontScale = (sx + sy) / 2;
  return {
    ...document,
    canvas: { width: nextWidth, height: nextHeight },
    slides: document.slides.map(slide => ({
      ...slide,
      objects: slide.objects.map(object => {
        const scaled: PresentationObject = {
          ...object,
          x: object.x * sx,
          y: object.y * sy,
          width: Math.max(MIN_OBJECT_SIZE, object.width * sx),
          height: Math.max(MIN_OBJECT_SIZE, object.height * sy)
        };
        if (scaled.type === 'text') {
          scaled.fontSize = Math.max(4, scaled.fontSize * fontScale);
          scaled.padding *= fontScale;
          scaled.letterSpacing *= fontScale;
        }
        if (scaled.type === 'image' || scaled.type === 'video') scaled.radius *= fontScale;
        if (scaled.type === 'shape') scaled.radius *= fontScale;
        return scaled;
      })
    }))
  };
}

/**
 * Applies a theme palette to a document. When `restyle` is true the slide
 * backgrounds are replaced and colours/fonts that exactly matched the previous
 * theme are swapped to their new equivalents. Explicitly chosen object colours
 * are preserved, so applying a theme never silently destroys bespoke design.
 */
export function applyTheme(
  document: PresentationDocument,
  theme: PresentationTheme,
  restyle: boolean
): PresentationDocument {
  const previous = document.theme;
  const swap = (value: string, map: Map<string, string>) => map.get(value.toLowerCase()) || value;
  const colourMap = new Map<string, string>();
  colourMap.set(previous.textColor.toLowerCase(), theme.textColor);
  colourMap.set(previous.mutedColor.toLowerCase(), theme.mutedColor);
  colourMap.set(previous.accentColor.toLowerCase(), theme.accentColor);
  colourMap.set(previous.accentAltColor.toLowerCase(), theme.accentAltColor);
  const fontMap = new Map<string, string>();
  fontMap.set(previous.headingFont, theme.headingFont);
  fontMap.set(previous.bodyFont, theme.bodyFont);

  return {
    ...document,
    themeId: theme.id,
    theme: { ...theme, background: { ...theme.background } },
    slides: document.slides.map(slide => {
      if (!restyle) return slide;
      return {
        ...slide,
        background: { ...theme.background },
        objects: slide.objects.map(object => {
          if (object.type === 'text') {
            return {
              ...object,
              color: swap(object.color, colourMap),
              fontFamily: fontMap.get(object.fontFamily) || object.fontFamily
            };
          }
          if (object.type === 'shape') {
            return {
              ...object,
              fill: swap(object.fill, colourMap),
              gradient: {
                ...object.gradient,
                from: swap(object.gradient.from, colourMap),
                to: swap(object.gradient.to, colourMap)
              }
            };
          }
          return object;
        })
      };
    })
  };
}

export function applyBackgroundToAllSlides(
  document: PresentationDocument,
  background: PresentationBackground
): PresentationDocument {
  return {
    ...document,
    slides: document.slides.map(slide => ({ ...slide, background: { ...background } }))
  };
}

/** Convenience aspect presets used by the canvas inspector. */
export const CANVAS_PRESETS: { id: string; label: string; width: number; height: number }[] = [
  { id: '16:9', label: '16:9 · 1920×1080', width: 1920, height: 1080 },
  { id: '16:10', label: '16:10 · 1920×1200', width: 1920, height: 1200 },
  { id: '4:3', label: '4:3 · 1440×1080', width: 1440, height: 1080 },
  { id: '1:1', label: '1:1 · 1080×1080', width: 1080, height: 1080 },
  { id: '9:16', label: '9:16 · 1080×1920', width: 1080, height: 1920 },
  { id: '21:9', label: '21:9 · 2560×1080', width: 2560, height: 1080 }
];
