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

  const cleanPath = assetPath.replace(/^\.?\//, '').replace(/^\/+/, '');

  if (
    !baseOverride &&
    typeof window !== 'undefined' &&
    (window as { __DG_RAW_BRANCH__?: boolean }).__DG_RAW_BRANCH__
  ) {
    if (cleanPath.startsWith('assets/')) {
      return `./public/${cleanPath}`;
    }
    return `./${cleanPath}`;
  }

  const base =
    baseOverride ??
    (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/');

  if (base === './' || base === '.') {
    return `./${cleanPath}`;
  }
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${cleanPath}`;
}
