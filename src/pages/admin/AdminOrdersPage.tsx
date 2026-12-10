import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  Star,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { buildWhatsAppUrl, formatCOP } from '../../lib/format';
import type {
  OrderFeedback,
  OrderItem,
  OrderWithItems,
  ProductExtra,
  UpdateOrderStatusSafeParams,
} from '../../types/database';
import { useAdminContext } from './AdminLayout';

type FilterTab = 'activos' | 'entregados' | 'cancelados';

const CANCELLATION_REASONS = [
  'Sin cobertura en el barrio',
  'Producto agotado',
  'Cliente no responde',
  'Tienda cerrada / fuera de horario',
  'Solicitud del cliente',
];

function normalizeOrderStatus(status: string): string {
  const s = status.toLowerCase();
  if (s === 'received' || s === 'pending') return 'recibido';
  if (s === 'preparing' || s === 'confirmed' || s === 'confirmado')
    return 'en_preparacion';
  if (s === 'on_the_way') return 'en_camino';
  if (s === 'ready' || s === 'listo') return 'listo_para_recoger';
  if (s === 'delivered' || s === 'completed') return 'entregado';
  if (s === 'cancelled') return 'cancelado';
  return s;
}

function getStatusBadge(status: string): {
  label: string;
  className: string;
} {
  const normalized = normalizeOrderStatus(status);
  switch (normalized) {
    case 'recibido':
      return {
        label: 'Nuevo · Recibido',
        className: 'bg-amber-100 text-amber-800 ring-1 ring-amber-300',
      };
    case 'en_preparacion':
      return {
        label: 'En preparación',
        className: 'bg-sky-100 text-sky-800 ring-1 ring-sky-300',
      };
    case 'en_camino':
      return {
        label: 'En camino',
        className: 'bg-violet-100 text-violet-800 ring-1 ring-violet-300',
      };
    case 'listo_para_recoger':
      return {
        label: 'Listo para recoger',
        className: 'bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300',
      };
    case 'entregado':
      return {
        label: 'Entregado',
        className: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300',
      };
    case 'cancelado':
      return {
        label: 'Cancelado',
        className: 'bg-rose-100 text-rose-800 ring-1 ring-rose-300',
      };
    default:
      return {
        label: status,
        className: 'bg-slate-100 text-slate-700',
      };
  }
}

function formatRelativeTime(isoDate: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(isoDate).getTime()) / 1000)
  );
  if (diffSec < 60) return 'hace unos seg';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `hace ${diffHrs} h`;
  const diffDays = Math.floor(diffHrs / 24);
  return `hace ${diffDays} d`;
}

function formatPaymentLabel(method: string): string {
  switch (method.toLowerCase()) {
    case 'efectivo':
    case 'cash':
      return 'Efectivo';
    case 'nequi':
      return 'Nequi';
    case 'daviplata':
      return 'Daviplata';
    case 'wompi':
      return 'Wompi';
    case 'mercadopago':
      return 'Mercado Pago';
    case 'transfer':
    case 'transferencia':
      return 'Transferencia';
    case 'card':
    case 'tarjeta':
      return 'Datáfono';
    default:
      return method;
  }
}

function formatExtraNames(
  extras: ProductExtra[] | string[] | null | undefined
): string[] {
  if (!Array.isArray(extras)) return [];
  return extras
    .map((e) => (typeof e === 'string' ? e : e?.name ?? ''))
    .filter(Boolean);
}

