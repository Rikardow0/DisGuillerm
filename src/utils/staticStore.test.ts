import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAssetUrl } from './assetUrl';
import { createStaticStore, type StorageLike } from './staticStore';

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

test('resolveAssetUrl resolves root, relative ./, and subpath bases correctly', () => {
  assert.equal(
    resolveAssetUrl('/assets/aistudio/image_6b9bb1b4.png', '/'),
    '/assets/aistudio/image_6b9bb1b4.png'
  );
  assert.equal(
    resolveAssetUrl('/assets/aistudio/image_6b9bb1b4.png', './'),
    './assets/aistudio/image_6b9bb1b4.png'
  );
  assert.equal(
    resolveAssetUrl('/src/assets/images/prod_botin_chelsea_miel_1797523297884.jpg', './'),
    './src/assets/images/prod_botin_chelsea_miel_1797523297884.jpg'
  );
  assert.equal(
    resolveAssetUrl('/src/assets/images/hero.jpg', '/disenos-guillermo/'),
    '/disenos-guillermo/src/assets/images/hero.jpg'
  );
  assert.equal(
    resolveAssetUrl('https://cdn.shopify.com/logo.png', './'),
    'https://cdn.shopify.com/logo.png'
  );
  assert.equal(
    resolveAssetUrl('data:image/jpeg;base64,abc', './'),
    'data:image/jpeg;base64,abc'
  );
});

test('createStaticStore serves 9 catalog products and deducts stock on checkout', () => {
  const mem = createMemoryStorage();
  const store = createStaticStore(mem);

  const initial = store.getPublicCatalog();
  assert.equal(initial.products.length, 9);

  const firstVariant = initial.products[0].variants[0];
  const prevStock = firstVariant.stockActual;

  const orderRes = store.submitCheckout({
    items: [{ variantId: firstVariant.id, quantity: 1 }],
    customerName: 'Laura Gómez',
    customerPhone: '3110000000',
    deliveryCity: 'Cali',
    channel: 'whatsapp',
  });

  assert.equal(orderRes.ok, true);
  assert.match(orderRes.order.orderCode, /^DG-\d{6}$/);

  const after = store.getPublicCatalog();
  const updatedVariant = after.products
    .flatMap((p) => p.variants)
    .find((v) => v.id === firstVariant.id);
  assert.equal(updatedVariant?.stockActual, prevStock - 1);
});

test('createStaticStore enforces admin password setup, login, and protected routes', async () => {
  const mem = createMemoryStorage();
  const store = createStaticStore(mem);

  assert.equal(store.getAdminAuthStatus().configured, false);
  assert.throws(() => store.getAdminInventory('invalid-token'), /no autorizada/i);

  const setup = await store.setupAdminPassword('guillermo2026');
  assert.equal(setup.ok, true);
  assert.equal(store.getAdminAuthStatus(setup.token).authenticated, true);

  await assert.rejects(() => store.loginAdmin('wrongpass'), /Clave incorrecta/i);

  const login = await store.loginAdmin('guillermo2026');
  assert.equal(login.ok, true);

  const inv = store.getAdminInventory(login.token);
  assert.ok(inv.inventory.length >= 25);

  const insights = store.generateLocalInsights(login.token);
  assert.equal(insights.ok, true);
  assert.equal(insights.report.recomendaciones.length, 4);
});

test('createStaticStore persists suggestions and Shopify configuration across reloads', async () => {
  const mem = createMemoryStorage();
  const store1 = createStaticStore(mem);
  const { token } = await store1.setupAdminPassword('clave123');

  store1.submitSuggestion({
    nombre: 'Carlos',
    contacto: '3001112233',
    tema: 'Tallas',
    calificacion: 5,
    mensaje: 'Excelente cuero artesanal en Cali, traigan talla 44.',
  });
  store1.saveAdminShopify(token, {
    storeDomain: 'disenos-guillermo.myshopify.com',
    checkoutMode: 'shopify_cart',
  });

  // Reload new store instance from same storage
  const store2 = createStaticStore(mem);
  const { token: token2 } = await store2.loginAdmin('clave123');
  const sugData = store2.getAdminSuggestions(token2);
  assert.equal(sugData.suggestions[0].nombre, 'Carlos');
  assert.equal(store2.getPublicCatalog().shopify.storeDomain, 'disenos-guillermo.myshopify.com');
});
