import type {
  AIInsightsReport,
  AdminAuthStatus,
  CustomQuoteRequest,
  InventoryItem,
  MovementSummary,
  MovementType,
  ShopifyConfig,
  StorefrontProduct,
  SuggestionItem,
  SuggestionStatus,
} from '../types';
import { resolveAssetUrl } from './assetUrl';
import type { InventoryMetricsSummary } from './inventoryLogic';
import { browserStaticStore } from './staticStore';

const API_BASE =
  typeof import.meta !== 'undefined' &&
  import.meta.env &&
  typeof import.meta.env.VITE_API_BASE_URL === 'string'
    ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
    : '';

let staticFallbackActive =
  typeof import.meta !== 'undefined' &&
  import.meta.env &&
  import.meta.env.VITE_STATIC_MODE === 'true';

class BackendUnavailableError extends Error {
  constructor() {
    super('Backend API unavailable');
    this.name = 'BackendUnavailableError';
  }
}

function buildApiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

function normalizeProductAssets(products: StorefrontProduct[]): StorefrontProduct[] {
  return products.map((product) => ({
    ...product,
    imagen: resolveAssetUrl(product.imagen),
    variants: product.variants.map((variant) => ({
      ...variant,
      imagen: resolveAssetUrl(variant.imagen),
    })),
  }));
}

function normalizeInventoryAssets(items: InventoryItem[]): InventoryItem[] {
  return items.map((item) => ({
    ...item,
    imagen: resolveAssetUrl(item.imagen),
  }));
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  if (staticFallbackActive) {
    throw new BackendUnavailableError();
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(buildApiUrl(path), { ...options, headers });
  } catch {
    staticFallbackActive = true;
    throw new BackendUnavailableError();
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    // Static hosts (e.g. GitHub Pages) return HTML 404 pages for /api/* paths
    if (res.status === 404 || res.status === 405 || res.ok) {
      staticFallbackActive = true;
      throw new BackendUnavailableError();
    }
  }

  const data = await res.json().catch(() => null);
  if (data === null) {
    staticFallbackActive = true;
    throw new BackendUnavailableError();
  }

  if (!res.ok) {
    throw new Error(data?.error || `Error de red (${res.status})`);
  }
  return data as T;
}

async function withStaticFallback<T>(
  remoteCall: () => Promise<T>,
  staticCall: () => T | Promise<T>
): Promise<T> {
  try {
    return await remoteCall();
  } catch (err) {
    if (err instanceof BackendUnavailableError) {
      return await staticCall();
    }
    throw err;
  }
}

export async function fetchPublicCatalog(): Promise<{
  products: StorefrontProduct[];
  shopify: ShopifyConfig;
}> {
  const result = await withStaticFallback(
    () => apiFetch<{ products: StorefrontProduct[]; shopify: ShopifyConfig }>('/api/catalog'),
    () => browserStaticStore.getPublicCatalog()
  );
  return {
    ...result,
    products: normalizeProductAssets(result.products),
  };
}

