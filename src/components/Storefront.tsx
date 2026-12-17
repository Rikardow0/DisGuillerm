import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  Menu,
  Phone,
  Search,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react';
import type { CartItem, ShopifyConfig, StorefrontProduct, StorefrontVariant } from '../types';
import { formatCOP, STORE_INFO } from '../utils/inventoryLogic';
import { submitCustomQuote, submitSuggestion, trackMovement } from '../utils/api';
import { resolveAssetUrl } from '../utils/assetUrl';
import { BrandMark } from './BrandMark';
import { CrestSeal, FiligreeDivider } from './CrestOrnaments';
import { ProductDetailModal } from './ProductDetailModal';
import { ShoppingBagDrawer } from './ShoppingBagDrawer';

const HERO_IMAGE = resolveAssetUrl('/src/assets/images/hero_leather_atelier_1797521363647.jpg');
const ATELIER_IMAGE = resolveAssetUrl('/src/assets/images/atelier_craftsmanship_1797521364857.jpg');

interface StorefrontProps {
  products: StorefrontProduct[];
  shopify: ShopifyConfig;
  loading: boolean;
  catalogError?: string | null;
  cart: CartItem[];
  onAddToCart: (product: StorefrontProduct, variant: StorefrontVariant, quantity: number) => void;
  onUpdateCartQty: (variantId: number, qty: number) => void;
  onRemoveCartItem: (variantId: number) => void;
  onClearCart: () => void;
  onRefreshCatalog: () => void;
  onInvisibleAdminTrigger: () => void;
}

const SERVICES = [
  {
    num: '01.',
    title: 'Calzado a medida',
    desc: 'Hormado artesanal en cuero genuino adaptado a tu pisada, talla y acabado.',
  },
  {
    num: '02.',
    title: 'Marroquinería personalizada',
    desc: 'Bolsos, maletines, billeteras, correas y gorras con herrajes dorados y grabado DG.',
  },
  {
    num: '03.',
    title: 'Restauración de cuero',
    desc: 'Hidratación, cambio de suela y renovación de piezas en nuestro taller de Cali.',
  },
];

const FAQS = [
  {
    q: '¿Cómo realizo un pedido o compro en línea?',
    a: 'Elige tu talla y color en el catálogo, agrégalo a tu bolsa y confirma tu reserva directa o por WhatsApp. Si la tienda Shopify está vinculada, también puedes finalizar el pago directamente allí.',
  },
  {
    q: '¿Hacen envíos en Cali y a toda Colombia?',
    a: 'Sí. Entregamos el mismo día en Cali (o recogida en Av. 15 Oe. #8-46, Comuna 1) y despachamos a nivel nacional en 2 a 4 días hábiles.',
  },
  {
    q: '¿Cómo cuido mis piezas de cuero Diseños Guillermo?',
    a: 'Limpia con un paño de algodón seco después de usar, evita exposición prolongada al agua y aplica crema hidratante neutra para cuero cada 2 meses.',
  },
];

const SUGGESTION_TOPICS = [
  'Experiencia web',
  'Nuevos modelos y tallas',
  'Atención en taller',
  'Envíos y pagos',
];

