import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  RefreshCw,
  ShoppingBag,
  Star,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCOP } from '../../lib/format';
import { normalizeOrderStatus } from '../../lib/orderHelpers';
import { useAdminContext } from './AdminLayout';

type MetricsRange = 'today' | '7d' | '30d';

interface MetricsOrderItemRow {
  product_id: string;
  product_name: string;
  quantity: number;
  line_total: number;
}

interface MetricsOrderRow {
  id: string;
  order_number: string;
  status: string;
  total: number;
  created_at: string;
  preparing_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  order_items?: MetricsOrderItemRow[];
}

interface MetricsFeedbackRow {
  id: string;
  order_id: string;
  rating: number;
  taste_rating: number | null;
  speed_rating: number | null;
  comment: string | null;
  created_at: string;
}

interface MetricsEventRow {
  id: string;
  event_name: string;
  created_at: string;
}

function getRangeStartIso(range: MetricsRange): string {
  const now = new Date();
  if (range === 'today') {
    const startOfDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    return startOfDay.toISOString();
  }
  const days = range === '7d' ? 7 : 30;
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return start.toISOString();
}

function diffMinutes(
  startIso: string | null | undefined,
  endIso: string | null | undefined
): number | null {
  if (!startIso || !endIso) return null;
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }
  const mins = (endMs - startMs) / 60000;
  // Descartar valores atípicos > 12h por cierres tardíos
  if (mins > 720) return null;
  return mins;
}

