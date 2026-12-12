import { describe, expect, it } from 'vitest';
import type { Slide, Theme } from '../src/types/presentation';
import {
  FALLBACK_THEME,
  SECTION_DEFAULT_MAIN_SIZE,
  hasThemeOverrides,
  resolveThemeForScope,
  resolveThemeForSlide,
  scopeForSlide,
  themeOverrides
} from '../src/services/themeScope';
import {
  DEFAULT_TICKER_TARGETS,
  normaliseTickerTargets,
  tickerTargetsFromSettings,
  tickerVisibleOn
} from '../src/services/tickerTargets';

function theme(id: string, name = id): Theme {
  return {
    id,
    name,
    fontFamily: 'Inter',
    fontSize: 140,
    fontWeight: '700',
    textColor: '#ffffff',
    align: 'center',
    scrimOpacity: 0.45,
    blurAmount: 0,
    shadowColor: 'rgba(0,0,0,0.8)',
    lowerThirdStyle: false,
    accentColor: '#6366f1'
  };
}

const globalTheme = theme('global-theme', 'Global');
const classicTheme: Theme = {
  ...theme('classic-theme', 'Classic'),
  fontWeight: '800',
  accentColor: '#d97706'
};
const themes = [globalTheme, classicTheme];

const scriptureSlide = (): Slide => ({
  id: 'slide-scripture',
  content: 'In the beginning',
  sectionLabel: 'Scripture',
  bibleMeta: {
    book: 'Genesis',
    chapter: 1,
    verse: 1,
    translationId: 'bible-eng-kjv'
  }
});

const songSlide = (): Slide => ({
  id: 'slide-verse',
  content: 'Amazing grace',
  sectionLabel: 'Verse 1'
});

const announcementSlide = (): Slide => ({
  id: 'slide-announcement',
  content: 'Welcome',
  sectionLabel: 'Title'
});

describe('slide-settings scopes', () => {
  it('recognises scripture from the slide itself, whatever the item type', () => {
    expect(scopeForSlide(scriptureSlide(), 'song')).toBe('bible');
    expect(scopeForSlide(scriptureSlide(), null)).toBe('bible');
    expect(scopeForSlide(scriptureSlide(), 'bible')).toBe('bible');
  });

  it('recognises songs from the item type or a song section tag', () => {
    expect(scopeForSlide(songSlide(), 'song')).toBe('songs');
    expect(scopeForSlide(songSlide(), null)).toBe('songs');
    expect(scopeForSlide({ id: 'slide-title', content: 'Intro' }, 'song')).toBe('songs');
  });

  it('keeps announcements, media and designed slides on the global settings', () => {
    expect(scopeForSlide(announcementSlide(), 'announcement')).toBe('global');
    expect(scopeForSlide({ id: 'media', content: '' }, 'media')).toBe('global');
    expect(scopeForSlide({ id: 'presentation', content: '' }, 'presentation')).toBe('global');
  });

  it('treats the title slide of a Bible item as scripture', () => {
    expect(scopeForSlide({ id: 'chapter-title', content: 'Genesis 1' }, 'bible')).toBe('bible');
  });
});

