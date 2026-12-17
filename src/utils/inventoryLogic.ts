import type {
  InventoryItem,
  MovementEvent,
  MovementSummary,
  StorefrontProduct,
} from '../types';

export const SUPPLIER_NAMES: Record<string, string> = {
  DG: 'Diseños Guillermo',
  PL: 'PILAS',
  EE: 'El Paisa',
  ML: 'Melissa',
  CR: 'Conrao',
  EB: 'Don Arturo',
  GX: 'Goxi',
};

export const CATEGORIES: string[] = [
  'Calzado',
  'Bolsos',
  'Maletín',
  'Cartera',
  'Correa',
  'Billetera',
  'Canguro',
  'Gorras',
  'Accesorios',
];

export const STORE_INFO = {
  brandName: 'Diseños Guillermo',
  registeredName: 'Diseño Guillermo',
  activity: 'Zapatero · Marroquinería y Accesorios',
  address: 'Av. 15 Oe. #8-46, Comuna 1, Cali, Valle del Cauca, Colombia',
  shortAddress: 'Av. 15 Oe. #8-46, Comuna 1, Cali',
  plusCode: 'FC5X+GX',
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=Dise%C3%B1o+Guillermo+Av.+15+Oe.+%238-46,+Comuna+1,+Cali,+Valle+del+Cauca,+Colombia',
  hoursPrimary: 'Lunes a Viernes: 9:00 AM - 7:00 PM',
  hoursSecondary: 'Sábados: 8:00 AM - 7:00 PM',
  email: 'milton1000toner@gmail.com',
  phoneDisplay: '+57 311 7621172',
  phoneWhatsApp: '573117621172',
  welcomeCopy:
    'Expertos en marroquinería y accesorios. Contamos con calzado, bolsos, maletines, correas, billeteras y gorras hechos con calidad artesanal.',
};

export function formatCOP(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `$${safe.toLocaleString('es-CO')} COP`;
}

export function formatCOPCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `$${safe.toLocaleString('es-CO')}`;
}

export function getTwoConsonants(text: string): string {
  if (!text) return 'XX';
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const consonants = normalized.replace(/[^BCDFGHJKLMNPQRSTVWXYZ]/g, '');
  if (consonants.length >= 2) return consonants.substring(0, 2);
  if (consonants.length === 1) return consonants + 'X';
  return 'XX';
}

export function generateSkuPadre(
  supplier: string,
  category: string,
  description: string
): string {
  const supp = (supplier || 'DG').toUpperCase().slice(0, 3);
  const cat = (category || 'GEN')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3) || 'GEN';
  const descClean = (description || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const shortDesc = descClean.length > 3 ? descClean.substring(0, 4) : 'MOD';
  return `${supp}-${cat}-${shortDesc}`;
}

export function generateSkuHijo(
  skuPadre: string,
  size: string,
  color: string
): { skuHijo: string; autoRef: string } {
  const colorCons = getTwoConsonants(color);
  const sizeSegment = size && size !== 'Única' ? size : colorCons;
  const refSize = size && size !== 'Única' ? size : 'UN';
  return {
    skuHijo: `${skuPadre.toUpperCase()}-${sizeSegment}-${colorCons}`,
    autoRef: `RF-${colorCons}-${refSize}`,
  };
}