function formatFeedbackDate(iso: string): string {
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

export function AdminMetricsPage() {
  const { sede } = useAdminContext();
  const [range, setRange] = useState<MetricsRange>('7d');
  const [orders, setOrders] = useState<MetricsOrderRow[]>([]);
  const [feedbacks, setFeedbacks] = useState<MetricsFeedbackRow[]>([]);
  const [events, setEvents] = useState<MetricsEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const startIso = getRangeStartIso(range);

    try {
      const [ordersRes, feedbackRes, eventsRes] = await Promise.all([
        supabase
          .from('orders')
          .select(
            'id, order_number, status, total, created_at, preparing_at, dispatched_at, delivered_at, order_items(product_id, product_name, quantity, line_total)'
          )
          .eq('sede_id', sede.id)
          .gte('created_at', startIso)
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('order_feedback')
          .select(
            'id, order_id, rating, taste_rating, speed_rating, comment, created_at'
          )
          .eq('sede_id', sede.id)
          .gte('created_at', startIso)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('analytics_events')
          .select('id, event_name, created_at')
          .eq('sede_id', sede.id)
          .gte('created_at', startIso)
          .in('event_name', [
            'page_view',
            'add_to_cart',
            'checkout_start',
            'order_created',
          ])
          .limit(2000),
      ]);

      if (ordersRes.error) {
        console.error(ordersRes.error.message, ordersRes.error.details);
        throw ordersRes.error;
      }
      if (feedbackRes.error) {
        console.error(feedbackRes.error.message, feedbackRes.error.details);
        throw feedbackRes.error;
      }
      if (eventsRes.error) {
        console.error(eventsRes.error.message, eventsRes.error.details);
        throw eventsRes.error;
      }

      setOrders((ordersRes.data ?? []) as MetricsOrderRow[]);
      setFeedbacks((feedbackRes.data ?? []) as MetricsFeedbackRow[]);
      setEvents((eventsRes.data ?? []) as MetricsEventRow[]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos cargar las métricas de la sede.'
      );
    } finally {
      setLoading(false);
    }
  }, [sede.id, range]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  const metrics = useMemo(() => {
    let validOrdersCount = 0;
    let cancelledOrdersCount = 0;
    let totalSales = 0;

    const prepSamples: number[] = [];
    const dispatchDeliverySamples: number[] = [];
    const productStats = new Map<
      string,
      { name: string; quantity: number; revenue: number }
    >();

    for (const order of orders) {
      const st = normalizeOrderStatus(order.status);
      if (st === 'cancelado') {
        cancelledOrdersCount++;
        continue;
      }

      validOrdersCount++;
      totalSales += Number(order.total) || 0;

      const prepMins = diffMinutes(order.created_at, order.preparing_at);
      if (prepMins !== null) prepSamples.push(prepMins);

      const endStage = order.delivered_at ?? order.dispatched_at;
      const stageStart = order.preparing_at ?? order.created_at;
      const deliveryMins = diffMinutes(stageStart, endStage);
      if (deliveryMins !== null && order.preparing_at) {
        dispatchDeliverySamples.push(deliveryMins);
      }

      for (const item of order.order_items ?? []) {
        const key = item.product_id || item.product_name;
        const current = productStats.get(key) ?? {
          name: item.product_name,
          quantity: 0,
          revenue: 0,
        };
        current.quantity += Number(item.quantity) || 0;
        current.revenue += Number(item.line_total) || 0;
        productStats.set(key, current);
      }
    }

    const totalAllOrders = validOrdersCount + cancelledOrdersCount;
    const avgTicket =
      validOrdersCount > 0 ? Math.round(totalSales / validOrdersCount) : 0;
    const cancellationRate =
      totalAllOrders > 0
        ? Math.round((cancelledOrdersCount / totalAllOrders) * 1000) / 10
        : 0;

    const avgPrepMinutes =
      prepSamples.length > 0
        ? Math.round(
            (prepSamples.reduce((a, b) => a + b, 0) / prepSamples.length) * 10
          ) / 10
        : null;

    const avgDeliveryMinutes =
      dispatchDeliverySamples.length > 0
        ? Math.round(
            (dispatchDeliverySamples.reduce((a, b) => a + b, 0) /
              dispatchDeliverySamples.length) *
              10
          ) / 10
        : null;

    const avgRating =
      feedbacks.length > 0
        ? Math.round(
            (feedbacks.reduce((sum, fb) => sum + (Number(fb.rating) || 0), 0) /
              feedbacks.length) *
              10
          ) / 10
        : null;

    const topProducts = Array.from(productStats.values())
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, 8);

    const funnelCounts = {
      page_view: 0,
      add_to_cart: 0,
      checkout_start: 0,
      order_created: 0,
    };

    for (const ev of events) {
      if (ev.event_name in funnelCounts) {
        funnelCounts[ev.event_name as keyof typeof funnelCounts]++;
      }
    }

    return {
      totalSales,
      validOrdersCount,
      cancelledOrdersCount,
      avgTicket,
      cancellationRate,
      avgRating,
      feedbackCount: feedbacks.length,
      avgPrepMinutes,
      prepSamplesCount: prepSamples.length,
      avgDeliveryMinutes,
      deliverySamplesCount: dispatchDeliverySamples.length,
      topProducts,
      funnelCounts,
    };
  }, [orders, feedbacks, events]);

  const maxTopQty = metrics.topProducts[0]?.quantity || 1;
  const maxFunnel = Math.max(
    1,
    metrics.funnelCounts.page_view,
    metrics.funnelCounts.add_to_cart,
    metrics.funnelCounts.checkout_start,
    metrics.funnelCounts.order_created
  );

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900">
            Métricas e Inteligencia
          </h1>
          <p className="text-xs font-medium text-slate-500">
            Rendimiento operativo de {sede.name}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchMetrics()}
          aria-label="Actualizar métricas"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 active:scale-90"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Selector de rango */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/70 p-1">
        {(
          [
            { key: 'today', label: 'Hoy' },
            { key: '7d', label: 'Últimos 7 días' },
            { key: '30d', label: 'Últimos 30 días' },
          ] as const
        ).map((opt) => {
          const active = range === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setRange(opt.key)}
              className={`h-10 rounded-xl text-xs font-extrabold transition-all active:scale-95 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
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
          <div className="grid grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl border border-slate-200 bg-white animate-shimmer"
              />
            ))}
          </div>
          <div className="h-44 rounded-3xl border border-slate-200 bg-white animate-shimmer" />
          <div className="h-52 rounded-3xl border border-slate-200 bg-white animate-shimmer" />
        </div>
      ) : (
        <>
          {/* KPIs principales */}
          <section className="grid grid-cols-2 gap-3">
            <div className="col-span-2 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  Ventas totales
                </span>
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-1 text-3xl font-black tracking-tight text-slate-900">
                {formatCOP(metrics.totalSales)}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-slate-500">
                En {metrics.validOrdersCount}{' '}
                {metrics.validOrdersCount === 1
                  ? 'pedido válido'
                  : 'pedidos válidos'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-400">
                <ShoppingBag className="h-3.5 w-3.5" />
                Ticket promedio
              </div>
              <p className="mt-1.5 text-xl font-black text-slate-900">
                {formatCOP(metrics.avgTicket)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-400">
                <XCircle className="h-3.5 w-3.5 text-rose-500" />
                Cancelación
              </div>
              <p className="mt-1.5 text-xl font-black text-slate-900">
                {metrics.cancellationRate}%
              </p>
              <p className="text-[11px] font-medium text-slate-400">
                {metrics.cancelledOrdersCount} cancelados
              </p>
            </div>

            <div className="col-span-2 flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-500">
                  <Star className="h-5 w-5 fill-amber-400" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-slate-400">
                    Calificación promedio
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    Basada en {metrics.feedbackCount}{' '}
                    {metrics.feedbackCount === 1 ? 'reseña' : 'reseñas'}
                  </p>
                </div>
              </div>
              <span className="text-2xl font-black text-slate-900">
                {metrics.avgRating !== null ? `${metrics.avgRating} ★` : '—'}
              </span>
            </div>
          </section>

          {/* Tiempos promedio por etapa */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
                Tiempos promedio por etapa
              </h2>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-xs font-bold text-slate-600">Preparación</p>
                <p className="mt-1 text-2xl font-black text-slate-900">
                  {metrics.avgPrepMinutes !== null
                    ? `${metrics.avgPrepMinutes} min`
                    : '—'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Recibido → En prep. ({metrics.prepSamplesCount})
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-xs font-bold text-slate-600">
                  Entrega / Despacho
                </p>
                <p className="mt-1 text-2xl font-black text-slate-900">
                  {metrics.avgDeliveryMinutes !== null
                    ? `${metrics.avgDeliveryMinutes} min`
                    : '—'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  En prep. → Entrega ({metrics.deliverySamplesCount})
                </p>
              </div>
            </div>
          </section>

          {/* Productos más vendidos */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
                Productos más vendidos
              </h2>
            </div>

            {metrics.topProducts.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Aún no hay ventas registradas en este periodo.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {metrics.topProducts.map((prod, idx) => {
                  const pct = Math.max(
                    6,
                    Math.round((prod.quantity / maxTopQty) * 100)
                  );
                  return (
                    <div key={`${prod.name}-${idx}`} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate font-bold text-slate-800">
                          {idx + 1}. {prod.name}
                        </span>
                        <span className="shrink-0 font-extrabold text-slate-900">
                          {prod.quantity} uds · {formatCOP(prod.revenue)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: 'var(--brand-primary)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Embudo de conversión */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
              Embudo de pedidos
            </h2>

            <div className="mt-3 space-y-2.5">
              {(
                [
                  {
                    key: 'page_view',
                    label: 'Visitas al menú',
                    count: metrics.funnelCounts.page_view,
                  },
                  {
                    key: 'add_to_cart',
                    label: 'Agregaron productos',
                    count: metrics.funnelCounts.add_to_cart,
                  },
                  {
                    key: 'checkout_start',
                    label: 'Iniciaron checkout',
                    count: metrics.funnelCounts.checkout_start,
                  },
                  {
                    key: 'order_created',
                    label: 'Pedidos confirmados',
                    count: metrics.funnelCounts.order_created,
                  },
                ] as const
              ).map((step) => {
                const widthPct =
                  step.count > 0
                    ? Math.max(5, Math.round((step.count / maxFunnel) * 100))
                    : 0;
                return (
                  <div key={step.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">
                        {step.label}
                      </span>
                      <span className="font-black text-slate-900">
                        {step.count}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-slate-800 transition-all duration-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Calificaciones recientes */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
              Comentarios recientes ({feedbacks.length})
            </h2>

            {feedbacks.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Sin calificaciones registradas en este rango.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {feedbacks.slice(0, 10).map((fb) => {
                  const isAlert = fb.rating <= 3;
                  return (
                    <div
                      key={fb.id}
                      className={`rounded-2xl border p-3 text-xs ${
                        isAlert
                          ? 'border-rose-300 bg-rose-50 text-rose-950'
                          : 'border-slate-200 bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-black">
                          <Star
                            className={`h-3.5 w-3.5 ${
                              isAlert
                                ? 'fill-rose-500 text-rose-500'
                                : 'fill-amber-400 text-amber-400'
                            }`}
                          />
                          {fb.rating}/5
                          {isAlert && (
                            <span className="ml-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              Alerta
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] opacity-70">
                          {formatFeedbackDate(fb.created_at)}
                        </span>
                      </div>

                      {fb.comment && (
                        <p className="mt-1.5 italic text-slate-700">
                          &ldquo;{fb.comment}&rdquo;
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
