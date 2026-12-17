import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import {
  INITIAL_INVENTORY,
  INITIAL_MOVEMENTS,
  INITIAL_QUOTES,
  INITIAL_SUGGESTIONS,
} from './src/data/seedData';
import {
  aggregateStorefrontProducts,
  computeInventoryMetrics,
  isValidShopifyDomain,
  normalizeShopifyDomain,
  summarizeMovements,
} from './src/utils/inventoryLogic';
import type {
  AIInsightsReport,
  CustomQuoteRequest,
  InventoryItem,
  MovementEvent,
  MovementType,
  ShopifyConfig,
  SuggestionItem,
  SuggestionStatus,
} from './src/types';

interface AdminCredentialHash {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface PersistedStore {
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
  adminCredential: AdminCredentialHash | null;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      return {
        inventory: Array.isArray(parsed.inventory) && parsed.inventory.length > 0 ? parsed.inventory : [...INITIAL_INVENTORY],
        movements: Array.isArray(parsed.movements) ? parsed.movements : [...INITIAL_MOVEMENTS],
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [...INITIAL_SUGGESTIONS],
        quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [...INITIAL_QUOTES],
        shopify: {
          storeDomain: parsed.shopify?.storeDomain || process.env.SHOPIFY_STORE_DOMAIN || '',
          currency: parsed.shopify?.currency || 'COP',
          checkoutMode: parsed.shopify?.checkoutMode || 'whatsapp_y_reserva',
          lastSyncedAt: parsed.shopify?.lastSyncedAt,
        },
        adminCredential: parsed.adminCredential ?? null,
      };
    }
  } catch (err) {
    console.error('Error loading persisted store, falling back to initial seed:', err);
  }

  return {
    inventory: [...INITIAL_INVENTORY],
    movements: [...INITIAL_MOVEMENTS],
    suggestions: [...INITIAL_SUGGESTIONS],
    quotes: [...INITIAL_QUOTES],
    shopify: {
      storeDomain: process.env.SHOPIFY_STORE_DOMAIN || '',
      currency: 'COP',
      checkoutMode: 'whatsapp_y_reserva',
    },
    adminCredential: null,
  };
}

const store: PersistedStore = loadStore();

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist store to disk:', err);
  }
}

// --- Authentication & Session Management ---
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const activeSessions = new Map<string, { expiresAt: number }>();

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function timingSafeCompareString(a: string, b: string): boolean {
  const key = crypto.randomBytes(32);
  const digestA = crypto.createHmac('sha256', key).update(a).digest();
  const digestB = crypto.createHmac('sha256', key).update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function isAdminConfigured(): boolean {
  return Boolean(getEnvAdminPasscode() || store.adminCredential);
}

function verifyAdminPassword(password: string): boolean {
  const envPass = getEnvAdminPasscode();
  if (envPass) {
    return timingSafeCompareString(password, envPass);
  }
  if (!store.adminCredential) return false;
  const computed = hashPassword(password, store.adminCredential.salt);
  const storedBuf = Buffer.from(store.adminCredential.hash, 'hex');
  const computedBuf = Buffer.from(computed.hash, 'hex');
  if (storedBuf.length !== computedBuf.length) return false;
  return crypto.timingSafeEqual(storedBuf, computedBuf);
}

function createAdminSession(): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim();
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Sesión administrativa no autorizada o expirada.' });
    return;
  }
  next();
}