export function calculateDaysInInventory(
  fechaIngreso: string,
  fechaBaja?: string,
  isFrozen = false,
  fechaCongelado?: string | null,
  nowMs: number = Date.now()
): number {
  const start = new Date(fechaIngreso.replace(' ', 'T')).getTime();
  if (Number.isNaN(start)) return 0;

  let end = nowMs;
  if (isFrozen && fechaCongelado) {
    const frozenMs = new Date(fechaCongelado.replace(' ', 'T')).getTime();
    if (!Number.isNaN(frozenMs)) end = frozenMs;
  } else if (fechaBaja) {
    const endMs = new Date(fechaBaja.replace(' ', 'T')).getTime();
    if (!Number.isNaN(endMs)) end = endMs;
  }

  const diffTime = Math.max(0, end - start);
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

export function getAutoLifecyclePhase(days: number, stockActual: number): string {
  if (stockActual <= 0) return 'Agotado';
  if (days <= 21) return `Fase Alta (Quedan ${21 - days}d)`;
  if (days <= 42) return `Fase Media (Quedan ${42 - days}d)`;
  if (days <= 63) return `Fase Salida (Quedan ${63 - days}d)`;
  return 'Liquidación (>63d)';
}

export function getEffectiveLifecyclePhase(
  item: Pick<InventoryItem, 'stockActual' | 'faseManual' | 'fechaIngreso' | 'fechaBaja' | 'fechaCongelado'>,
  nowMs: number = Date.now()
): string {
  if (item.stockActual <= 0) return 'Agotado';
  if (item.faseManual === 'Congelado') return 'Congelado ❄️';
  if (item.faseManual) return item.faseManual;
  const days = calculateDaysInInventory(item.fechaIngreso, item.fechaBaja, false, null, nowMs);
  return getAutoLifecyclePhase(days, item.stockActual);
}

export function calculateABC(costUnit: number, stockInitial: number): 'A' | 'B' | 'C' {
  const totalCost = costUnit * stockInitial;
  if (totalCost >= 500000) return 'A';
  if (totalCost >= 200000) return 'B';
  return 'C';
}

/**
 * Aggregates raw admin inventory (PADRE + HIJO) into clean public storefront products.
 * Deliberately strips internal cost and wholesale margin fields so customers never see them.
 */
export function aggregateStorefrontProducts(items: InventoryItem[]): StorefrontProduct[] {
  const activeParents = items.filter(
    (item) => item.tipo === 'PADRE' && item.marcaEliminacion !== 'SI'
  );

  const products: StorefrontProduct[] = [];

  for (const padre of activeParents) {
    const hijos = items.filter(
      (item) =>
        item.tipo === 'HIJO' &&
        item.skuPadre === padre.skuPadre &&
        item.marcaEliminacion !== 'SI' &&
        item.stockActual > 0
    );

    const stockTotal = hijos.reduce((sum, h) => sum + h.stockActual, 0);
    if (stockTotal <= 0) continue;

    products.push({
      id: padre.id,
      skuPadre: padre.skuPadre,
      descripcion: padre.descripcion,
      subtitulo: padre.subtitulo,
      material: padre.material,
      categoria: padre.categoria,
      proveedor: padre.proveedor,
      precioDetal: padre.precioDetal,
      stockTotal,
      accesorios: Array.isArray(padre.accesorios) ? padre.accesorios : [],
      imagen: padre.imagen,
      fechaIngreso: padre.fechaIngreso,
      variants: hijos.map((h) => ({
        id: h.id,
        skuHijo: h.skuHijo,
        refUnicaHijo: h.refUnicaHijo,
        talla: h.talla,
        color: h.color,
        stockActual: h.stockActual,
        precioDetal: h.precioDetal,
        imagen: h.imagen || padre.imagen,
        shopifyVariantId: h.shopifyVariantId,
      })),
    });
  }

  return products;
}

export interface InventoryMetricsSummary {
  capital: number;
  detalProjection: number;
  realProfit: number;
  totalSalesQty: number;
  avgDaysAlta: number;
  avgDaysMedia: number;
  avgDaysSalida: number;
  avgDaysTotal: number;
  phases: {
    alta: { count: number; units: number };
    media: { count: number; units: number };
    salida: { count: number; units: number };
    liquidacion: { count: number; units: number };
    congelado: { count: number; units: number };
    agotado: { count: number };
  };
  suppliers: Array<{ code: string; name: string; stock: number; capital: number }>;
}

export function computeInventoryMetrics(
  items: InventoryItem[],
  nowMs: number = Date.now()
): InventoryMetricsSummary {
  const validItems = items.filter((i) => i.marcaEliminacion !== 'SI');
  const activeHijos = validItems.filter((i) => i.tipo === 'HIJO' && i.stockActual > 0);
  const soldHijos = validItems.filter(
    (i) => i.tipo === 'HIJO' && (i.ventasRealizadas > 0 || Boolean(i.tipoVentaReal))
  );

  let capital = 0;
  let detalProjection = 0;
  for (const h of activeHijos) {
    capital += h.stockActual * h.costoUnitario;
    detalProjection += h.stockActual * h.precioDetal;
  }

  let realProfit = 0;
  let totalSalesQty = 0;
  let totalAltaDays = 0;
  let totalMediaDays = 0;
  let totalSalidaDays = 0;

  for (const h of soldHijos) {
    const soldQty = h.ventasRealizadas || Math.max(0, h.stockInicial - h.stockActual);
    if (soldQty > 0) {
      totalSalesQty += soldQty;
      const effPrice = h.precioVentaEfectivo || h.precioDetal;
      realProfit += soldQty * (effPrice - h.costoUnitario);
      totalAltaDays += h.diasEnFaseAlta || 0;
      totalMediaDays += h.diasEnFaseMedia || 0;
      totalSalidaDays += h.diasEnFaseSalida || 0;
    }
  }

  const phases = {
    alta: { count: 0, units: 0 },
    media: { count: 0, units: 0 },
    salida: { count: 0, units: 0 },
    liquidacion: { count: 0, units: 0 },
    congelado: { count: 0, units: 0 },
    agotado: { count: 0 },
  };

  const parents = validItems.filter((i) => i.tipo === 'PADRE');
  for (const p of parents) {
    const hijos = validItems.filter((i) => i.tipo === 'HIJO' && i.skuPadre === p.skuPadre);
    const stockTot = hijos.reduce((sum, h) => sum + h.stockActual, 0);
    const phase = getEffectiveLifecyclePhase({ ...p, stockActual: stockTot }, nowMs);
    if (stockTot === 0) {
      phases.agotado.count++;
    } else if (phase.includes('Congelado')) {
      phases.congelado.count++;
      phases.congelado.units += stockTot;
    } else if (phase.includes('Alta')) {
      phases.alta.count++;
      phases.alta.units += stockTot;
    } else if (phase.includes('Media')) {
      phases.media.count++;
      phases.media.units += stockTot;
    } else if (phase.includes('Salida')) {
      phases.salida.count++;
      phases.salida.units += stockTot;
    } else {
      phases.liquidacion.count++;
      phases.liquidacion.units += stockTot;
    }
  }

  const supplierMap: Record<string, { code: string; name: string; stock: number; capital: number }> = {};
  for (const [code, name] of Object.entries(SUPPLIER_NAMES)) {
    supplierMap[code] = { code, name, stock: 0, capital: 0 };
  }
  for (const h of activeHijos) {
    if (!supplierMap[h.proveedor]) {
      supplierMap[h.proveedor] = {
        code: h.proveedor,
        name: SUPPLIER_NAMES[h.proveedor] || h.proveedor,
        stock: 0,
        capital: 0,
      };
    }
    supplierMap[h.proveedor].stock += h.stockActual;
    supplierMap[h.proveedor].capital += h.stockActual * h.costoUnitario;
  }

  return {
    capital,
    detalProjection,
    realProfit,
    totalSalesQty,
    avgDaysAlta: totalSalesQty > 0 ? Number((totalAltaDays / totalSalesQty).toFixed(1)) : 0,
    avgDaysMedia: totalSalesQty > 0 ? Number((totalMediaDays / totalSalesQty).toFixed(1)) : 0,
    avgDaysSalida: totalSalesQty > 0 ? Number((totalSalidaDays / totalSalesQty).toFixed(1)) : 0,
    avgDaysTotal:
      totalSalesQty > 0
        ? Number(((totalAltaDays + totalMediaDays + totalSalidaDays) / totalSalesQty).toFixed(1))
        : 0,
    phases,
    suppliers: Object.values(supplierMap),
  };
}

export function summarizeMovements(events: MovementEvent[]): MovementSummary {
  const productViewMap = new Map<string, { sku: string; label: string; views: number }>();
  const searchMap = new Map<string, number>();
  const categoryMap = new Map<string, number>();

  let productViews = 0;
  let addToCart = 0;
  let checkoutIntents = 0;
  let ordersCompleted = 0;
  let storefrontEvents = 0;
  let adminEvents = 0;

  for (const ev of events) {
    if (ev.source === 'admin') adminEvents++;
    else storefrontEvents++;

    if (ev.type === 'product_view') {
      productViews++;
      const key = ev.sku || ev.label;
      const existing = productViewMap.get(key);
      if (existing) existing.views++;
      else productViewMap.set(key, { sku: ev.sku || 'N/A', label: ev.label, views: 1 });
    } else if (ev.type === 'search' && ev.label.trim()) {
      const term = ev.label.trim().toLowerCase();
      searchMap.set(term, (searchMap.get(term) || 0) + 1);
    } else if (ev.type === 'category_filter' && ev.category) {
      categoryMap.set(ev.category, (categoryMap.get(ev.category) || 0) + 1);
    } else if (ev.type === 'add_to_cart') {
      addToCart++;
    } else if (ev.type === 'checkout_intent' || ev.type === 'shopify_redirect') {
      checkoutIntents++;
    } else if (ev.type === 'order_confirmed' || ev.type === 'admin_sale') {
      ordersCompleted++;
    }
  }

  const conversionRate =
    productViews > 0 ? Number(((addToCart / productViews) * 100).toFixed(1)) : 0;

  return {
    totalEvents: events.length,
    storefrontEvents,
    adminEvents,
    topViewedProducts: Array.from(productViewMap.values())
      .sort((a, b) => b.views - a.views)
      .slice(0, 6),
    topSearches: Array.from(searchMap.entries())
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    topCategories: Array.from(categoryMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    funnel: {
      productViews,
      addToCart,
      checkoutIntents,
      ordersCompleted,
      conversionRate,
    },
    recentEvents: [...events].slice(-25).reverse(),
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a Shopify-compatible Product Import CSV from Diseños Guillermo's Parent/Child inventory.
 */
export function buildShopifyCsv(items: InventoryItem[]): string {
  const headers = [
    'Handle',
    'Title',
    'Body (HTML)',
    'Vendor',
    'Product Category',
    'Type',
    'Tags',
    'Published',
    'Option1 Name',
    'Option1 Value',
    'Option2 Name',
    'Option2 Value',
    'Variant SKU',
    'Variant Inventory Tracker',
    'Variant Inventory Qty',
    'Variant Inventory Policy',
    'Variant Fulfillment Service',
    'Variant Price',
    'Variant Requires Shipping',
    'Status',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];
  const parents = items.filter((i) => i.tipo === 'PADRE' && i.marcaEliminacion !== 'SI');

  for (const padre of parents) {
    const hijos = items.filter(
      (i) => i.tipo === 'HIJO' && i.skuPadre === padre.skuPadre && i.marcaEliminacion !== 'SI'
    );
    const handle = padre.skuPadre.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const vendor = SUPPLIER_NAMES[padre.proveedor] || 'Diseños Guillermo';
    const extrasText =
      Array.isArray(padre.accesorios) && padre.accesorios.length > 0
        ? `<p>Incluye: ${padre.accesorios.join(', ')}.</p>`
        : '';
    const bodyHtml = `<p>${padre.subtitulo || padre.descripcion}. Marroquinería y calzado artesanal hecho en Cali, Colombia por Diseños Guillermo.</p>${extrasText}`;
    const tags = [padre.categoria, padre.proveedor, 'Artesanal', 'Cali', 'DG'].join(', ');

    hijos.forEach((hijo, idx) => {
      const row = [
        handle,
        idx === 0 ? padre.descripcion : '',
        idx === 0 ? bodyHtml : '',
        idx === 0 ? vendor : '',
        idx === 0 ? 'Apparel & Accessories' : '',
        idx === 0 ? padre.categoria : '',
        idx === 0 ? tags : '',
        idx === 0 ? (padre.stockActual > 0 ? 'TRUE' : 'FALSE') : '',
        'Talla',
        hijo.talla || 'Única',
        'Color',
        hijo.color || 'Único',
        hijo.skuHijo,
        'shopify',
        hijo.stockActual,
        'deny',
        'manual',
        hijo.precioDetal,
        'TRUE',
        idx === 0 ? (padre.stockActual > 0 ? 'active' : 'draft') : '',
      ];
      rows.push(row.map(escapeCsvCell).join(','));
    });
  }

  return rows.join('\n');
}

export function isValidShopifyDomain(domain: string): boolean {
  const cleaned = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]\.myshopify\.com$/.test(cleaned);
}

export function normalizeShopifyDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}
