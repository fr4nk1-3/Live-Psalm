/** Small colour helpers shared by the DOM renderer, canvas rasteriser and inspector. */

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim());
}

export function normaliseHex(value: string | undefined | null, fallback = '#000000'): string {
  if (!isHexColor(value)) return fallback;
  const hex = value.trim().toLowerCase();
  if (hex.length === 4) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return hex.slice(0, 7);
}

export function hexToRgb(value: string | undefined | null, fallback = '0, 0, 0'): string {
  const hex = normaliseHex(value, '#000000').slice(1);
  if (hex.length !== 6) return fallback;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

/** `rgba()` string for a hex colour plus alpha. Falls back to black. */
export function withAlpha(color: string | undefined | null, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  return `rgba(${hexToRgb(color)}, ${safeAlpha})`;
}

/** Mix a hex colour towards white (amount 0–1) or black (negative). */
export function shade(color: string, amount: number): string {
  const hex = normaliseHex(color).slice(1);
  const channels = [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16));
  const target = amount >= 0 ? 255 : 0;
  const ratio = Math.min(1, Math.abs(amount));
  return `#${channels
    .map(channel => Math.round(channel + (target - channel) * ratio).toString(16).padStart(2, '0'))
    .join('')}`;
}

export function relativeLuminance(color: string): number {
  const hex = normaliseHex(color).slice(1);
  const channels = [0, 2, 4].map(index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Pick black or white text for a coloured surface. */
export function readableTextColor(background: string): string {
  return relativeLuminance(background) > 0.5 ? '#111111' : '#ffffff';
}
