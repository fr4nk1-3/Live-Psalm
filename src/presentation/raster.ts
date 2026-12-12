import type { MediaAsset } from '../types/presentation';
import { resolveMediaUrl } from './assets';
import { withAlpha } from './color';
import { buildImagePdf, dataUrlToBytes } from './pdf';
import {
  PresentationBackground,
  PresentationDocument,
  PresentationObject,
  ShapeObject,
  TextObject
} from './types';

/**
 * Canvas rasteriser for the parts of the editor that need pixels rather than
 * DOM: slide thumbnails, PNG export and the PDF exporter.
 *
 * The DOM renderer remains the visible truth in the editor and on outputs; this
 * painter mirrors the same object model so exported media matches the design.
 */

interface RasterSource {
  width: number;
  height: number;
  background: PresentationBackground;
  objects: PresentationObject[];
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
const loadedImages = new Map<string, HTMLImageElement>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  const cached = imageCache.get(src);
  if (cached) return cached;
  const promise = new Promise<HTMLImageElement | null>(resolve => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => {
      loadedImages.set(src, image);
      resolve(image);
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

/**
 * Already-decoded image, or null while it loads. Scene compositing runs inside
 * a synchronous animation frame, so the live preview draws what is available
 * now and picks the image up on a later frame.
 */
function loadedImage(src: string): HTMLImageElement | null {
  const image = loadedImages.get(src);
  if (image) return image;
  void loadImage(src);
  return null;
}

function roundedPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.max(0, Math.min(radius, Math.min(width, height) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function applyBorderStyle(
  ctx: CanvasRenderingContext2D,
  style: 'solid' | 'dashed' | 'dotted',
  width: number
) {
  if (style === 'dashed') {
    const dash = Math.max(4, width * 2);
    ctx.setLineDash([dash, dash]);
  } else if (style === 'dotted') {
    const dot = Math.max(1, width);
    ctx.setLineDash([dot, Math.max(3, width * 2)]);
  } else {
    ctx.setLineDash([]);
  }
}

function gradientFor(  ctx: CanvasRenderingContext2D,
  angle: number,
  from: string,
  to: string,
  x: number,
  y: number,
  width: number,
  height: number
): CanvasGradient {
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const length = Math.abs(width * cos) + Math.abs(height * sin);
  const cx = x + width / 2;
  const cy = y + height / 2;
  const gradient = ctx.createLinearGradient(
    cx - (cos * length) / 2,
    cy - (sin * length) / 2,
    cx + (cos * length) / 2,
    cy + (sin * length) / 2
  );
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  return gradient;
}

function transformed(ctx: CanvasRenderingContext2D, object: PresentationObject, draw: () => void) {
  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, object.opacity));
  if (object.rotation) {
    const cx = object.x + object.width / 2;
    const cy = object.y + object.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((object.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  draw();
  ctx.restore();
}

/* ────────────────────────────── text ────────────────────────────── */

function transformText(text: string, transform: TextObject['textTransform']): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/(^|\s)(\S)/g, (_match, space: string, letter: string) => space + letter.toUpperCase());
  }
  return text;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  wrap: boolean
): string[] {
  const paragraphs = text.split('\n');
  if (!wrap) return paragraphs;
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
      // A single word can still be wider than the box; split it by characters.
      while (current && ctx.measureText(current).width > maxWidth && current.length > 1) {
        let cut = current.length - 1;
        while (cut > 1 && ctx.measureText(current.slice(0, cut)).width > maxWidth) cut -= 1;
        lines.push(current.slice(0, cut));
        current = current.slice(cut);
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function fontFor(object: TextObject, size: number): string {
  return `${object.italic ? 'italic ' : ''}${object.fontWeight} ${Math.max(
    1,
    size
  )}px "${object.fontFamily}", Inter, system-ui, sans-serif`;
}

function drawTextObject(ctx: CanvasRenderingContext2D, object: TextObject) {
  if (!object.content) return;
  const content = transformText(object.content, object.textTransform);
  const padding = Math.max(0, object.padding);
  const innerWidth = Math.max(4, object.width - padding * 2);
  const innerHeight = Math.max(4, object.height - padding * 2);
  const canFit = object.autoFit && object.wrap;
  const letterSpacing = object.letterSpacing;

  const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  const previousLetterSpacing = anyCtx.letterSpacing;

  const measure = (size: number) => {
    ctx.font = fontFor(object, size);
    anyCtx.letterSpacing = `${letterSpacing}px`;
    return wrapText(ctx, content, innerWidth, object.wrap);
  };

  let fontSize = object.fontSize;
  let lines = measure(fontSize);
  if (canFit) {
    const lineHeight = fontSize * object.lineHeight;
    if (lines.length * lineHeight > innerHeight) {
      let low = Math.max(2, fontSize * 0.15);
      let high = fontSize;
      for (let iteration = 0; iteration < 14; iteration += 1) {
        const middle = (low + high) / 2;
        const nextLines = measure(middle);
        if (nextLines.length * middle * object.lineHeight <= innerHeight) {
          low = middle;
          fontSize = middle;
          lines = nextLines;
        } else {
          high = middle;
        }
      }
      ctx.font = fontFor(object, fontSize);
      anyCtx.letterSpacing = `${letterSpacing}px`;
      lines = wrapText(ctx, content, innerWidth, object.wrap);
    }
  }

  if (object.backgroundOpacity > 0) {
    roundedPath(ctx, object.x, object.y, object.width, object.height, object.radius);
    ctx.fillStyle = withAlpha(object.backgroundColor, object.backgroundOpacity);
    ctx.fill();
  }

  const lineHeight = fontSize * object.lineHeight;
  const blockHeight = lines.length * lineHeight;
  const contentTop = object.y + padding;
  const blockTop =
    object.verticalAlign === 'top'
      ? contentTop
      : object.verticalAlign === 'bottom'
      ? contentTop + innerHeight - blockHeight
      : contentTop + (innerHeight - blockHeight) / 2;

  const x =
    object.align === 'left'
      ? object.x + padding
      : object.align === 'right'
      ? object.x + object.width - padding
      : object.x + object.width / 2;

  ctx.save();
  ctx.font = fontFor(object, fontSize);
  anyCtx.letterSpacing = `${letterSpacing}px`;
  ctx.textAlign = object.align === 'left' ? 'left' : object.align === 'right' ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = object.color;
  ctx.strokeStyle = object.outlineColor;
  ctx.lineJoin = 'round';
  if (object.shadow) {
    ctx.shadowColor = object.shadowColor;
    ctx.shadowBlur = object.shadowBlur;
    ctx.shadowOffsetX = object.shadowOffsetX;
    ctx.shadowOffsetY = object.shadowOffsetY;
  }
  if (object.overflow === 'clip') {
    ctx.beginPath();
    ctx.rect(object.x, object.y, object.width, object.height);
    ctx.clip();
  }

  lines.forEach((line, index) => {
    const y = blockTop + lineHeight / 2 + index * lineHeight;
    if (object.outlineWidth > 0) {
      ctx.lineWidth = object.outlineWidth * 2;
      ctx.strokeText(line, x, y);
    }
    ctx.fillText(line, x, y);

    if (object.underline || object.strikethrough) {
      const width = ctx.measureText(line).width;
      const left = object.align === 'left' ? x : object.align === 'right' ? x - width : x - width / 2;
      const thickness = Math.max(1, fontSize * 0.055);
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = object.color;
      if (object.underline) {
        ctx.fillRect(left, y + fontSize * 0.42, width, thickness);
      }
      if (object.strikethrough) {
        ctx.fillRect(left, y - thickness / 2, width, thickness);
      }
      ctx.restore();
    }
  });

  if (previousLetterSpacing !== undefined) anyCtx.letterSpacing = previousLetterSpacing;
  ctx.restore();
}

/* ────────────────────────────── media ────────────────────────────── */

function drawImageInFrame(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  fit: 'cover' | 'contain' | 'fill',
  x: number,
  y: number,
  width: number,
  height: number,
  source?: { x: number; y: number; width: number; height: number }
) {
  const sx = source?.x ?? 0;
  const sy = source?.y ?? 0;
  const sw = source?.width ?? image.naturalWidth;
  const sh = source?.height ?? image.naturalHeight;
  if (sw <= 0 || sh <= 0) return;
  if (fit === 'fill') {
    ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
    return;
  }
  const scale =
    fit === 'cover' ? Math.max(width / sw, height / sh) : Math.min(width / sw, height / sh);
  const drawWidth = sw * scale;
  const drawHeight = sh * scale;
  ctx.drawImage(
    image,
    sx,
    sy,
    sw,
    sh,
    x + (width - drawWidth) / 2,
    y + (height - drawHeight) / 2,
    drawWidth,
    drawHeight
  );
}

async function drawImageObject(
  ctx: CanvasRenderingContext2D,
  object: Extract<PresentationObject, { type: 'image' }>,
  assets: Record<string, string>,
  mediaList?: MediaAsset[]
) {
  const url = resolveMediaUrl(object.src, object.assetId, assets, mediaList);
  const image = url ? await loadImage(url) : null;
  paintImageObject(ctx, object, image);
}

function paintImageObject(
  ctx: CanvasRenderingContext2D,
  object: Extract<PresentationObject, { type: 'image' }>,
  image: HTMLImageElement | null
) {
  const { x, y, width, height } = object;

  if (object.shadow.enabled) {
    ctx.save();
    ctx.shadowColor = object.shadow.color;
    ctx.shadowBlur = object.shadow.blur;
    ctx.shadowOffsetX = object.shadow.offsetX;
    ctx.shadowOffsetY = object.shadow.offsetY;
    roundedPath(ctx, x, y, width, height, object.radius);
    ctx.fillStyle = 'rgba(0,0,0,0.9)';
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  roundedPath(ctx, x, y, width, height, object.radius);
  ctx.clip();
  if (image) {
    const left = object.crop.left / 100;
    const right = object.crop.right / 100;
    const top = object.crop.top / 100;
    const bottom = object.crop.bottom / 100;
    drawImageInFrame(ctx, image, object.fit, x, y, width, height, {
      x: image.naturalWidth * left,
      y: image.naturalHeight * top,
      width: Math.max(1, image.naturalWidth * (1 - left - right)),
      height: Math.max(1, image.naturalHeight * (1 - top - bottom))
    });
  } else {
    ctx.fillStyle = '#141418';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `500 ${Math.max(16, Math.round(Math.min(width, height) * 0.08))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Image', x + width / 2, y + height / 2);
  }
  ctx.restore();

  if (object.borderWidth > 0) {
    ctx.save();
    roundedPath(ctx, x, y, width, height, object.radius);
    ctx.lineWidth = object.borderWidth;
    ctx.strokeStyle = object.borderColor;
    applyBorderStyle(ctx, object.borderStyle, object.borderWidth);
    ctx.stroke();
    ctx.restore();
  }
}

async function drawVideoObject(
  ctx: CanvasRenderingContext2D,
  object: Extract<PresentationObject, { type: 'video' }>,
  assets: Record<string, string>,
  mediaList?: MediaAsset[]
) {
  const poster = object.poster
    ? await loadImage(resolveMediaUrl(object.poster, undefined, assets, mediaList))
    : null;
  paintVideoObject(ctx, object, poster);
}

function paintVideoObject(
  ctx: CanvasRenderingContext2D,
  object: Extract<PresentationObject, { type: 'video' }>,
  poster: HTMLImageElement | null
) {
  const { x, y, width, height } = object;
  ctx.save();
  roundedPath(ctx, x, y, width, height, object.radius);
  ctx.clip();
  if (poster) {
    drawImageInFrame(ctx, poster, object.fit, x, y, width, height);
  } else {
    ctx.fillStyle = '#050507';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    const size = Math.min(width, height) * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + width / 2 - size * 0.35, y + height / 2 - size / 2);
    ctx.lineTo(x + width / 2 + size * 0.6, y + height / 2);
    ctx.lineTo(x + width / 2 - size * 0.35, y + height / 2 + size / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  if (object.borderWidth > 0) {
    roundedPath(ctx, x, y, width, height, object.radius);
    ctx.lineWidth = object.borderWidth;
    ctx.strokeStyle = object.borderColor;
    ctx.stroke();
  }
}

/* ────────────────────────────── shapes ────────────────────────────── */

function starPoints(x: number, y: number, width: number, height: number): [number, number][] {
  const cx = x + width / 2;
  const cy = y + height / 2;
  const outer = Math.min(width, height) / 2;
  const inner = outer * 0.42;
  const points: [number, number][] = [];
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return points;
}

function drawShapeObject(ctx: CanvasRenderingContext2D, object: ShapeObject) {
  const { x, y, width, height } = object;
  const fill = object.gradient.enabled
    ? gradientFor(ctx, object.gradient.angle, object.gradient.from, object.gradient.to, x, y, width, height)
    : object.fill;
  const shadowEnabled = object.shadow.enabled;
  if (shadowEnabled) {
    ctx.save();
    ctx.shadowColor = object.shadow.color;
    ctx.shadowBlur = object.shadow.blur;
    ctx.shadowOffsetX = object.shadow.offsetX;
    ctx.shadowOffsetY = object.shadow.offsetY;
  }

  if (object.shape === 'line') {
    const thickness = Math.max(2, object.borderWidth || 6);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y + height / 2 - thickness / 2, width, thickness);
    if (shadowEnabled) ctx.restore();
    return;
  }

  ctx.beginPath();
  if (object.shape === 'ellipse') {
    ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  } else if (object.shape === 'triangle') {
    ctx.moveTo(x + width / 2, y);
    ctx.lineTo(x + width, y + height);
    ctx.lineTo(x, y + height);
    ctx.closePath();
  } else if (object.shape === 'arrow') {
    const points: [number, number][] = [
      [x, y + height * 0.35],
      [x + width * 0.65, y + height * 0.35],
      [x + width * 0.65, y],
      [x + width, y + height * 0.5],
      [x + width * 0.65, y + height],
      [x + width * 0.65, y + height * 0.65],
      [x, y + height * 0.65]
    ];
    points.forEach(([px, py], index) => (index === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
  } else if (object.shape === 'star') {
    starPoints(x, y, width, height).forEach(([px, py], index) =>
      index === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)
    );
    ctx.closePath();
  } else {
    roundedPath(ctx, x, y, width, height, object.radius);
  }
  ctx.fillStyle = fill;
  ctx.fill();
  if (object.borderWidth > 0) {
    ctx.lineWidth = object.borderWidth;
    ctx.strokeStyle = object.borderColor;
    applyBorderStyle(ctx, object.borderStyle, object.borderWidth);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (shadowEnabled) ctx.restore();
}

/* ────────────────────────────── background ────────────────────────────── */

async function drawBackground(
  ctx: CanvasRenderingContext2D,
  background: PresentationBackground,
  width: number,
  height: number,
  assets: Record<string, string>,
  mediaList?: MediaAsset[]
) {
  if (background.type === 'gradient') {
    ctx.fillStyle = gradientFor(
      ctx,
      background.gradientAngle,
      background.gradientFrom,
      background.gradientTo,
      0,
      0,
      width,
      height
    );
    ctx.fillRect(0, 0, width, height);
    return;
  }
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, width, height);
  if (background.type !== 'image') return;
  const url = resolveMediaUrl(background.src, background.assetId, assets, mediaList);
  const image = url ? await loadImage(url) : null;
  if (!image) return;
  ctx.save();
  ctx.globalAlpha = background.opacity;
  if (background.blur > 0) {
    ctx.filter = `blur(${background.blur}px)`;
    ctx.translate(width / 2, height / 2);
    ctx.scale(1.04, 1.04);
    ctx.translate(-width / 2, -height / 2);
  }
  drawImageInFrame(ctx, image, background.fit, 0, 0, width, height);
  ctx.restore();
}

/* ────────────────────────────── public API ────────────────────────────── */

/**
 * Synchronous painter used by the broadcast scene compositor.
 *
 * Scene rendering happens inside one animation frame, so this variant draws
 * decoded images immediately and requests the rest; the compositor repaints on
 * the next frame and the image appears then. Text, shapes and gradients are
 * always complete.
 */
export function drawPresentationSlideIntoFrame(
  ctx: CanvasRenderingContext2D,
  payload: {
    width: number;
    height: number;
    background: PresentationBackground;
    objects: PresentationObject[];
  },
  frame: { x: number; y: number; width: number; height: number },
  fit: 'contain' | 'cover' | 'fill' = 'contain',
  assets: Record<string, string> = {}
) {
  if (payload.width <= 0 || payload.height <= 0) return;
  const scaleX = frame.width / payload.width;
  const scaleY = frame.height / payload.height;
  const scale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const drawWidth = payload.width * scale;
  const drawHeight = payload.height * scale;
  const offsetX = frame.x + (frame.width - drawWidth) / 2;
  const offsetY = frame.y + (frame.height - drawHeight) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x, frame.y, frame.width, frame.height);
  ctx.clip();
  ctx.translate(offsetX, offsetY);
  if (fit === 'fill') {
    ctx.scale(scaleX, scaleY);
  } else {
    ctx.scale(scale, scale);
  }

  const background = payload.background;
  if (background.type === 'gradient') {
    ctx.fillStyle = gradientFor(
      ctx,
      background.gradientAngle,
      background.gradientFrom,
      background.gradientTo,
      0,
      0,
      payload.width,
      payload.height
    );
    ctx.fillRect(0, 0, payload.width, payload.height);
  } else {
    ctx.fillStyle = background.color;
    ctx.fillRect(0, 0, payload.width, payload.height);
    if (background.type === 'image') {
      const url = resolveMediaUrl(background.src, background.assetId, assets);
      const image = url ? loadedImage(url) : null;
      if (image) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, background.opacity));
        if (background.blur > 0) {
          ctx.filter = `blur(${background.blur}px)`;
        }
        drawImageInFrame(ctx, image, background.fit, 0, 0, payload.width, payload.height);
        ctx.restore();
      }
    }
  }

  const ordered = [...payload.objects].filter(object => object.visible).sort((a, b) => a.zIndex - b.zIndex);
  for (const object of ordered) {
    transformed(ctx, object, () => {
      if (object.type === 'text') {
        drawTextObject(ctx, object);
      } else if (object.type === 'shape') {
        drawShapeObject(ctx, object);
      } else if (object.type === 'image') {
        const url = resolveMediaUrl(object.src, object.assetId, assets);
        paintImageObject(ctx, object, url ? loadedImage(url) : null);
      } else if (object.type === 'video') {
        const poster = object.poster
          ? resolveMediaUrl(object.poster, undefined, assets)
          : '';
        paintVideoObject(ctx, object, poster ? loadedImage(poster) : null);
      }
    });
  }

  ctx.restore();
}

export async function rasteriseSlide(
  slide: RasterSource,
  assets: Record<string, string>,
  mediaList?: MediaAsset[],
  scale = 1
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* fonts are best-effort for export */
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(slide.width * scale));
  canvas.height = Math.max(1, Math.round(slide.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(scale, scale);
  await drawBackground(ctx, slide.background, slide.width, slide.height, assets, mediaList);
  const ordered = [...slide.objects].filter(object => object.visible).sort((a, b) => a.zIndex - b.zIndex);
  for (const object of ordered) {
    transformed(ctx, object, () => {
      if (object.type === 'text') drawTextObject(ctx, object);
      else if (object.type === 'shape') drawShapeObject(ctx, object);
    });
    if (object.type === 'image') {
      await (async () => {
        ctx.save();
        ctx.globalAlpha *= Math.max(0, Math.min(1, object.opacity));
        if (object.rotation) {
          const cx = object.x + object.width / 2;
          const cy = object.y + object.height / 2;
          ctx.translate(cx, cy);
          ctx.rotate((object.rotation * Math.PI) / 180);
          ctx.translate(-cx, -cy);
        }
        await drawImageObject(ctx, object, assets, mediaList);
        ctx.restore();
      })();
    }
    if (object.type === 'video') {
      await (async () => {
        ctx.save();
        ctx.globalAlpha *= Math.max(0, Math.min(1, object.opacity));
        if (object.rotation) {
          const cx = object.x + object.width / 2;
          const cy = object.y + object.height / 2;
          ctx.translate(cx, cy);
          ctx.rotate((object.rotation * Math.PI) / 180);
          ctx.translate(-cx, -cy);
        }
        await drawVideoObject(ctx, object, assets, mediaList);
        ctx.restore();
      })();
    }
  }
  return canvas;
}

export function sanitiseFilename(value: string): string {
  return (
    value
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'presentation'
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('The slide could not be rendered.'))),
      type,
      quality
    );
  });
}

export async function exportSlidesAsPng(
  document: PresentationDocument,
  assets: Record<string, string>,
  mediaList?: MediaAsset[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const base = sanitiseFilename(document.title);
  for (let index = 0; index < document.slides.length; index += 1) {
    const slide = document.slides[index];
    const canvas = await rasteriseSlide(
      {
        width: document.canvas.width,
        height: document.canvas.height,
        background: slide.background,
        objects: slide.objects
      },
      assets,
      mediaList
    );
    const blob = await canvasToBlob(canvas, 'image/png');
    downloadBlob(blob, `${base}-${String(index + 1).padStart(2, '0')}-${sanitiseFilename(slide.name)}.png`);
    onProgress?.(index + 1, document.slides.length);
    await new Promise(resolve => window.setTimeout(resolve, 140));
  }
  return document.slides.length;
}

export async function exportPresentationPdf(
  document: PresentationDocument,
  assets: Record<string, string>,
  mediaList?: MediaAsset[],
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  const maxDimension = Math.max(document.canvas.width, document.canvas.height);
  const scale = maxDimension > 1920 ? 1920 / maxDimension : 1;
  const pages = [];
  for (let index = 0; index < document.slides.length; index += 1) {
    const slide = document.slides[index];
    const canvas = await rasteriseSlide(
      {
        width: document.canvas.width,
        height: document.canvas.height,
        background: slide.background,
        objects: slide.objects
      },
      assets,
      mediaList,
      scale
    );
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    pages.push({
      widthPt: Math.round((document.canvas.width * 72) / 144),
      heightPt: Math.round((document.canvas.height * 72) / 144),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      jpeg: dataUrlToBytes(jpegDataUrl)
    });
    onProgress?.(index + 1, document.slides.length);
  }
  const pdf = buildImagePdf(pages);
  downloadBlob(pdf, `${sanitiseFilename(document.title)}.pdf`);
}

/** Exports a single slide as a PNG blob (used by the slide context menu). */
export async function slidePngBlob(
  document: PresentationDocument,
  slideIndex: number,
  assets: Record<string, string>,
  mediaList?: MediaAsset[]
): Promise<Blob | null> {
  const slide = document.slides[slideIndex];
  if (!slide) return null;
  const canvas = await rasteriseSlide(
    {
      width: document.canvas.width,
      height: document.canvas.height,
      background: slide.background,
      objects: slide.objects
    },
    assets,
    mediaList
  );
  return canvasToBlob(canvas, 'image/png');
}