describe('theme selection', () => {
  const selection = {
    activeThemeId: 'global-theme',
    bibleOverrides: { fontFamily: 'Cinzel' },
    songOverrides: { fontFamily: 'Montserrat' }
  };

  it('layers each section custom settings over the applied theme', () => {
    expect(resolveThemeForScope(themes, selection, 'global').fontFamily).toBe('Inter');
    expect(resolveThemeForScope(themes, selection, 'bible').fontFamily).toBe('Cinzel');
    expect(resolveThemeForScope(themes, selection, 'songs').fontFamily).toBe('Montserrat');
  });

  it('defaults the main size per section (Bible 120, songs 100)', () => {
    expect(resolveThemeForScope(themes, { activeThemeId: 'global-theme' }, 'bible').fontSize).toBe(
      SECTION_DEFAULT_MAIN_SIZE.bible
    );
    expect(resolveThemeForScope(themes, { activeThemeId: 'global-theme' }, 'songs').fontSize).toBe(
      SECTION_DEFAULT_MAIN_SIZE.songs
    );
  });

  it('uses an edited main size instead of the section default', () => {
    expect(
      resolveThemeForScope(
        themes,
        { activeThemeId: 'global-theme', bibleOverrides: { fontSize: 96 } },
        'bible'
      ).fontSize
    ).toBe(96);
    expect(
      resolveThemeForScope(
        themes,
        { activeThemeId: 'global-theme', songOverrides: { fontSize: 90 } },
        'songs'
      ).fontSize
    ).toBe(90);
  });

  it('retains custom settings when the applied theme changes', () => {
    const custom = {
      activeThemeId: 'global-theme',
      songOverrides: { fontFamily: 'Montserrat', textColor: '#ff0000' }
    };
    const after = resolveThemeForScope(
      themes,
      { ...custom, activeThemeId: 'classic-theme' },
      'songs'
    );
    expect(after.fontFamily).toBe('Montserrat');
    expect(after.textColor).toBe('#ff0000');
    // Everything that was not customised follows the newly applied theme.
    expect(after.fontWeight).toBe(classicTheme.fontWeight);
    expect(after.accentColor).toBe(classicTheme.accentColor);
  });

  it('renders scripture and songs with their custom settings', () => {
    expect(resolveThemeForSlide(themes, selection, scriptureSlide(), 'song').fontFamily).toBe(
      'Cinzel'
    );
    expect(resolveThemeForSlide(themes, selection, songSlide(), 'song').fontFamily).toBe(
      'Montserrat'
    );
    expect(
      resolveThemeForSlide(themes, selection, announcementSlide(), 'announcement').fontFamily
    ).toBe('Inter');
  });

  it('has a usable fallback when no themes are loaded', () => {
    const resolved = resolveThemeForSlide([], { activeThemeId: '' }, songSlide(), 'song');
    expect(resolved.id).toBe(FALLBACK_THEME.id);
  });

  it('keeps every section on the applied theme until it is customised', () => {
    const shared = { activeThemeId: 'global-theme' };
    expect(resolveThemeForScope(themes, shared, 'bible').fontFamily).toBe('Inter');
    expect(resolveThemeForScope(themes, shared, 'songs').fontFamily).toBe('Inter');
  });

  it('extracts only the changed settings for a section override', () => {
    const copy: Theme = {
      ...globalTheme,
      id: 'section-copy',
      name: 'Copy',
      fontSize: 96,
      align: 'left'
    };
    const overrides = themeOverrides(copy, globalTheme);
    expect(overrides).toEqual({ fontSize: 96, align: 'left' });
    expect(hasThemeOverrides(overrides)).toBe(true);
    expect(hasThemeOverrides({})).toBe(false);
  });
});

describe('ticker targets', () => {
  it('defaults to the projector and the OBS overlay', () => {
    expect(normaliseTickerTargets(undefined)).toEqual(DEFAULT_TICKER_TARGETS);
    expect(tickerTargetsFromSettings(null)).toEqual(DEFAULT_TICKER_TARGETS);
  });

  it('keeps an explicit empty list so the ticker can be hidden everywhere', () => {
    expect(normaliseTickerTargets([])).toEqual([]);
    expect(tickerTargetsFromSettings({ tickerTargets: [] } as any)).toEqual([]);
  });

  it('drops unknown targets and returns a stable order', () => {
    expect(normaliseTickerTargets(['led', 'nope', 'audience', 'led'])).toEqual(['audience', 'led']);
  });

  it('answers visibility per screen', () => {
    const targets = normaliseTickerTargets(['audience', 'stage']);
    expect(tickerVisibleOn(targets, 'audience')).toBe(true);
    expect(tickerVisibleOn(targets, 'stage')).toBe(true);
    expect(tickerVisibleOn(targets, 'led')).toBe(false);
    expect(tickerVisibleOn(targets, 'stream')).toBe(false);
  });
});
