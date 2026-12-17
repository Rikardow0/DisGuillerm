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
import { AtelierIconMotif, CrestSeal, FiligreeDivider } from './CrestOrnaments';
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

const SERVICES_LIST = [
  {
    num: '01.',
    title: 'Calzado a medida',
    desc: 'Hormado artesanal en cuero genuino adaptado a tu pisada, talla exacta y acabado preferido.',
  },
  {
    num: '02.',
    title: 'Reparación y restauración',
    desc: 'Cambio de suelas, tapetas, costuras reforzadas, teñido y nutrición profunda de cuero.',
  },
  {
    num: '03.',
    title: 'Marroquinería personalizada',
    desc: 'Bolsos, maletines, correas y billeteras con selección de herrajes y grabado discreto.',
  },
  {
    num: '04.',
    title: 'Ajustes de precisión',
    desc: 'Entalle de correas, ajuste de horma y refuerzos en cierres o cargaderas sin perder la estética original.',
  },
  {
    num: '05.',
    title: 'Asesoría en tienda y virtual',
    desc: 'Te acompañamos a elegir combinaciones duraderas para uso diario, ejecutivo o eventos especiales.',
  },
];

const FAQ_ITEMS = [
  {
    q: '¿Cuánto tarda un diseño personalizado o calzado a medida?',
    a: 'Dependiendo del modelo y el tipo de cuero seleccionado, el tiempo de confección artesanal en nuestro taller de Cali es de 5 a 10 días hábiles.',
  },
  {
    q: '¿Realizan envíos dentro de Cali y al resto de Colombia?',
    a: 'Sí. En Cali ofrecemos entrega rápida a domicilio o retiro sin costo en nuestra tienda de la Av. 15 Oe. #8-46 (Comuna 1). A otras ciudades despachamos por transportadora asegurada.',
  },
  {
    q: '¿Cómo puedo solicitar una reparación de calzado o bolso?',
    a: 'Puedes traernos la pieza directamente al taller o enviarnos una foto por WhatsApp al +57 311 7621172 para darte un diagnóstico y cotización inmediata.',
  },
  {
    q: '¿Qué métodos de pago aceptan?',
    a: 'Aceptamos transferencias bancarias, Nequi, Daviplata, pago contra entrega en Cali y pagos electrónicos cuando compres mediante nuestro enlace oficial de Shopify.',
  },
  {
    q: '¿Cómo debo cuidar mis piezas de cuero Diseños Guillermo?',
    a: 'Limpia el cuero con un paño seco y suave, evita exposición prolongada al sol o humedad directa y aplica crema hidratante neutra cada 2 meses. En nuestro taller también realizamos mantenimiento preventivo.',
  },
];

