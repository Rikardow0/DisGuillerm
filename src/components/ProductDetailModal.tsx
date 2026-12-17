import React, { useEffect, useState } from 'react';
import { Check, ShoppingBag, X } from 'lucide-react';
import type { StorefrontProduct, StorefrontVariant } from '../types';
import { formatCOP, STORE_INFO } from '../utils/inventoryLogic';
import { trackMovement } from '../utils/api';
import { CrestSeal } from './CrestOrnaments';

interface ProductDetailModalProps {
  product: StorefrontProduct | null;
  onClose: () => void;
  onAddToCart: (product: StorefrontProduct, variant: StorefrontVariant, quantity: number) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  onAddToCart,
}) => {
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    if (product && product.variants.length > 0) {
      setSelectedVariantId(product.variants[0].id);
      setQuantity(1);
      setAddedFeedback(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];

  if (!selectedVariant) return null;

  const handleSelectVariant = (variant: StorefrontVariant) => {
    setSelectedVariantId(variant.id);
    setQuantity(1);
    trackMovement({
      type: 'variant_select',
      label: `${product.descripcion} — ${variant.talla} / ${variant.color}`,
      category: product.categoria,
      sku: variant.skuHijo,
    });
  };

  const handleAdd = () => {
    onAddToCart(product, selectedVariant, quantity);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1600);
  };

  const whatsappText = encodeURIComponent(
    `Hola Diseños Guillermo, me interesa la pieza "${product.descripcion}" (SKU: ${selectedVariant.skuHijo}, Talla: ${selectedVariant.talla}, Color: ${selectedVariant.color}) por ${formatCOP(selectedVariant.precioDetal)}.`
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/65 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-[#FAF7F2] border border-[#E8DCCF] rounded-2xl shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2 animate-subtle-reveal my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle de producto"
          className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-[#FAF7F2]/90 border border-[#E8DCCF] text-[#111111] flex items-center justify-center hover:bg-[#111111] hover:text-[#FAF7F2] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left: Product Photography */}
        <div className="bg-[#E8DCCF]/50 relative min-h-[300px] md:min-h-[480px] flex items-center justify-center overflow-hidden">
          {selectedVariant.imagen || product.imagen ? (
            <img
              src={selectedVariant.imagen || product.imagen}
              alt={product.descripcion}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-8 text-center text-[#9C6B43]">
              <CrestSeal size="md" decorative />
              <span className="text-xs">{product.descripcion}</span>
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-[#9C6B43] font-medium">
              <span>{product.categoria}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#111111]/60">{selectedVariant.skuHijo}</span>
              {selectedVariant.refUnicaHijo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#111111]/60">
                    Ref. {selectedVariant.refUnicaHijo}
                  </span>
                </>
              )}
            </div>

            <div>
              <h2 id="pdp-title" className="font-display text-2xl sm:text-3xl font-semibold text-[#111111] leading-tight">
                {product.descripcion}
              </h2>
              {product.subtitulo && (
                <p className="text-sm text-[#111111]/70 mt-2 leading-relaxed">
                  {product.subtitulo}
                </p>
              )}
            </div>

            <div className="flex items-baseline justify-between border-y border-[#E8DCCF] py-3">
              <span className="text-2xl font-semibold text-[#111111] tabular-nums">
                {formatCOP(selectedVariant.precioDetal)}
              </span>
              <span className="text-xs font-medium text-[#9C6B43]">
                {selectedVariant.stockActual === 1
                  ? 'Última unidad disponible'
                  : `${selectedVariant.stockActual} unidades en taller`}
              </span>
            </div>

            {/* Variant Selector */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <p className="text-xs font-semibold text-[#111111]/70">
                  Seleccionar talla y color
                </p>
                <details className="relative group">
                  <summary className="list-none cursor-pointer text-[11px] font-medium text-[#9C6B43] hover:text-[#111111] underline underline-offset-4">
                    Guía de tallas (cm)
                  </summary>
                  <div className="mt-2 rounded-lg border border-[#E8DCCF] bg-white p-3 text-[11px] text-[#111111]/75 space-y-1 shadow-xs">
                    {product.categoria === 'Calzado' ? (
                      <>
                        <p className="font-semibold text-[#111111]">Calzado Colombia (horma estándar):</p>
                        <p>36: 23.0 cm · 37: 23.8 cm · 38: 24.5 cm</p>
                        <p>39: 25.2 cm · 40: 26.0 cm · 41: 26.8 cm</p>
                      </>
                    ) : product.categoria === 'Correa' || product.categoria === 'Billetera' ? (
                      <>
                        <p className="font-semibold text-[#111111]">Correas (talla de pantalón):</p>
                        <p>32: 95 cm · 34: 100 cm · 36: 105 cm (entalle gratuito en taller)</p>
                      </>
                    ) : (
                      <p>
                        Pieza artesanal de proporción boutique. Escríbenos por WhatsApp para
                        medidas exactas en centímetros o personalización.
                      </p>
                    )}
                  </div>
                </details>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {product.variants.map((variant) => {
                  const isActive = variant.id === selectedVariant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => handleSelectVariant(variant)}
                      className={`px-3.5 py-2.5 rounded-lg border text-left transition-all duration-150 ${
                        isActive
                          ? 'border-[#111111] bg-[#111111] text-[#FAF7F2]'
                          : 'border-[#E8DCCF] bg-white text-[#111111] hover:border-[#9C6B43]'
                      }`}
                    >
                      <span className="block text-xs font-semibold whitespace-nowrap truncate">
                        Talla {variant.talla} · {variant.color}
                      </span>
                      <span
                        className={`block text-[11px] mt-0.5 ${
                          isActive ? 'text-[#C8A96B]' : 'text-[#111111]/55'
                        }`}
                      >
                        {variant.stockActual} disponibles
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantity & Materials */}
            <div className="flex items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-[#111111]/70">Cantidad</span>
                <div className="inline-flex items-center border border-[#E8DCCF] rounded-lg bg-white">
                  <button
                    type="button"
                    aria-label="Reducir cantidad"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-9 h-9 flex items-center justify-center text-sm font-medium text-[#111111] hover:bg-[#F5EFE7] transition-colors"
                  >
                    −
                  </button>
                  <span className="w-9 text-center text-sm font-semibold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar cantidad"
                    onClick={() =>
                      setQuantity((q) => Math.min(selectedVariant.stockActual, q + 1))
                    }
                    className="w-9 h-9 flex items-center justify-center text-sm font-medium text-[#111111] hover:bg-[#F5EFE7] transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>
              {product.material && (
                <span className="text-xs text-[#111111]/65 text-right">{product.material}</span>
              )}
            </div>

            {product.accesorios.length > 0 && (
              <div className="text-xs text-[#111111]/70 pt-1">
                <span className="font-semibold text-[#111111]">Incluye: </span>
                {product.accesorios.join(' · ')}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={handleAdd}
              className="w-full py-3.5 px-6 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-all duration-150 flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {addedFeedback ? (
                <>
                  <Check className="w-4 h-4 text-[#C8A96B]" />
                  <span>Agregado a tu bolsa</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4 text-[#C8A96B]" />
                  <span>
                    Agregar a la bolsa — {formatCOP(selectedVariant.precioDetal * quantity)}
                  </span>
                </>
              )}
            </button>

            <a
              href={`https://wa.me/${STORE_INFO.phoneWhatsApp}?text=${whatsappText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-lg border border-[#C8A96B]/70 text-[#111111] hover:bg-[#E8DCCF]/50 text-xs font-semibold transition-colors flex items-center justify-center whitespace-nowrap"
            >
              Consultar por WhatsApp con un asesor
            </a>

            <div className="pt-2 border-t border-[#E8DCCF]/80 flex items-center justify-center gap-2 text-[11px] text-[#111111]/65">
              <CrestSeal size="xs" decorative />
              <span>Sello 100% Calidad · Diseños Guillermo, Cali</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
