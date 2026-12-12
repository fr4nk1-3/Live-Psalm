import {
  createImageObject,
  createShapeObject,
  createTextObject,
  createId
} from './defaults';
import {
  PresentationLayout,
  PresentationLayoutId,
  PresentationObject,
  PresentationSlide,
  PresentationTheme
} from './types';

/**
 * Layout presets.
 *
 * A layout is a *starting point*: every object is a normal, fully editable
 * object once applied. Applying a layout can merge with existing content or
 * replace it; the editor asks before discarding anything.
 */

type Canvas = { width: number; height: number };

const marginX = (canvas: Canvas) => Math.round(canvas.width * 0.0625);
const marginY = (canvas: Canvas) => Math.round(canvas.height * 0.0926);
const headingSize = (canvas: Canvas, theme: PresentationTheme) =>
  Math.round(theme.headingSize * (canvas.height / 1080));
const bodySize = (canvas: Canvas, theme: PresentationTheme) =>
  Math.round(theme.bodySize * (canvas.height / 1080));

function text(
  canvas: Canvas,
  theme: PresentationTheme,
  patch: Parameters<typeof createTextObject>[0]
) {
  return createTextObject(patch, theme);
}

function title(canvas: Canvas, theme: PresentationTheme, content: string) {
  return text(canvas, theme, {
    name: 'Title',
    content,
    x: marginX(canvas),
    y: Math.round(canvas.height * 0.16),
    width: canvas.width - marginX(canvas) * 2,
    height: Math.round(canvas.height * 0.24),
    fontFamily: theme.headingFont,
    fontSize: headingSize(canvas, theme),
    fontWeight: 700,
    color: theme.textColor,
    align: 'left',
    verticalAlign: 'bottom',
    textTransform: 'none',
    autoFit: true
  });
}

function body(
  canvas: Canvas,
  theme: PresentationTheme,
  content: string,
  patch: Parameters<typeof createTextObject>[0] = {}
) {
  return text(canvas, theme, {
    name: 'Body text',
    content,
    x: marginX(canvas),
    y: Math.round(canvas.height * 0.46),
    width: canvas.width - marginX(canvas) * 2,
    height: Math.round(canvas.height * 0.38),
    fontFamily: theme.bodyFont,
    fontSize: bodySize(canvas, theme),
    fontWeight: 400,
    color: theme.textColor,
    align: 'left',
    verticalAlign: 'top',
    lineHeight: 1.35,
    autoFit: true,
    ...patch
  });
}

function accentLine(canvas: Canvas, theme: PresentationTheme, patch: Parameters<typeof createShapeObject>[0] = {}) {
  return createShapeObject(
    {
      name: 'Accent rule',
      shape: 'rect',
      x: marginX(canvas),
      y: Math.round(canvas.height * 0.43),
      width: Math.round(canvas.width * 0.14),
      height: Math.max(6, Math.round(canvas.height * 0.006)),
      fill: theme.accentColor,
      radius: 999,
      ...patch
    },
    theme
  );
}

function imagePlaceholder(canvas: Canvas, theme: PresentationTheme, patch: Parameters<typeof createImageObject>[0] = {}) {
  return createImageObject(
    {
      name: 'Image',
      x: marginX(canvas),
      y: Math.round(canvas.height * 0.1),
      width: canvas.width - marginX(canvas) * 2,
      height: Math.round(canvas.height * 0.66),
      fit: 'cover',
      radius: Math.round(canvas.height * 0.02),
      ...patch
    },
    theme
  );
}

