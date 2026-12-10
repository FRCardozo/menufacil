import { Suspense, lazy, useEffect, useState } from 'react';
import { Loader2, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { Sede } from '../types/database';
import {
  selectCartSubtotal,
  useCartStore,
} from '../store/cartStore';
import { formatCOP } from '../lib/format';

const CheckoutForm = lazy(() =>
  import('./CheckoutForm').then((mod) => ({ default: mod.CheckoutForm }))
);

interface CartDrawerProps {
  isOpen: boolean;
  sede: Sede;
  onClose: () => void;
  onCheckoutStart: () => void;
  onOrderCreated: (orderId: string) => void;
}

export function CartDrawer({
  isOpen,
  sede,
  onClose,
  onCheckoutStart,
  onOrderCreated,
}: CartDrawerProps) {
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const items = useCartStore((state) => state.items);
  const subtotal = useCartStore(selectCartSubtotal);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const clearCart = useCartStore((state) => state.clearCart);

  useEffect(() => {
    if (!isOpen) {
      setStep('cart');
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleGoToCheckout = () => {
    onCheckoutStart();
    setStep('checkout');
  };

  const handleOrderSuccess = (orderId: string) => {
    clearCart();
    onClose();
    onOrderCreated(orderId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm animate-fade-in sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Tu carrito de compras"
      onClick={onClose}
    >
      <div
        className="relative flex h-[90dvh] max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-sheet-up sm:h-[85dvh] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-slate-200 sm:hidden" />

        {step === 'cart' ? (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-5 w-5 text-slate-800" />
                <h2 className="text-lg font-extrabold text-slate-900">
                  Tu pedido
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar carrito"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 active:scale-90"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <ShoppingBag className="h-8 w-8" />
                </div>
                <p className="mt-4 text-base font-bold text-slate-800">
                  Tu carrito está vacío
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Agrega productos del menú para armar tu pedido.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-5 h-12 rounded-2xl px-6 text-sm font-bold text-white active:scale-[0.97]"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  Explorar menú
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5 py-2">
                  {items.map((item) => (
                    <div key={item.cartItemId} className="py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-slate-900">
                            {item.product.name}
                          </h3>

                          {item.selected_extras.length > 0 && (
                            <ul className="mt-1 space-y-0.5 text-xs text-slate-500">
                              {item.selected_extras.map((extra) => (
                                <li key={extra.name}>
                                  + {extra.name}{' '}
                                  {extra.price > 0
                                    ? `(${formatCOP(extra.price)})`
                                    : ''}
                                </li>
                              ))}
                            </ul>
                          )}

                          {item.notes && (
                            <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1 text-xs italic text-slate-600">
                              Nota: {item.notes}
                            </p>
                          )}
                        </div>

                        <span className="shrink-0 text-sm font-extrabold text-slate-900">
                          {formatCOP(item.lineTotal)}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => removeItem(item.cartItemId)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 active:scale-95"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Quitar
                        </button>

                        <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.cartItemId, item.quantity - 1)
                            }
                            aria-label="Disminuir cantidad"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-white active:scale-90"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-sm font-bold text-slate-900">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.cartItemId, item.quantity + 1)
                            }
                            aria-label="Aumentar cantidad"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-white active:scale-90"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pb-safe shrink-0 border-t border-slate-100 bg-white px-5 pt-3.5">
                  <div className="mb-3 flex items-center justify-between text-base font-extrabold text-slate-900">
                    <span>Subtotal</span>
                    <span>{formatCOP(subtotal)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoToCheckout}
                    className="flex h-13 w-full items-center justify-center rounded-2xl px-4 text-base font-bold text-white shadow-md transition-all hover:brightness-95 active:scale-[0.97]"
                    style={{ backgroundColor: 'var(--brand-primary)' }}
                  >
                    Continuar al pedido · {formatCOP(subtotal)}
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <Suspense
            fallback={
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-slate-500">
                <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
                <p className="text-sm font-medium">Preparando formulario...</p>
              </div>
            }
          >
            <CheckoutForm
              sede={sede}
              items={items}
              subtotal={subtotal}
              onBack={() => setStep('cart')}
              onOrderCreated={handleOrderSuccess}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
