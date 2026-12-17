/**
 * Resolves root-relative public or bundled asset URLs so they work both on
 * root-hosted Node/Express deployments (`/`) and on subpath static hosts
 * such as GitHub Pages (`./` -> `/<repo>/`).
 */
export function resolveAssetUrl(assetPath: string, baseOverride?: string): string {
  if (!assetPath) return '';
  if (/^(https?:|data:|blob:)/i.test(assetPath)) {
    return assetPath;
  }

  const base =
    baseOverride ??
    (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/');

  const cleanPath = assetPath.replace(/^\.?\//, '').replace(/^\/+/, '');
  if (base === './' || base === '.') {
    return `./${cleanPath}`;
  }
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${cleanPath}`;
}
