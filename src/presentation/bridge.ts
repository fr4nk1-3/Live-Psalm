import type { PlaylistItem, Slide } from '../types/presentation';
import {
  PresentationDocument,
  PresentationSlide,
  PresentationSlidePayload
} from './types';

/**
 * Bridge between the Presentation Editor and the existing live workflow.
 *
 * The editor stays independent: it never mutates Preview or Program state. A
 * slide is converted into a normal `Slide` with an immutable `presentation`
 * snapshot attached. Preview, Program, the Audience window and the broadcast
 * compositor recognise that snapshot and render the designed slide; every other
 * slide type keeps the existing banded lyric renderer untouched.
 */

export function presentationPayload(
  document: PresentationDocument,
  slide: PresentationSlide
): PresentationSlidePayload {
  return {
    presentationId: document.id,
    presentationTitle: document.title,
    slideId: slide.id,
    slideName: slide.name,
    width: document.canvas.width,
    height: document.canvas.height,
    background: { ...slide.background },
    // Deep clone so later edits cannot mutate what is already on air.
    objects: slide.objects.map(object => JSON.parse(JSON.stringify(object)))
  };
}

/** Plain-text fallback for the Stage display, LED wall and OBS text files. */
export function slidePlainText(slide: PresentationSlide): string {
  return [...slide.objects]
    .filter(object => object.type === 'text' && object.visible && object.content.trim())
    .sort((a, b) => a.zIndex - b.zIndex)
    .map(object => (object.type === 'text' ? object.content.trim() : ''))
    .join('\n\n');
}

export function toLiveSlide(document: PresentationDocument, slide: PresentationSlide): Slide {
  const payload = presentationPayload(document, slide);
  const background = slide.background;
  const backgroundIsMedia = background.type === 'image' || background.type === 'video';
  const plain = slidePlainText(slide);
  return {
    id: `presentation-${document.id}-${slide.id}`,
    title: slide.name || document.title,
    content: plain,
    subtitle: document.title,
    sectionLabel: 'Slide',
    speakerNotes: slide.notes,
    backgroundUrl: backgroundIsMedia ? background.src || undefined : undefined,
    backgroundType: background.type === 'video' ? 'video' : background.type === 'image' ? 'image' : undefined,
    presentation: payload
  };
}

export function isPresentationSlide(
  slide: Slide | null | undefined
): slide is Slide & { presentation: PresentationSlidePayload } {
  return Boolean(slide?.presentation && slide.presentation.objects);
}

/** Service-item slides for a saved presentation, in document order. */
export function presentationSlides(document: PresentationDocument): Slide[] {
  return document.slides.map(slide => toLiveSlide(document, slide));
}

/**
 * Build (or refresh) the service item for a saved presentation. The item is a
 * normal PlaylistItem, so the existing slide grid, preview and live workflow
 * work without a special path.
 */
export function presentationToPlaylistItem(
  document: PresentationDocument,
  existingId?: string
): PlaylistItem {
  const slides = presentationSlides(document);
  return {
    id: existingId || `item-presentation-${document.id}`,
    title: document.title,
    type: 'presentation',
    category: 'Presentations',
    presentationId: document.id,
    slides,
    speakerNotes: slides[0]?.speakerNotes || '',
    metadata: {
      presentationId: document.id,
      presentationUpdatedAt: document.updatedAt,
      themeId: document.themeId
    }
  };
}
