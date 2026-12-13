import { beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../src/services/storage';
import { ImporterService } from '../src/services/importer';
import type { Slide } from '../src/types/presentation';

beforeAll(() => {
  // StorageService translation helpers read user Bibles from localStorage.
  // The node test environment has none; provide a minimal stub.
  if (!globalThis.localStorage) {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
        clear: () => {},
        key: () => null,
        length: 0
      }
    });
  }
});

function verseSlide(book: string, chapter: number, verse: number): Slide {
  return {
    id: `slide-bv-${book}-${chapter}-${verse}`,
    title: `${book} ${chapter}:${verse}`,
    content: 'verse text',
    sectionLabel: 'Scripture',
    bibleMeta: {
      book,
      chapter,
      verse,
      translationId: 'bible-eng-kjv',
      parallelTranslationId: null
    }
  };
}

describe('Bible book normalization', () => {
  it('treats a bare number as a book index', () => {
    expect(ImporterService.normalizeBookName('1')).toBe('Genesis');
    expect(ImporterService.normalizeBookName('66')).toBe('Revelation');
  });

  it('keeps numbered books as books instead of numeric indexes', () => {
    expect(ImporterService.normalizeBookName('1 John')).toBe('1 John');
    expect(ImporterService.normalizeBookName('2 Corinthians')).toBe('2 Corinthians');
    expect(ImporterService.normalizeBookName('3 John')).toBe('3 John');
    expect(ImporterService.normalizeBookName('1 Samuel')).toBe('1 Samuel');
    expect(ImporterService.normalizeBookName('2 Timothy')).toBe('2 Timothy');
  });

  it('parses a numbered-book reference without shifting the book', () => {
    expect(StorageService.parseBibleReference('1 John 4:8')).toEqual({
      book: '1 John',
      chapter: 4,
      startVerse: 8,
      endVerse: 8
    });
    expect(StorageService.parseBibleReference('2 Corinthians 8:1–24')?.book).toBe(
      '2 Corinthians'
    );
  });

  it('extracts the exact book from a numbered-book slide', () => {
    expect(StorageService.extractSlideBibleCoords(verseSlide('1 John', 4, 8))).toMatchObject({
      book: '1 John',
      chapter: 4,
      verse: 8
    });
  });

  it('translates 1 John to 1 John instead of Genesis', async () => {
    const translated = await StorageService.translateSingleBibleSlideAsync(
      verseSlide('1 John', 4, 8),
      'bible-eng-nkjv',
      null
    );
    expect(translated?.bibleMeta?.book).toBe('1 John');
    expect(translated?.bibleMeta?.chapter).toBe(4);
    expect(translated?.bibleMeta?.verse).toBe(8);
    expect(translated?.title).toContain('1 John');
  }, 30000);

  it('translates 2 Corinthians to 2 Corinthians instead of Exodus', async () => {
    const translated = await StorageService.translateSingleBibleSlideAsync(
      verseSlide('2 Corinthians', 8, 1),
      'bible-eng-nkjv',
      null
    );
    expect(translated?.bibleMeta?.book).toBe('2 Corinthians');
    expect(translated?.bibleMeta?.chapter).toBe(8);
  }, 30000);
});