export const Storefront: React.FC<StorefrontProps> = ({
  products,
  shopify,
  loading,
  catalogError,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onRemoveCartItem,
  onClearCart,
  onRefreshCatalog,
  onInvisibleAdminTrigger,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [selectedProduct, setSelectedProduct] = useState<StorefrontProduct | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Suggestion box state
  const [sugNombre, setSugNombre] = useState('');
  const [sugContacto, setSugContacto] = useState('');
  const [sugTema, setSugTema] = useState(SUGGESTION_TOPICS[0]);
  const [sugRating, setSugRating] = useState(5);
  const [sugMensaje, setSugMensaje] = useState('');
  const [sugStatus, setSugStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [sugFeedback, setSugFeedback] = useState('');

  // Custom quote modal state
  const [quoteNombre, setQuoteNombre] = useState('');
  const [quoteTelefono, setQuoteTelefono] = useState('');
  const [quoteCorreo, setQuoteCorreo] = useState('');
  const [quoteServicio, setQuoteServicio] = useState(SERVICES[0].title);
  const [quoteDetalle, setQuoteDetalle] = useState('');
  const [quoteStatus, setQuoteStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [quoteFeedback, setQuoteFeedback] = useState('');

  const totalBagItems = useMemo(() => cart.reduce((sum, i) => sum + i.quantity, 0), [cart]);

  const categories = useMemo(() => {
    const found = new Set<string>();
    products.forEach((p) => found.add(p.categoria));
    return ['Todos', ...Array.from(found)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory !== 'Todos' && p.categoria !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.descripcion.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        (p.material && p.material.toLowerCase().includes(q)) ||
        p.variants.some((v) => v.color.toLowerCase().includes(q)) ||
        p.variants.some((v) => v.talla.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.precioDetal - b.precioDetal);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.precioDetal - a.precioDetal);
    return list;
  }, [products, selectedCategory, searchQuery, sortBy]);

  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat);
    trackMovement({
      type: 'category_filter',
      label: `Categoría: ${cat}`,
      category: cat,
    });
  };

  const handleOpenProduct = (product: StorefrontProduct) => {
    setSelectedProduct(product);
    trackMovement({
      type: 'product_view',
      label: product.descripcion,
      category: product.categoria,
      sku: product.skuPadre,
      value: product.precioDetal,
    });
  };

  const handleSuggestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sugMensaje.trim().length < 5) {
      setSugStatus('error');
      setSugFeedback('Escribe un mensaje de al menos 5 caracteres.');
      return;
    }
    setSugStatus('sending');
    setSugFeedback('');
    try {
      await submitSuggestion({
        nombre: sugNombre.trim(),
        contacto: sugContacto.trim(),
        tema: sugTema,
        calificacion: sugRating,
        mensaje: sugMensaje.trim(),
      });
      setSugStatus('sent');
      setSugFeedback('Gracias por tu sugerencia. Ya quedó registrada en nuestro buzón.');
      setSugNombre('');
      setSugContacto('');
      setSugMensaje('');
      setSugRating(5);
    } catch (err) {
      setSugStatus('error');
      setSugFeedback(err instanceof Error ? err.message : 'No se pudo enviar la sugerencia.');
    }
  };

  const handleQuoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteNombre.trim() || quoteDetalle.trim().length < 5) {
      setQuoteStatus('error');
      setQuoteFeedback('Completa tu nombre y cuéntanos qué pieza deseas cotizar.');
      return;
    }
    setQuoteStatus('sending');
    setQuoteFeedback('');
    try {
      await submitCustomQuote({
        nombre: quoteNombre.trim(),
        telefono: quoteTelefono.trim(),
        correo: quoteCorreo.trim(),
        servicio: quoteServicio,
        detalle: quoteDetalle.trim(),
      });
      setQuoteStatus('sent');
      setQuoteFeedback('Recibimos tu solicitud. Te contactaremos muy pronto desde nuestro taller en Cali.');
      setQuoteNombre('');
      setQuoteTelefono('');
      setQuoteCorreo('');
      setQuoteDetalle('');
    } catch (err) {
      setQuoteStatus('error');
      setQuoteFeedback(err instanceof Error ? err.message : 'No pudimos enviar tu solicitud.');
    }
  };

  const markImageBroken = (key: string) => {
    setBrokenImages((prev) => ({ ...prev, [key]: true }));
  };

  return (
    <div id="inicio" className="min-h-screen bg-[#F5EFE7] text-[#111111] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#F5EFE7]/95 backdrop-blur-sm border-b border-[#E8DCCF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-2 md:gap-8">
          <BrandMark onInvisibleAdminTrigger={onInvisibleAdminTrigger} />

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-[#4A3F35]"
          >
            <a
              href="#coleccion"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
            >
              Colección
            </a>
            <a
              href="#taller"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
            >
              Taller
            </a>
            <a
              href="#sugerencias"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
            >
              Sugerencias
            </a>
            <a
              href="#ubicacion"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
            >
              Ubicación
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              aria-label={`Abrir bolsa de compra con ${totalBagItems} productos`}
              className="px-3 sm:px-4 py-2 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4 text-[#C8A96B]" />
              <span>Bolsa</span>
              <span className="font-mono text-xs text-[#E8DCCF] tabular-nums">({totalBagItems})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menú"
              className="md:hidden p-2 rounded-lg border border-[#E8DCCF] text-[#111111] hover:bg-[#E8DCCF]/50 transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Menú móvil"
            className="md:hidden border-t border-[#E8DCCF] bg-[#FAF7F2] px-4 py-3 flex flex-col gap-2 text-sm font-medium text-[#111111]"
          >
            <a href="#coleccion" onClick={() => setMobileMenuOpen(false)} className="py-2">
              Colección
            </a>
            <a href="#taller" onClick={() => setMobileMenuOpen(false)} className="py-2">
              Taller y Servicios
            </a>
            <a href="#sugerencias" onClick={() => setMobileMenuOpen(false)} className="py-2">
              Buzón de Sugerencias
            </a>
            <a href="#ubicacion" onClick={() => setMobileMenuOpen(false)} className="py-2">
              Ubicación en Cali
            </a>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* SECTION 1: Editorial Split Hero */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 sm:pt-12 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#9C6B43] tracking-wide mb-3">
                Marroquinería y Zapatería · Comuna 1, Cali
              </p>

              <h1
                className="font-display text-4xl sm:text-5xl lg:text-[54px] font-semibold leading-[1.08] tracking-tight text-[#111111] max-w-xl"
                style={{ textWrap: 'balance' }}
              >
                Elegancia artesanal hecha para perdurar.
              </h1>

              <p className="mt-5 text-base text-[#4A3F35] leading-relaxed max-w-lg">
                Calzado, bolsos, maletines, carteras, billeteras, correas y gorras elaboradas en
                cuero seleccionado. Disponibilidad actualizada directamente desde nuestro taller.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href="#coleccion"
                  className="px-6 py-3 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <span>Explorar colección</span>
                  <ArrowRight className="w-4 h-4 text-[#C8A96B]" />
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setQuoteStatus('idle');
                    setQuoteFeedback('');
                    setQuoteModalOpen(true);
                  }}
                  className="px-6 py-3 rounded-lg border border-[#C8A96B] bg-[#FAF7F2] hover:bg-[#E8DCCF]/50 text-[#111111] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Encargo a medida
                </button>
              </div>

              <div className="mt-10 pt-6 border-t border-[#E8DCCF] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B5B4B]">
                <span>Av. 15 Oe. #8-46, Cali</span>
                <span aria-hidden="true" className="text-[#C8A96B]">·</span>
                <span>100% Calidad artesanal</span>
                <span aria-hidden="true" className="text-[#C8A96B]">·</span>
                <span>Envíos a toda Colombia</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] sm:min-h-[420px] rounded-2xl overflow-hidden border border-[#E8DCCF] bg-[#E8DCCF]/40">
                {!brokenImages.hero ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Colección de cuero artesanal Diseños Guillermo en Cali"
                    referrerPolicy="no-referrer"
                    onError={() => markImageBroken('hero')}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <CrestSeal size="lg" />
                    <p className="mt-4 font-display text-xl text-[#111111]">Diseños Guillermo</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: Simplified Product Catalog */}
        <section id="coleccion" className="bg-[#FAF7F2] border-y border-[#E8DCCF] py-14 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-medium text-[#9C6B43] mb-1.5">Catálogo disponible</p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#111111]">
                  Colección de taller
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-[#8C7B6B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchQuery(val);
                      if (val.trim().length >= 3) {
                        trackMovement({ type: 'search', label: val.trim() });
                      }
                    }}
                    placeholder="Buscar pieza, color o talla..."
                    aria-label="Buscar en el catálogo"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm text-[#111111] placeholder:text-[#8C7B6B] focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  aria-label="Ordenar catálogo"
                  className="px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm text-[#111111] focus:outline-none focus:border-[#9C6B43]"
                >
                  <option value="featured">Destacados</option>
                  <option value="price_asc">Menor precio</option>
                  <option value="price_desc">Mayor precio</option>
                </select>
              </div>
            </div>

            {/* Clean interactive category filter bar */}
            <div
              role="tablist"
              aria-label="Filtrar por categoría"
              className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-8"
            >
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategory(cat)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#111111] text-[#FAF7F2]'
                        : 'bg-[#F5EFE7] text-[#4A3F35] hover:bg-[#E8DCCF] hover:text-[#111111]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Catalog states */}
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="rounded-xl border border-[#E8DCCF] bg-[#F5EFE7] overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[4/3] bg-[#E8DCCF]/70" />
                    <div className="p-5 space-y-3">
                      <div className="h-3 w-24 bg-[#E8DCCF] rounded" />
                      <div className="h-5 w-3/4 bg-[#E8DCCF] rounded" />
                      <div className="h-4 w-28 bg-[#E8DCCF] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : catalogError && products.length === 0 ? (
              <div className="rounded-xl border border-[#E8DCCF] bg-[#F5EFE7] p-10 text-center max-w-lg mx-auto">
                <p className="font-display text-xl text-[#111111]">{catalogError}</p>
                <p className="text-sm text-[#6B5B4B] mt-2">
                  Vuelve a intentarlo para sincronizar el inventario disponible.
                </p>
                <button
                  type="button"
                  onClick={onRefreshCatalog}
                  className="mt-5 px-5 py-2.5 rounded-lg bg-[#111111] text-[#FAF7F2] text-sm font-semibold hover:bg-[#2a241f] transition-colors"
                >
                  Reintentar carga
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E8DCCF] bg-[#F5EFE7] p-10 text-center max-w-lg mx-auto">
                <p className="font-display text-xl text-[#111111]">
                  No encontramos piezas con ese filtro
                </p>
                <p className="text-sm text-[#6B5B4B] mt-2">
                  Prueba otra categoría o escríbenos para fabricarlo a tu medida.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('Todos');
                    setSearchQuery('');
                  }}
                  className="mt-5 px-5 py-2.5 rounded-lg bg-[#111111] text-[#FAF7F2] text-sm font-semibold hover:bg-[#2a241f] transition-colors"
                >
                  Ver toda la colección
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {filteredProducts.map((product) => {
                  const imgKey = `prod-${product.skuPadre}`;
                  const uniqueSizes = Array.from(new Set(product.variants.map((v) => v.talla)));
                  const sizesPreview =
                    uniqueSizes.length > 0 ? uniqueSizes.slice(0, 4).join(' · ') : 'Única';

                  return (
                    <article
                      key={product.skuPadre}
                      className="group rounded-xl border border-[#E8DCCF] bg-[#F5EFE7] overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#C8A96B]"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenProduct(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#E8DCCF]/40 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C8A96B]"
                      >
                        {!brokenImages[imgKey] && product.imagen ? (
                          <img
                            src={product.imagen}
                            alt={product.descripcion}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() => markImageBroken(imgKey)}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#E8DCCF]/50">
                            <CrestSeal size="md" decorative />
                            <span className="mt-3 text-xs font-medium text-[#6B5B4B]">
                              {product.descripcion}
                            </span>
                          </div>
                        )}
                      </button>

                      <div className="p-5 flex flex-col flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#7A6857]">
                          <span>{product.categoria}</span>
                          <span className="tabular-nums">
                            {product.stockTotal} {product.stockTotal === 1 ? 'unidad' : 'unidades'}
                          </span>
                        </div>

                        <h3 className="mt-1.5 font-display text-lg font-semibold text-[#111111] leading-snug">
                          <button
                            type="button"
                            onClick={() => handleOpenProduct(product)}
                            className="text-left hover:text-[#9C6B43] transition-colors focus-visible:outline-none focus-visible:underline"
                          >
                            {product.descripcion}
                          </button>
                        </h3>

                        <p className="mt-1 text-xs text-[#6B5B4B] line-clamp-1">
                          {product.material || 'Cuero genuino artesanal'} · Tallas: {sizesPreview}
                        </p>

                        <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#E8DCCF]/80">
                          <span className="font-mono text-base font-semibold text-[#111111] tabular-nums">
                            {formatCOP(product.precioDetal)}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleOpenProduct(product)}
                            className="px-3.5 py-2 rounded-lg bg-[#111111] hover:bg-[#9C6B43] text-[#FAF7F2] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            Elegir talla
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 3: Unified Atelier, Services & Cali Location */}
        <section id="taller" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left: Atelier Craftsmanship + 3 Clear Services */}
            <div className="lg:col-span-6 space-y-6">
              <div>
                <p className="text-xs font-medium text-[#9C6B43] mb-1.5">Oficio y servicio</p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#111111]">
                  Nuestro taller en Cali
                </h2>
                <p className="mt-3 text-sm sm:text-base text-[#4A3F35] leading-relaxed">
                  Cada pieza pasa por corte manual, costura reforzada y pulido fino. Atendemos
                  pedidos de catálogo, diseños a medida y ventas al por mayor.
                </p>
              </div>

              <div className="aspect-[16/10] rounded-2xl overflow-hidden border border-[#E8DCCF] bg-[#E8DCCF]/40">
                {!brokenImages.atelier ? (
                  <img
                    src={ATELIER_IMAGE}
                    alt="Taller artesanal Diseños Guillermo en Cali"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => markImageBroken('atelier')}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <CrestSeal size="lg" decorative />
                  </div>
                )}
              </div>

              <div className="divide-y divide-[#E8DCCF] border-t border-b border-[#E8DCCF]">
                {SERVICES.map((srv) => (
                  <div key={srv.num} className="py-4 flex items-start gap-4">
                    <span className="font-mono text-xs font-semibold text-[#9C6B43] pt-1 shrink-0">
                      {srv.num}
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-[#111111]">{srv.title}</h3>
                      <p className="text-sm text-[#4A3F35] mt-0.5">{srv.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setQuoteStatus('idle');
                  setQuoteFeedback('');
                  setQuoteModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-colors inline-flex items-center gap-2"
              >
                <span>Solicitar cotización de taller</span>
                <ArrowRight className="w-4 h-4 text-[#C8A96B]" />
              </button>
            </div>

            {/* Right: Google Maps Location + Concise FAQs */}
            <div id="ubicacion" className="lg:col-span-6 space-y-6">
              <div className="rounded-2xl border border-[#E8DCCF] bg-[#FAF7F2] p-6 sm:p-8">
                <div className="flex items-center gap-3 mb-5">
                  <CrestSeal size="sm" decorative />
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#111111]">
                      Visítanos en Comuna 1
                    </h3>
                    <p className="text-xs text-[#7A6857]">
                      Zapatero · Plus Code {STORE_INFO.plusCode}
                    </p>
                  </div>
                </div>

                <div className="space-y-3.5 text-sm text-[#4A3F35]">
                  <div className="flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-[#9C6B43] shrink-0 mt-0.5" />
                    <span>{STORE_INFO.address}</span>
                  </div>
                  <div className="flex items-start gap-3">
                    <Clock className="w-4 h-4 text-[#9C6B43] shrink-0 mt-0.5" />
                    <span>{STORE_INFO.hoursPrimary}</span>
                  </div>
                  <div className="flex items-start gap-3">
                    <Phone className="w-4 h-4 text-[#9C6B43] shrink-0 mt-0.5" />
                    <a
                      href={`tel:${STORE_INFO.phoneDisplay.replace(/\s+/g, '')}`}
                      className="hover:text-[#111111] underline underline-offset-4"
                    >
                      {STORE_INFO.phoneDisplay}
                    </a>
                  </div>
                  <div className="flex items-start gap-3">
                    <Mail className="w-4 h-4 text-[#9C6B43] shrink-0 mt-0.5" />
                    <a
                      href={`mailto:${STORE_INFO.email}`}
                      className="hover:text-[#111111] underline underline-offset-4"
                    >
                      {STORE_INFO.email}
                    </a>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href={STORE_INFO.mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-colors inline-flex items-center gap-2"
                  >
                    <span>Abrir en Google Maps</span>
                    <ExternalLink className="w-4 h-4 text-[#C8A96B]" />
                  </a>
                  <a
                    href={`https://wa.me/${STORE_INFO.phoneWhatsApp}?text=${encodeURIComponent(
                      'Hola Diseños Guillermo, quiero consultar sobre sus piezas de cuero.'
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-lg border border-[#C8A96B] bg-[#F5EFE7] hover:bg-[#E8DCCF] text-[#111111] text-sm font-semibold transition-colors"
                  >
                    Escribir por WhatsApp
                  </a>
                </div>
              </div>

              {/* Clean collapsible FAQs */}
              <div className="rounded-2xl border border-[#E8DCCF] bg-[#FAF7F2] p-6">
                <h3 className="font-display text-xl font-semibold text-[#111111] mb-3">
                  Preguntas frecuentes
                </h3>
                <div className="divide-y divide-[#E8DCCF]">
                  {FAQS.map((item) => (
                    <details key={item.q} className="group py-3">
                      <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-semibold text-[#111111]">
                        <span>{item.q}</span>
                        <ChevronDown className="w-4 h-4 text-[#9C6B43] shrink-0 transition-transform group-open:rotate-180" />
                      </summary>
                      <p className="mt-2 text-sm text-[#4A3F35] leading-relaxed">{item.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: Dynamic Suggestion Box */}
        <section
          id="sugerencias"
          className="bg-[#FAF7F2] border-t border-[#E8DCCF] py-14 sm:py-20"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-2xl border border-[#E8DCCF] bg-[#F5EFE7] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5">
                <CrestSeal size="md" decorative />
                <p className="mt-4 text-xs font-medium text-[#9C6B43]">Buzón de sugerencias</p>
                <h2 className="mt-1 font-display text-3xl font-semibold text-[#111111]">
                  Ayúdanos a mejorar
                </h2>
                <p className="mt-3 text-sm text-[#4A3F35] leading-relaxed">
                  ¿Buscas una talla especial, un nuevo color o alguna mejora en la tienda? Tus
                  comentarios se registran al instante para guiar nuestras próximas colecciones.
                </p>
              </div>

              <form onSubmit={handleSuggestionSubmit} className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sug-nombre" className="block text-xs font-medium text-[#4A3F35] mb-1">
                      Nombre (opcional)
                    </label>
                    <input
                      id="sug-nombre"
                      type="text"
                      value={sugNombre}
                      onChange={(e) => setSugNombre(e.target.value)}
                      placeholder="Tu nombre"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                  <div>
                    <label htmlFor="sug-contacto" className="block text-xs font-medium text-[#4A3F35] mb-1">
                      WhatsApp o correo (opcional)
                    </label>
                    <input
                      id="sug-contacto"
                      type="text"
                      value={sugContacto}
                      onChange={(e) => setSugContacto(e.target.value)}
                      placeholder="Para responderte"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label htmlFor="sug-tema" className="block text-xs font-medium text-[#4A3F35] mb-1">
                      Tema
                    </label>
                    <select
                      id="sug-tema"
                      value={sugTema}
                      onChange={(e) => setSugTema(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#9C6B43]"
                    >
                      {SUGGESTION_TOPICS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#4A3F35] mb-1">
                      Calificación ({sugRating}/5)
                    </span>
                    <div className="flex items-center gap-1 py-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setSugRating(star)}
                          aria-label={`Calificar con ${star} estrellas`}
                          className="p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A96B]"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= sugRating
                                ? 'fill-[#C8A96B] text-[#C8A96B]'
                                : 'text-[#C8B9A6]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="sug-mensaje" className="block text-xs font-medium text-[#4A3F35] mb-1">
                    Tu sugerencia
                  </label>
                  <textarea
                    id="sug-mensaje"
                    rows={3}
                    required
                    value={sugMensaje}
                    onChange={(e) => setSugMensaje(e.target.value)}
                    placeholder="Cuéntanos qué talla, modelo o mejora te gustaría encontrar..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>

                {sugFeedback && (
                  <p
                    className={`text-sm font-medium ${
                      sugStatus === 'error' ? 'text-red-700' : 'text-[#1F5E3B]'
                    }`}
                  >
                    {sugFeedback}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={sugStatus === 'sending'}
                  className="px-6 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold transition-colors"
                >
                  {sugStatus === 'sending' ? 'Enviando...' : 'Enviar al buzón'}
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="bg-[#111111] text-[#E8DCCF] border-t border-[#2a241f]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-3.5">
              <CrestSeal size="sm" dark decorative />
              <div>
                <p className="font-display text-lg font-semibold text-[#F5EFE7]">
                  Diseños Guillermo
                </p>
                <p className="text-xs text-[#C8B9A6]">
                  {STORE_INFO.address} · {STORE_INFO.phoneDisplay}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-[#C8B9A6]">
              <a href="#coleccion" className="hover:text-[#F5EFE7] transition-colors">
                Colección
              </a>
              <a href="#taller" className="hover:text-[#F5EFE7] transition-colors">
                Taller
              </a>
              <a href="#sugerencias" className="hover:text-[#F5EFE7] transition-colors">
                Sugerencias
              </a>
              <a
                href={STORE_INFO.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#F5EFE7] transition-colors"
              >
                Google Maps
              </a>
            </div>
          </div>

          <FiligreeDivider label="100% CALIDAD · CALI, COLOMBIA" className="my-6 opacity-60" />

          <p className="text-center text-xs text-[#8C7B6B]">
            © {new Date().getFullYear()} Diseños Guillermo. Marroquinería y calzado artesanal.
          </p>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={onAddToCart}
        />
      )}

      {/* Shopping Bag Drawer */}
      <ShoppingBagDrawer
        isOpen={bagOpen}
        onClose={() => setBagOpen(false)}
        items={cart}
        shopify={shopify}
        onUpdateQty={onUpdateCartQty}
        onRemoveItem={onRemoveCartItem}
        onClearCart={onClearCart}
        onOrderSuccess={onRefreshCatalog}
      />

      {/* Focused Custom Quote Modal (keeps main page uncluttered) */}
      {quoteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quote-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/65 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#E8DCCF] bg-[#FAF7F2] p-6 sm:p-7 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-xs font-medium text-[#9C6B43]">Taller Diseños Guillermo</p>
                <h3 id="quote-modal-title" className="font-display text-2xl font-semibold text-[#111111]">
                  Cotizar diseño a medida
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                aria-label="Cerrar cotización"
                className="p-2 rounded-lg text-[#6B5B4B] hover:bg-[#E8DCCF]/60 hover:text-[#111111]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuoteSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qt-nombre" className="block text-xs font-medium text-[#4A3F35] mb-1">
                    Tu nombre
                  </label>
                  <input
                    id="qt-nombre"
                    type="text"
                    required
                    value={quoteNombre}
                    onChange={(e) => setQuoteNombre(e.target.value)}
                    placeholder="Nombre completo"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>
                <div>
                  <label htmlFor="qt-tel" className="block text-xs font-medium text-[#4A3F35] mb-1">
                    WhatsApp / Teléfono
                  </label>
                  <input
                    id="qt-tel"
                    type="tel"
                    value={quoteTelefono}
                    onChange={(e) => setQuoteTelefono(e.target.value)}
                    placeholder="+57 311..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qt-correo" className="block text-xs font-medium text-[#4A3F35] mb-1">
                    Correo (opcional)
                  </label>
                  <input
                    id="qt-correo"
                    type="email"
                    value={quoteCorreo}
                    onChange={(e) => setQuoteCorreo(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>
                <div>
                  <label htmlFor="qt-servicio" className="block text-xs font-medium text-[#4A3F35] mb-1">
                    Tipo de servicio
                  </label>
                  <select
                    id="qt-servicio"
                    value={quoteServicio}
                    onChange={(e) => setQuoteServicio(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm focus:outline-none focus:border-[#9C6B43]"
                  >
                    {SERVICES.map((s) => (
                      <option key={s.title} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                    <option value="Pedido al por mayor">Pedido al por mayor</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="qt-detalle" className="block text-xs font-medium text-[#4A3F35] mb-1">
                  Cuéntanos qué necesitas
                </label>
                <textarea
                  id="qt-detalle"
                  rows={3}
                  required
                  value={quoteDetalle}
                  onChange={(e) => setQuoteDetalle(e.target.value)}
                  placeholder="Ejemplo: Botín Chelsea en cuero miel talla 41 o maletín grabado con iniciales..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8DCCF] bg-[#F5EFE7] text-sm focus:outline-none focus:border-[#9C6B43]"
                />
              </div>

              {quoteFeedback && (
                <p
                  className={`text-sm font-medium ${
                    quoteStatus === 'error' ? 'text-red-700' : 'text-[#1F5E3B]'
                  }`}
                >
                  {quoteFeedback}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setQuoteModalOpen(false)}
                  className="px-4 py-2.5 rounded-lg border border-[#E8DCCF] text-sm font-medium text-[#4A3F35] hover:bg-[#E8DCCF]/40"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={quoteStatus === 'sending'}
                  className="px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold"
                >
                  {quoteStatus === 'sending' ? 'Enviando...' : 'Enviar solicitud'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
