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
import type { InventoryMetricsSummary } from './inventoryLogic';

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Error de red (${res.status})`);
  }
  return data as T;
}

export async function fetchPublicCatalog(): Promise<{
  products: StorefrontProduct[];
  shopify: ShopifyConfig;
}> {
  return apiFetch('/api/catalog');
}

export function trackMovement(payload: {
  type: MovementType;
  label: string;
  category?: string;
  sku?: string;
  value?: number;
}): void {
  fetch('/api/movements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {
    // Non-blocking telemetry
  });
}

export async function submitSuggestion(payload: {
  nombre: string;
  contacto: string;
  tema: string;
  calificacion: number;
  mensaje: string;
}): Promise<{ ok: boolean; suggestion: SuggestionItem }> {
  return apiFetch('/api/suggestions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCustomQuote(payload: {
  nombre: string;
  telefono: string;
  correo: string;
  servicio: string;
  detalle: string;
}): Promise<{ ok: boolean; quote: CustomQuoteRequest }> {
  return apiFetch('/api/quotes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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
  return apiFetch('/api/checkout', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Admin Auth ---

export async function fetchAdminAuthStatus(token?: string | null): Promise<AdminAuthStatus> {
  return apiFetch('/api/auth/status', {}, token);
}

export async function setupAdminPassword(password: string): Promise<{ ok: boolean; token: string }> {
  return apiFetch('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function loginAdmin(password: string): Promise<{ ok: boolean; token: string }> {
  return apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function logoutAdmin(token: string): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' }, token).catch(() => {});
}

// --- Protected Admin Data ---

export async function fetchAdminInventory(token: string): Promise<{
  inventory: InventoryItem[];
  metrics: InventoryMetricsSummary;
}> {
  return apiFetch('/api/admin/inventory', {}, token);
}

export async function createAdminProduct(
  token: string,
  padre: InventoryItem,
  hijos: InventoryItem[]
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(
    '/api/admin/inventory/product',
    {
      method: 'POST',
      body: JSON.stringify({ padre, hijos }),
    },
    token
  );
}

export async function updateAdminProduct(
  token: string,
  padreId: number,
  padreUpdates: Partial<InventoryItem>,
  hijosUpdates: Array<Partial<InventoryItem> & { id: number }>
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(
    `/api/admin/inventory/product/${padreId}`,
    {
      method: 'PUT',
      body: JSON.stringify({ padreUpdates, hijosUpdates }),
    },
    token
  );
}

export async function updateAdminPhase(
  token: string,
  padreId: number,
  faseManual: string
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(
    `/api/admin/inventory/phase/${padreId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ faseManual }),
    },
    token
  );
}

export async function registerAdminSale(
  token: string,
  payload: { hijoId: number; quantity: number; effectivePrice: number; saleType: string }
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(
    '/api/admin/inventory/sale',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function registerAdminLoss(
  token: string,
  payload: { hijoId: number; quantity: number; reason: string }
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(
    '/api/admin/inventory/loss',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function deleteAdminProduct(
  token: string,
  padreId: number
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(`/api/admin/inventory/product/${padreId}`, { method: 'DELETE' }, token);
}

export async function importAdminInventory(
  token: string,
  items: InventoryItem[]
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch(
    '/api/admin/inventory/import',
    {
      method: 'POST',
      body: JSON.stringify({ items }),
    },
    token
  );
}

export async function resetAdminMetrics(
  token: string
): Promise<{ ok: boolean; inventory: InventoryItem[] }> {
  return apiFetch('/api/admin/inventory/reset-metrics', { method: 'POST' }, token);
}

export async function fetchAdminMovements(token: string): Promise<{ summary: MovementSummary }> {
  return apiFetch('/api/admin/movements', {}, token);
}

export async function fetchAdminSuggestions(token: string): Promise<{
  suggestions: SuggestionItem[];
  quotes: CustomQuoteRequest[];
}> {
  return apiFetch('/api/admin/suggestions', {}, token);
}

export async function updateSuggestionStatus(
  token: string,
  id: string,
  estado: SuggestionStatus
): Promise<{ ok: boolean; suggestion: SuggestionItem }> {
  return apiFetch(
    `/api/admin/suggestions/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ estado }),
    },
    token
  );
}

export async function fetchAdminShopify(token: string): Promise<{ shopify: ShopifyConfig }> {
  return apiFetch('/api/admin/shopify', {}, token);
}

export async function saveAdminShopify(
  token: string,
  payload: { storeDomain: string; checkoutMode: 'shopify_cart' | 'whatsapp_y_reserva' }
): Promise<{ ok: boolean; shopify: ShopifyConfig }> {
  return apiFetch(
    '/api/admin/shopify',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function testAdminShopify(
  token: string
): Promise<{ ok: boolean; mode: string; message: string }> {
  return apiFetch('/api/admin/shopify/test', { method: 'POST' }, token);
}

export async function requestAIInsights(
  token: string
): Promise<{ ok: boolean; report: AIInsightsReport }> {
  return apiFetch('/api/analytics/insights', { method: 'POST' }, token);
}