export const PRESENTATION_LAYOUTS: PresentationLayout[] = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'An empty slide. Nothing is added.',
    build: () => []
  },
  {
    id: 'title',
    name: 'Title slide',
    description: 'A large centred title with an accent rule and optional subtitle.',
    build: (canvas, theme) => [
      createTextObject(
        {
          name: 'Title',
          content: 'A new beginning',
          x: Math.round(canvas.width * 0.1),
          y: Math.round(canvas.height * 0.33),
          width: Math.round(canvas.width * 0.8),
          height: Math.round(canvas.height * 0.22),
          fontFamily: theme.headingFont,
          fontSize: headingSize(canvas, theme) * 1.25,
          fontWeight: 700,
          color: theme.textColor,
          align: 'center',
          verticalAlign: 'bottom',
          autoFit: true
        },
        theme
      ),
      createShapeObject(
        {
          name: 'Accent rule',
          x: Math.round(canvas.width * 0.42),
          y: Math.round(canvas.height * 0.59),
          width: Math.round(canvas.width * 0.16),
          height: Math.max(6, Math.round(canvas.height * 0.006)),
          fill: theme.accentColor,
          radius: 999
        },
        theme
      ),
      createTextObject(
        {
          name: 'Subtitle',
          content: 'Add a subtitle or speaker name',
          x: Math.round(canvas.width * 0.2),
          y: Math.round(canvas.height * 0.63),
          width: Math.round(canvas.width * 0.6),
          height: Math.round(canvas.height * 0.1),
          fontFamily: theme.bodyFont,
          fontSize: Math.round(bodySize(canvas, theme) * 0.8),
          fontWeight: 400,
          color: theme.mutedColor,
          align: 'center',
          verticalAlign: 'top',
          textTransform: 'uppercase',
          letterSpacing: 4,
          autoFit: true
        },
        theme
      )
    ]
  },
  {
    id: 'title-content',
    name: 'Title and content',
    description: 'A heading with a body area for notes or a passage.',
    build: (canvas, theme) => [
      title(canvas, theme, 'Heading'),
      accentLine(canvas, theme, { y: Math.round(canvas.height * 0.4) }),
      body(canvas, theme, 'Add the main content for this slide.')
    ]
  },
  {
    id: 'two-column',
    name: 'Two columns',
    description: 'A heading above two independent text columns.',
    build: (canvas, theme) => {
      const gap = Math.round(canvas.width * 0.04);
      const columnWidth = (canvas.width - marginX(canvas) * 2 - gap) / 2;
      return [
        title(canvas, theme, 'Two columns'),
        accentLine(canvas, theme, { y: Math.round(canvas.height * 0.4) }),
        body(canvas, theme, 'Left column', {
          name: 'Left column',
          x: marginX(canvas),
          y: Math.round(canvas.height * 0.46),
          width: columnWidth,
          height: Math.round(canvas.height * 0.38)
        }),
        body(canvas, theme, 'Right column', {
          name: 'Right column',
          x: marginX(canvas) + columnWidth + gap,
          y: Math.round(canvas.height * 0.46),
          width: columnWidth,
          height: Math.round(canvas.height * 0.38)
        })
      ];
    }
  },
  {
    id: 'image-caption',
    name: 'Image with caption',
    description: 'A large image with a caption underneath.',
    build: (canvas, theme) => [
      imagePlaceholder(canvas, theme, {
        y: Math.round(canvas.height * 0.08),
        height: Math.round(canvas.height * 0.68)
      }),
      text(canvas, theme, {
        name: 'Caption',
        content: 'Caption for the image',
        x: marginX(canvas),
        y: Math.round(canvas.height * 0.8),
        width: canvas.width - marginX(canvas) * 2,
        height: Math.round(canvas.height * 0.1),
        fontFamily: theme.bodyFont,
        fontSize: Math.round(bodySize(canvas, theme) * 0.85),
        fontWeight: 400,
        color: theme.mutedColor,
        align: 'left',
        verticalAlign: 'middle',
        autoFit: true
      })
    ]
  },
  {
    id: 'full-image',
    name: 'Full-screen image',
    description: 'A full-bleed image with no text.',
    build: (canvas, theme) => [
      imagePlaceholder(canvas, theme, {
        name: 'Background image',
        x: 0,
        y: 0,
        width: canvas.width,
        height: canvas.height,
        radius: 0
      })
    ]
  },
  {
    id: 'quote',
    name: 'Quote',
    description: 'A large quotation with an attribution.',
    build: (canvas, theme) => [
      text(canvas, theme, {
        name: 'Quote',
        content: '“Add the quotation here.”',
        x: Math.round(canvas.width * 0.13),
        y: Math.round(canvas.height * 0.24),
        width: Math.round(canvas.width * 0.74),
        height: Math.round(canvas.height * 0.44),
        fontFamily: theme.headingFont,
        fontSize: Math.round(headingSize(canvas, theme) * 0.8),
        fontWeight: 600,
        italic: true,
        color: theme.textColor,
        align: 'left',
        verticalAlign: 'middle',
        lineHeight: 1.25,
        autoFit: true
      }),
      createShapeObject(
        {
          name: 'Accent rule',
          x: Math.round(canvas.width * 0.13),
          y: Math.round(canvas.height * 0.74),
          width: Math.round(canvas.width * 0.08),
          height: Math.max(6, Math.round(canvas.height * 0.006)),
          fill: theme.accentColor,
          radius: 999
        },
        theme
      ),
      text(canvas, theme, {
        name: 'Attribution',
        content: 'Attribution',
        x: Math.round(canvas.width * 0.13),
        y: Math.round(canvas.height * 0.77),
        width: Math.round(canvas.width * 0.6),
        height: Math.round(canvas.height * 0.08),
        fontFamily: theme.bodyFont,
        fontSize: Math.round(bodySize(canvas, theme) * 0.75),
        color: theme.mutedColor,
        align: 'left',
        verticalAlign: 'middle',
        textTransform: 'uppercase',
        letterSpacing: 4,
        autoFit: true
      })
    ]
  },
  {
    id: 'announcement',
    name: 'Announcement',
    description: 'A card with a heading and body, ready for notices.',
    build: (canvas, theme) => {
      const card = {
        x: Math.round(canvas.width * 0.11),
        y: Math.round(canvas.height * 0.2),
        width: Math.round(canvas.width * 0.78),
        height: Math.round(canvas.height * 0.6)
      };
      return [
        createShapeObject(
          {
            name: 'Card',
            shape: 'rect',
            x: card.x,
            y: card.y,
            width: card.width,
            height: card.height,
            fill: '#0b1120',
            opacity: 0.88,
            radius: Math.round(canvas.height * 0.025),
            borderColor: theme.accentColor,
            borderWidth: Math.max(1, Math.round(canvas.height * 0.0025)),
            shadow: { enabled: true, color: 'rgba(0,0,0,0.55)', blur: 40, offsetX: 0, offsetY: 24 }
          },
          theme
        ),
        text(canvas, theme, {
          name: 'Heading',
          content: 'Announcement',
          x: card.x + Math.round(card.width * 0.08),
          y: card.y + Math.round(card.height * 0.12),
          width: Math.round(card.width * 0.84),
          height: Math.round(card.height * 0.22),
          fontFamily: theme.headingFont,
          fontSize: Math.round(headingSize(canvas, theme) * 0.75),
          fontWeight: 700,
          color: theme.textColor,
          align: 'left',
          verticalAlign: 'middle',
          autoFit: true
        }),
        text(canvas, theme, {
          name: 'Details',
          content: 'Add the details people need to know.',
          x: card.x + Math.round(card.width * 0.08),
          y: card.y + Math.round(card.height * 0.4),
          width: Math.round(card.width * 0.84),
          height: Math.round(card.height * 0.46),
          fontFamily: theme.bodyFont,
          fontSize: Math.round(bodySize(canvas, theme) * 0.8),
          color: theme.mutedColor,
          align: 'left',
          verticalAlign: 'top',
          lineHeight: 1.4,
          autoFit: true
        })
      ];
    }
  },
  {
    id: 'scripture',
    name: 'Scripture',
    description: 'A centred verse with a reference line.',
    build: (canvas, theme) => [
      text(canvas, theme, {
        name: 'Verse',
        content: '“Add the verse text here.”',
        x: Math.round(canvas.width * 0.1),
        y: Math.round(canvas.height * 0.2),
        width: Math.round(canvas.width * 0.8),
        height: Math.round(canvas.height * 0.5),
        fontFamily: theme.headingFont,
        fontSize: Math.round(headingSize(canvas, theme) * 0.72),
        fontWeight: 500,
        italic: false,
        color: theme.textColor,
        align: 'center',
        verticalAlign: 'middle',
        lineHeight: 1.32,
        autoFit: true
      }),
      text(canvas, theme, {
        name: 'Reference',
        content: 'BOOK CHAPTER:VERSE',
        x: Math.round(canvas.width * 0.15),
        y: Math.round(canvas.height * 0.76),
        width: Math.round(canvas.width * 0.7),
        height: Math.round(canvas.height * 0.09),
        fontFamily: theme.bodyFont,
        fontSize: Math.round(bodySize(canvas, theme) * 0.62),
        fontWeight: 600,
        color: theme.accentColor,
        align: 'center',
        verticalAlign: 'middle',
        letterSpacing: 6,
        autoFit: true
      })
    ]
  },
  {
    id: 'lower-third',
    name: 'Lower third',
    description: 'A name and role band for interviews or introductions.',
    build: (canvas, theme) => {
      const bandX = Math.round(canvas.width * 0.05);
      const bandY = Math.round(canvas.height * 0.7);
      const bandW = Math.round(canvas.width * 0.6);
      const bandH = Math.round(canvas.height * 0.2);
      return [
        createShapeObject(
          {
            name: 'Band',
            shape: 'rect',
            x: bandX,
            y: bandY,
            width: bandW,
            height: bandH,
            fill: '#000000',
            opacity: 0.72,
            radius: Math.round(canvas.height * 0.015)
          },
          theme
        ),
        createShapeObject(
          {
            name: 'Accent bar',
            shape: 'rect',
            x: bandX,
            y: bandY,
            width: Math.max(8, Math.round(canvas.width * 0.006)),
            height: bandH,
            fill: theme.accentColor,
            radius: 0
          },
          theme
        ),
        text(canvas, theme, {
          name: 'Name',
          content: 'Name',
          x: bandX + Math.round(canvas.width * 0.03),
          y: bandY + Math.round(bandH * 0.14),
          width: bandW - Math.round(canvas.width * 0.05),
          height: Math.round(bandH * 0.42),
          fontFamily: theme.headingFont,
          fontSize: Math.round(headingSize(canvas, theme) * 0.5),
          fontWeight: 700,
          color: '#ffffff',
          align: 'left',
          verticalAlign: 'middle',
          autoFit: true
        }),
        text(canvas, theme, {
          name: 'Role',
          content: 'ROLE OR LOCATION',
          x: bandX + Math.round(canvas.width * 0.03),
          y: bandY + Math.round(bandH * 0.56),
          width: bandW - Math.round(canvas.width * 0.05),
          height: Math.round(bandH * 0.3),
          fontFamily: theme.bodyFont,
          fontSize: Math.round(bodySize(canvas, theme) * 0.55),
          fontWeight: 500,
          color: theme.mutedColor,
          align: 'left',
          verticalAlign: 'top',
          letterSpacing: 5,
          autoFit: true
        })
      ];
    }
  }
];

