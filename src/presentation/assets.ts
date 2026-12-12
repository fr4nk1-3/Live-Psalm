import { useEffect, useMemo, useState } from 'react';
import type { MediaAsset } from '../types/presentation';
import { loadAssetUrls } from '../scene/assetUrls';

/**
 * Resolves MediaVault asset ids to playable URLs.
 *
 * Vault blobs get a new object URL on every launch, so documents store the
 * asset id and the renderer resolves it at runtime. The media list already held
 * by the application wins because it is kept up to date by the App shell.
 */
export function usePresentationAssets(mediaList?: MediaAsset[]): Record<string, string> {
  const [vaultUrls, setVaultUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void loadAssetUrls().then(urls => {
      if (active) setVaultUrls(urls);
    });
    return () => {
      active = false;
    };
  }, []);

  return useMemo(() => {
    const map: Record<string, string> = { ...vaultUrls };
    mediaList?.forEach(asset => {
      if (asset.id && asset.url) map[asset.id] = asset.url;
    });
    return map;
  }, [vaultUrls, mediaList]);
}

export function resolveMediaUrl(
  src: string | undefined,
  assetId: string | undefined,
  assets: Record<string, string>,
  mediaList?: MediaAsset[]
): string {
  if (assetId) {
    const fromList = mediaList?.find(asset => asset.id === assetId)?.url;
    if (fromList) return fromList;
    if (assets[assetId]) return assets[assetId];
  }
  return src || '';
}
