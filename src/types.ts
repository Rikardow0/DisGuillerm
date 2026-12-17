export type SupplierCode = 'DG' | 'PL' | 'EE' | 'ML' | 'CR' | 'EB' | 'GX';

export type ProductCategory =
  | 'Calzado'
  | 'Bolsos'
  | 'Maletín'
  | 'Cartera'
  | 'Correa'
  | 'Billetera'
  | 'Canguro'
  | 'Gorras'
  | 'Accesorios';

export type InventoryRecordType = 'PADRE' | 'HIJO';

export type SaleModality = '' | 'DETAL' | 'MAYORISTA' | 'DESCUENTO';

export interface InventoryItem {
  id: number;
  tipo: InventoryRecordType;
  proveedor: SupplierCode | string;
  categoria: ProductCategory | string;
  skuPadre: string;
  skuHijo: string;
  refUnicaHijo: string;
  descripcion: string;
  subtitulo?: string;
  material?: string;
  talla: string;
  color: string;
  stockInicial: number;
  stockActual: number;
  ventasRealizadas: number;
  costoUnitario: number;
  precioDetal: number;
  precioMayorista: number;
  tipoVentaReal: SaleModality | string;
  precioVentaEfectivo: number;
  fechaIngreso: string;
  fechaBaja: string;
  fechaCongelado?: string | null;
  estado: 'ACTIVO' | 'INACTIVO';
  marcaEliminacion: 'NO' | 'SI';
  faseManual: string;
  accesorios: string[];
  imagen: string;
  shopifyVariantId?: string;
  diasEnFaseAlta?: number;
  diasEnFaseMedia?: number;
  diasEnFaseSalida?: number;
}

export interface StorefrontVariant {
  id: number;
  skuHijo: string;
  refUnicaHijo: string;
  talla: string;
  color: string;
  stockActual: number;
  precioDetal: number;
  imagen: string;
  shopifyVariantId?: string;
}

export interface StorefrontProduct {
  id: number;
  skuPadre: string;
  descripcion: string;
  subtitulo?: string;
  material?: string;
  categoria: string;
  proveedor: string;
  precioDetal: number;
  stockTotal: number;
  accesorios: string[];
  imagen: string;
  fechaIngreso: string;
  variants: StorefrontVariant[];
}

export interface CartItem {
  variantId: number;
  skuPadre: string;
  skuHijo: string;
  refUnicaHijo: string;
  descripcion: string;
  categoria: string;
  talla: string;
  color: string;
  precioUnitario: number;
  quantity: number;
  maxStock: number;
  imagen: string;
  shopifyVariantId?: string;
}

export type MovementType =
  | 'page_view'
  | 'category_filter'
  | 'search'
  | 'product_view'
  | 'variant_select'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'checkout_intent'
  | 'shopify_redirect'
  | 'order_confirmed'
  | 'quote_request'
  | 'suggestion_submit'
  | 'admin_sale'
  | 'admin_loss'
  | 'admin_new_product'
  | 'admin_phase_change';

export interface MovementEvent {
  id: string;
  type: MovementType;
  timestamp: string;
  source: 'storefront' | 'admin';
  label: string;
  category?: string;
  sku?: string;
  value?: number;
  meta?: Record<string, string | number | boolean>;
}

export type SuggestionStatus = 'nueva' | 'en_revision' | 'implementada';

export interface SuggestionItem {
  id: string;
  nombre: string;
  contacto: string;
  tema: string;
  calificacion: number;
  mensaje: string;
  fecha: string;
  estado: SuggestionStatus;
}

export interface CustomQuoteRequest {
  id: string;
  nombre: string;
  telefono: string;
  correo: string;
  servicio: string;
  detalle: string;
  fecha: string;
}

export interface ShopifyConfig {
  storeDomain: string;
  storefrontTokenConfigured: boolean;
  currency: string;
  checkoutMode: 'shopify_cart' | 'whatsapp_y_reserva';
  lastSyncedAt?: string;
}

export interface MovementSummary {
  totalEvents: number;
  storefrontEvents: number;
  adminEvents: number;
  topViewedProducts: Array<{ sku: string; label: string; views: number }>;
  topSearches: Array<{ term: string; count: number }>;
  topCategories: Array<{ category: string; count: number }>;
  funnel: {
    productViews: number;
    addToCart: number;
    checkoutIntents: number;
    ordersCompleted: number;
    conversionRate: number;
  };
  recentEvents: MovementEvent[];
}

export interface AIInsightAction {
  titulo: string;
  prioridad: 'Alta' | 'Media' | 'Estrategica';
  area: 'Pagina Web' | 'Catalogo e Inventario' | 'Shopify y Conversion' | 'Experiencia en Tienda';
  hallazgo: string;
  accionRecomendada: string;
  impactoEsperado: string;
}

export interface AIInsightsReport {
  generatedAt: string;
  resumenEjecutivo: string;
  indicadorClave: string;
  recomendaciones: AIInsightAction[];
  resumenSugerencias: string;
}

export interface AdminAuthStatus {
  configured: boolean;
  usingEnvPasscode: boolean;
  authenticated: boolean;
}
