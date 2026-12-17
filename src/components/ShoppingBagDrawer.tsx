import React, { useState } from 'react';
import { ExternalLink, Trash2, X } from 'lucide-react';
import type { CartItem, ShopifyConfig } from '../types';
import { formatCOP, STORE_INFO } from '../utils/inventoryLogic';
import { submitStorefrontCheckout, trackMovement } from '../utils/api';
import { CrestSeal, FiligreeDivider } from './CrestOrnaments';

interface ShoppingBagDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  shopify: ShopifyConfig;
  onClose: () => void;
  onUpdateQty: (variantId: number, qty: number) => void;
  onRemoveItem: (variantId: number) => void;
  onClearCart: () => void;
  onOrderSuccess: () => void;
}

interface OrderConfirmation {
  orderCode: string;
  customerName: string;
  totalAmount: number;
  deliveryCity: string;
  itemsCount: number;
}

export const ShoppingBagDrawer: React.FC<ShoppingBagDrawerProps> = ({
  isOpen,
  items,
  shopify,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderSuccess,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('Cali, Valle del Cauca');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.precioUnitario * item.quantity, 0);
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  const hasShopifyDomain = Boolean(shopify.storeDomain);
  const mappedShopifyCartLines = items
    .filter((i) => i.shopifyVariantId)
    .map((i) => `${i.shopifyVariantId}:${i.quantity}`)
    .join(',');

  const shopifyCheckoutUrl = hasShopifyDomain
    ? mappedShopifyCartLines
      ? `https://${shopify.storeDomain}/cart/${mappedShopifyCartLines}`
      : `https://${shopify.storeDomain}/collections/all`
    : null;

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg('Ingresa tu nombre y WhatsApp para coordinar la entrega o pago.');
      return;
    }

    setSubmitting(true);
    try {
      trackMovement({
        type: 'checkout_intent',
        label: `Solicitud de pedido (${totalUnits} un)`,
        value: subtotal,
      });

      const res = await submitStorefrontCheckout({
        items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryCity: deliveryCity.trim() || 'Cali',
        channel: hasShopifyDomain ? 'shopify_y_tienda' : 'tienda_web',
      });

      setConfirmation({
        orderCode: res.order.orderCode,
        customerName: res.order.customerName,
        totalAmount: res.order.totalAmount,
        deliveryCity: res.order.deliveryCity,
        itemsCount: totalUnits,
      });
      onClearCart();
      onOrderSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar tu pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShopifyRedirect = () => {
    trackMovement({
      type: 'shopify_redirect',
      label: `Redirección a Shopify (${shopify.storeDomain})`,
      value: subtotal,
    });
  };

  const whatsappSummaryText = encodeURIComponent(
    `Hola Diseños Guillermo, quiero finalizar este pedido:\n` +
      items
        .map(
          (i) =>
            `• ${i.descripcion} (${i.skuHijo}, Talla ${i.talla}, ${i.color}) x${i.quantity} = ${formatCOP(
              i.precioUnitario * i.quantity
            )}`
        )
        .join('\n') +
      `\nTotal: ${formatCOP(subtotal)}`
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bag-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-[#111111]/60 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setConfirmation(null);
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-[#FAF7F2] h-full flex flex-col shadow-2xl border-l border-[#E8DCCF] animate-subtle-reveal">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#E8DCCF] flex items-center justify-between">
          <div>
            <h2 id="bag-drawer-title" className="font-display text-xl font-semibold text-[#111111]">
              Tu Bolsa de Compra
            </h2>
            <p className="text-xs text-[#9C6B43] mt-0.5">
              {totalUnits} {totalUnits === 1 ? 'pieza seleccionada' : 'piezas seleccionadas'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmation(null);
              onClose();
            }}
            aria-label="Cerrar bolsa de compra"
            className="w-10 h-10 rounded-full border border-[#E8DCCF] flex items-center justify-center text-[#111111] hover:bg-[#111111] hover:text-[#FAF7F2] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {confirmation ? (
            <div className="bg-white border border-[#C8A96B]/55 rounded-xl p-6 text-center space-y-4">
              <CrestSeal size="md" className="mx-auto" />
              <FiligreeDivider label="100% Calidad" />
              <div>
                <p className="text-xs text-[#9C6B43] font-semibold">Pedido confirmado</p>
                <h3 className="font-display text-2xl text-[#111111] mt-1">
                  Orden {confirmation.orderCode}
                </h3>
                <p className="text-sm text-[#111111]/70 mt-2">
                  Gracias, {confirmation.customerName}. Hemos reservado {confirmation.itemsCount}{' '}
                  {confirmation.itemsCount === 1 ? 'pieza' : 'piezas'} para envío o retiro en{' '}
                  {confirmation.deliveryCity}.
                </p>
              </div>
              <div className="border-t border-[#E8DCCF] pt-3 flex items-center justify-between text-sm">
                <span className="text-[#111111]/70">Total del pedido</span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {formatCOP(confirmation.totalAmount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  onClose();
                }}
                className="w-full py-2.5 px-4 rounded-lg bg-[#111111] text-[#FAF7F2] text-sm font-semibold hover:bg-[#2a241f] transition-colors"
              >
                Seguir explorando
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center space-y-3.5">
              <CrestSeal size="md" decorative className="mx-auto" />
              <h3 className="font-display text-lg text-[#111111]">Tu bolsa está vacía</h3>
              <p className="text-sm text-[#111111]/65 max-w-xs mx-auto">
                Explora nuestra colección artesanal de calzado, bolsos y marroquinería 100% Calidad
                hecha en Cali.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                {items.map((item) => (
                  <div
                    key={item.variantId}
                    className="flex gap-4 pb-4 border-b border-[#E8DCCF]"
                  >
                    <img
                      src={item.imagen}
                      alt={item.descripcion}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-lg object-cover bg-[#E8DCCF] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#111111] truncate">
                          {item.descripcion}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.variantId)}
                          aria-label={`Quitar ${item.descripcion}`}
                          className="text-[#111111]/45 hover:text-[#9C6B43] p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#111111]/60 mt-0.5">
                        Talla {item.talla} · {item.color}
                      </p>
                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center border border-[#E8DCCF] rounded-md bg-white">
                          <button
                            type="button"
                            aria-label={`Reducir cantidad de ${item.descripcion}`}
                            onClick={() => onUpdateQty(item.variantId, item.quantity - 1)}
                            className="w-7 h-7 text-xs font-semibold hover:bg-[#F5EFE7]"
                          >
                            −
                          </button>
                          <span className="w-7 text-center text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Aumentar cantidad de ${item.descripcion}`}
                            onClick={() =>
                              onUpdateQty(
                                item.variantId,
                                Math.min(item.maxStock, item.quantity + 1)
                              )
                            }
                            className="w-7 h-7 text-xs font-semibold hover:bg-[#F5EFE7]"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-sm font-semibold text-[#111111] tabular-nums">
                          {formatCOP(item.precioUnitario * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Direct Reservation / Order Form (Zero account required) */}
              <form onSubmit={handleConfirmOrder} className="space-y-3 pt-2">
                <p className="text-xs font-semibold text-[#111111]">
                  Reserva directa o pago contra entrega en Cali (sin crear cuenta)
                </p>
                <div className="space-y-2.5">
                  <div>
                    <label htmlFor="checkout-name" className="block text-xs text-[#111111]/70 mb-1">
                      Nombre completo
                    </label>
                    <input
                      id="checkout-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Ej. Laura Martínez"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="checkout-phone" className="block text-xs text-[#111111]/70 mb-1">
                        WhatsApp / Celular
                      </label>
                      <input
                        id="checkout-phone"
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="311 000 0000"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                      />
                    </div>
                    <div>
                      <label htmlFor="checkout-city" className="block text-xs text-[#111111]/70 mb-1">
                        Ciudad de entrega
                      </label>
                      <input
                        id="checkout-city"
                        type="text"
                        value={deliveryCity}
                        onChange={(e) => setDeliveryCity(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                      />
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 rounded-lg bg-[#111111] hover:bg-[#2a241f] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold transition-colors"
                >
                  {submitting ? 'Confirmando pedido...' : `Confirmar pedido — ${formatCOP(subtotal)}`}
                </button>
              </form>
            </>
          )}
        </div>

        {/* Footer Actions: Shopify & WhatsApp */}
        {!confirmation && items.length > 0 && (
          <div className="px-6 py-4 border-t border-[#E8DCCF] bg-[#F5EFE7] space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#111111]/70">Subtotal estimado</span>
              <span className="font-semibold text-[#111111] tabular-nums">
                {formatCOP(subtotal)}
              </span>
            </div>
            <p className="text-[11px] text-[#111111]/60">
              Envío gratis en Cali por compras superiores a $200.000 COP · Retiro sin costo en Av. 15 Oe. #8-46.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {shopifyCheckoutUrl && (
                <a
                  href={shopifyCheckoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleShopifyRedirect}
                  className="py-2.5 px-3 rounded-lg bg-[#9C6B43] hover:bg-[#825735] text-[#FAF7F2] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <span>Pagar en Shopify</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <a
                href={`https://wa.me/${STORE_INFO.phoneWhatsApp}?text=${whatsappSummaryText}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`py-2.5 px-3 rounded-lg border border-[#C8A96B] text-[#111111] hover:bg-[#E8DCCF]/70 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  shopifyCheckoutUrl ? '' : 'sm:col-span-2'
                }`}
              >
                <span>Finalizar por WhatsApp</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