export function AdminOrdersPage() {
  const { sede, refreshPendingCount } = useAdminContext();
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [feedbackMap, setFeedbackMap] = useState<
    Record<string, OrderFeedback>
  >({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('activos');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [cancelTargetOrder, setCancelTargetOrder] =
    useState<OrderWithItems | null>(null);
  const [cancelReason, setCancelReason] = useState(CANCELLATION_REASONS[0]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchOrders = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [ordersRes, feedbackRes] = await Promise.all([
        supabase
          .from('orders')
          .select('*, order_items(*)')
          .eq('sede_id', sede.id)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('order_feedback')
          .select(
            'id, order_id, sede_id, rating, taste_rating, speed_rating, comment, redirected_to_maps, created_at'
          )
          .eq('sede_id', sede.id)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      if (ordersRes.error) {
        console.error(ordersRes.error.message, ordersRes.error.details);
        throw ordersRes.error;
      }

      if (feedbackRes.error) {
        console.error(feedbackRes.error.message, feedbackRes.error.details);
      } else {
        const nextMap: Record<string, OrderFeedback> = {};
        for (const fb of (feedbackRes.data ?? []) as OrderFeedback[]) {
          nextMap[fb.order_id] = fb;
        }
        setFeedbackMap(nextMap);
      }

      setOrders((ordersRes.data ?? []) as OrderWithItems[]);
      void refreshPendingCount();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No pudimos cargar los pedidos.'
      );
    } finally {
      setLoading(false);
    }
  }, [sede.id, refreshPendingCount]);

  const fetchSingleOrder = useCallback(async (orderId: string) => {
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .maybeSingle();

    if (error) {
      console.error(error.message, error.details);
      return null;
    }
    return (data as OrderWithItems | null) ?? null;
  }, []);

  useEffect(() => {
    setLoading(true);
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    const channel = supabase
      .channel(`admin-orders-${sede.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `sede_id=eq.${sede.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            const inserted = payload.new as OrderWithItems;
            void fetchSingleOrder(inserted.id).then((fullOrder) => {
              const record = fullOrder ?? inserted;
              setOrders((prev) => [
                record,
                ...prev.filter((o) => o.id !== record.id),
              ]);
            });
            return;
          }

          if (payload.eventType === 'UPDATE' && payload.new) {
            const updated = payload.new as OrderWithItems;
            setOrders((prev) =>
              prev.map((o) =>
                o.id === updated.id
                  ? { ...o, ...updated, order_items: o.order_items }
                  : o
              )
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'order_feedback',
          filter: `sede_id=eq.${sede.id}`,
        },
        (payload) => {
          if (
            (payload.eventType === 'INSERT' ||
              payload.eventType === 'UPDATE') &&
            payload.new
          ) {
            const fb = payload.new as OrderFeedback;
            setFeedbackMap((prev) => ({ ...prev, [fb.order_id]: fb }));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [sede.id, fetchSingleOrder]);

  const handleAdvanceStatus = async (
    order: OrderWithItems,
    newStatus: string,
    reason: string | null = null
  ) => {
    setUpdatingOrderId(order.id);
    setErrorMsg(null);
    try {
      const payload: UpdateOrderStatusSafeParams = {
        p_order_id: order.id,
        p_new_status: newStatus,
        p_cancellation_reason: reason,
      };
      const { error } = await supabase.rpc('update_order_status_safe', payload);

      if (error) {
        console.error(error.message, error.details);
        setErrorMsg(error.message || 'No se pudo actualizar el estado.');
        return;
      }

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: newStatus, cancellation_reason: reason }
            : o
        )
      );
      setCancelTargetOrder(null);
      void refreshPendingCount();
    } catch {
      setErrorMsg('Error de red al actualizar el estado del pedido.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const counts = useMemo(() => {
    let activos = 0;
    let entregados = 0;
    let cancelados = 0;
    for (const o of orders) {
      const s = normalizeOrderStatus(o.status);
      if (s === 'entregado') entregados++;
      else if (s === 'cancelado') cancelados++;
      else activos++;
    }
    return { activos, entregados, cancelados };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const s = normalizeOrderStatus(o.status);
      if (activeTab === 'entregados') return s === 'entregado';
      if (activeTab === 'cancelados') return s === 'cancelado';
      return s !== 'entregado' && s !== 'cancelado';
    });
  }, [orders, activeTab]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900">
            Pedidos en vivo
          </h1>
          <p className="text-xs font-medium text-slate-500">
            Actualización instantánea por Realtime
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchOrders()}
            aria-label="Recargar pedidos"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 active:scale-90"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-200/70 p-1">
        {(
          [
            { key: 'activos', label: 'Activos', count: counts.activos },
            { key: 'entregados', label: 'Entregados', count: counts.entregados },
            { key: 'cancelados', label: 'Cancelados', count: counts.cancelados },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition-all active:scale-95 ${
                selected
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  selected
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-300/70 text-slate-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-52 rounded-3xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <div className="flex justify-between">
                <div className="h-6 w-28 rounded-lg animate-shimmer" />
                <div className="h-6 w-24 rounded-full animate-shimmer" />
              </div>
              <div className="h-16 w-full rounded-xl animate-shimmer" />
              <div className="h-12 w-full rounded-2xl animate-shimmer" />
            </div>
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-8 text-center">
          <p className="text-base font-bold text-slate-800">
            No hay pedidos en esta pestaña
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Los nuevos pedidos aparecerán aquí automáticamente con alerta sonora.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredOrders.map((order) => {
            const normalized = normalizeOrderStatus(order.status);
            const badge = getStatusBadge(order.status);
            const isPickup =
              order.delivery_type === 'retiro' ||
              order.delivery_type === 'pickup';
            const items = (order.order_items ?? []) as OrderItem[];
            const changeDue =
              order.cash_change_for && order.cash_change_for > order.total
                ? order.cash_change_for - order.total
                : 0;
            const isUpdating = updatingOrderId === order.id;

            let nextAction: {
              label: string;
              status: string;
              icon: typeof ChefHat;
            } | null = null;
            if (normalized === 'recibido') {
              nextAction = {
                label: 'Aceptar y Preparar',
                status: 'en_preparacion',
                icon: ChefHat,
              };
            } else if (normalized === 'en_preparacion') {
              nextAction = isPickup
                ? {
                    label: 'Listo para Recoger',
                    status: 'listo_para_recoger',
                    icon: PackageCheck,
                  }
                : {
                    label: 'Despachar Domicilio',
                    status: 'en_camino',
                    icon: Truck,
                  };
            } else if (
              normalized === 'en_camino' ||
              normalized === 'listo_para_recoger'
            ) {
              nextAction = {
                label: 'Marcar Entregado',
                status: 'entregado',
                icon: CheckCircle2,
              };
            }

            const clientWaUrl = buildWhatsAppUrl(
              order.customer_phone,
              `¡Hola ${order.customer_name}! Te escribimos de ${sede.name} sobre tu pedido #${order.order_number} (Estado actual: ${badge.label}).`
            );

            return (
              <article
                key={order.id}
                className={`rounded-3xl border bg-white p-4 shadow-sm transition-all ${
                  normalized === 'recibido'
                    ? 'border-amber-300 ring-2 ring-amber-200/70'
                    : 'border-slate-200/90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-black tracking-tight text-slate-900">
                        #{order.order_number}
                      </h2>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                        <Clock className="h-3.5 w-3.5" />
                        {formatRelativeTime(order.created_at, nowMs)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-bold text-slate-800">
                      {order.customer_name} ·{' '}
                      <span className="font-semibold text-slate-500">
                        {order.customer_phone}
                      </span>
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
                    {isPickup ? (
                      <>
                        <Store className="h-4 w-4 text-slate-600" />
                        <span>Retiro en punto</span>
                      </>
                    ) : (
                      <>
                        <Bike className="h-4 w-4 text-slate-600" />
                        <span>Domicilio</span>
                      </>
                    )}
                  </div>

                  {!isPickup &&
                    (order.neighborhood || order.delivery_address) && (
                      <p className="flex items-start gap-1.5 text-slate-700">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>
                          <strong>{order.neighborhood}</strong>
                          {order.delivery_address
                            ? ` — ${order.delivery_address}`
                            : ''}
                        </span>
                      </p>
                    )}

                  {order.delivery_notes && (
                    <p className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
                      Nota entrega: {order.delivery_notes}
                    </p>
                  )}
                </div>

                <ul className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-100 px-3">
                  {items.map((item) => {
                    const extras = formatExtraNames(item.selected_extras);
                    return (
                      <li key={item.id} className="py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-base font-extrabold text-slate-900">
                            <span
                              className="mr-1.5 inline-flex h-6 min-w-[24px] items-center justify-center rounded-md px-1.5 text-xs font-black text-white"
                              style={{ backgroundColor: 'var(--brand-primary)' }}
                            >
                              {item.quantity}x
                            </span>
                            {item.product_name}
                          </p>
                          <span className="shrink-0 text-sm font-bold text-slate-700">
                            {formatCOP(item.line_total)}
                          </span>
                        </div>

                        {extras.length > 0 && (
                          <p className="mt-1 pl-8 text-xs font-semibold text-slate-600">
                            + {extras.join(', + ')}
                          </p>
                        )}

                        {item.notes && (
                          <p className="mt-1.5 ml-8 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                            📝 {item.notes}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="text-xs text-slate-600">
                    <span className="font-bold text-slate-800">
                      {formatPaymentLabel(order.payment_method)}
                    </span>
                    {order.cash_change_for && (
                      <span> · Paga con {formatCOP(order.cash_change_for)}</span>
                    )}
                  </div>
                  <span className="text-lg font-black text-slate-900">
                    {formatCOP(order.total)}
                  </span>
                </div>

                {changeDue > 0 && (
                  <div className="mt-2.5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
                    <span className="flex items-center gap-1.5">
                      <Banknote className="h-4 w-4 text-emerald-600" />
                      Llevar de vueltas:
                    </span>
                    <span className="text-sm font-black text-emerald-700">
                      {formatCOP(changeDue)}
                    </span>
                  </div>
                )}

                {normalized === 'cancelado' && order.cancellation_reason && (
                  <p className="mt-2.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    Motivo: {order.cancellation_reason}
                  </p>
                )}

                {normalized === 'entregado' && feedbackMap[order.id] && (() => {
                  const fb = feedbackMap[order.id];
                  const isLowRating = fb.rating <= 3;
                  return (
                    <div
                      className={`mt-2.5 rounded-2xl border p-3 text-xs ${
                        isLowRating
                          ? 'border-rose-300 bg-rose-50 text-rose-950'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-black">
                          <Star
                            className={`h-4 w-4 ${
                              isLowRating
                                ? 'fill-rose-500 text-rose-500'
                                : 'fill-amber-400 text-amber-400'
                            }`}
                          />
                          Calificación: {fb.rating}/5
                          {isLowRating && (
                            <span className="ml-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              Atención rápida
                            </span>
                          )}
                        </span>

                        {(fb.taste_rating || fb.speed_rating) && (
                          <span className="text-[11px] font-semibold opacity-80">
                            {fb.taste_rating ? `Sabor: ${fb.taste_rating}/5` : ''}
                            {fb.taste_rating && fb.speed_rating ? ' · ' : ''}
                            {fb.speed_rating
                              ? `Rapidez: ${fb.speed_rating}/5`
                              : ''}
                          </span>
                        )}
                      </div>

                      {fb.comment && (
                        <p className="mt-1.5 rounded-xl bg-white/80 px-2.5 py-1.5 text-xs italic text-slate-800">
                          &ldquo;{fb.comment}&rdquo;
                        </p>
                      )}
                    </div>
                  );
                })()}

                <div className="mt-3.5 space-y-2">
                  {nextAction && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() =>
                        void handleAdvanceStatus(order, nextAction.status)
                      }
                      className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-extrabold text-white shadow-md transition-all hover:brightness-95 active:scale-[0.97] disabled:opacity-50"
                      style={{ backgroundColor: 'var(--brand-primary)' }}
                    >
                      {isUpdating ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <>
                          <nextAction.icon className="h-5 w-5" />
                          {nextAction.label}
                        </>
                      )}
                    </button>
                  )}

                  <div className="flex items-center gap-2">
                    {clientWaUrl && (
                      <a
                        href={clientWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800 active:scale-[0.97]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Escribir al cliente
                      </a>
                    )}

                    {normalized !== 'entregado' &&
                      normalized !== 'cancelado' && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => {
                            setCancelTargetOrder(order);
                            setCancelReason(CANCELLATION_REASONS[0]);
                          }}
                          className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 active:scale-[0.97]"
                        >
                          <XCircle className="h-4 w-4" />
                          Cancelar
                        </button>
                      )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {cancelTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm animate-fade-in sm:items-center"
          role="dialog"
          aria-modal="true"
          onClick={() => setCancelTargetOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl animate-sheet-up sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                Cancelar pedido #{cancelTargetOrder.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setCancelTargetOrder(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Elige o escribe el motivo de cancelación:
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {CANCELLATION_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setCancelReason(reason)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                    cancelReason === reason
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Escribe otro motivo..."
              className="mt-3 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-none"
            />

            <div className="pb-safe mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setCancelTargetOrder(null)}
                className="h-12 flex-1 rounded-2xl border border-slate-200 text-sm font-bold text-slate-700"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={
                  !cancelReason.trim() ||
                  updatingOrderId === cancelTargetOrder.id
                }
                onClick={() =>
                  void handleAdvanceStatus(
                    cancelTargetOrder,
                    'cancelado',
                    cancelReason.trim()
                  )
                }
                className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-rose-600 text-sm font-bold text-white shadow-sm active:scale-[0.97] disabled:opacity-50"
              >
                {updatingOrderId === cancelTargetOrder.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Confirmar cancelación'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
