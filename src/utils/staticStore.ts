import {
  INITIAL_INVENTORY,
  INITIAL_MOVEMENTS,
  INITIAL_QUOTES,
  INITIAL_SUGGESTIONS,
} from '../data/seedData';
import type {
  AIInsightsReport,
  AdminAuthStatus,
  CustomQuoteRequest,
  InventoryItem,
  MovementEvent,
  MovementSummary,
  MovementType,
  ShopifyConfig,
  StorefrontProduct,
  SuggestionItem,
  SuggestionStatus,
} from '../types';
import {
  aggregateStorefrontProducts,
  computeInventoryMetrics,
  formatCOP,
  isValidShopifyDomain,
  normalizeShopifyDomain,
  summarizeMovements,
  type InventoryMetricsSummary,
} from './inventoryLogic';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface LocalAdminCredential {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface LocalPersistedStore {
  inventory: InventoryItem[];
  movements: MovementEvent[];
  suggestions: SuggestionItem[];
  quotes: CustomQuoteRequest[];
  shopify: {
    storeDomain: string;
    currency: string;
    checkoutMode: 'shopify_cart' | 'whatsapp_y_reserva';
    lastSyncedAt?: string;
  };
  adminCredential: LocalAdminCredential | null;
}

const STORAGE_KEY = 'DG_STATIC_STORE_V1';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function cloneSeed<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function randomHex(bytesLength = 16): string {
  const bytes = new Uint8Array(bytesLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPasscode(password: string, salt: string): Promise<string> {
  const material = `${salt}:${password}`;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(material);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback FNV-1a double-pass when Web Crypto subtle is unavailable (e.g. non-HTTPS local preview)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < material.length; i += 1) {
    const ch = material.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function createStaticStore(customStorage?: StorageLike) {
  const storage: StorageLike | null =
    customStorage ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);

  const activeSessions = new Map<string, { expiresAt: number }>();

  function loadState(): LocalPersistedStore {
    if (storage) {
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<LocalPersistedStore>;
          return {
            inventory:
              Array.isArray(parsed.inventory) && parsed.inventory.length > 0
                ? parsed.inventory
                : cloneSeed(INITIAL_INVENTORY),
            movements: Array.isArray(parsed.movements) ? parsed.movements : cloneSeed(INITIAL_MOVEMENTS),
            suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : cloneSeed(INITIAL_SUGGESTIONS),
            quotes: Array.isArray(parsed.quotes) ? parsed.quotes : cloneSeed(INITIAL_QUOTES),
            shopify: {
              storeDomain: parsed.shopify?.storeDomain || '',
              currency: parsed.shopify?.currency || 'COP',
              checkoutMode: parsed.shopify?.checkoutMode || 'whatsapp_y_reserva',
              lastSyncedAt: parsed.shopify?.lastSyncedAt,
            },
            adminCredential: parsed.adminCredential ?? null,
          };
        }
      } catch {
        // Corrupted local cache: reset cleanly to seed data
      }
    }

    return {
      inventory: cloneSeed(INITIAL_INVENTORY),
      movements: cloneSeed(INITIAL_MOVEMENTS),
      suggestions: cloneSeed(INITIAL_SUGGESTIONS),
      quotes: cloneSeed(INITIAL_QUOTES),
      shopify: {
        storeDomain: '',
        currency: 'COP',
        checkoutMode: 'whatsapp_y_reserva',
      },
      adminCredential: null,
    };
  }

  let state: LocalPersistedStore = loadState();

  function saveState(): void {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function getPublicShopifyConfig(): ShopifyConfig {
    return {
      storeDomain: state.shopify.storeDomain,
      storefrontTokenConfigured: false,
      currency: state.shopify.currency,
      checkoutMode: state.shopify.checkoutMode,
      lastSyncedAt: state.shopify.lastSyncedAt,
    };
  }

  function isTokenValid(token?: string | null): boolean {
    if (!token) return false;
    const session = activeSessions.get(token);
    if (!session) return false;
    if (Date.now() > session.expiresAt) {
      activeSessions.delete(token);
      return false;
    }
    return true;
  }

  function assertAdmin(token?: string | null): void {
    if (!isTokenValid(token)) {
      throw new Error('Sesión administrativa no autorizada o expirada.');
    }
  }

  function recordMovement(event: Omit<MovementEvent, 'id' | 'timestamp'>): MovementEvent {
    const entry: MovementEvent = {
      id: `mv-${Date.now()}-${randomHex(3)}`,
      timestamp: new Date().toISOString(),
      ...event,
    };
    state.movements.push(entry);
    if (state.movements.length > 500) {
      state.movements = state.movements.slice(-500);
    }
    saveState();
    return entry;
  }

  return {
    getPublicCatalog(): { products: StorefrontProduct[]; shopify: ShopifyConfig } {
      return {
        products: aggregateStorefrontProducts(state.inventory),
        shopify: getPublicShopifyConfig(),
      };
    },

    trackMovement(payload: {
      type: MovementType;
      label: string;
      category?: string;
      sku?: string;
      value?: number;
    }): void {
      recordMovement({
        type: payload.type,
        source: 'storefront',
        label: payload.label.trim().slice(0, 140),
        category: payload.category?.trim().slice(0, 60),
        sku: payload.sku?.trim().slice(0, 60),
        value: typeof payload.value === 'number' && Number.isFinite(payload.value) ? payload.value : undefined,
      });
    },

    submitSuggestion(payload: {
      nombre: string;
      contacto: string;
      tema: string;
      calificacion: number;
      mensaje: string;
    }): { ok: boolean; suggestion: SuggestionItem } {
      if (typeof payload.mensaje !== 'string' || payload.mensaje.trim().length < 5) {
        throw new Error('Por favor escribe una sugerencia de al menos 5 caracteres.');
      }
      const rating = Math.min(5, Math.max(1, Number(payload.calificacion) || 5));
      const item: SuggestionItem = {
        id: `sug-${Date.now()}-${randomHex(2)}`,
        nombre: payload.nombre?.trim() ? payload.nombre.trim().slice(0, 80) : 'Cliente anónimo',
        contacto: payload.contacto?.trim().slice(0, 80) || '',
        tema: payload.tema?.trim() ? payload.tema.trim().slice(0, 60) : 'Experiencia web',
        calificacion: rating,
        mensaje: payload.mensaje.trim().slice(0, 800),
        fecha: new Date().toISOString(),
        estado: 'nueva',
      };
      state.suggestions.unshift(item);
      recordMovement({
        type: 'suggestion_submit',
        source: 'storefront',
        label: `Sugerencia: ${item.tema}`,
        category: item.tema,
        value: rating,
      });
      return { ok: true, suggestion: item };
    },

    submitCustomQuote(payload: {
      nombre: string;
      telefono: string;
      correo: string;
      servicio: string;
      detalle: string;
    }): { ok: boolean; quote: CustomQuoteRequest } {
      if (!payload.nombre?.trim() || !payload.detalle?.trim() || payload.detalle.trim().length < 5) {
        throw new Error('Completa tu nombre y el detalle de tu solicitud.');
      }
      const quote: CustomQuoteRequest = {
        id: `qt-${Date.now()}-${randomHex(2)}`,
        nombre: payload.nombre.trim().slice(0, 80),
        telefono: payload.telefono?.trim().slice(0, 40) || '',
        correo: payload.correo?.trim().slice(0, 100) || '',
        servicio: payload.servicio?.trim() || 'Diseño a medida',
        detalle: payload.detalle.trim().slice(0, 800),
        fecha: new Date().toISOString(),
      };
      state.quotes.unshift(quote);
      recordMovement({
        type: 'quote_request',
        source: 'storefront',
        label: `Cotización: ${quote.servicio}`,
        category: quote.servicio,
      });
      return { ok: true, quote };
    },

    submitCheckout(payload: {
      items: Array<{ variantId: number; quantity: number }>;
      customerName: string;
      customerPhone: string;
      deliveryCity: string;
      channel: string;
    }) {
      if (!Array.isArray(payload.items) || payload.items.length === 0) {
        throw new Error('Tu bolsa está vacía.');
      }

      for (const line of payload.items) {
        const variantId = Number(line.variantId);
        const qty = Math.max(1, Math.floor(Number(line.quantity) || 1));
        const hijo = state.inventory.find(
          (i) => i.id === variantId && i.tipo === 'HIJO' && i.marcaEliminacion !== 'SI'
        );
        if (!hijo) {
          throw new Error('Uno de los productos seleccionados ya no está disponible.');
        }
        if (qty > hijo.stockActual) {
          throw new Error(
            `Solo quedan ${hijo.stockActual} unidades de ${hijo.descripcion} (${hijo.talla} / ${hijo.color}).`
          );
        }
      }

      const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
      const orderItems: Array<{ skuHijo: string; descripcion: string; quantity: number; unitPrice: number }> = [];
      let totalAmount = 0;

      for (const line of payload.items) {
        const variantId = Number(line.variantId);
        const qty = Math.max(1, Math.floor(Number(line.quantity) || 1));
        const hijo = state.inventory.find((i) => i.id === variantId && i.tipo === 'HIJO')!;
        hijo.stockActual -= qty;
        hijo.ventasRealizadas = (hijo.ventasRealizadas || 0) + qty;
        hijo.tipoVentaReal = 'DETAL';
        hijo.precioVentaEfectivo = hijo.precioDetal;
        if (hijo.stockActual <= 0) {
          hijo.stockActual = 0;
          hijo.estado = 'INACTIVO';
          hijo.fechaBaja = timestamp;
        }

        const padre = state.inventory.find((i) => i.tipo === 'PADRE' && i.skuPadre === hijo.skuPadre);
        if (padre) {
          const siblings = state.inventory.filter(
            (i) => i.tipo === 'HIJO' && i.skuPadre === padre.skuPadre && i.marcaEliminacion !== 'SI'
          );
          padre.stockActual = siblings.reduce((s, h) => s + h.stockActual, 0);
          padre.ventasRealizadas = (padre.ventasRealizadas || 0) + qty;
          if (padre.stockActual <= 0) {
            padre.stockActual = 0;
            padre.estado = 'INACTIVO';
            padre.fechaBaja = timestamp;
          }
        }

        totalAmount += hijo.precioDetal * qty;
        orderItems.push({
          skuHijo: hijo.skuHijo,
          descripcion: `${hijo.descripcion} (${hijo.talla} · ${hijo.color})`,
          quantity: qty,
          unitPrice: hijo.precioDetal,
        });
      }

      const orderCode = `DG-${Math.floor(100000 + Math.random() * 900000)}`;
      recordMovement({
        type: 'order_confirmed',
        source: 'storefront',
        label: `Pedido ${orderCode} (${payload.channel || 'tienda'})`,
        value: totalAmount,
      });

      return {
        ok: true,
        order: {
          orderCode,
          customerName: payload.customerName?.trim().slice(0, 80) || 'Cliente',
          customerPhone: payload.customerPhone?.trim().slice(0, 40) || '',
          deliveryCity: payload.deliveryCity?.trim().slice(0, 60) || 'Cali',
          totalAmount,
          items: orderItems,
          createdAt: new Date().toISOString(),
        },
      };
    },

    getAdminAuthStatus(token?: string | null): AdminAuthStatus {
      return {
        configured: Boolean(state.adminCredential),
        usingEnvPasscode: false,
        authenticated: isTokenValid(token),
      };
    },

    async setupAdminPassword(password: string): Promise<{ ok: boolean; token: string }> {
      if (state.adminCredential) {
        throw new Error('La clave de administrador ya fue configurada.');
      }
      if (typeof password !== 'string' || password.trim().length < 4) {
        throw new Error('La clave debe tener al menos 4 caracteres.');
      }
      const salt = randomHex(16);
      const hash = await hashPasscode(password.trim(), salt);
      state.adminCredential = {
        salt,
        hash,
        claimedAt: new Date().toISOString(),
      };
      saveState();
      const token = randomHex(24);
      activeSessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
      return { ok: true, token };
    },

    async loginAdmin(password: string): Promise<{ ok: boolean; token: string }> {
      if (!state.adminCredential) {
        throw new Error('Debes configurar la clave inicial de administrador primero.');
      }
      if (!password?.trim()) {
        throw new Error('Ingresa tu clave de administrador.');
      }
      const computed = await hashPasscode(password.trim(), state.adminCredential.salt);
      if (computed !== state.adminCredential.hash) {
        throw new Error('Clave incorrecta. Intenta nuevamente.');
      }
      const token = randomHex(24);
      activeSessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
      return { ok: true, token };
    },

    logoutAdmin(token: string): void {
      activeSessions.delete(token);
    },

    getAdminInventory(token: string): { inventory: InventoryItem[]; metrics: InventoryMetricsSummary } {
      assertAdmin(token);
      return {
        inventory: state.inventory,
        metrics: computeInventoryMetrics(state.inventory),
      };
    },

    createAdminProduct(token: string, padre: InventoryItem, hijos: InventoryItem[]) {
      assertAdmin(token);
      if (!padre || !Array.isArray(hijos) || hijos.length === 0) {
        throw new Error('Datos de producto padre e hijos incompletos.');
      }
      const sanitizedPadre: InventoryItem = {
        ...padre,
        id: Number(padre.id) || Date.now(),
        tipo: 'PADRE',
        marcaEliminacion: 'NO',
      };
      const sanitizedHijos: InventoryItem[] = hijos.map((h, idx) => ({
        ...h,
        id: Number(h.id) || Date.now() + idx + 1,
        tipo: 'HIJO',
        skuPadre: sanitizedPadre.skuPadre,
        marcaEliminacion: 'NO',
      }));
      state.inventory.push(sanitizedPadre, ...sanitizedHijos);
      recordMovement({
        type: 'admin_new_product',
        source: 'admin',
        label: `Nuevo producto: ${sanitizedPadre.descripcion}`,
        category: sanitizedPadre.categoria,
        sku: sanitizedPadre.skuPadre,
        value: sanitizedPadre.precioDetal,
      });
      return { ok: true, inventory: state.inventory };
    },

    updateAdminProduct(
      token: string,
      padreId: number,
      padreUpdates: Partial<InventoryItem>,
      hijosUpdates: Array<Partial<InventoryItem> & { id: number }>
    ) {
      assertAdmin(token);
      const padre = state.inventory.find((i) => i.id === padreId && i.tipo === 'PADRE');
      if (!padre) throw new Error('Producto padre no encontrado.');

      if (padreUpdates) {
        padre.proveedor = String(padreUpdates.proveedor || padre.proveedor);
        padre.categoria = String(padreUpdates.categoria || padre.categoria);
        padre.descripcion = String(padreUpdates.descripcion || padre.descripcion).trim();
        padre.subtitulo = typeof padreUpdates.subtitulo === 'string' ? padreUpdates.subtitulo.trim() : padre.subtitulo;
        padre.material = typeof padreUpdates.material === 'string' ? padreUpdates.material.trim() : padre.material;
        padre.costoUnitario = Number(padreUpdates.costoUnitario) || 0;
        padre.precioDetal = Number(padreUpdates.precioDetal) || 0;
        padre.precioMayorista = Number(padreUpdates.precioMayorista) || 0;
        if (Array.isArray(padreUpdates.accesorios)) {
          padre.accesorios = padreUpdates.accesorios.map(String);
        }
        if (typeof padreUpdates.imagen === 'string' && padreUpdates.imagen) {
          padre.imagen = padreUpdates.imagen;
        }
      }

      let totalStock = 0;
      if (Array.isArray(hijosUpdates)) {
        for (const hUpd of hijosUpdates) {
          const hijo = state.inventory.find((i) => i.id === Number(hUpd.id) && i.tipo === 'HIJO');
          if (hijo) {
            hijo.proveedor = padre.proveedor;
            hijo.categoria = padre.categoria;
            hijo.descripcion = padre.descripcion;
            hijo.costoUnitario = padre.costoUnitario;
            hijo.precioDetal = padre.precioDetal;
            hijo.precioMayorista = padre.precioMayorista;
            hijo.skuHijo = String(hUpd.skuHijo || hijo.skuHijo).trim();
            hijo.refUnicaHijo = String(hUpd.refUnicaHijo || '').trim().toUpperCase();
            hijo.talla = String(hUpd.talla || hijo.talla).trim();
            hijo.color = String(hUpd.color || hijo.color).trim();
            hijo.shopifyVariantId =
              typeof hUpd.shopifyVariantId === 'string' ? hUpd.shopifyVariantId.trim() : hijo.shopifyVariantId;
            const newStock = Math.max(0, Math.floor(Number(hUpd.stockActual) || 0));
            hijo.stockActual = newStock;
            if (typeof hUpd.imagen === 'string' && hUpd.imagen) hijo.imagen = hUpd.imagen;
            if (newStock > 0 && hijo.estado === 'INACTIVO') {
              hijo.estado = 'ACTIVO';
              hijo.fechaBaja = '';
            } else if (newStock === 0) {
              hijo.estado = 'INACTIVO';
            }
            totalStock += newStock;
          }
        }
      }

      padre.stockActual = totalStock;
      if (totalStock > 0) {
        padre.estado = 'ACTIVO';
        padre.fechaBaja = '';
      } else {
        padre.estado = 'INACTIVO';
      }

      saveState();
      return { ok: true, inventory: state.inventory };
    },

    updateAdminPhase(token: string, padreId: number, faseManual: string) {
      assertAdmin(token);
      const padre = state.inventory.find((i) => i.id === padreId && i.tipo === 'PADRE');
      if (!padre) throw new Error('Producto no encontrado.');
      padre.faseManual = typeof faseManual === 'string' ? faseManual : '';
      padre.fechaCongelado = padre.faseManual === 'Congelado' ? new Date().toISOString() : null;
      recordMovement({
        type: 'admin_phase_change',
        source: 'admin',
        label: `Fase ${padre.faseManual || 'Automática'} en ${padre.skuPadre}`,
        sku: padre.skuPadre,
      });
      return { ok: true, inventory: state.inventory };
    },

    registerAdminSale(
      token: string,
      payload: { hijoId: number; quantity: number; effectivePrice: number; saleType: string }
    ) {
      assertAdmin(token);
      const hijo = state.inventory.find((i) => i.id === Number(payload.hijoId) && i.tipo === 'HIJO');
      if (!hijo) throw new Error('Variante no encontrada.');
      const qty = Math.max(1, Math.floor(Number(payload.quantity) || 1));
      if (qty > hijo.stockActual) throw new Error('La cantidad supera el stock disponible.');
      const price = Math.max(0, Number(payload.effectivePrice) || hijo.precioDetal);
      const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);

      hijo.stockActual -= qty;
      hijo.ventasRealizadas = (hijo.ventasRealizadas || 0) + qty;
      hijo.tipoVentaReal = String(payload.saleType || 'DETAL');
      hijo.precioVentaEfectivo = price;
      if (hijo.stockActual <= 0) {
        hijo.stockActual = 0;
        hijo.estado = 'INACTIVO';
        hijo.fechaBaja = timestamp;
      }

      const padre = state.inventory.find((i) => i.tipo === 'PADRE' && i.skuPadre === hijo.skuPadre);
      if (padre) {
        const siblings = state.inventory.filter(
          (i) => i.tipo === 'HIJO' && i.skuPadre === padre.skuPadre && i.marcaEliminacion !== 'SI'
        );
        padre.stockActual = siblings.reduce((s, h) => s + h.stockActual, 0);
        padre.ventasRealizadas = (padre.ventasRealizadas || 0) + qty;
        if (padre.stockActual <= 0) {
          padre.stockActual = 0;
          padre.estado = 'INACTIVO';
          padre.fechaBaja = timestamp;
        }
      }

      recordMovement({
        type: 'admin_sale',
        source: 'admin',
        label: `Venta ${payload.saleType || 'DETAL'}: ${hijo.descripcion} (${qty} un)`,
        category: hijo.categoria,
        sku: hijo.skuHijo,
        value: price * qty,
      });
      return { ok: true, inventory: state.inventory };
    },

    registerAdminLoss(token: string, payload: { hijoId: number; quantity: number; reason: string }) {
      assertAdmin(token);
      const hijo = state.inventory.find((i) => i.id === Number(payload.hijoId) && i.tipo === 'HIJO');
      if (!hijo) throw new Error('Variante no encontrada.');
      const qty = Math.max(1, Math.floor(Number(payload.quantity) || 1));
      if (qty > hijo.stockActual) throw new Error('La cantidad supera el stock actual.');
      const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);

      hijo.stockActual -= qty;
      if (hijo.stockActual <= 0) {
        hijo.stockActual = 0;
        hijo.estado = 'INACTIVO';
        hijo.fechaBaja = timestamp;
      }

      const padre = state.inventory.find((i) => i.tipo === 'PADRE' && i.skuPadre === hijo.skuPadre);
      if (padre) {
        const siblings = state.inventory.filter(
          (i) => i.tipo === 'HIJO' && i.skuPadre === padre.skuPadre && i.marcaEliminacion !== 'SI'
        );
        padre.stockActual = siblings.reduce((s, h) => s + h.stockActual, 0);
        if (padre.stockActual <= 0) {
          padre.stockActual = 0;
          padre.estado = 'INACTIVO';
          padre.fechaBaja = timestamp;
        }
      }

      recordMovement({
        type: 'admin_loss',
        source: 'admin',
        label: `Salida (${payload.reason || 'Ajuste'}): ${hijo.skuHijo} (-${qty} un)`,
        category: hijo.categoria,
        sku: hijo.skuHijo,
      });
      return { ok: true, inventory: state.inventory };
    },

    deleteAdminProduct(token: string, padreId: number) {
      assertAdmin(token);
      const padre = state.inventory.find((i) => i.id === padreId && i.tipo === 'PADRE');
      if (!padre) throw new Error('Producto no encontrado.');
      padre.marcaEliminacion = 'SI';
      state.inventory
        .filter((i) => i.skuPadre === padre.skuPadre)
        .forEach((h) => {
          h.marcaEliminacion = 'SI';
        });
      saveState();
      return { ok: true, inventory: state.inventory };
    },

    importAdminInventory(token: string, items: InventoryItem[]) {
      assertAdmin(token);
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error('No se encontraron registros válidos para importar.');
      }
      state.inventory = items;
      saveState();
      return { ok: true, inventory: state.inventory };
    },

    resetAdminMetrics(token: string) {
      assertAdmin(token);
      state.inventory.forEach((item) => {
        item.ventasRealizadas = 0;
        item.precioVentaEfectivo = 0;
        item.tipoVentaReal = '';
        item.diasEnFaseAlta = 0;
        item.diasEnFaseMedia = 0;
        item.diasEnFaseSalida = 0;
      });
      saveState();
      return { ok: true, inventory: state.inventory };
    },

    getAdminMovements(token: string): { summary: MovementSummary } {
      assertAdmin(token);
      return { summary: summarizeMovements(state.movements) };
    },

    getAdminSuggestions(token: string): { suggestions: SuggestionItem[]; quotes: CustomQuoteRequest[] } {
      assertAdmin(token);
      return { suggestions: state.suggestions, quotes: state.quotes };
    },

    updateSuggestionStatus(token: string, id: string, estado: SuggestionStatus) {
      assertAdmin(token);
      const item = state.suggestions.find((s) => s.id === id);
      if (!item) throw new Error('Sugerencia no encontrada.');
      item.estado = estado;
      saveState();
      return { ok: true, suggestion: item };
    },

    getAdminShopify(token: string): { shopify: ShopifyConfig } {
      assertAdmin(token);
      return { shopify: getPublicShopifyConfig() };
    },

    saveAdminShopify(
      token: string,
      payload: { storeDomain: string; checkoutMode: 'shopify_cart' | 'whatsapp_y_reserva' }
    ): { ok: boolean; shopify: ShopifyConfig } {
      assertAdmin(token);
      if (typeof payload.storeDomain === 'string' && payload.storeDomain.trim()) {
        if (!isValidShopifyDomain(payload.storeDomain)) {
          throw new Error('Dominio inválido. Usa el formato oficial tu-tienda.myshopify.com.');
        }
        state.shopify.storeDomain = normalizeShopifyDomain(payload.storeDomain);
      } else if (payload.storeDomain === '') {
        state.shopify.storeDomain = '';
      }
      if (payload.checkoutMode === 'shopify_cart' || payload.checkoutMode === 'whatsapp_y_reserva') {
        state.shopify.checkoutMode = payload.checkoutMode;
      }
      state.shopify.lastSyncedAt = new Date().toISOString();
      saveState();
      return { ok: true, shopify: getPublicShopifyConfig() };
    },

    testAdminShopify(token: string): { ok: boolean; mode: string; message: string } {
      assertAdmin(token);
      const domain = state.shopify.storeDomain;
      if (!domain || !isValidShopifyDomain(domain)) {
        throw new Error('Configura primero un dominio válido (*.myshopify.com).');
      }
      return {
        ok: true,
        mode: 'permalink_and_csv',
        message: `Dominio ${domain} listo para enlaces de carrito Shopify y exportación de catálogo CSV desde GitHub Pages.`,
      };
    },

    generateLocalInsights(token: string): { ok: boolean; report: AIInsightsReport } {
      assertAdmin(token);
      const summary = summarizeMovements(state.movements);
      const metrics = computeInventoryMetrics(state.inventory);
      const topProduct = summary.topViewedProducts[0]?.label || 'Colección principal';
      const topCategory = summary.topCategories[0]?.category || 'Calzado';
      const topSearch = summary.topSearches[0]?.term || 'cuero artesanal';
      const lowStockParents = state.inventory.filter(
        (i) => i.tipo === 'PADRE' && i.marcaEliminacion !== 'SI' && i.stockActual > 0 && i.stockActual <= 3
      );
      const newSuggestionsCount = state.suggestions.filter((s) => s.estado === 'nueva').length;

      const report: AIInsightsReport = {
        generatedAt: new Date().toISOString(),
        resumenEjecutivo: `En modo estático (GitHub Pages) registramos ${summary.totalEvents} movimientos de clientes, un inventario activo valorado en ${formatCOP(metrics.capital)} y ${metrics.totalSalesQty} ventas acumuladas. La categoría más explorada es ${topCategory}, encabezada por "${topProduct}".`,
        indicadorClave: `Conversión actual: ${summary.funnel.productViews} vistas de producto → ${summary.funnel.addToCart} agregados a bolsa → ${summary.funnel.ordersCompleted} pedidos confirmados.`,
        resumenSugerencias:
          state.suggestions.length > 0
            ? `Hay ${state.suggestions.length} sugerencias en buzón (${newSuggestionsCount} nuevas) y búsquedas frecuentes como "${topSearch}". Úsalas para priorizar próximas tallas y líneas a medida.`
            : 'Aún no hay sugerencias nuevas en el buzón; invita a los clientes de Cali a dejar su opinión.',
        recomendaciones: [
          {
            titulo: `Destacar ${topCategory} en el primer pantallazo`,
            prioridad: 'Alta',
            area: 'Pagina Web',
            hallazgo: `${topCategory} lidera el interés en catálogo y "${topProduct}" concentra la mayor cantidad de vistas.`,
            accionRecomendada:
              'Mantén las variantes de mayor rotación disponibles en el primer bloque del catálogo y revisa fotos de detalle.',
            impactoEsperado: 'Mayor paso de vistas de producto a bolsa de compra.',
          },
          {
            titulo:
              lowStockParents.length > 0
                ? `Reponer ${lowStockParents.length} referencias con stock crítico`
                : 'Impulsar rotación en referencias en fase de salida',
            prioridad: 'Alta',
            area: 'Catalogo e Inventario',
            hallazgo:
              lowStockParents.length > 0
                ? `Referencias como ${lowStockParents[0].descripcion} tienen 3 o menos unidades disponibles.`
                : `Tienes ${metrics.phases.salida} productos en fase de salida y ${metrics.phases.media} en fase media.`,
            accionRecomendada:
              lowStockParents.length > 0
                ? 'Programa producción en taller para las tallas agotadas y actualiza el stock desde el panel administrador.'
                : 'Activa campañas locales con el precio mayorista o combos de billetera + correa para liberar capital.',
            impactoEsperado: `Proteger la proyección detal de ${formatCOP(metrics.detalProjection)}.`,
          },
          {
            titulo: state.shopify.storeDomain
              ? 'Sincronizar variantes y permalinks en Shopify'
              : 'Enlazar dominio oficial de Shopify',
            prioridad: 'Media',
            area: 'Shopify y Conversion',
            hallazgo: state.shopify.storeDomain
              ? `El dominio ${state.shopify.storeDomain} está configurado en modo ${state.shopify.checkoutMode}.`
              : 'Aún no se ha configurado un dominio *.myshopify.com en la pestaña Shopify.',
            accionRecomendada:
              'Exporta el CSV oficial desde el panel, impórtalo en tu tienda Shopify y asigna el Variant ID a cada talla.',
            impactoEsperado: 'Checkout directo en Shopify con pagos en línea automatizados.',
          },
          {
            titulo: 'Responder solicitudes y buzón de clientes en Cali',
            prioridad: 'Estrategica',
            area: 'Experiencia en Tienda',
            hallazgo: `Se registran ${state.quotes.length} cotizaciones a medida y ${newSuggestionsCount} sugerencias pendientes de revisión.`,
            accionRecomendada:
              'Contacta por WhatsApp (+57 311 7621172) a quienes solicitaron piezas a medida e invítalos al taller en Av. 15 Oe. #8-46.',
            impactoEsperado: 'Fidelización local y mayor ticket promedio en pedidos personalizados.',
          },
        ],
      };

      return { ok: true, report };
    },
  };
}

export const browserStaticStore = createStaticStore();
