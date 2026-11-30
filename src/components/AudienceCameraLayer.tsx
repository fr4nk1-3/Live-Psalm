import React from 'react';
import { ProjectorLayout } from '../types/presentation';
import { acquireStream, releaseStream } from '../scene/sourceStreams';
import { BroadcastService } from '../services/broadcast';

interface AudienceCameraLayerProps {
  enabled?: boolean;
  deviceId?: string;
  mirror?: boolean;
  layout?: ProjectorLayout;
  hasSlideContent?: boolean;
  cameraOnly?: boolean;
  className?: string;
}

/**
 * Renders the live camera feed on the Audience Screen (and Program/Preview monitors):
 * - cameraOnly ('CAM'): full-frame pure camera output (bypasses slide text & scrim)
 * - split_left / split_right: paired side-by-side camera card
 * - lower_third, top_banner, boxed_card, minimal, centered: full-frame camera behind DSK slide/overlay
 *
 * Includes automatic V4L2 single-reader / stalled-stream fallback via BroadcastService frame relay:
 * if a secondary output window cannot open or paint the hardware camera directly within 1s,
 * the main console relays live frames over BroadcastChannel/IPC automatically.
 */
export const AudienceCameraLayer: React.FC<AudienceCameraLayerProps> = ({
  enabled = false,
  deviceId = '',
  mirror = true,
  layout = 'centered',
  hasSlideContent = false,
  cameraOnly = false,
  className = ''
}) => {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const nativeReadyRef = React.useRef<boolean>(false);
  const [nativeVideoReady, setNativeVideoReady] = React.useState<boolean>(false);
  const [relayFrameUrl, setRelayFrameUrl] = React.useState<string | null>(null);
  const [cameraError, setCameraError] = React.useState<string | null>(null);

  const isOutputWindow =
    typeof window !== 'undefined' && window.location.search.includes('output=');

  React.useEffect(() => {
    if (!enabled) {
      nativeReadyRef.current = false;
      setNativeVideoReady(false);
      setRelayFrameUrl(null);
      setCameraError(null);
      return;
    }

    let cancelled = false;
    const devKey = deviceId || 'default';
    const key = `camera:${devKey}`;
    let acquired = false;
    let relayInterval: number | null = null;
    let watchdogTimer: number | null = null;
    let relayActiveUntil = 0;

    nativeReadyRef.current = false;
    setNativeVideoReady(false);

    const openCamera = async () => {
      if (deviceId) {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false
          });
        } catch {
          /* fall through to relaxed constraints */
        }
      }
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
      } catch {
        return navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false
        });
      }
    };

    const unsub = BroadcastService.subscribe(payload => {
      if (cancelled) return;
      if (!isOutputWindow && payload.type === 'CAMERA_RELAY_REQUEST') {
        relayActiveUntil = Date.now() + 8000;
      }
      if (isOutputWindow && payload.type === 'CAMERA_RELAY_FRAME' && payload.cameraFrameDataUrl) {
        setRelayFrameUrl(payload.cameraFrameDataUrl);
        setCameraError(null);
      }
    });

    if (isOutputWindow) {
      // Request relay immediately in case hardware stream is locked by Main Console (e.g. Linux V4L2)
      BroadcastService.postMessage({ type: 'CAMERA_RELAY_REQUEST' });
      watchdogTimer = window.setInterval(() => {
        if (!cancelled && !nativeReadyRef.current) {
          BroadcastService.postMessage({ type: 'CAMERA_RELAY_REQUEST' });
        }
      }, 1000);
    }

    acquireStream(key, openCamera)
      .then(stream => {
        if (cancelled) {
          releaseStream(key);
          return;
        }
        acquired = true;
        setCameraError(null);
        const vid = videoRef.current;
        if (vid) {
          vid.srcObject = stream;
          vid.muted = true;
          void vid.play().catch(() => {});
        }

        // Main console relays frames whenever an output window requests fallback
        if (!isOutputWindow) {
          const relayCanvas = document.createElement('canvas');
          relayCanvas.width = 640;
          relayCanvas.height = 360;
          const rCtx = relayCanvas.getContext('2d');
          relayInterval = window.setInterval(() => {
            if (cancelled || Date.now() > relayActiveUntil) return;
            const v = videoRef.current;
            if (!v || !rCtx || v.readyState < 2 || v.videoWidth === 0) return;
            try {
              rCtx.drawImage(v, 0, 0, relayCanvas.width, relayCanvas.height);
              const dataUrl = relayCanvas.toDataURL('image/jpeg', 0.72);
              BroadcastService.postMessage({ type: 'CAMERA_RELAY_FRAME', cameraFrameDataUrl: dataUrl });
            } catch {}
          }, 42);
        }
      })
      .catch(err => {
        if (cancelled) return;
        nativeReadyRef.current = false;
        setNativeVideoReady(false);
        if (isOutputWindow) {
          BroadcastService.postMessage({ type: 'CAMERA_RELAY_REQUEST' });
        } else {
          setCameraError(err?.message || 'Camera unavailable');
        }
      });

    return () => {
      cancelled = true;
      unsub();
      if (relayInterval !== null) clearInterval(relayInterval);
      if (watchdogTimer !== null) clearInterval(watchdogTimer);
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (acquired) {
        releaseStream(key);
      }
    };
  }, [enabled, deviceId, isOutputWindow]);

  if (!enabled) return null;

  const isSplitLeft = !cameraOnly && layout === 'split_left' && hasSlideContent;
  const isSplitRight = !cameraOnly && layout === 'split_right' && hasSlideContent;

  const frameClasses = isSplitLeft
    ? 'absolute right-[4%] top-[8.8%] bottom-[8.8%] w-[42%] rounded-[1.5vw] overflow-hidden border border-white/15 bg-black/60 shadow-2xl z-20'
    : isSplitRight
    ? 'absolute left-[4%] top-[8.8%] bottom-[8.8%] w-[42%] rounded-[1.5vw] overflow-hidden border border-white/15 bg-black/60 shadow-2xl z-20'
    : cameraOnly
    ? 'absolute inset-0 h-full w-full overflow-hidden bg-black z-[25]'
    : 'absolute inset-0 h-full w-full overflow-hidden bg-black z-[6]';

  const markNativeReady = (el: HTMLVideoElement) => {
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      nativeReadyRef.current = true;
      setNativeVideoReady(true);
      setCameraError(null);
    }
  };

  const showRelayImg = isOutputWindow && !nativeVideoReady && !!relayFrameUrl;

  return (
    <div className={`${frameClasses} ${className}`}>
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        onLoadedMetadata={e => {
          e.currentTarget.muted = true;
          void e.currentTarget.play().catch(() => {});
          markNativeReady(e.currentTarget);
        }}
        onPlaying={e => markNativeReady(e.currentTarget)}
        className={`h-full w-full object-cover ${showRelayImg ? 'hidden' : 'block'}`}
        style={{ transform: mirror ? 'scaleX(-1)' : undefined }}
      />
      {showRelayImg && (
        <img
          src={relayFrameUrl!}
          alt="Live Camera"
          className="h-full w-full object-cover block"
          style={{ transform: mirror ? 'scaleX(-1)' : undefined }}
        />
      )}
      {cameraError && !nativeVideoReady && !relayFrameUrl && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-xs text-white/70 px-4 text-center">
          No camera signal ({cameraError})
        </div>
      )}
    </div>
  );
};
