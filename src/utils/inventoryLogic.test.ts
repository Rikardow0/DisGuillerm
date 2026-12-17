import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateStorefrontProducts,
  buildShopifyCsv,
  calculateABC,
  calculateDaysInInventory,
  computeInventoryMetrics,
  generateSkuHijo,
  generateSkuPadre,
  getAutoLifecyclePhase,
  getEffectiveLifecyclePhase,
  getTwoConsonants,
  isValidShopifyDomain,
  summarizeMovements,
} from './inventoryLogic';
import type { InventoryItem, MovementEvent } from '../types';

const sampleNow = new Date('2026-12-17T12:00:00Z').getTime();

const sampleItems: InventoryItem[] = [
  {
    id: 1,
    tipo: 'PADRE',
    proveedor: 'DG',
    categoria: 'Calzado',
    skuPadre: 'DG-CAL-DALL',
    skuHijo: '',
    refUnicaHijo: '',
    descripcion: 'Sandalia Tacón Vestir DALL',
    talla: '',
    color: '',
    stockInicial: 10,
    stockActual: 6,
    ventasRealizadas: 4,
    costoUnitario: 50000,
    precioDetal: 120000,
    precioMayorista: 90000,
    tipoVentaReal: '',
    precioVentaEfectivo: 0,
    fechaIngreso: '2026-12-07 12:00:00',
    fechaBaja: '',
    estado: 'ACTIVO',
    marcaEliminacion: 'NO',
    faseManual: '',
    accesorios: ['Caja lujo'],
    imagen: '/src/assets/images/prod_sandalia_nude_1797521362800.jpg',
  },
  {
    id: 2,
    tipo: 'HIJO',
    proveedor: 'DG',
    categoria: 'Calzado',
    skuPadre: 'DG-CAL-DALL',
    skuHijo: 'DG-CAL-DALL-36-ND',
    refUnicaHijo: 'RF-ND-36',
    descripcion: 'Sandalia Tacón Vestir DALL',
    talla: '36',
    color: 'Nude',
    stockInicial: 5,
    stockActual: 3,
    ventasRealizadas: 2,
    costoUnitario: 50000,
    precioDetal: 120000,
    precioMayorista: 90000,
    tipoVentaReal: 'DETAL',
    precioVentaEfectivo: 120000,
    fechaIngreso: '2026-12-07 12:00:00',
    fechaBaja: '',
    estado: 'ACTIVO',
    marcaEliminacion: 'NO',
    faseManual: '',
    accesorios: [],
    imagen: '/src/assets/images/prod_sandalia_nude_1797521362800.jpg',
    diasEnFaseAlta: 8,
    diasEnFaseMedia: 0,
    diasEnFaseSalida: 0,
  },
  {
    id: 3,
    tipo: 'HIJO',
    proveedor: 'DG',
    categoria: 'Calzado',
    skuPadre: 'DG-CAL-DALL',
    skuHijo: 'DG-CAL-DALL-37-NG',
    refUnicaHijo: 'RF-NG-37',
    descripcion: 'Sandalia Tacón Vestir DALL',
    talla: '37',
    color: 'Negro',
    stockInicial: 5,
    stockActual: 0,
    ventasRealizadas: 5,
    costoUnitario: 50000,
    precioDetal: 120000,
    precioMayorista: 90000,
    tipoVentaReal: 'DETAL',
    precioVentaEfectivo: 120000,
    fechaIngreso: '2026-12-07 12:00:00',
    fechaBaja: '2026-12-15 12:00:00',
    estado: 'INACTIVO',
    marcaEliminacion: 'NO',
    faseManual: '',
    accesorios: [],
    imagen: '/src/assets/images/prod_sandalia_nude_1797521362800.jpg',
    diasEnFaseAlta: 6,
    diasEnFaseMedia: 0,
    diasEnFaseSalida: 0,
  },
];

test('getTwoConsonants extracts normalized consonants', () => {
  assert.equal(getTwoConsonants('Nude'), 'ND');
  assert.equal(getTwoConsonants('Café'), 'CF');
  assert.equal(getTwoConsonants('Oro'), 'RX');
  assert.equal(getTwoConsonants(''), 'XX');
});

