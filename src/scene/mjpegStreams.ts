/**
 * Shared MJPEG stream decoder for IP Webcam / HTTP MJPEG browser sources.
 * Opens a single fetch() ReadableStream per URL (shared across Preview, Program,
 * and Audience canvases) and decodes JPEG frames via createImageBitmap() so
 * SceneCanvas renders smooth 30-60fps video without <webview> capturePage() stalls.
 */

interface Subscriber {
  onFrame: (bitmap: ImageBitmap) => void;
  onError: () => void;
}

interface SharedMjpegStream {
  key: string;
  refCount: number;
  subscribers: Set<Subscriber>;
  abortController: AbortController;
  latestBitmap: ImageBitmap | null;
  prevBitmap: ImageBitmap | null;
  errored: boolean;
  nativeActive: boolean;
  pendingNativeFrame: Uint8Array | null;
  decodingNative: boolean;
}

const activeStreams = new Map<string, SharedMjpegStream>();

const MAX_BUFFER_BYTES = 4 * 1024 * 1024;

function getElectronIpc(): any {
  try {
    return (window as any).require?.('electron')?.ipcRenderer || null;
  } catch {
    return null;
  }
}

let ipcListenersBound = false;

function ensureIpcListeners(ipc: any) {
  if (ipcListenersBound || !ipc) return;
  ipcListenersBound = true;

  ipc.on('mjpeg-frame', (_event: any, payload: { key?: string; data?: Uint8Array }) => {
    if (!payload?.key || !payload?.data) return;
    const entry = activeStreams.get(payload.key);
    if (!entry || !entry.nativeActive) return;

    entry.pendingNativeFrame = payload.data;
    if (entry.decodingNative) return;

    const decodeLatest = () => {
      if (!entry.nativeActive || entry.decodingNative || !entry.pendingNativeFrame) return;
      const bytes = entry.pendingNativeFrame;
      entry.pendingNativeFrame = null;
      entry.decodingNative = true;

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      createImageBitmap(new Blob([copy], { type: 'image/jpeg' }))
        .then(bitmap => {
          if (!activeStreams.has(entry.key)) {
            bitmap.close();
            return;
          }
          if (entry.prevBitmap && entry.prevBitmap !== entry.latestBitmap) {
            entry.prevBitmap.close();
          }
          entry.prevBitmap = entry.latestBitmap;
          entry.latestBitmap = bitmap;
          entry.subscribers.forEach(sub => sub.onFrame(bitmap));
        })
        .catch(() => {
          /* ignore corrupt frame */
        })
        .finally(() => {
          entry.decodingNative = false;
          if (entry.pendingNativeFrame && entry.nativeActive) {
            decodeLatest();
          }
        });
    };

    decodeLatest();
  });

  ipc.on('mjpeg-error', (_event: any, payload: { key?: string }) => {
    if (!payload?.key) return;
    const entry = activeStreams.get(payload.key);
    if (!entry || !entry.nativeActive) return;
    entry.nativeActive = false;
    entry.errored = true;
    entry.subscribers.forEach(sub => sub.onError());
  });
}

function findMarker(buf: Uint8Array, byte1: number, byte2: number, start = 0): number {
  const limit = buf.length - 1;
  for (let i = start; i < limit; i++) {
    if (buf[i] === byte1 && buf[i + 1] === byte2) return i;
  }
  return -1;
}

