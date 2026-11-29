/**
 * FontVault — IndexedDB storage for operator-uploaded slide fonts.
 *
 * Uploaded .ttf/.otf/.woff/.woff2 files are kept as data URLs in IndexedDB so
 * they survive reloads without touching the small localStorage quota, then
 * registered as real @font-face rules the moment the app boots. A theme (or a
 * per-song override) can therefore simply reference the family name.
 */

const DB_NAME = 'live_psalms_font_vault_v1';
const STORE_NAME = 'fonts';
const DB_VERSION = 1;
const STYLE_ELEMENT_ID = 'live-psalms-custom-fonts';

export interface CustomFont {
  id: string;
  /** Family name used by CSS, e.g. "Great Vibes" */
  family: string;
  fileName: string;
  dataUrl: string;
  createdAt: number;
}

function toFamilyName(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]+$/, '');
  const cleaned = base.replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || 'Custom Font';
}

function formatHint(fileName: string): string {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (ext === 'woff2') return 'woff2';
  if (ext === 'woff') return 'woff';
  if (ext === 'otf') return 'opentype';
  return 'truetype';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export class FontVaultService {
  private static dbPromise: Promise<IDBDatabase> | null = null;

  private static openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB not supported'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  /** Persist an uploaded font file and return its registry record */
  public static async saveFont(file: File): Promise<CustomFont> {
    const dataUrl = await readFileAsDataUrl(file);
    const family = toFamilyName(file.name);
    const record: CustomFont = {
      id: `font-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      family,
      fileName: file.name,
      dataUrl,
      createdAt: Date.now()
    };

    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      // Keep the font usable for this session even if persistence is blocked.
    }

    return record;
  }

  /** Read every previously uploaded font */
  public static async loadAll(): Promise<CustomFont[]> {
    try {
      const db = await this.openDb();
      const records = await new Promise<CustomFont[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result || []) as CustomFont[]);
        req.onerror = () => reject(req.error);
      });
      return records.sort((a, b) => a.family.localeCompare(b.family));
    } catch (e) {
      return [];
    }
  }

  public static async deleteFont(id: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {}
  }

  /** Inject (or refresh) the @font-face rules for every stored font */
  public static register(fonts: CustomFont[]): void {
    if (typeof document === 'undefined') return;
    let styleEl = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ELEMENT_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = fonts
      .filter(font => font.dataUrl)
      .map(
        font =>
          `@font-face{font-family:"${font.family}";src:url("${font.dataUrl}") format("${formatHint(
            font.fileName
          )}");font-display:swap;font-style:normal;font-weight:400 900;}`
      )
      .join('\n');

    fonts.forEach(font => {
      if (!font.dataUrl) return;
      try {
        void document.fonts?.load(`16px "${font.family}"`);
      } catch (e) {}
    });
  }
}
