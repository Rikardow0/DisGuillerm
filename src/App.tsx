import { useCallback, useEffect, useState } from 'react';
import type { CartItem, ShopifyConfig, StorefrontProduct, StorefrontVariant } from './types';
import { fetchPublicCatalog, logoutAdmin, trackMovement } from './utils/api';
import { Storefront } from './components/Storefront';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AdminDashboard } from './components/AdminDashboard';

const CART_STORAGE_KEY = 'DG_STOREFRONT_CART_V1';

export default function App() {
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [shopify, setShopify] = useState<ShopifyConfig>({
    storeDomain: '',
    storefrontTokenConfigured: false,
    currency: 'COP',
    checkoutMode: 'whatsapp_y_reserva',
  });
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is CartItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.variantId === 'number' &&
          Number.isFinite(item.precioUnitario) &&
          Number.isFinite(item.quantity) &&
          item.quantity > 0
      );
    } catch {
      return [];
    }
  });

  // Admin session token lives strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminViewActive, setAdminViewActive] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const loadCatalog = useCallback(async () => {
    setCatalogError(null);
    try {
      const data = await fetchPublicCatalog();
      setProducts(Array.isArray(data.products) ? data.products : []);
      if (data.shopify) setShopify(data.shopify);
    } catch (err) {
      console.error('Error loading public catalog:', err);
      setCatalogError('No pudimos sincronizar el catálogo en este momento.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    trackMovement({
      type: 'page_view',
      label: 'Visita tienda Diseños Guillermo',
    });
  }, [loadCatalog]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  // Extra convenience keyboard shortcut for admin: Ctrl+Shift+A
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (adminToken) setAdminViewActive(true);
        else setAuthModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminToken]);

  const handleInvisibleAdminTrigger = () => {
    if (adminToken) {
      setAdminViewActive(true);
    } else {
      setAuthModalOpen(true);
    }
  };

  const handleAddToCart = (
    product: StorefrontProduct,
    variant: StorefrontVariant,
    quantity: number
  ) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.variantId === variant.id);
      if (existing) {
        return prev.map((item) =>
          item.variantId === variant.id
            ? { ...item, quantity: Math.min(variant.stockActual, item.quantity + quantity) }
            : item
        );
      }
      return [
        ...prev,
        {
          variantId: variant.id,
          skuPadre: product.skuPadre,
          skuHijo: variant.skuHijo,
          refUnicaHijo: variant.refUnicaHijo,
          descripcion: product.descripcion,
          categoria: product.categoria,
          talla: variant.talla,
          color: variant.color,
          precioUnitario: variant.precioDetal,
          quantity: Math.min(variant.stockActual, quantity),
          maxStock: variant.stockActual,
          imagen: variant.imagen || product.imagen,
          shopifyVariantId: variant.shopifyVariantId,
        },
      ];
    });

    trackMovement({
      type: 'add_to_cart',
      label: `${product.descripcion} (${variant.talla} · ${variant.color})`,
      category: product.categoria,
      sku: variant.skuHijo,
      value: variant.precioDetal * quantity,
    });
  };

  const handleUpdateCartQty = (variantId: number, qty: number) => {
    if (qty <= 0) {
      handleRemoveCartItem(variantId);
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.variantId === variantId
          ? { ...item, quantity: Math.min(item.maxStock, qty) }
          : item
      )
    );
  };

  const handleRemoveCartItem = (variantId: number) => {
    setCart((prev) => {
      const target = prev.find((i) => i.variantId === variantId);
      if (target) {
        trackMovement({
          type: 'remove_from_cart',
          label: target.descripcion,
          sku: target.skuHijo,
        });
      }
      return prev.filter((item) => item.variantId !== variantId);
    });
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      await logoutAdmin(adminToken);
    }
    setAdminToken(null);
    setAdminViewActive(false);
  };

  if (adminViewActive && adminToken) {
    return (
      <AdminDashboard
        token={adminToken}
        onExitToStorefront={() => {
          loadCatalog();
          setAdminViewActive(false);
        }}
        onLogout={handleAdminLogout}
        onInventoryMutated={loadCatalog}
      />
    );
  }

  return (
    <>
      <Storefront
        products={products}
        shopify={shopify}
        loading={loadingCatalog}
        catalogError={catalogError}
        cart={cart}
        onAddToCart={handleAddToCart}
        onUpdateCartQty={handleUpdateCartQty}
        onRemoveCartItem={handleRemoveCartItem}
        onClearCart={() => setCart([])}
        onRefreshCatalog={loadCatalog}
        onInvisibleAdminTrigger={handleInvisibleAdminTrigger}
      />

      <AdminAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(token) => {
          setAdminToken(token);
          setAuthModalOpen(false);
          setAdminViewActive(true);
        }}
      />
    </>
  );
}
