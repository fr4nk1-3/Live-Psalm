import { describe, expect, it } from 'vitest';
import {
  applyTheme,
  clonePresentation,
  createPresentation,
  createSlide,
  createTextObject,
  DEFAULT_PRESENTATION_THEMES,
  makeBackground,
  normalisePresentation,
  resizeDocumentCanvas
} from '../src/presentation/defaults';
import { PRESENTATION_LAYOUTS, applyLayoutToSlide, getLayout } from '../src/presentation/layouts';
import {
  alignObjects,
  arrangeObjects,
  distributeObjects,
  duplicateObjects,
  groupObjects,
  hitTest,
  selectionBounds,
  snapMove,
  ungroupObjects
} from '../src/presentation/geometry';
import {
  presentationPayload,
  presentationSlides,
  presentationToPlaylistItem,
  slidePlainText,
  toLiveSlide
} from '../src/presentation/bridge';
import { buildImagePdf, dataUrlToBytes } from '../src/presentation/pdf';
import { PresentationDocument, PresentationObject, PresentationSlide } from '../src/presentation/types';

function textObject(id: string, x: number, y: number, width = 200, height = 100): PresentationObject {
  return {
    ...createTextObject({ content: id }),
    id,
    name: id,
    x,
    y,
    width,
    height,
    zIndex: 0,
    rotation: 0
  };
}

describe('presentation document model', () => {
  it('creates a 1920x1080 document with one blank slide', () => {
    const document = createPresentation('Sunday');
    expect(document.title).toBe('Sunday');
    expect(document.canvas).toEqual({ width: 1920, height: 1080 });
    expect(document.slides).toHaveLength(1);
    expect(document.slides[0].objects).toEqual([]);
    expect(document.version).toBe(1);
  });

  it('normalises a minimal legacy document without losing compatibility', () => {
    const legacy = {
      id: 'pres-old',
      title: 'Old deck',
      slides: [
        {
          id: 'slide-old',
          content: 'legacy',
          backgroundUrl: 'image.jpg',
          objects: [
            { type: 'text', x: 10, y: 20, width: 300, height: 100, content: 'Hi' },
            { type: 'image', x: -20, y: 0, width: 100, height: 80, src: 'a.png' },
            { type: 'video', x: 0, y: 0, width: 100, height: 80 },
            { type: 'unknown', x: 0, y: 0, width: 100, height: 80 }
          ]
        }
      ]
    };
    const document = normalisePresentation(legacy);
    expect(document.id).toBe('pres-old');
    expect(document.title).toBe('Old deck');
    expect(document.canvas).toEqual({ width: 1920, height: 1080 });
    expect(document.slides).toHaveLength(1);
    expect(document.slides[0].objects).toHaveLength(3);
    expect(document.slides[0].objects.every(object => object.id)).toBe(true);
    const text = document.slides[0].objects[0];
    expect(text.type).toBe('text');
    if (text.type === 'text') {
      expect(text.fontFamily).toBe(document.theme.bodyFont);
      expect(text.autoFit).toBe(true);
      expect(text.align).toBe('center');
    }
    expect(document.slides[0].objects.map(object => object.zIndex)).toEqual([0, 1, 2]);
  });

  it('fixes duplicate object ids and empty slide lists', () => {
    const document = normalisePresentation({
      slides: [
        {
          objects: [
            { id: 'same', type: 'text', content: 'a' },
            { id: 'same', type: 'text', content: 'b' }
          ]
        }
      ]
    });
    expect(document.slides).toHaveLength(1);
    expect(new Set(document.slides[0].objects.map(object => object.id)).size).toBe(2);
  });

  it('clamps canvas dimensions into the supported range', () => {
    const document = normalisePresentation({ canvas: { width: 50, height: 999999 } });
    expect(document.canvas.width).toBe(320);
    expect(document.canvas.height).toBe(4320);
  });

  it('scales objects when the canvas is resized', () => {
    const document = createPresentation('Scale');
    const slide = document.slides[0];
    slide.objects = [textObject('a', 100, 100, 400, 200)];
    slide.objects[0].type = 'text';
    if (slide.objects[0].type === 'text') slide.objects[0].fontSize = 100;
    const resized = resizeDocumentCanvas(document, 960, 540, true);
    const object = resized.slides[0].objects[0];
    expect(object.x).toBe(50);
    expect(object.y).toBe(50);
    expect(object.width).toBe(200);
    expect(object.height).toBe(100);
    if (object.type === 'text') expect(object.fontSize).toBe(50);
  });

  it('clones a document with fresh identities for every slide and object', () => {
    const document = createPresentation('Clone');
    document.slides[0].objects = [textObject('a', 0, 0)];
    const copy = clonePresentation(document);
    expect(copy.id).not.toBe(document.id);
    expect(copy.slides[0].id).not.toBe(document.slides[0].id);
    expect(copy.slides[0].objects[0].id).not.toBe(document.slides[0].objects[0].id);
    expect(copy.title).toBe('Clone copy');
  });

  it('applies a theme palette without touching explicitly chosen colours', () => {
    const document = createPresentation('Theme', DEFAULT_PRESENTATION_THEMES[0]);
    const accentText = {
      ...createTextObject({ content: 'Accent' }, document.theme),
      color: document.theme.accentColor
    };
    const customText = {
      ...createTextObject({ content: 'Custom' }, document.theme),
      color: '#123456'
    };
    document.slides[0].objects = [accentText, customText];
    const grace = DEFAULT_PRESENTATION_THEMES.find(theme => theme.id === 'grace')!;
    const themed = applyTheme(document, grace, true);
    expect(themed.theme.id).toBe('grace');
    expect(themed.slides[0].background.gradientFrom).toBe(grace.background.gradientFrom);
    expect(themed.slides[0].objects[0].type).toBe('text');
    if (themed.slides[0].objects[0].type === 'text') {
      expect(themed.slides[0].objects[0].color).toBe(grace.accentColor);
      expect(themed.slides[0].objects[0].fontFamily).toBe(grace.bodyFont);
    }
    if (themed.slides[0].objects[1].type === 'text') {
      expect(themed.slides[0].objects[1].color).toBe('#123456');
    }
  });
});