const CLIENT_REVIEWS = [
  {
    quote:
      'Mandé a confeccionar mis zapatos Oxford y las costuras son impecables. Se siente la calidad artesanal desde el primer uso.',
    author: 'Carlos Andrés M.',
    detail: 'Comuna 1 · Cali',
  },
  {
    quote:
      'Compré el bolso Tote Atelier Coñac y la cartera bicolor; el cuero tiene un acabado suave y los herrajes dorados lucen elegantes.',
    author: 'Laura Valentina R.',
    detail: 'San Antonio · Cali',
  },
  {
    quote:
      'Restauraron unos botines que daba por perdidos y quedaron como nuevos. Atención cercana, cumplida y con garantía real.',
    author: 'Felipe Orozco',
    detail: 'Cliente habitual del taller',
  },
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
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [selectedProduct, setSelectedProduct] = useState<StorefrontProduct | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Custom quote modal state
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteForm, setQuoteForm] = useState({
    nombre: '',
    telefono: '',
    correo: '',
    servicio: 'Calzado a medida',
    detalle: '',
  });
  const [quoteStatus, setQuoteStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [quoteError, setQuoteError] = useState('');

  // Suggestion box state
  const [sugForm, setSugForm] = useState({
    nombre: '',
    contacto: '',
    tema: 'Catálogo y productos',
    calificacion: 5,
    mensaje: '',
  });
  const [sugStatus, setSugStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [sugError, setSugError] = useState('');

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    products.forEach((p) => cats.add(p.categoria));
    return ['Todos', ...Array.from(cats)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const catMatch = selectedCategory === 'Todos' || p.categoria === selectedCategory;
      const textMatch =
        !q ||
        p.descripcion.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        p.skuPadre.toLowerCase().includes(q) ||
        p.variants.some(
          (v) => v.color.toLowerCase().includes(q) || v.talla.toLowerCase().includes(q)
        );
      return catMatch && textMatch;
    });

    if (sortOrder === 'price_asc') {
      return [...list].sort((a, b) => a.precioDetal - b.precioDetal);
    }
    if (sortOrder === 'price_desc') {
      return [...list].sort((a, b) => b.precioDetal - a.precioDetal);
    }
    return list;
  }, [products, selectedCategory, searchQuery, sortOrder]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    trackMovement({
      type: 'category_filter',
      label: `Categoría ${cat}`,
      category: cat,
    });
  };

  const handleSearchCommit = (term: string) => {
    if (term.trim().length >= 3) {
      trackMovement({
        type: 'search',
        label: term.trim(),
      });
    }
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
    setSugError('');
    if (sugForm.mensaje.trim().length < 5) {
      setSugError('Cuéntanos brevemente tu idea o sugerencia (mínimo 5 caracteres).');
      return;
    }

    setSugStatus('sending');
    try {
      await submitSuggestion(sugForm);
      setSugStatus('sent');
      setSugForm({
        nombre: '',
        contacto: '',
        tema: 'Catálogo y productos',
        calificacion: 5,
        mensaje: '',
      });
    } catch (err) {
      setSugStatus('error');
      setSugError(err instanceof Error ? err.message : 'No pudimos guardar tu sugerencia.');
    }
  };

  const handleQuoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteError('');
    if (!quoteForm.nombre.trim() || quoteForm.detalle.trim().length < 5) {
      setQuoteError('Por favor ingresa tu nombre y los detalles de lo que necesitas.');
      return;
    }

    setQuoteStatus('sending');
    try {
      await submitCustomQuote(quoteForm);
      setQuoteStatus('sent');
      setQuoteForm({
        nombre: '',
        telefono: '',
        correo: '',
        servicio: 'Calzado a medida',
        detalle: '',
      });
    } catch (err) {
      setQuoteStatus('error');
      setQuoteError(err instanceof Error ? err.message : 'No se pudo enviar tu solicitud.');
    }
  };

  return (
    <div id="inicio" className="min-h-screen bg-[#F5EFE7] text-[#111111]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#F5EFE7]/95 backdrop-blur-md border-b border-[#E8DCCF]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 md:gap-8">
          {/* Zone 1: Brand Wordmark with Invisible Admin Button on DG Emblem */}
          <BrandMark onInvisibleAdminTrigger={onInvisibleAdminTrigger} />

          {/* Zone 2: 5 Clean Single-Line Nav Links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#111111]/75"
          >
            <a
              href="#coleccion"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline decoration-[#C8A96B]"
            >
              Colección
            </a>
            <a
              href="#taller"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline decoration-[#C8A96B]"
            >
              Taller
            </a>
            <a
              href="#servicios"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline decoration-[#C8A96B]"
            >
              Servicios
            </a>
            <a
              href="#sugerencias"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline decoration-[#C8A96B]"
            >
              Sugerencias
            </a>
            <a
              href="#ubicacion"
              className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline decoration-[#C8A96B]"
            >
              Ubicación
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action (Shopping Bag) + Mobile Menu Button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              aria-label={`Abrir bolsa de compra con ${cartCount} productos`}
              className="px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4 text-[#C8A96B]" />
              <span>Bolsa</span>
              <span className="tabular-nums text-[#C8A96B]">({cartCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menú de navegación"
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-9 h-9 rounded-lg border border-[#E8DCCF] flex items-center justify-center text-[#111111] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Dropdown */}
        {mobileMenuOpen && (
          <nav
            aria-label="Menú móvil"
            className="md:hidden border-t border-[#E8DCCF] bg-[#FAF7F2] px-5 py-4 flex flex-col gap-3 text-sm font-medium"
          >
            {[
              ['#coleccion', 'Colección'],
              ['#taller', 'Taller'],
              ['#servicios', 'Servicios'],
              ['#sugerencias', 'Sugerencias'],
              ['#ubicacion', 'Ubicación'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 text-[#111111] border-b border-[#E8DCCF]/60 last:border-b-0"
              >
                {label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main>
        {/* 1. EDITORIAL HERO SECTION */}
        <section className="max-w-[1200px] mx-auto px-5 sm:px-8 pt-10 pb-16 sm:pt-14 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center space-y-6 animate-subtle-reveal">
              <p className="text-xs font-medium tracking-wide text-[#9C6B43]">
                Marroquinería y Zapatería · Comuna 1, Cali
              </p>

              <h1 className="font-display text-[clamp(2.1rem,3.4vw,3.15rem)] leading-[1.12] font-semibold text-[#111111]">
                Elegancia artesanal con acabado que perdura.
              </h1>

              <p className="text-base text-[#111111]/75 leading-relaxed max-w-md">
                {STORE_INFO.welcomeCopy}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <a
                  href="#coleccion"
                  className="px-6 py-3.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-all duration-150 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <span>Explorar colección</span>
                  <ArrowRight className="w-4 h-4 text-[#C8A96B]" />
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setQuoteStatus('idle');
                    setQuoteModalOpen(true);
                  }}
                  className="px-5 py-3.5 rounded-lg border border-[#C8A96B] text-[#111111] hover:bg-[#E8DCCF]/70 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Solicitar diseño a medida
                </button>
              </div>

              <div className="pt-2 space-y-3">
                <FiligreeDivider label="100% Calidad" />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#111111]/65">
                  <span>Av. 15 Oe. #8-46, Cali</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span>Cuero seleccionado</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span>Catálogo sincronizado</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="relative h-full min-h-[300px] sm:min-h-[420px] rounded-2xl overflow-hidden bg-[#E8DCCF] shadow-sm">
                <img
                  src={HERO_IMAGE}
                  alt="Colección artesanal de bolsos, calzado, correas y billeteras de cuero Diseños Guillermo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full lg:h-full object-cover transition-transform duration-500 hover:scale-[1.02]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. DYNAMIC CATALOG (FED DIRECTLY BY ADMIN INVENTORY) */}
        <section
          id="coleccion"
          className="border-t border-[#E8DCCF] bg-[#FAF7F2] py-16 sm:py-24"
        >
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <p className="text-xs font-medium text-[#9C6B43]">Catálogo actualizado en vivo</p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#111111]">
                  Colección disponible en taller
                </h2>
                <p className="text-sm text-[#111111]/70">
                  Cada referencia muestra disponibilidad real por talla y color directamente desde
                  nuestro inventario.
                </p>
              </div>

              {/* Search & Sort Controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-[#9C6B43] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    aria-label="Buscar calzado, bolsos, color o referencia"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onBlur={(e) => handleSearchCommit(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSearchCommit(searchQuery);
                    }}
                    placeholder="Buscar pieza, color o talla..."
                    className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>

                <select
                  aria-label="Ordenar productos"
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'featured' | 'price_asc' | 'price_desc')
                  }
                  className="px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white text-[#111111] focus:outline-none focus:border-[#9C6B43]"
                >
                  <option value="featured">Destacados</option>
                  <option value="price_asc">Menor precio</option>
                  <option value="price_desc">Mayor precio</option>
                </select>
              </div>
            </div>

            {/* Interactive Category Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filtrar colección por categoría"
              className="flex items-center gap-2 overflow-x-auto pb-1"
            >
              {availableCategories.map((category) => {
                const isActive = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleCategoryChange(category)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#111111] text-[#FAF7F2]'
                        : 'bg-[#F5EFE7] text-[#111111]/75 hover:text-[#111111] hover:bg-[#E8DCCF]'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            {/* Product Grid */}
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-[#F5EFE7] border border-[#E8DCCF] overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[4/3] bg-[#E8DCCF]" />
                    <div className="p-5 space-y-3">
                      <div className="h-3 w-20 bg-[#E8DCCF] rounded" />
                      <div className="h-5 w-3/4 bg-[#E8DCCF] rounded" />
                      <div className="h-4 w-1/3 bg-[#E8DCCF] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : catalogError && products.length === 0 ? (
              <div className="rounded-xl border border-[#C8A96B]/50 bg-[#F5EFE7] p-12 text-center space-y-3">
                <CrestSeal size="md" decorative className="mx-auto" />
                <h3 className="font-display text-xl text-[#111111]">
                  No pudimos cargar el catálogo en este momento
                </h3>
                <p className="text-sm text-[#111111]/65 max-w-md mx-auto">{catalogError}</p>
                <button
                  type="button"
                  onClick={onRefreshCatalog}
                  className="mt-2 px-5 py-2.5 rounded-lg bg-[#111111] text-[#FAF7F2] text-xs font-semibold hover:bg-[#2a241f]"
                >
                  Reintentar carga
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E8DCCF] bg-[#F5EFE7] p-12 text-center space-y-3">
                <h3 className="font-display text-xl text-[#111111]">
                  No encontramos piezas con ese filtro
                </h3>
                <p className="text-sm text-[#111111]/65 max-w-md mx-auto">
                  Prueba con otra categoría o escríbenos para diseñar una pieza personalizada en
                  nuestro taller de Cali.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('Todos');
                    setSearchQuery('');
                  }}
                  className="mt-2 px-5 py-2.5 rounded-lg bg-[#111111] text-[#FAF7F2] text-xs font-semibold hover:bg-[#2a241f]"
                >
                  Ver toda la colección
                </button>
              </div>
            ) : (
              <div
                data-testid="storefront-catalog-grid"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7"
              >
                {filteredProducts.map((product) => {
                  const uniqueColors = Array.from(new Set(product.variants.map((v) => v.color)));
                  const uniqueSizes = Array.from(new Set(product.variants.map((v) => v.talla)));
                  return (
                    <article
                      key={product.id}
                      className="group rounded-xl bg-white border border-[#E8DCCF] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenProduct(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#E8DCCF]/50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C8A96B]"
                      >
                        {product.imagen ? (
                          <img
                            src={product.imagen}
                            alt={product.descripcion}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#9C6B43]">
                            <CrestSeal size="md" decorative />
                            <span className="text-xs">{product.categoria}</span>
                          </div>
                        )}
                      </button>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 text-xs text-[#9C6B43]">
                            <span>{product.categoria}</span>
                            <span aria-hidden="true">·</span>
                            <span>{product.stockTotal} en stock</span>
                          </div>

                          <h3 className="font-display text-lg font-semibold text-[#111111] leading-snug">
                            <button
                              type="button"
                              onClick={() => handleOpenProduct(product)}
                              className="text-left hover:text-[#9C6B43] transition-colors"
                            >
                              {product.descripcion}
                            </button>
                          </h3>

                          <p className="text-xs text-[#111111]/65 line-clamp-1">
                            {uniqueColors.join(', ')} · Tallas {uniqueSizes.join(', ')}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-[#E8DCCF]/80 flex items-center justify-between gap-3">
                          <span className="text-base font-semibold text-[#111111] tabular-nums">
                            {formatCOP(product.precioDetal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenProduct(product)}
                            className="px-3.5 py-2 rounded-lg bg-[#F5EFE7] hover:bg-[#111111] text-[#111111] hover:text-[#FAF7F2] text-xs font-semibold transition-colors whitespace-nowrap"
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

        {/* 3. EL TALLER & SERVICIOS ARTESANALES */}
        <section id="taller" className="max-w-[1200px] mx-auto px-5 sm:px-8 py-16 sm:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[300px] rounded-2xl overflow-hidden bg-[#E8DCCF]">
                <img
                  src={ATELIER_IMAGE}
                  alt="Maestro zapatero confeccionando calzado artesanal de cuero en el taller de Diseños Guillermo en Cali"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div id="servicios" className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#9C6B43]">
                  Oficio zapatero y marroquinero
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#111111]">
                  Hecho con pasión en el oeste de Cali
                </h2>
                <p className="text-sm sm:text-base text-[#111111]/75 leading-relaxed">
                  En Diseños Guillermo combinamos tradición zapatera y diseño minimalista moderno.
                  Desde piezas nuevas en cuero seleccionado hasta la restauración cuidadosa de tus
                  zapatos y bolsos favoritos.
                </p>
              </div>

              <div className="divide-y divide-[#E8DCCF] border-y border-[#E8DCCF]">
                {SERVICES_LIST.map((service) => (
                  <div
                    key={service.num}
                    className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-baseline"
                  >
                    <h3 className="sm:col-span-5 font-sans text-sm font-semibold text-[#111111]">
                      <span className="font-display text-[#9C6B43] mr-2">{service.num}</span>
                      {service.title}
                    </h3>
                    <p className="sm:col-span-7 text-sm text-[#111111]/70 leading-relaxed">
                      {service.desc}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setQuoteStatus('idle');
                    setQuoteModalOpen(true);
                  }}
                  className="px-6 py-3 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Solicitar cotización de taller
                </button>
                <span className="text-xs text-[#111111]/60">
                  Respuesta rápida el mismo día hábil
                </span>
              </div>
            </div>
          </div>

          {/* Official Emblem & "100% Calidad" Craftsmanship Showcase */}
          <div className="mt-14 sm:mt-20 rounded-2xl bg-[#FAF7F2] border border-[#C8A96B]/45 p-7 sm:p-10">
            <FiligreeDivider label="Sello Oficial · 100% Calidad" className="mb-8" />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-4 flex flex-col items-center text-center gap-4">
                <CrestSeal size="lg" className="shadow-sm" />
                <div className="space-y-1">
                  <p className="font-display text-lg font-semibold text-[#111111]">
                    Emblema Diseños Guillermo
                  </p>
                  <p className="text-xs text-[#9C6B43] tracking-wide">
                    Calzado · Bolsos · Marroquinería fina
                  </p>
                </div>
              </div>

              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-6 lg:border-l lg:border-[#E8DCCF] lg:pl-10">
                <div className="space-y-2.5">
                  <div className="w-11 h-11 rounded-full border border-[#C8A96B]/55 bg-[#F5EFE7] flex items-center justify-center">
                    <AtelierIconMotif type="handbag" className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#111111]">
                    Marroquinería en cuero
                  </h3>
                  <p className="text-xs sm:text-sm text-[#111111]/70 leading-relaxed">
                    Bolsos estructurados, maletines, correas y billeteras con herrajes dorados y
                    costuras de precisión.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="w-11 h-11 rounded-full border border-[#C8A96B]/55 bg-[#F5EFE7] flex items-center justify-center">
                    <AtelierIconMotif type="heel" className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#111111]">
                    Oficio zapatero
                  </h3>
                  <p className="text-xs sm:text-sm text-[#111111]/70 leading-relaxed">
                    Siluetas estilizadas y calzado a medida confeccionado y restaurado en nuestro
                    taller de Cali.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="w-11 h-11 rounded-full border border-[#C8A96B]/55 bg-[#F5EFE7] flex items-center justify-center">
                    <AtelierIconMotif type="crest" className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#111111]">
                    Garantía 100% Calidad
                  </h3>
                  <p className="text-xs sm:text-sm text-[#111111]/70 leading-relaxed">
                    Cada par y accesorio pasa por revisión manual de acabados antes de salir de
                    nuestra boutique.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. BUZÓN DE SUGERENCIAS & PREGUNTAS FRECUENTES */}
        <section
          id="sugerencias"
          className="border-t border-[#E8DCCF] bg-[#FAF7F2] py-16 sm:py-24"
        >
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            {/* Dynamic Suggestion Box */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#9C6B43]">Tu voz mejora nuestra boutique</p>
                <h2 className="font-display text-3xl font-semibold text-[#111111]">
                  Buzón de sugerencias
                </h2>
                <p className="text-sm text-[#111111]/70 leading-relaxed">
                  ¿Buscas una talla, un color especial, gorras en cuero o alguna mejora en la tienda?
                  Déjanos tu comentario sin necesidad de registrarte.
                </p>
              </div>

              <form
                onSubmit={handleSuggestionSubmit}
                className="bg-white border border-[#E8DCCF] rounded-2xl p-6 sm:p-7 space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="sug-name" className="block text-xs font-medium text-[#111111]/75 mb-1.5">
                      Tu nombre (opcional)
                    </label>
                    <input
                      id="sug-name"
                      type="text"
                      value={sugForm.nombre}
                      onChange={(e) => setSugForm((s) => ({ ...s, nombre: e.target.value }))}
                      placeholder="Anónimo"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-[#FAF7F2]/60 focus:bg-white focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                  <div>
                    <label htmlFor="sug-topic" className="block text-xs font-medium text-[#111111]/75 mb-1.5">
                      Tema
                    </label>
                    <select
                      id="sug-topic"
                      value={sugForm.tema}
                      onChange={(e) => setSugForm((s) => ({ ...s, tema: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-[#FAF7F2]/60 focus:bg-white focus:outline-none focus:border-[#9C6B43]"
                    >
                      <option value="Catálogo y productos">Catálogo y productos</option>
                      <option value="Experiencia web">Experiencia web</option>
                      <option value="Tienda física en Cali">Tienda física en Cali</option>
                      <option value="Tallas y diseños a medida">Tallas y diseños a medida</option>
                      <option value="Envíos y pagos">Envíos y pagos</option>
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#111111]/75 mb-2">
                    Calificación de tu experiencia
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Calificar con ${star} de 5 estrellas`}
                        onClick={() => setSugForm((s) => ({ ...s, calificacion: star }))}
                        className="w-9 h-9 rounded-lg border border-[#E8DCCF] bg-[#FAF7F2] hover:border-[#C8A96B] flex items-center justify-center transition-colors"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            star <= sugForm.calificacion
                              ? 'fill-[#C8A96B] text-[#C8A96B]'
                              : 'text-[#111111]/25'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs text-[#111111]/60 tabular-nums">
                      {sugForm.calificacion} / 5
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="sug-message" className="block text-xs font-medium text-[#111111]/75 mb-1.5">
                    Tu sugerencia o comentario *
                  </label>
                  <textarea
                    id="sug-message"
                    rows={3}
                    value={sugForm.mensaje}
                    onChange={(e) => setSugForm((s) => ({ ...s, mensaje: e.target.value }))}
                    placeholder="Ej. Me gustaría ver botines en cuero miel talla 39 o poder filtrar por altura de tacón..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-[#FAF7F2]/60 focus:bg-white focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>

                {sugError && (
                  <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {sugError}
                  </p>
                )}

                {sugStatus === 'sent' && (
                  <p
                    role="status"
                    className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 font-medium"
                  >
                    ¡Gracias por tu aporte! Tu sugerencia ya fue recibida por nuestro equipo de
                    Diseños Guillermo.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={sugStatus === 'sending'}
                  className="px-6 py-3 rounded-lg bg-[#111111] hover:bg-[#2a241f] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold transition-colors"
                >
                  {sugStatus === 'sending' ? 'Enviando sugerencia...' : 'Enviar al buzón'}
                </button>
              </form>
            </div>

            {/* FAQ Accordion */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#9C6B43]">Información útil</p>
                <h2 className="font-display text-3xl font-semibold text-[#111111]">
                  Preguntas frecuentes
                </h2>
              </div>

              <div className="divide-y divide-[#E8DCCF] border-y border-[#E8DCCF]">
                {FAQ_ITEMS.map((item) => (
                  <details key={item.q} className="group py-4">
                    <summary className="list-none cursor-pointer flex items-center justify-between gap-4 text-sm sm:text-base font-medium text-[#111111] hover:text-[#9C6B43] transition-colors">
                      <span>{item.q}</span>
                      <ChevronDown className="w-4 h-4 text-[#9C6B43] shrink-0 transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <p className="mt-3 text-sm text-[#111111]/70 leading-relaxed pr-6">{item.a}</p>
                  </details>
                ))}
              </div>

              {/* Quiet Client Testimonials */}
              <div className="pt-4 space-y-4">
                <FiligreeDivider label="Experiencias en Cali" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {CLIENT_REVIEWS.map((rev) => (
                    <figure
                      key={rev.author}
                      className="rounded-xl bg-white border border-[#E8DCCF] p-4 flex flex-col justify-between gap-3"
                    >
                      <blockquote className="text-xs text-[#111111]/75 leading-relaxed">
                        “{rev.quote}”
                      </blockquote>
                      <figcaption className="pt-2 border-t border-[#F5EFE7]">
                        <span className="block text-xs font-semibold text-[#111111]">
                          {rev.author}
                        </span>
                        <span className="block text-[11px] text-[#9C6B43]">{rev.detail}</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. UBICACIÓN Y CONTACTO (VERIFIED GOOGLE MAPS DATA) */}
        <section id="ubicacion" className="max-w-[1200px] mx-auto px-5 sm:px-8 py-16 sm:py-24">
          <div className="rounded-2xl bg-[#111111] text-[#F5EFE7] p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#C8A96B]">
                  {STORE_INFO.registeredName} · {STORE_INFO.activity}
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#FAF7F2]">
                  Visítanos en nuestra boutique y taller en Cali
                </h2>
                <p className="text-sm text-[#F5EFE7]/75 max-w-xl leading-relaxed">
                  Atención directa para medidas, pruebas de calzado, compras presenciales y recepción
                  de reparaciones artesanales.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-[#C8A96B] mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-[#FAF7F2]">Dirección verificada</p>
                    <p className="text-[#F5EFE7]/75 mt-0.5">{STORE_INFO.address}</p>
                    <p className="text-xs font-mono text-[#C8A96B] mt-1">
                      Código Plus: {STORE_INFO.plusCode}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-[#C8A96B] mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-[#FAF7F2]">Horarios de atención</p>
                    <p className="text-[#F5EFE7]/75 mt-0.5">{STORE_INFO.hoursPrimary}</p>
                    <p className="text-[#F5EFE7]/75">{STORE_INFO.hoursSecondary}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="w-4 h-4 text-[#C8A96B] mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-[#FAF7F2]">Teléfono y WhatsApp</p>
                    <a
                      href={`https://wa.me/${STORE_INFO.phoneWhatsApp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#C8A96B] hover:underline mt-0.5 inline-block"
                    >
                      {STORE_INFO.phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-[#C8A96B] mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-[#FAF7F2]">Correo electrónico</p>
                    <a
                      href={`mailto:${STORE_INFO.email}`}
                      className="text-[#F5EFE7]/85 hover:text-[#C8A96B] mt-0.5 inline-block break-all"
                    >
                      {STORE_INFO.email}
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={STORE_INFO.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-3 rounded-lg bg-[#C8A96B] hover:bg-[#b59457] text-[#111111] text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <span>Abrir en Google Maps</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <a
                  href={`https://wa.me/${STORE_INFO.phoneWhatsApp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-3 rounded-lg border border-[#F5EFE7]/25 hover:border-[#C8A96B] text-[#FAF7F2] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Escribir por WhatsApp
                </a>
              </div>
            </div>

            {/* Clean Embedded Google Maps Frame for Av. 15 Oe. #8-46, Cali */}
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-[#F5EFE7]/15 bg-[#1b1917] aspect-[4/3] relative">
                <iframe
                  title="Mapa de ubicación Diseño Guillermo en Cali"
                  src="https://maps.google.com/maps?q=Av.%2015%20Oe.%20%238-46,%20Cali,%20Valle%20del%20Cauca,%20Colombia&t=&z=16&ie=UTF8&iwloc=&output=embed"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="w-full h-full border-0 opacity-90"
                />
              </div>
              <p className="text-[11px] text-[#F5EFE7]/55 mt-2.5 text-center">
                Comuna 1 · Av. 15 Oeste #8-46 · Cali, Valle del Cauca ({STORE_INFO.plusCode})
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Boutique Footer */}
      <footer className="border-t border-[#E8DCCF] bg-[#F5EFE7] py-10">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#111111]/65">
          <div className="flex items-center gap-3">
            <CrestSeal size="xs" decorative />
            <span className="font-display text-sm font-semibold text-[#111111]">
              Diseños Guillermo
            </span>
            <span aria-hidden="true">·</span>
            <span>Sello 100% Calidad · Cali, Colombia</span>
          </div>
          <p>© {new Date().getFullYear()} Diseños Guillermo. Todos los derechos reservados.</p>
        </div>
      </footer>

      {/* Product Detail Modal */}
      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={(product, variant, qty) => {
          onAddToCart(product, variant, qty);
        }}
      />

      {/* Shopping Bag Drawer */}
      <ShoppingBagDrawer
        isOpen={bagOpen}
        items={cart}
        shopify={shopify}
        onClose={() => setBagOpen(false)}
        onUpdateQty={onUpdateCartQty}
        onRemoveItem={onRemoveCartItem}
        onClearCart={onClearCart}
        onOrderSuccess={onRefreshCatalog}
      />

      {/* Custom Design / Repair Quote Modal */}
      {quoteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quote-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/65 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuoteModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#FAF7F2] border border-[#E8DCCF] p-6 sm:p-8 shadow-2xl space-y-5 animate-subtle-reveal">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#9C6B43]">Taller Diseños Guillermo</p>
                <h3 id="quote-modal-title" className="font-display text-2xl font-semibold text-[#111111] mt-1">
                  Solicita tu diseño o reparación
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar formulario de cotización"
                onClick={() => setQuoteModalOpen(false)}
                className="w-9 h-9 rounded-full border border-[#E8DCCF] flex items-center justify-center text-[#111111] hover:bg-[#111111] hover:text-[#FAF7F2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quoteStatus === 'sent' ? (
              <div className="bg-white border border-[#E8DCCF] rounded-xl p-6 text-center space-y-3">
                <p className="font-display text-xl text-[#111111]">Solicitud recibida</p>
                <p className="text-sm text-[#111111]/70">
                  Nuestro taller revisará tu requerimiento y se comunicará contigo muy pronto.
                </p>
                <button
                  type="button"
                  onClick={() => setQuoteModalOpen(false)}
                  className="px-5 py-2.5 rounded-lg bg-[#111111] text-[#FAF7F2] text-xs font-semibold"
                >
                  Volver a la tienda
                </button>
              </div>
            ) : (
              <form onSubmit={handleQuoteSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="qt-name" className="block text-xs font-medium text-[#111111]/75 mb-1">
                      Nombre *
                    </label>
                    <input
                      id="qt-name"
                      type="text"
                      value={quoteForm.nombre}
                      onChange={(e) => setQuoteForm((q) => ({ ...q, nombre: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                  <div>
                    <label htmlFor="qt-phone" className="block text-xs font-medium text-[#111111]/75 mb-1">
                      WhatsApp / Teléfono
                    </label>
                    <input
                      id="qt-phone"
                      type="tel"
                      value={quoteForm.telefono}
                      onChange={(e) => setQuoteForm((q) => ({ ...q, telefono: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="qt-email" className="block text-xs font-medium text-[#111111]/75 mb-1">
                      Correo electrónico
                    </label>
                    <input
                      id="qt-email"
                      type="email"
                      value={quoteForm.correo}
                      onChange={(e) => setQuoteForm((q) => ({ ...q, correo: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                  <div>
                    <label htmlFor="qt-service" className="block text-xs font-medium text-[#111111]/75 mb-1">
                      Servicio
                    </label>
                    <select
                      id="qt-service"
                      value={quoteForm.servicio}
                      onChange={(e) => setQuoteForm((q) => ({ ...q, servicio: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                    >
                      <option value="Calzado a medida">Calzado a medida</option>
                      <option value="Reparación y restauración">Reparación y restauración</option>
                      <option value="Marroquinería personalizada">Marroquinería personalizada</option>
                      <option value="Ajustes de precisión">Ajustes de precisión</option>
                      <option value="Pedido mayorista">Pedido mayorista</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="qt-detail" className="block text-xs font-medium text-[#111111]/75 mb-1">
                    Cuéntanos qué deseas confeccionar o reparar *
                  </label>
                  <textarea
                    id="qt-detail"
                    rows={3}
                    value={quoteForm.detalle}
                    onChange={(e) => setQuoteForm((q) => ({ ...q, detalle: e.target.value }))}
                    placeholder="Talla, color de cuero, tipo de arreglo o fecha ideal..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>

                {quoteError && (
                  <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {quoteError}
                  </p>
                )}

                <div className="flex justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setQuoteModalOpen(false)}
                    className="px-4 py-2.5 text-sm text-[#111111]/70 hover:text-[#111111]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={quoteStatus === 'sending'}
                    className="px-6 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold"
                  >
                    {quoteStatus === 'sending' ? 'Enviando...' : 'Enviar solicitud'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