async function pumpMjpegStream(entry: SharedMjpegStream, urls: string[]) {
  const { signal } = entry.abortController;

  for (const url of urls) {
    if (signal.aborted) return;
    try {
      const response = await fetch(url, {
        signal,
        mode: 'cors',
        cache: 'no-store'
      });
      if (!response.ok || !response.body) continue;

      const reader = response.body.getReader();
      let buffer = new Uint8Array(0);
      let pendingFrame: Uint8Array | null = null;
      let decoding = false;
      let gotAnyFrame = false;

      const decodeNext = () => {
        if (signal.aborted || decoding || !pendingFrame) return;
        const frameBytes = pendingFrame;
        pendingFrame = null;
        decoding = true;

        const copy = new Uint8Array(frameBytes.byteLength);
        copy.set(frameBytes);
        createImageBitmap(new Blob([copy], { type: 'image/jpeg' }))
          .then(bitmap => {
            if (signal.aborted) {
              bitmap.close();
              return;
            }
            gotAnyFrame = true;
            if (entry.prevBitmap && entry.prevBitmap !== entry.latestBitmap) {
              entry.prevBitmap.close();
            }
            entry.prevBitmap = entry.latestBitmap;
            entry.latestBitmap = bitmap;
            entry.subscribers.forEach(sub => sub.onFrame(bitmap));
          })
          .catch(() => {
            /* ignore corrupt frame */
          })
          .finally(() => {
            decoding = false;
            if (pendingFrame && !signal.aborted) {
              decodeNext();
            }
          });
      };

      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        const combined = new Uint8Array(buffer.length + value.length);
        combined.set(buffer, 0);
        combined.set(value, buffer.length);
        buffer = combined;

        // Extract all complete JPEG frames, keeping only the latest for decode
        while (true) {
          const soi = findMarker(buffer, 0xff, 0xd8, 0);
          if (soi < 0) {
            // Keep last byte in case 0xFF is split across chunks
            buffer = buffer.length > 1 ? buffer.slice(buffer.length - 1) : buffer;
            break;
          }
          const eoi = findMarker(buffer, 0xff, 0xd9, soi + 2);
          if (eoi < 0) {
            if (soi > 0) {
              buffer = buffer.slice(soi);
            } else if (buffer.length > MAX_BUFFER_BYTES) {
              buffer = buffer.slice(buffer.length - 65536);
            }
            break;
          }
          pendingFrame = buffer.slice(soi, eoi + 2);
          buffer = buffer.slice(eoi + 2);
          decodeNext();
        }
      }

      if (gotAnyFrame && !signal.aborted) {
        // Stream ended cleanly after producing frames; don't fall through to fallback
        return;
      }
    } catch {
      if (signal.aborted) return;
      /* try next candidate URL */
    }
  }

  if (!signal.aborted) {
    entry.errored = true;
    entry.subscribers.forEach(sub => sub.onError());
  }
}

export function resolveDirectMjpegUrls(rawUrl: string): string[] {
  try {
    const parsed = new URL(rawUrl);
    if (/\/browserfs\.html$/i.test(parsed.pathname)) {
      const base = parsed.pathname;
      parsed.search = '';
      parsed.hash = '';
      const videoUrl = new URL(parsed.toString());
      videoUrl.pathname = base.replace(/\/browserfs\.html$/i, '/video');
      const feedUrl = new URL(parsed.toString());
      feedUrl.pathname = base.replace(/\/browserfs\.html$/i, '/videofeed');
      return [videoUrl.toString(), feedUrl.toString()];
    }
    if (/(\/video|\/videofeed|\/mjpeg|\/mjpegfeed|\.mjpg|\.mjpeg)$/i.test(parsed.pathname)) {
      return [parsed.toString()];
    }
  } catch {
    /* ignore malformed URLs */
  }
  return [];
}

export function acquireMjpegStream(
  urls: string[],
  onFrame: (bitmap: ImageBitmap) => void,
  onError: () => void
): () => void {
  const key = urls[0];
  let entry = activeStreams.get(key);

  const ipc = getElectronIpc();

  if (!entry) {
    entry = {
      key,
      refCount: 0,
      subscribers: new Set(),
      abortController: new AbortController(),
      latestBitmap: null,
      prevBitmap: null,
      errored: false,
      nativeActive: false,
      pendingNativeFrame: null,
      decodingNative: false
    };
    activeStreams.set(key, entry);

    if (ipc) {
      ensureIpcListeners(ipc);
      entry.nativeActive = true;
      void ipc
        .invoke('mjpeg-start', { key, urls })
        .then((res: { native?: boolean } | null) => {
          const current = activeStreams.get(key);
          if (!current) return;
          if (!res?.native) {
            current.nativeActive = false;
            void pumpMjpegStream(current, urls);
          }
        })
        .catch(() => {
          const current = activeStreams.get(key);
          if (!current) return;
          current.nativeActive = false;
          void pumpMjpegStream(current, urls);
        });
    } else {
      void pumpMjpegStream(entry, urls);
    }
  }

  const sub: Subscriber = { onFrame, onError };
  entry.refCount += 1;
  entry.subscribers.add(sub);

  if (entry.latestBitmap) {
    onFrame(entry.latestBitmap);
  } else if (entry.errored) {
    onError();
  }

  return () => {
    const current = activeStreams.get(key);
    if (!current) return;
    current.subscribers.delete(sub);
    current.refCount -= 1;
    if (current.refCount <= 0) {
      current.abortController.abort();
      if (current.nativeActive && ipc) {
        current.nativeActive = false;
        ipc.send('mjpeg-stop', { key });
      }
      if (current.prevBitmap && current.prevBitmap !== current.latestBitmap) {
        current.prevBitmap.close();
      }
      if (current.latestBitmap) {
        current.latestBitmap.close();
      }
      activeStreams.delete(key);
    }
  };
}