describe('layouts', () => {
  it('exposes the required layout presets', () => {
    const ids = PRESENTATION_LAYOUTS.map(layout => layout.id);
    for (const id of [
      'blank',
      'title',
      'title-content',
      'two-column',
      'image-caption',
      'full-image',
      'quote',
      'announcement',
      'scripture',
      'lower-third'
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('builds visible, valid objects inside the canvas for every layout', () => {
    const document = createPresentation('Layouts');
    for (const layout of PRESENTATION_LAYOUTS) {
      const objects = layout.build(document.canvas, document.theme);
      for (const object of objects) {
        expect(object.width).toBeGreaterThan(0);
        expect(object.height).toBeGreaterThan(0);
        expect(object.x).toBeGreaterThanOrEqual(0);
        expect(object.y).toBeGreaterThanOrEqual(0);
        expect(object.x + object.width).toBeLessThanOrEqual(document.canvas.width + 1);
        expect(object.y + object.height).toBeLessThanOrEqual(document.canvas.height + 1);
        expect(object.id).toBeTruthy();
        expect(object.visible).toBe(true);
      }
      expect(new Set(objects.map(object => object.id)).size).toBe(objects.length);
    }
  });

  it('merges a layout with existing objects and can replace them', () => {
    const document = createPresentation('Merge');
    const base: PresentationSlide = {
      ...createSlide(0, document.theme),
      objects: [textObject('keep', 40, 40, 300, 100)]
    };
    const merged = applyLayoutToSlide(base, 'title-content', document.canvas, document.theme, false);
    expect(merged.objects.length).toBe(1 + getLayout('title-content').build(document.canvas, document.theme).length);
    expect(merged.objects.some(object => object.id === 'keep')).toBe(true);
    const replaced = applyLayoutToSlide(base, 'title-content', document.canvas, document.theme, true);
    expect(replaced.objects.some(object => object.id === 'keep')).toBe(false);
    expect(replaced.objects.length).toBeGreaterThan(1);
  });
});

describe('object geometry', () => {
  it('reports the bounding box of a multi-selection', () => {
    const bounds = selectionBounds([textObject('a', 10, 20, 100, 50), textObject('b', 60, 100, 200, 40)]);
    expect(bounds).toEqual({ x: 10, y: 20, width: 250, height: 120 });
  });

  it('snaps a moving object to a sibling centre and the canvas centre', () => {
    const moving = textObject('moving', 190, 40, 100, 100);
    const sibling = textObject('sibling', 1000, 500, 200, 100);
    const result = snapMove(['moving'], [moving, sibling], 720, 0, {
      canvas: { width: 1920, height: 1080 },
      others: [sibling],
      snapToGrid: false,
      gridSize: 40,
      snapToObjects: true,
      threshold: 8,
      equalSpacing: false
    });
    // Centre of the moving box (240 + 720 = 960) is exactly the canvas centre.
    expect(result.dx).toBeCloseTo(720, 0);
    expect(result.guides.some(guide => guide.position === 960)).toBe(true);
  });

  it('aligns and distributes objects', () => {
    const objects = [
      textObject('a', 0, 0, 100, 50),
      textObject('b', 150, 10, 50, 50),
      textObject('c', 400, 20, 100, 50)
    ];
    const aligned = alignObjects(objects, ['a', 'b', 'c'], { width: 1000, height: 1000 }, 'left', 'canvas');
    expect(aligned.map(object => object.x)).toEqual([0, 0, 0]);
    const distributed = distributeObjects(objects, ['a', 'b', 'c'], 'horizontal');
    const sorted = [...distributed].sort((a, b) => a.x - b.x);
    const gapOne = sorted[1].x - (sorted[0].x + sorted[0].width);
    const gapTwo = sorted[2].x - (sorted[1].x + sorted[1].width);
    expect(Math.abs(gapOne - gapTwo)).toBeLessThanOrEqual(1);
  });

  it('reorders objects and keeps unique z-indexes', () => {
    const objects = [
      textObject('a', 0, 0),
      textObject('b', 0, 0),
      textObject('c', 0, 0)
    ].map((object, index) => ({ ...object, zIndex: index }));
    const toFront = arrangeObjects(objects, ['a'], 'front');
    expect(toFront.map(object => object.id)).toEqual(['b', 'c', 'a']);
    expect(toFront.map(object => object.zIndex)).toEqual([0, 1, 2]);
    const toBack = arrangeObjects(objects, ['c'], 'back');
    expect(toBack.map(object => object.id)).toEqual(['c', 'a', 'b']);
  });

  it('duplicates, groups and ungroups objects', () => {
    const objects = [textObject('a', 0, 0), textObject('b', 0, 0)];
    const { objects: duplicated, newIds } = duplicateObjects(objects, ['a', 'b']);
    expect(duplicated).toHaveLength(4);
    expect(newIds).toHaveLength(2);
    expect(new Set(duplicated.map(object => object.id)).size).toBe(4);
    const grouped = groupObjects(duplicated, newIds);
    const groupId = grouped.find(object => object.id === newIds[0])?.groupId;
    expect(groupId).toBeTruthy();
    expect(grouped.find(object => object.id === newIds[1])?.groupId).toBe(groupId);
    const ungrouped = ungroupObjects(grouped, newIds);
    expect(ungrouped.find(object => object.id === newIds[0])?.groupId).toBeUndefined();
  });

  it('hit-tests rotated objects in their local space', () => {
    const object = { ...textObject('rot', 100, 100, 200, 100), rotation: 90 };
    expect(hitTest([object], 200, 200)).not.toBeNull();
    expect(hitTest([object], 100, 100)).toBeNull();
  });
});

describe('live slide bridge', () => {
  it('converts a presentation slide into a normal Slide with an immutable payload', () => {
    const document = createPresentation('Bridge');
    const slide = document.slides[0];
    slide.objects = [
      { ...createTextObject({ content: 'First line' }), zIndex: 0 },
      { ...createTextObject({ content: 'Second line' }), zIndex: 1 }
    ];
    slide.name = 'Welcome';
    slide.notes = 'Speaker note';
    const live = toLiveSlide(document, slide);
    expect(live.id).toContain(document.id);
    expect(live.title).toBe('Welcome');
    expect(live.subtitle).toBe('Bridge');
    expect(live.speakerNotes).toBe('Speaker note');
    expect(live.presentation?.objects).toHaveLength(2);
    expect(live.content).toBe('First line\n\nSecond line');
    expect(slidePlainText(slide)).toBe('First line\n\nSecond line');
    if (live.presentation) {
      live.presentation.objects.length = 0;
      expect(presentationPayload(document, slide).objects).toHaveLength(2);
    }
  });

  it('maps picture backgrounds to the legacy slide fields', () => {
    const document = createPresentation('BG');
    const slide = { ...document.slides[0] };
    slide.background = makeBackground({
      type: 'image',
      src: 'https://example.test/bg.jpg',
      opacity: 0.8
    });
    const live = toLiveSlide(document, slide);
    expect(live.backgroundUrl).toBe('https://example.test/bg.jpg');
    expect(live.backgroundType).toBe('image');
  });

  it('builds a normal presentation service item from a saved document', () => {
    const document = createPresentation('Sunday Slides');
    document.slides[0].objects = [
      { ...createTextObject({ content: 'Welcome church' }), zIndex: 0 }
    ];
    const item = presentationToPlaylistItem(document);
    expect(item.type).toBe('presentation');
    expect(item.title).toBe('Sunday Slides');
    expect(item.presentationId).toBe(document.id);
    expect(item.slides).toHaveLength(1);
    expect(item.slides[0].presentation?.presentationId).toBe(document.id);
    expect(item.slides[0].presentation?.objects).toHaveLength(1);
    expect(presentationSlides(document)).toHaveLength(1);

    const refreshed = presentationToPlaylistItem(document, 'item-existing');
    expect(refreshed.id).toBe('item-existing');
  });
});

describe('PDF export writer', () => {
  it('writes a valid PDF header, page tree, cross-reference table and trailer', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = buildImagePdf([
      { widthPt: 960, heightPt: 540, pixelWidth: 1920, pixelHeight: 1080, jpeg },
      { widthPt: 960, heightPt: 540, pixelWidth: 1920, pixelHeight: 1080, jpeg }
    ]);
    const buffer = new Uint8Array(await pdf.arrayBuffer());
    const text = new TextDecoder('latin1').decode(buffer);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Type /Catalog');
    expect(text).toContain('/Count 2');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);

    const startxref = Number(text.match(/startxref\s+(\d+)/)?.[1]);
    expect(Number.isFinite(startxref)).toBe(true);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');

    const table = text.slice(startxref);
    const count = Number(table.match(/0\s+(\d+)/)?.[1]);
    expect(count).toBe(9); // nine xref entries: the free entry plus 8 objects
    const entries = table.match(/^\d{10} \d{5} [nf] $/gm) || [];
    expect(entries.length).toBe(count);
    const offsets = entries.slice(1).map(entry => Number(entry.slice(0, 10)));
    offsets.forEach((offset, index) => {
      expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
  });

  it('decodes a base64 JPEG data URL', () => {
    const bytes = dataUrlToBytes('data:image/jpeg;base64,/9j/2Q==');
    expect(Array.from(bytes)).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });
});

describe('presentation document type smoke test', () => {
  it('keeps slides serialisable as JSON (localStorage persistence shape)', () => {
    const document: PresentationDocument = createPresentation('Serialise');
    document.slides[0].objects = [textObject('a', 1, 2)];
    const restored = normalisePresentation(JSON.parse(JSON.stringify(document)));
    expect(restored).toEqual(document);
  });
});