test('SKU generation produces expected Padre and Hijo formats', () => {
  const padre = generateSkuPadre('DG', 'Calzado', 'Sandalia Tacón');
  assert.equal(padre, 'DG-CAL-SAND');
  const hijo = generateSkuHijo(padre, '38', 'Coñac');
  assert.equal(hijo.skuHijo, 'DG-CAL-SAND-38-CN');
  assert.equal(hijo.autoRef, 'RF-CN-38');
});

test('Lifecycle calculation and frozen pause logic work accurately', () => {
  const days = calculateDaysInInventory('2026-12-07 12:00:00', '', false, null, sampleNow);
  assert.equal(days, 10);
  assert.equal(getAutoLifecyclePhase(10, 3), 'Fase Alta (Quedan 11d)');
  assert.equal(getAutoLifecyclePhase(25, 3), 'Fase Media (Quedan 17d)');
  assert.equal(getAutoLifecyclePhase(50, 3), 'Fase Salida (Quedan 13d)');
  assert.equal(getAutoLifecyclePhase(70, 3), 'Liquidación (>63d)');
  assert.equal(getAutoLifecyclePhase(10, 0), 'Agotado');

  assert.equal(
    getEffectiveLifecyclePhase(
      { stockActual: 5, faseManual: 'Congelado', fechaIngreso: '2026-10-01 00:00:00', fechaBaja: '' },
      sampleNow
    ),
    'Congelado ❄️'
  );
});

test('ABC classification categorizes investment tiers', () => {
  assert.equal(calculateABC(50000, 10), 'A');
  assert.equal(calculateABC(40000, 6), 'B');
  assert.equal(calculateABC(30000, 4), 'C');
});

test('aggregateStorefrontProducts exposes only active in-stock variants without cost data', () => {
  const products = aggregateStorefrontProducts(sampleItems);
  assert.equal(products.length, 1);
  assert.equal(products[0].stockTotal, 3);
  assert.equal(products[0].variants.length, 1);
  assert.equal(products[0].variants[0].skuHijo, 'DG-CAL-DALL-36-ND');
  assert.equal('costoUnitario' in products[0], false);
});

test('computeInventoryMetrics calculates capital, projection, and realized profit', () => {
  const metrics = computeInventoryMetrics(sampleItems, sampleNow);
  assert.equal(metrics.capital, 150000);
  assert.equal(metrics.detalProjection, 360000);
  assert.equal(metrics.totalSalesQty, 7);
  assert.equal(metrics.realProfit, 490000);
  assert.equal(metrics.phases.alta.count, 1);
});

test('summarizeMovements computes funnel and top items', () => {
  const events: MovementEvent[] = [
    { id: '1', type: 'product_view', timestamp: '2026-12-17T10:00:00Z', source: 'storefront', label: 'Sandalia DALL', sku: 'DG-CAL-DALL' },
    { id: '2', type: 'product_view', timestamp: '2026-12-17T10:01:00Z', source: 'storefront', label: 'Sandalia DALL', sku: 'DG-CAL-DALL' },
    { id: '3', type: 'search', timestamp: '2026-12-17T10:02:00Z', source: 'storefront', label: 'bolso cuero' },
    { id: '4', type: 'add_to_cart', timestamp: '2026-12-17T10:03:00Z', source: 'storefront', label: 'Sandalia DALL', sku: 'DG-CAL-DALL-36-ND' },
  ];
  const summary = summarizeMovements(events);
  assert.equal(summary.funnel.productViews, 2);
  assert.equal(summary.funnel.addToCart, 1);
  assert.equal(summary.funnel.conversionRate, 50);
  assert.equal(summary.topSearches[0].term, 'bolso cuero');
});

test('buildShopifyCsv generates valid CSV rows and domain validator rejects unsafe hosts', () => {
  const csv = buildShopifyCsv(sampleItems);
  assert.ok(csv.startsWith('Handle,Title,Body (HTML)'));
  assert.ok(csv.includes('dg-cal-dall'));
  assert.ok(csv.includes('DG-CAL-DALL-36-ND'));

  assert.equal(isValidShopifyDomain('disenos-guillermo.myshopify.com'), true);
  assert.equal(isValidShopifyDomain('https://disenos-guillermo.myshopify.com/'), true);
  assert.equal(isValidShopifyDomain('localhost:3000'), false);
  assert.equal(isValidShopifyDomain('169.254.169.254'), false);
});
