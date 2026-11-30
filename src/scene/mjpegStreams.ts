/**
 * Zero-JS-per-frame MJPEG stream client for IP Webcam / HTTP MJPEG browser sources.
 * On Linux, spawns the native C loopback HTTP fan-out server (live_psalms_engine --mjpeg-http)
 * so the phone only serves ONE TCP socket while Preview, Program, and Audience canvases
 * read directly from a shared native Chromium <img> decoded in C++ on the GPU.
 * On Windows/web, connects directly via <img crossOrigin="anonymous"> (with LAN CORS headers
 * injected by electron/main.cjs).
 */

interface Subscriber {
  onFrame: (source: HTMLImageElement | ImageBitmap) => void;
  onError: () => void;
}

interface SharedMjpegStream {
  key: string;
  refCount: number;
  subscribers: Set<Subscriber>;
  img: HTMLImageElement | null;
  loaded: boolean;
  errored: boolean;
  disposed: boolean;
  nativeActive: boolean;
}

const activeStreams = new Map<string, SharedMjpegStream>();

function getElectronIpc(): any {
  try {
    return (window as any).require?.('electron')?.ipcRenderer || null;
  } catch {
    return null;
  }
}

function mountNativeMjpegImage(entry: SharedMjpegStream, candidateUrls: string[], index = 0) {
  if (entry.disposed) return;
  if (index >= candidateUrls.length) {
    entry.errored = true;
    entry.subscribers.forEach(sub => sub.onError());
    return;
  }

  if (entry.img) {
    entry.img.onload = null;
    entry.img.onerror = null;
    entry.img.src = '';
    entry.img.remove();
    entry.img = null;
  }

  const img = document.createElement('img');
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  // Keep inside viewport with non-zero opacity and no negative z-index so Chromium's
  // native C++ MJPEG decoder never occlusion-culls or throttles frame updates.
  img.style.cssText =
    'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;';

  img.onload = () => {
    if (entry.disposed) {
      img.src = '';
      img.remove();
      return;
    }
    entry.loaded = true;
    entry.subscribers.forEach(sub => sub.onFrame(img));
  };

  img.onerror = () => {
    if (entry.disposed) return;
    img.src = '';
    img.remove();
    if (entry.img === img) entry.img = null;
    mountNativeMjpegImage(entry, candidateUrls, index + 1);
  };

  entry.img = img;
  document.body.appendChild(img);
  img.src = candidateUrls[index];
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
  onFrame: (source: HTMLImageElement | ImageBitmap) => void,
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
      img: null,
      loaded: false,
      errored: false,
      disposed: false,
      nativeActive: false
    };
    activeStreams.set(key, entry);

    if (ipc) {
      entry.nativeActive = true;
      void ipc
        .invoke('mjpeg-start', { key, urls })
        .then((res: { native?: boolean; streamUrl?: string } | null) => {
          const current = activeStreams.get(key);
          if (!current || current.disposed) return;
          if (res?.native && res.streamUrl) {
            mountNativeMjpegImage(current, [res.streamUrl, ...urls]);
          } else {
            current.nativeActive = false;
            mountNativeMjpegImage(current, urls);
          }
        })
        .catch(() => {
          const current = activeStreams.get(key);
          if (!current || current.disposed) return;
          current.nativeActive = false;
          mountNativeMjpegImage(current, urls);
        });
    } else {
      mountNativeMjpegImage(entry, urls);
    }
  }

  const sub: Subscriber = { onFrame, onError };
  entry.refCount += 1;
  entry.subscribers.add(sub);

  if (entry.loaded && entry.img) {
    onFrame(entry.img);
  } else if (entry.errored) {
    onError();
  }

  return () => {
    const current = activeStreams.get(key);
    if (!current) return;
    current.subscribers.delete(sub);
    current.refCount -= 1;
    if (current.refCount <= 0) {
      current.disposed = true;
      if (current.img) {
        current.img.onload = null;
        current.img.onerror = null;
        current.img.src = '';
        current.img.remove();
        current.img = null;
      }
      if (current.nativeActive && ipc) {
        current.nativeActive = false;
        ipc.send('mjpeg-stop', { key });
      }
      activeStreams.delete(key);
    }
  };
}
