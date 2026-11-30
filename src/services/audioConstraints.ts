/**
 * Clean broadcast/line-in audio capture constraints.
 * Explicitly disables Chromium's WebRTC voice processing (AGC, Noise Suppression,
 * and Echo Cancellation), which otherwise aggressively compresses, pumps, gates,
 * and distorts church mixer / line-in / music feeds.
 */
export function rawAudioConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { ideal: 2 },
    sampleRate: { ideal: 48000 },
    sampleSize: { ideal: 16 }
  };
}