export function trackMovement(payload: {
  type: MovementType;
  label: string;
  category?: string;
  sku?: string;
  value?: number;
}): void {
  if (staticFallbackActive) {
    browserStaticStore.trackMovement(payload);
    return;
  }

  fetch(buildApiUrl('/api/movements'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
    .then((res) => {
      if (!res.ok && (res.status === 404 || res.status === 405)) {
        staticFallbackActive = true;
        browserStaticStore.trackMovement(payload);
      }
    })
    .catch(() => {
      browserStaticStore.trackMovement(payload);
    });
}

export async function submitSuggestion(payload: {
  nombre: string;
  contacto: string;
  tema: string;
  calificacion: number;
  mensaje: string;
}): Promise<{ ok: boolean; suggestion: SuggestionItem }> {
  return withStaticFallback(
    () =>
      apiFetch('/api/suggestions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => browserStaticStore.submitSuggestion(payload)
  );
}

export async function submitCustomQuote(payload: {
  nombre: string;
  telefono: string;
  correo: string;
  servicio: string;
  detalle: string;
}): Promise<{ ok: boolean; quote: CustomQuoteRequest }> {
  return withStaticFallback(
    () =>
      apiFetch('/api/quotes', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => browserStaticStore.submitCustomQuote(payload)
  );
}

export async function submitStorefrontCheckout(payload: {
  items: Array<{ variantId: number; quantity: number }>;
  customerName: string;
  customerPhone: string;
  deliveryCity: string;
  channel: string;
}): Promise<{
  ok: boolean;
  order: {
    orderCode: string;
    customerName: string;
    customerPhone: string;
    deliveryCity: string;
    totalAmount: number;
    items: Array<{ skuHijo: string; descripcion: string; quantity: number; unitPrice: number }>;
    createdAt: string;
  };
}> {
  return withStaticFallback(
    () =>
      apiFetch('/api/checkout', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => browserStaticStore.submitCheckout(payload)
  );
}

// --- Admin Auth ---

export async function fetchAdminAuthStatus(token?: string | null): Promise<AdminAuthStatus> {
  return withStaticFallback(
    () => apiFetch('/api/auth/status', {}, token),
    () => browserStaticStore.getAdminAuthStatus(token)
  );
}

export async function setupAdminPassword(password: string): Promise<{ ok: boolean; token: string }> {
  return withStaticFallback(
    () =>
      apiFetch('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ password }),
      }),
    () => browserStaticStore.setupAdminPassword(password)
  );
}

export async function loginAdmin(password: string): Promise<{ ok: boolean; token: string }> {
  return withStaticFallback(
    () =>
      apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      }),
    () => browserStaticStore.loginAdmin(password)
  );
}

export async function logoutAdmin(token: string): Promise<void> {
  await withStaticFallback(
    () => apiFetch('/api/auth/logout', { method: 'POST' }, token),
    () => browserStaticStore.logoutAdmin(token)
  ).catch(() => {});
}

// --- Protected Admin Data ---

export async function fetchAdminInventory(token: string): Promise<{
  inventory: InventoryItem[];
  metrics: InventoryMetricsSummary;
}> {
  const res = await withStaticFallback(
    () => apiFetch<{ inventory: InventoryItem[]; metrics: InventoryMetricsSummary }>('/api/admin/inventory', {}, token),
    () => browserStaticStore.getAdminInventory(token)
  );
  return {
    ...res,
    inventory: normalizeInventoryAssets(res.inventory),
  };
}

export async function createAdminProduct(
  token: string,
  padre: InventoryItem,
  hijos: InventoryItem[]
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () =>
      apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(
        '/api/admin/inventory/product',
        {
          method: 'POST',
          body: JSON.stringify({ padre, hijos }),
        },
        token
      ),
    () => browserStaticStore.createAdminProduct(token, padre, hijos)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function updateAdminProduct(
  token: string,
  padreId: number,
  padreUpdates: Partial<InventoryItem>,
  hijosUpdates: Array<Partial<InventoryItem> & { id: number }>
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () =>
      apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(
        `/api/admin/inventory/product/${padreId}`,
        {
          method: 'PUT',
          body: JSON.stringify({ padreUpdates, hijosUpdates }),
        },
        token
      ),
    () => browserStaticStore.updateAdminProduct(token, padreId, padreUpdates, hijosUpdates)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function updateAdminPhase(
  token: string,
  padreId: number,
  faseManual: string
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () =>
      apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(
        `/api/admin/inventory/phase/${padreId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ faseManual }),
        },
        token
      ),
    () => browserStaticStore.updateAdminPhase(token, padreId, faseManual)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function registerAdminSale(
  token: string,
  payload: { hijoId: number; quantity: number; effectivePrice: number; saleType: string }
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () =>
      apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(
        '/api/admin/inventory/sale',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
    () => browserStaticStore.registerAdminSale(token, payload)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function registerAdminLoss(
  token: string,
  payload: { hijoId: number; quantity: number; reason: string }
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () =>
      apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(
        '/api/admin/inventory/loss',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
    () => browserStaticStore.registerAdminLoss(token, payload)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function deleteAdminProduct(
  token: string,
  padreId: number
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () => apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(`/api/admin/inventory/product/${padreId}`, { method: 'DELETE' }, token),
    () => browserStaticStore.deleteAdminProduct(token, padreId)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function importAdminInventory(
  token: string,
  items: InventoryItem[]
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () =>
      apiFetch<{ ok: boolean; inventory: InventoryItem[] }>(
        '/api/admin/inventory/import',
        {
          method: 'POST',
          body: JSON.stringify({ items }),
        },
        token
      ),
    () => browserStaticStore.importAdminInventory(token, items)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function resetAdminMetrics(
  token: string
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  const res = await withStaticFallback(
    () => apiFetch<{ ok: boolean; inventory: InventoryItem[] }>('/api/admin/inventory/reset-metrics', { method: 'POST' }, token),
    () => browserStaticStore.resetAdminMetrics(token)
  );
  return { ...res, inventory: normalizeInventoryAssets(res.inventory) };
}

export async function fetchAdminMovements(token: string): Promise<{ summary: MovementSummary }> {
  return withStaticFallback(
    () => apiFetch('/api/admin/movements', {}, token),
    () => browserStaticStore.getAdminMovements(token)
  );
}

export async function fetchAdminSuggestions(token: string): Promise<{
  suggestions: SuggestionItem[];
  quotes: CustomQuoteRequest[];
}> {
  return withStaticFallback(
    () => apiFetch('/api/admin/suggestions', {}, token),
    () => browserStaticStore.getAdminSuggestions(token)
  );
}

export async function updateSuggestionStatus(
  token: string,
  id: string,
  estado: SuggestionStatus
): Promise<{ ok: boolean; suggestion: SuggestionItem }> {
  return withStaticFallback(
    () =>
      apiFetch(
        `/api/admin/suggestions/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ estado }),
        },
        token
      ),
    () => browserStaticStore.updateSuggestionStatus(token, id, estado)
  );
}

export async function fetchAdminShopify(token: string): Promise<{ shopify: ShopifyConfig }> {
  return withStaticFallback(
    () => apiFetch('/api/admin/shopify', {}, token),
    () => browserStaticStore.getAdminShopify(token)
  );
}

export async function saveAdminShopify(
  token: string,
  payload: { storeDomain: string; checkoutMode: 'shopify_cart' | 'whatsapp_y_reserva' }
): Promise<{ ok: boolean; shopify: ShopifyConfig }> {
  return withStaticFallback(
    () =>
      apiFetch(
        '/api/admin/shopify',
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
        token
      ),
    () => browserStaticStore.saveAdminShopify(token, payload)
  );
}

export async function testAdminShopify(
  token: string
): Promise<{ ok: boolean; mode: string; message: string }> {
  return withStaticFallback(
    () => apiFetch('/api/admin/shopify/test', { method: 'POST' }, token),
    () => browserStaticStore.testAdminShopify(token)
  );
}

export async function requestAIInsights(
  token: string
): Promise<{ ok: boolean; report: AIInsightsReport }> {
  return withStaticFallback(
    () => apiFetch('/api/analytics/insights', { method: 'POST' }, token),
    () => browserStaticStore.generateLocalInsights(token)
  );
}