function recordMovementInternal(event: Omit<MovementEvent, 'id' | 'timestamp'>): MovementEvent {
  const entry: MovementEvent = {
    id: `mv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...event,
  };
  store.movements.push(entry);
  if (store.movements.length > 500) {
    store.movements = store.movements.slice(-500);
  }
  saveStore();
  return entry;
}

const ALLOWED_PUBLIC_MOVEMENTS = new Set<MovementType>([
  'page_view',
  'category_filter',
  'search',
  'product_view',
  'variant_select',
  'add_to_cart',
  'remove_from_cart',
  'checkout_intent',
  'shopify_redirect',
  'quote_request',
  'suggestion_submit',
]);

function getPublicShopifyConfig(): ShopifyConfig {
  return {
    storeDomain: store.shopify.storeDomain,
    storefrontTokenConfigured: Boolean((process.env.SHOPIFY_STOREFRONT_TOKEN || '').trim()),
    currency: store.shopify.currency,
    checkoutMode: store.shopify.checkoutMode,
    lastSyncedAt: store.shopify.lastSyncedAt,
  };
}

// --- Shared Gemini Client ---
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // ==========================================================
  // PUBLIC STOREFRONT API (No customer login required)
  // ==========================================================

  app.get('/api/catalog', (_req, res) => {
    const products = aggregateStorefrontProducts(store.inventory);
    res.json({
      products,
      shopify: getPublicShopifyConfig(),
    });
  });

  app.post('/api/movements', (req, res) => {
    const body = req.body as Partial<MovementEvent>;
    if (!body || typeof body.type !== 'string' || !ALLOWED_PUBLIC_MOVEMENTS.has(body.type as MovementType)) {
      res.status(400).json({ error: 'Tipo de movimiento no válido.' });
      return;
    }

    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 140) : body.type;
    const category = typeof body.category === 'string' ? body.category.trim().slice(0, 60) : undefined;
    const sku = typeof body.sku === 'string' ? body.sku.trim().slice(0, 60) : undefined;
    const value = typeof body.value === 'number' && Number.isFinite(body.value) ? body.value : undefined;

    const saved = recordMovementInternal({
      type: body.type as MovementType,
      source: 'storefront',
      label,
      category,
      sku,
      value,
    });

    res.status(201).json({ ok: true, id: saved.id });
  });

  app.post('/api/suggestions', (req, res) => {
    const { nombre, contacto, tema, calificacion, mensaje } = req.body ?? {};
    if (typeof mensaje !== 'string' || mensaje.trim().length < 5) {
      res.status(400).json({ error: 'Por favor escribe una sugerencia de al menos 5 caracteres.' });
      return;
    }

    const rating = Math.min(5, Math.max(1, Number(calificacion) || 5));
    const item: SuggestionItem = {
      id: `sug-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      nombre: typeof nombre === 'string' && nombre.trim() ? nombre.trim().slice(0, 80) : 'Cliente anónimo',
      contacto: typeof contacto === 'string' ? contacto.trim().slice(0, 80) : '',
      tema: typeof tema === 'string' && tema.trim() ? tema.trim().slice(0, 60) : 'Experiencia web',
      calificacion: rating,
      mensaje: mensaje.trim().slice(0, 800),
      fecha: new Date().toISOString(),
      estado: 'nueva',
    };

    store.suggestions.unshift(item);
    recordMovementInternal({
      type: 'suggestion_submit',
      source: 'storefront',
      label: `Sugerencia: ${item.tema}`,
      category: item.tema,
      value: rating,
    });

    res.status(201).json({ ok: true, suggestion: item });
  });

  app.post('/api/quotes', (req, res) => {
    const { nombre, telefono, correo, servicio, detalle } = req.body ?? {};
    if (typeof nombre !== 'string' || !nombre.trim() || typeof detalle !== 'string' || detalle.trim().length < 5) {
      res.status(400).json({ error: 'Completa tu nombre y el detalle de tu solicitud.' });
      return;
    }

    const quote: CustomQuoteRequest = {
      id: `qt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      nombre: nombre.trim().slice(0, 80),
      telefono: typeof telefono === 'string' ? telefono.trim().slice(0, 40) : '',
      correo: typeof correo === 'string' ? correo.trim().slice(0, 100) : '',
      servicio: typeof servicio === 'string' && servicio.trim() ? servicio.trim().slice(0, 80) : 'Diseño a medida',
      detalle: detalle.trim().slice(0, 800),
      fecha: new Date().toISOString(),
    };

    store.quotes.unshift(quote);
    recordMovementInternal({
      type: 'quote_request',
      source: 'storefront',
      label: `Cotización: ${quote.servicio}`,
      category: quote.servicio,
    });

    res.status(201).json({ ok: true, quote });
  });

  app.post('/api/checkout', (req, res) => {
    const { items, customerName, customerPhone, deliveryCity, channel } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Tu bolsa está vacía.' });
      return;
    }

    const orderItems: Array<{ skuHijo: string; descripcion: string; quantity: number; unitPrice: number }> = [];
    let totalAmount = 0;

    // Validate stock first before mutating
    for (const line of items) {
      const variantId = Number(line.variantId);
      const qty = Math.max(1, Math.floor(Number(line.quantity) || 1));
      const hijo = store.inventory.find(
        (i) => i.id === variantId && i.tipo === 'HIJO' && i.marcaEliminacion !== 'SI'
      );
      if (!hijo) {
        res.status(404).json({ error: 'Uno de los productos seleccionados ya no está disponible.' });
        return;
      }
      if (qty > hijo.stockActual) {
        res.status(409).json({
          error: `Solo quedan ${hijo.stockActual} unidades de ${hijo.descripcion} (${hijo.talla} / ${hijo.color}).`,
        });
        return;
      }
    }

    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);

    for (const line of items) {
      const variantId = Number(line.variantId);
      const qty = Math.max(1, Math.floor(Number(line.quantity) || 1));
      const hijo = store.inventory.find((i) => i.id === variantId && i.tipo === 'HIJO')!;
      hijo.stockActual -= qty;
      hijo.ventasRealizadas = (hijo.ventasRealizadas || 0) + qty;
      hijo.tipoVentaReal = 'DETAL';
      hijo.precioVentaEfectivo = hijo.precioDetal;
      if (hijo.stockActual <= 0) {
        hijo.stockActual = 0;
        hijo.estado = 'INACTIVO';
        hijo.fechaBaja = timestamp;
      }

      const padre = store.inventory.find((i) => i.tipo === 'PADRE' && i.skuPadre === hijo.skuPadre);
      if (padre) {
        const siblings = store.inventory.filter(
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
    recordMovementInternal({
      type: 'order_confirmed',
      source: 'storefront',
      label: `Pedido ${orderCode} (${typeof channel === 'string' ? channel : 'tienda'})`,
      value: totalAmount,
      meta: {
        itemsCount: orderItems.reduce((s, i) => s + i.quantity, 0),
        city: typeof deliveryCity === 'string' ? deliveryCity.slice(0, 60) : 'Cali',
      },
    });

    res.status(201).json({
      ok: true,
      order: {
        orderCode,
        customerName: typeof customerName === 'string' ? customerName.trim().slice(0, 80) : 'Cliente',
        customerPhone: typeof customerPhone === 'string' ? customerPhone.trim().slice(0, 40) : '',
        deliveryCity: typeof deliveryCity === 'string' ? deliveryCity.trim().slice(0, 60) : 'Cali',
        totalAmount,
        items: orderItems,
        createdAt: new Date().toISOString(),
      },
    });
  });

  // ==========================================================
  // ADMIN AUTHENTICATION ROUTES
  // ==========================================================

  app.get('/api/auth/status', (req, res) => {
    const token = extractBearerToken(req);
    res.json({
      configured: isAdminConfigured(),
      usingEnvPasscode: Boolean(getEnvAdminPasscode()),
      authenticated: isTokenValid(token),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (isAdminConfigured()) {
      res.status(409).json({ error: 'La clave de administrador ya fue configurada.' });
      return;
    }

    const { password } = req.body ?? {};
    if (typeof password !== 'string' || password.trim().length < 4) {
      res.status(400).json({ error: 'La clave debe tener al menos 4 caracteres.' });
      return;
    }

    const { salt, hash } = hashPassword(password.trim());
    store.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    saveStore();

    const token = createAdminSession();
    res.status(201).json({ ok: true, token });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!isAdminConfigured()) {
      res.status(400).json({ error: 'Debes configurar la clave inicial de administrador primero.' });
      return;
    }

    const { password } = req.body ?? {};
    if (typeof password !== 'string' || !password.trim()) {
      res.status(400).json({ error: 'Ingresa tu clave de administrador.' });
      return;
    }

    if (!verifyAdminPassword(password.trim())) {
      res.status(401).json({ error: 'Clave incorrecta. Intenta nuevamente.' });
      return;
    }

    const token = createAdminSession();
    res.json({ ok: true, token });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) activeSessions.delete(token);
    res.json({ ok: true });
  });

  // ==========================================================
  // PROTECTED ADMIN ROUTES
  // ==========================================================

  app.get('/api/admin/inventory', requireAdmin, (_req, res) => {
    res.json({
      inventory: store.inventory,
      metrics: computeInventoryMetrics(store.inventory),
    });
  });

  app.post('/api/admin/inventory/product', requireAdmin, (req, res) => {
    const { padre, hijos } = req.body ?? {};
    if (!padre || !Array.isArray(hijos) || hijos.length === 0) {
      res.status(400).json({ error: 'Datos de producto padre e hijos incompletos.' });
      return;
    }

    const sanitizedPadre: InventoryItem = {
      ...padre,
      id: Number(padre.id) || Date.now(),
      tipo: 'PADRE',
      marcaEliminacion: 'NO',
    };

    const sanitizedHijos: InventoryItem[] = hijos.map((h: InventoryItem, idx: number) => ({
      ...h,
      id: Number(h.id) || Date.now() + idx + 1,
      tipo: 'HIJO',
      skuPadre: sanitizedPadre.skuPadre,
      marcaEliminacion: 'NO',
    }));

    store.inventory.push(sanitizedPadre, ...sanitizedHijos);
    recordMovementInternal({
      type: 'admin_new_product',
      source: 'admin',
      label: `Nuevo producto: ${sanitizedPadre.descripcion}`,
      category: sanitizedPadre.categoria,
      sku: sanitizedPadre.skuPadre,
      value: sanitizedPadre.precioDetal,
    });

    res.status(201).json({ ok: true, inventory: store.inventory });
  });

  app.put('/api/admin/inventory/product/:id', requireAdmin, (req, res) => {
    const padreId = Number(req.params.id);
    const { padreUpdates, hijosUpdates } = req.body ?? {};
    const padre = store.inventory.find((i) => i.id === padreId && i.tipo === 'PADRE');
    if (!padre) {
      res.status(404).json({ error: 'Producto padre no encontrado.' });
      return;
    }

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
        const hijo = store.inventory.find((i) => i.id === Number(hUpd.id) && i.tipo === 'HIJO');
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
          hijo.shopifyVariantId = typeof hUpd.shopifyVariantId === 'string' ? hUpd.shopifyVariantId.trim() : hijo.shopifyVariantId;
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

    saveStore();
    res.json({ ok: true, inventory: store.inventory });
  });

  app.patch('/api/admin/inventory/phase/:id', requireAdmin, (req, res) => {
    const padreId = Number(req.params.id);
    const { faseManual } = req.body ?? {};
    const padre = store.inventory.find((i) => i.id === padreId && i.tipo === 'PADRE');
    if (!padre) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }

    padre.faseManual = typeof faseManual === 'string' ? faseManual : '';
    padre.fechaCongelado = padre.faseManual === 'Congelado' ? new Date().toISOString() : null;

    recordMovementInternal({
      type: 'admin_phase_change',
      source: 'admin',
      label: `Fase ${padre.faseManual || 'Automática'} en ${padre.skuPadre}`,
      sku: padre.skuPadre,
    });

    res.json({ ok: true, inventory: store.inventory });
  });

  app.post('/api/admin/inventory/sale', requireAdmin, (req, res) => {
    const { hijoId, quantity, effectivePrice, saleType } = req.body ?? {};
    const hijo = store.inventory.find((i) => i.id === Number(hijoId) && i.tipo === 'HIJO');
    if (!hijo) {
      res.status(404).json({ error: 'Variante no encontrada.' });
      return;
    }

    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    if (qty > hijo.stockActual) {
      res.status(400).json({ error: 'La cantidad supera el stock disponible.' });
      return;
    }

    const price = Math.max(0, Number(effectivePrice) || hijo.precioDetal);
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);

    hijo.stockActual -= qty;
    hijo.ventasRealizadas = (hijo.ventasRealizadas || 0) + qty;
    hijo.tipoVentaReal = String(saleType || 'DETAL');
    hijo.precioVentaEfectivo = price;
    if (hijo.stockActual <= 0) {
      hijo.stockActual = 0;
      hijo.estado = 'INACTIVO';
      hijo.fechaBaja = timestamp;
    }

    const padre = store.inventory.find((i) => i.tipo === 'PADRE' && i.skuPadre === hijo.skuPadre);
    if (padre) {
      const siblings = store.inventory.filter(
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

    recordMovementInternal({
      type: 'admin_sale',
      source: 'admin',
      label: `Venta ${saleType || 'DETAL'}: ${hijo.descripcion} (${qty} un)`,
      category: hijo.categoria,
      sku: hijo.skuHijo,
      value: price * qty,
    });

    res.json({ ok: true, inventory: store.inventory });
  });

  app.post('/api/admin/inventory/loss', requireAdmin, (req, res) => {
    const { hijoId, quantity, reason } = req.body ?? {};
    const hijo = store.inventory.find((i) => i.id === Number(hijoId) && i.tipo === 'HIJO');
    if (!hijo) {
      res.status(404).json({ error: 'Variante no encontrada.' });
      return;
    }

    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    if (qty > hijo.stockActual) {
      res.status(400).json({ error: 'La cantidad supera el stock actual.' });
      return;
    }

    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    hijo.stockActual -= qty;
    if (hijo.stockActual <= 0) {
      hijo.stockActual = 0;
      hijo.estado = 'INACTIVO';
      hijo.fechaBaja = timestamp;
    }

    const padre = store.inventory.find((i) => i.tipo === 'PADRE' && i.skuPadre === hijo.skuPadre);
    if (padre) {
      const siblings = store.inventory.filter(
        (i) => i.tipo === 'HIJO' && i.skuPadre === padre.skuPadre && i.marcaEliminacion !== 'SI'
      );
      padre.stockActual = siblings.reduce((s, h) => s + h.stockActual, 0);
      if (padre.stockActual <= 0) {
        padre.stockActual = 0;
        padre.estado = 'INACTIVO';
        padre.fechaBaja = timestamp;
      }
    }

    recordMovementInternal({
      type: 'admin_loss',
      source: 'admin',
      label: `Salida (${String(reason || 'Ajuste')}): ${hijo.skuHijo} (-${qty} un)`,
      category: hijo.categoria,
      sku: hijo.skuHijo,
    });

    res.json({ ok: true, inventory: store.inventory });
  });

  app.delete('/api/admin/inventory/product/:id', requireAdmin, (req, res) => {
    const padreId = Number(req.params.id);
    const padre = store.inventory.find((i) => i.id === padreId && i.tipo === 'PADRE');
    if (!padre) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    padre.marcaEliminacion = 'SI';
    store.inventory
      .filter((i) => i.skuPadre === padre.skuPadre)
      .forEach((h) => {
        h.marcaEliminacion = 'SI';
      });
    saveStore();
    res.json({ ok: true, inventory: store.inventory });
  });

  app.post('/api/admin/inventory/import', requireAdmin, (req, res) => {
    const { items } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'No se encontraron registros válidos para importar.' });
      return;
    }
    store.inventory = items;
    saveStore();
    res.json({ ok: true, inventory: store.inventory });
  });

  app.post('/api/admin/inventory/reset-metrics', requireAdmin, (_req, res) => {
    store.inventory.forEach((item) => {
      item.ventasRealizadas = 0;
      item.precioVentaEfectivo = 0;
      item.tipoVentaReal = '';
      item.diasEnFaseAlta = 0;
      item.diasEnFaseMedia = 0;
      item.diasEnFaseSalida = 0;
    });
    saveStore();
    res.json({ ok: true, inventory: store.inventory });
  });

  app.get('/api/admin/movements', requireAdmin, (_req, res) => {
    res.json({
      summary: summarizeMovements(store.movements),
    });
  });

  app.get('/api/admin/suggestions', requireAdmin, (_req, res) => {
    res.json({
      suggestions: store.suggestions,
      quotes: store.quotes,
    });
  });

  app.patch('/api/admin/suggestions/:id', requireAdmin, (req, res) => {
    const { estado } = req.body ?? {};
    const validStates: SuggestionStatus[] = ['nueva', 'en_revision', 'implementada'];
    if (!validStates.includes(estado)) {
      res.status(400).json({ error: 'Estado de sugerencia no válido.' });
      return;
    }
    const item = store.suggestions.find((s) => s.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Sugerencia no encontrada.' });
      return;
    }
    item.estado = estado;
    saveStore();
    res.json({ ok: true, suggestion: item });
  });

  app.get('/api/admin/shopify', requireAdmin, (_req, res) => {
    res.json({ shopify: getPublicShopifyConfig() });
  });

  app.put('/api/admin/shopify', requireAdmin, (req, res) => {
    const { storeDomain, checkoutMode } = req.body ?? {};
    if (typeof storeDomain === 'string' && storeDomain.trim()) {
      if (!isValidShopifyDomain(storeDomain)) {
        res.status(400).json({
          error: 'Dominio inválido. Usa el formato oficial tu-tienda.myshopify.com.',
        });
        return;
      }
      store.shopify.storeDomain = normalizeShopifyDomain(storeDomain);
    } else if (storeDomain === '') {
      store.shopify.storeDomain = '';
    }

    if (checkoutMode === 'shopify_cart' || checkoutMode === 'whatsapp_y_reserva') {
      store.shopify.checkoutMode = checkoutMode;
    }
    store.shopify.lastSyncedAt = new Date().toISOString();
    saveStore();
    res.json({ ok: true, shopify: getPublicShopifyConfig() });
  });

  app.post('/api/admin/shopify/test', requireAdmin, async (_req, res) => {
    const domain = store.shopify.storeDomain;
    const token = (process.env.SHOPIFY_STOREFRONT_TOKEN || '').trim();
    if (!domain || !isValidShopifyDomain(domain)) {
      res.status(400).json({ error: 'Configura primero un dominio válido (*.myshopify.com).' });
      return;
    }
    if (!token) {
      res.json({
        ok: true,
        mode: 'permalink_and_csv',
        message: `Dominio ${domain} verificado para enlaces de carrito y exportación CSV. Para sincronización GraphQL en vivo, añade SHOPIFY_STOREFRONT_TOKEN en Settings > Secrets.`,
      });
      return;
    }

    try {
      const endpoint = `https://${domain}/api/2025-01/graphql.json`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Storefront-Access-Token': token,
        },
        body: JSON.stringify({ query: '{ shop { name primaryDomain { url } } }' }),
      });

      if (!response.ok) {
        res.status(502).json({ error: `Shopify respondió con estado HTTP ${response.status}.` });
        return;
      }
      const data = await response.json();
      store.shopify.lastSyncedAt = new Date().toISOString();
      saveStore();
      res.json({
        ok: true,
        mode: 'storefront_api',
        shop: data?.data?.shop ?? null,
        message: `Conexión activa con Shopify (${data?.data?.shop?.name || domain}).`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `No se pudo conectar con Shopify: ${err.message}` : 'Error de conexión con Shopify.',
      });
    }
  });

  // ==========================================================
  // GEMINI AI ANALYTICS API (Reads Movements, Inventory & Suggestions)
  // ==========================================================

  app.post('/api/analytics/insights', requireAdmin, async (_req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Falta configurar GEMINI_API_KEY en el panel Settings > Secrets para ejecutar el análisis con inteligencia artificial.',
      });
      return;
    }

    const movementSummary = summarizeMovements(store.movements);
    const inventoryMetrics = computeInventoryMetrics(store.inventory);
    const activeParents = store.inventory
      .filter((i) => i.tipo === 'PADRE' && i.marcaEliminacion !== 'SI')
      .map((p) => ({
        sku: p.skuPadre,
        nombre: p.descripcion,
        categoria: p.categoria,
        stock: p.stockActual,
        precioDetal: p.precioDetal,
        ventas: p.ventasRealizadas,
        faseManual: p.faseManual || 'auto',
      }));

    const recentSuggestions = store.suggestions.slice(0, 12).map((s) => ({
      tema: s.tema,
      calificacion: s.calificacion,
      mensaje: s.mensaje,
      estado: s.estado,
    }));

    const payload = {
      tienda: {
        nombre: 'Diseños Guillermo (Zapatería y Marroquinería Artesanal)',
        ubicacion: 'Av. 15 Oe. #8-46, Comuna 1, Cali, Valle del Cauca, Colombia',
        shopifyDominioConfigurado: Boolean(store.shopify.storeDomain),
      },
      movimientosWebYTienda: {
        totalEventos: movementSummary.totalEvents,
        productosMasVistos: movementSummary.topViewedProducts,
        busquedasClientes: movementSummary.topSearches,
        categoriasMasExploradas: movementSummary.topCategories,
        embudoConversion: movementSummary.funnel,
      },
      resumenInventario: {
        capitalBodegaCOP: inventoryMetrics.capital,
        proyeccionDetalCOP: inventoryMetrics.detalProjection,
        utilidadAcumuladaCOP: inventoryMetrics.realProfit,
        unidadesVendidas: inventoryMetrics.totalSalesQty,
        fasesCicloVida: inventoryMetrics.phases,
        productos: activeParents,
      },
      buzonSugerencias: recentSuggestions,
      solicitudesCotizacion: store.quotes.slice(0, 8).map((q) => ({
        servicio: q.servicio,
        detalle: q.detalle,
      })),
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        system_instruction:
          'Eres un consultor senior de comercio electrónico de lujo artesanal, Shopify y optimización de tiendas físicas en Cali, Colombia para la marca Diseños Guillermo (calzado, bolsos, maletines, billeteras, correas y accesorios de cuero). Analiza los datos reales de movimientos de clientes, búsquedas sin stock, embudo de conversión, fases de ciclo de vida del inventario y el buzón de sugerencias. Responde estrictamente en español profesional, cercano y accionable, sin inventar cifras que no estén en los datos. Entrega 4 recomendaciones concretas cubriendo página web, catálogo/inventario, Shopify/conversión y experiencia en tienda.',
        input: `Analiza los siguientes movimientos y métricas reales de Diseños Guillermo y genera un plan de mejora concreto:\n${JSON.stringify(payload, null, 2)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              resumenEjecutivo: {
                type: 'string',
                description: 'Diagnóstico ejecutivo en 2-3 frases sobre el estado actual de la tienda.',
              },
              indicadorClave: {
                type: 'string',
                description: 'Hallazgo principal resumido en una sola línea clara.',
              },
              resumenSugerencias: {
                type: 'string',
                description: 'Síntesis de lo que están pidiendo los clientes en el buzón de sugerencias y búsquedas.',
              },
              recomendaciones: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    titulo: { type: 'string' },
                    prioridad: { type: 'string', enum: ['Alta', 'Media', 'Estrategica'] },
                    area: {
                      type: 'string',
                      enum: [
                        'Pagina Web',
                        'Catalogo e Inventario',
                        'Shopify y Conversion',
                        'Experiencia en Tienda',
                      ],
                    },
                    hallazgo: { type: 'string' },
                    accionRecomendada: { type: 'string' },
                    impactoEsperado: { type: 'string' },
                  },
                  required: [
                    'titulo',
                    'prioridad',
                    'area',
                    'hallazgo',
                    'accionRecomendada',
                    'impactoEsperado',
                  ],
                },
              },
            },
            required: ['resumenEjecutivo', 'indicadorClave', 'resumenSugerencias', 'recomendaciones'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'El servicio de análisis no devolvió contenido. Intenta nuevamente.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as Omit<AIInsightsReport, 'generatedAt'>;
      const report: AIInsightsReport = {
        ...parsed,
        generatedAt: new Date().toISOString(),
      };

      res.json({ ok: true, report });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al consultar la API de análisis.';
      res.status(502).json({
        error: `No se pudo generar el análisis de movimientos: ${msg}`,
      });
    }
  });

  // Catch unmatched /api/* endpoints with JSON instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Ruta API no encontrada.' });
  });

  // ==========================================================
  // VITE MIDDLEWARE (DEV) OR STATIC ASSETS (PROD)
  // ==========================================================

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    app.use(express.static(distDir));
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir));
    }
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Diseños Guillermo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
