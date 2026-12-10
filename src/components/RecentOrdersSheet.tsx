import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  History,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatCOP } from '../lib/format';
import {
  clearHiddenHistoryOrders,
  getHiddenHistoryOrderIds,
  getSavedCustomerData,
  hideOrderFromHistory,
} from '../lib/session';
import type { ProductExtra, RecentOrder, Sede } from '../types/database';

interface RecentOrdersSheetProps {
  isOpen: boolean;
  sede: Sede;
  initialOrders: RecentOrder[];
  onClose: () => void;
  onRepeatOrder: (order: RecentOrder) => void;
  onHistoryVisibilityChange?: () => void;
}

function isFinishedStatus(status: string): boolean {
  const s = status.toLowerCase();
  return (
    s === 'entregado' ||
    s === 'delivered' ||
    s === 'completed' ||
    s === 'cancelado' ||
    s === 'cancelled'
  );
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatRecentStatus(status: string): string {
  switch (status.toLowerCase()) {
    case 'recibido':
    case 'received':
      return 'Recibido';
    case 'en_preparacion':
    case 'preparing':
      return 'En preparación';
    case 'en_camino':
    case 'on_the_way':
      return 'En camino';
    case 'listo_para_recoger':
    case 'ready':
      return 'Listo para recoger';
    case 'entregado':
    case 'delivered':
      return 'Entregado';
    case 'cancelado':
    case 'cancelled':
      return 'Cancelado';
    default:
      return status;
  }
}

function formatExtrasText(
  extras: string[] | ProductExtra[] | null | undefined
): string {
  if (!Array.isArray(extras) || extras.length === 0) return '';
  return extras
    .map((e) => (typeof e === 'string' ? e : e?.name ?? ''))
    .filter(Boolean)
    .join(', ');
}

export function RecentOrdersSheet({
  isOpen,
  sede,
  initialOrders,
  onClose,
  onRepeatOrder,
  onHistoryVisibilityChange,
}: RecentOrdersSheetProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [orders, setOrders] = useState<RecentOrder[]>(initialOrders);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() =>
    getHiddenHistoryOrderIds()
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const searchOrders = useCallback(
    async (rawPhone: string) => {
      const cleanPhone = rawPhone.replace(/\D/g, '');
      if (!/^3\d{9}$/.test(cleanPhone)) {
        setErrorMsg('Ingresa un celular colombiano válido de 10 dígitos.');
        return;
      }

      setErrorMsg(null);
      setLoading(true);
      setHasSearched(true);
      try {
        const { data, error } = await supabase.rpc(
          'get_recent_orders_by_phone',
          {
            p_sede_id: sede.id,
            p_phone: cleanPhone,
          }
        );

        if (error) {
          console.error(error.message, error.details);
          setErrorMsg('No pudimos consultar tu historial de pedidos.');
          return;
        }

        const list = Array.isArray(data) ? (data as RecentOrder[]) : [];
        setOrders(list);
      } catch {
        setErrorMsg('Error de conexión al consultar tus pedidos.');
      } finally {
        setLoading(false);
      }
    },
    [sede.id]
  );

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const savedPhone = getSavedCustomerData().customerPhone.replace(/\D/g, '');
    setPhoneInput(savedPhone);
    setHiddenIds(getHiddenHistoryOrderIds());
    setErrorMsg(null);

    if (initialOrders.length > 0) {
      setOrders(initialOrders);
      setHasSearched(true);
    } else if (/^3\d{9}$/.test(savedPhone)) {
      void searchOrders(savedPhone);
    } else {
      setOrders([]);
      setHasSearched(false);
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, initialOrders, onClose, searchOrders]);

  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);
  const visibleOrders = useMemo(
    () => orders.filter((o) => !hiddenSet.has(o.order_id)),
    [orders, hiddenSet]
  );
  const hiddenCount = useMemo(
    () => orders.filter((o) => hiddenSet.has(o.order_id)).length,
    [orders, hiddenSet]
  );

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void searchOrders(phoneInput);
  };

  const handleHideOrder = (orderId: string) => {
    hideOrderFromHistory(orderId);
    setHiddenIds(getHiddenHistoryOrderIds());
    onHistoryVisibilityChange?.();
  };

  const handleShowHiddenOrders = () => {
    clearHiddenHistoryOrders();
    setHiddenIds([]);
    onHistoryVisibilityChange?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm animate-fade-in sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Mis pedidos recientes"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-sheet-up sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-slate-200 sm:hidden" />

        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-slate-800" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Mis pedidos
              </h2>
              <p className="text-xs text-slate-500">
                Consulta tu historial o repite en 1 clic
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar historial"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-b border-slate-100 bg-slate-50/60 px-5 py-3"
        >
          <label
            htmlFor="recent-orders-phone"
            className="block text-[11px] font-bold uppercase tracking-wide text-slate-500"
          >
            Buscar por celular (10 dígitos)
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="recent-orders-phone"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={phoneInput}
              onChange={(e) =>
                setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))
              }
              placeholder="3001234567"
              className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow-xs active:scale-95 disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Buscar
                </>
              )}
            </button>
          </div>
          {errorMsg && (
            <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-rose-600">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {errorMsg}
            </p>
          )}
        </form>

        <div className="pb-safe flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-2xl border border-slate-200 p-3.5 animate-shimmer"
                />
              ))}
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-6 text-center">
              <p className="text-sm font-bold text-slate-800">
                {hiddenCount > 0
                  ? 'Ocultaste los pedidos recientes de esta lista'
                  : hasSearched
                    ? 'No encontramos pedidos recientes con ese número'
                    : 'Ingresa tu número de celular'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {hiddenCount > 0
                  ? 'Puedes volver a mostrarlos cuando quieras desde el enlace inferior.'
                  : hasSearched
                    ? 'Verifica el celular o realiza tu primer pedido en esta sede.'
                    : 'Podrás ver el estado de tus últimos 5 pedidos y repetirlos en un toque.'}
              </p>
            </div>
          ) : (
            visibleOrders.map((order) => {
              const items = Array.isArray(order.items) ? order.items : [];
              const hasAvailableItems = items.some((i) => i.is_active);
              const hasPausedItems = items.some((i) => !i.is_active);
              const canHide = isFinishedStatus(order.status);

              return (
                <article
                  key={order.order_id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-black text-slate-900">
                          #{order.order_number}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          {formatRecentStatus(order.status)}
                        </span>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3 w-3" />
                        {formatShortDate(order.created_at)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-black text-slate-900">
                        {formatCOP(order.total)}
                      </span>
                      {canHide && (
                        <button
                          type="button"
                          onClick={() => handleHideOrder(order.order_id)}
                          title="Ocultar del historial"
                          aria-label="Ocultar del historial"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 active:scale-90"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <ul className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-700">
                    {items.map((item, idx) => {
                      const extrasTxt = formatExtrasText(item.selected_extras);
                      return (
                        <li
                          key={`${item.product_id}-${idx}`}
                          className={
                            item.is_active
                              ? ''
                              : 'text-slate-400 line-through'
                          }
                        >
                          <span className="font-bold">{item.quantity}x</span>{' '}
                          {item.product_name}
                          {extrasTxt ? ` (+ ${extrasTxt})` : ''}
                          {!item.is_active && (
                            <span className="ml-1.5 no-underline inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                              No disponible
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {hasPausedItems && hasAvailableItems && (
                    <p className="mt-2 text-[11px] font-medium text-amber-700">
                      Los productos no disponibles se omitirán al repetir.
                    </p>
                  )}

                  <div className="mt-3 flex items-center gap-2">
                    <Link
                      to={`/pedido/${order.order_id}`}
                      onClick={onClose}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 active:scale-95"
                    >
                      Ver estado
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>

                    <button
                      type="button"
                      disabled={!hasAvailableItems}
                      onClick={() => onRepeatOrder(order)}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white shadow-xs active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                      style={{ backgroundColor: 'var(--brand-primary)' }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Volver a pedir
                    </button>
                  </div>
                </article>
              );
            })
          )}

          {!loading && hiddenCount > 0 && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={handleShowHiddenOrders}
                className="text-xs font-semibold text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800 active:scale-95"
              >
                Mostrar {hiddenCount}{' '}
                {hiddenCount === 1 ? 'pedido oculto' : 'pedidos ocultos'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