export function getLayout(id: PresentationLayoutId): PresentationLayout {
  return PRESENTATION_LAYOUTS.find(layout => layout.id === id) || PRESENTATION_LAYOUTS[0];
}

/**
 * Merges a layout into a slide. The caller decides whether existing objects are
 * kept; when kept they stay in place and the layout objects are appended above
 * them (with a small offset so they do not sit exactly underneath).
 */
export function applyLayoutToSlide(
  slide: PresentationSlide,
  layoutId: PresentationLayoutId,
  canvas: Canvas,
  theme: PresentationTheme,
  replace: boolean
): PresentationSlide {
  const layout = getLayout(layoutId);
  const objects = layout.build(canvas, theme).map(object => {
    const next: PresentationObject = JSON.parse(JSON.stringify(object));
    next.id = createId('obj');
    return next;
  });
  if (layoutId === 'blank') {
    return replace ? { ...slide, objects: [] } : slide;
  }
  const base = replace ? [] : slide.objects;
  const offset = replace || base.length === 0 ? 0 : 24;
  if (offset) {
    objects.forEach(object => {
      object.x += offset;
      object.y += offset;
    });
  }
  const merged = [...base, ...objects];
  merged.forEach((object, index) => {
    object.zIndex = index;
  });
  return { ...slide, objects: merged };
}
