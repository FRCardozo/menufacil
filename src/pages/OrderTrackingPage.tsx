import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChefHat,
  Clock,
  ExternalLink,
  Loader2,
  MessageCircle,
  PackageCheck,
  Receipt,
  RefreshCw,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  buildWhatsAppUrl,
  formatCOP,
  isValidHexColor,
} from '../lib/format';
import {
  getActiveOrdersBySede,
  pruneFinishedActiveOrders,
  removeActiveOrder,
  type ActiveOrderRef,
} from '../lib/session';
import { useAnalytics } from '../hooks/useAnalytics';
import type {
  OrderTracking,
  OrderTrackingDetailsRaw,
  OrderTrackingItemView,
  ProductExtra,
  SubmitOrderFeedbackParams,
} from '../types/database';

interface NormalizedOrderView {
  id: string;
  orderNumber: string;
  status: string;
  deliveryType: string;
  customerName: string;
  customerPhone: string;
  neighborhood: string | null;
  deliveryAddress: string | null;
  deliveryNotes: string | null;
  paymentMethod: string;
  cashChangeFor: number | null;
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string | null;
  preparingAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  cancellationReason: string | null;
  sedeId: string | null;
  sedeSlug: string | null;
  sedeName: string;
  sedeWhatsapp: string | null;
  sedePrimaryColor: string | null;
  sedeLogoUrl: string | null;
  sedeGoogleMapsReviewUrl: string | null;
  hasFeedback?: boolean;
  items: OrderTrackingItemView[];
  tracking: OrderTracking[];
}

function isValidReviewUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function normalizeTrackingPayload(
  rawInput: unknown,
  fallbackOrderId: string
): NormalizedOrderView | null {
  const first = Array.isArray(rawInput) ? rawInput[0] : rawInput;
  if (!first || typeof first !== 'object') return null;

  const raw = first as OrderTrackingDetailsRaw;
  const order = raw.order ?? {};
  const sede = raw.sede ?? {};

  const items = raw.items ?? raw.order_items ?? [];
  const tracking =
    raw.tracking ?? raw.tracking_history ?? raw.order_tracking ?? [];

  const orderNumber =
    order.order_number ??
    raw.order_number ??
    fallbackOrderId.slice(0, 8).toUpperCase();

  const rawHasFeedback =
    typeof raw.has_feedback === 'boolean'
      ? raw.has_feedback
      : typeof order.has_feedback === 'boolean'
        ? order.has_feedback
        : undefined;

  return {
    id: order.id ?? raw.id ?? raw.order_id ?? fallbackOrderId,
    orderNumber,
    status: String(order.status ?? raw.status ?? 'recibido').toLowerCase(),
    deliveryType: String(
      order.delivery_type ?? raw.delivery_type ?? 'domicilio'
    ).toLowerCase(),
    customerName: order.customer_name ?? raw.customer_name ?? '',
    customerPhone: order.customer_phone ?? raw.customer_phone ?? '',
    neighborhood: order.neighborhood ?? raw.neighborhood ?? null,
    deliveryAddress: order.delivery_address ?? raw.delivery_address ?? null,
    deliveryNotes: order.delivery_notes ?? raw.delivery_notes ?? null,
    paymentMethod: String(
      order.payment_method ?? raw.payment_method ?? 'efectivo'
    ).toLowerCase(),
    cashChangeFor: order.cash_change_for ?? raw.cash_change_for ?? null,
    subtotal: Number(order.subtotal ?? raw.subtotal ?? 0),
    deliveryFee: Number(order.delivery_fee ?? raw.delivery_fee ?? 0),
    total: Number(order.total ?? raw.total ?? 0),
    createdAt: order.created_at ?? raw.created_at ?? null,
    preparingAt:
      (order as { preparing_at?: string | null }).preparing_at ??
      raw.preparing_at ??
      null,
    dispatchedAt:
      (order as { dispatched_at?: string | null }).dispatched_at ??
      raw.dispatched_at ??
      null,
    deliveredAt:
      (order as { delivered_at?: string | null }).delivered_at ??
      raw.delivered_at ??
      null,
    cancellationReason:
      order.cancellation_reason ?? raw.cancellation_reason ?? null,
    sedeId: order.sede_id ?? sede.id ?? raw.sede_id ?? null,
    sedeSlug: sede.slug ?? raw.sede_slug ?? null,
    sedeName: sede.name ?? raw.sede_name ?? 'Tu pedido',
    sedeWhatsapp:
      sede.whatsapp_phone ??
      raw.sede_whatsapp_phone ??
      raw.sede_whatsapp ??
      null,
    sedePrimaryColor: sede.primary_color ?? raw.sede_primary_color ?? null,
    sedeLogoUrl: sede.logo_url ?? raw.sede_logo_url ?? null,
    sedeGoogleMapsReviewUrl:
      sede.google_maps_review_url ??
      raw.sede_google_maps_review_url ??
      raw.google_maps_review_url ??
      null,
    hasFeedback: rawHasFeedback,
    items,
    tracking: [...tracking].sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    ),
  };
}

function resolveStatusStepIndex(status: string): number {
  const s = status.toLowerCase();
  if (s === 'cancelled' || s === 'cancelado') return -1;
  if (s === 'delivered' || s === 'entregado' || s === 'completed') return 3;
  if (
    s === 'on_the_way' ||
    s === 'en_camino' ||
    s === 'ready' ||
    s === 'listo' ||
    s === 'listo_para_recoger'
  ) {
    return 2;
  }
  if (
    s === 'preparing' ||
    s === 'en_preparacion' ||
    s === 'confirmed' ||
    s === 'confirmado'
  ) {
    return 1;
  }
  return 0;
}

function formatStatusLabel(status: string, deliveryType: string): string {
  const s = status.toLowerCase();
  switch (s) {
    case 'received':
    case 'pending':
    case 'recibido':
      return 'Recibido';
    case 'preparing':
    case 'en_preparacion':
    case 'confirmed':
    case 'confirmado':
      return 'En preparación';
    case 'ready':
    case 'listo':
    case 'listo_para_recoger':
      return deliveryType === 'retiro' || deliveryType === 'pickup'
        ? 'Listo para recoger'
        : 'Listo';
    case 'on_the_way':
    case 'en_camino':
      return 'En camino';
    case 'delivered':
    case 'entregado':
    case 'completed':
      return 'Entregado';
    case 'cancelled':
    case 'cancelado':
      return 'Cancelado';
    default:
      return status;
  }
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
      return 'Datáfono / Tarjeta';
    default:
      return method;
  }
}

function formatExtrasList(
  extras: ProductExtra[] | string[] | null | undefined
): string[] {
  if (!Array.isArray(extras)) return [];
  return extras
    .map((e) => {
      if (typeof e === 'string') return e;
      if (e && typeof e === 'object' && typeof e.name === 'string') {
        return e.price > 0 ? `${e.name} (+${formatCOP(e.price)})` : e.name;
      }
      return '';
    })
    .filter(Boolean);
}

function formatColombianTime(isoString: string | null | undefined): string {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('es-CO', {
      hour: 'numeric',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function OrderTrackingPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { trackEvent } = useAnalytics();
  const [order, setOrder] = useState<NormalizedOrderView | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Estado de feedback post-entrega
  const [hasFeedback, setHasFeedback] = useState<boolean>(false);
  const [rating, setRating] = useState<number>(0);
  const [tasteRating, setTasteRating] = useState<number | null>(null);
  const [speedRating, setSpeedRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [submittedPayload, setSubmittedPayload] =
    useState<SubmitOrderFeedbackParams | null>(null);
  const [otherActiveOrders, setOtherActiveOrders] = useState<ActiveOrderRef[]>(
    []
  );

  const fetchTrackingDetails = useCallback(async () => {
    if (!orderId) {
      setLoading(false);
      setErrorMsg('No se especificó un identificador de pedido.');
      return;
    }

    if (!isSupabaseConfigured) {
      setLoading(false);
      setErrorMsg(
        'Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.'
      );
      return;
    }

    try {
      const { data, error } = await supabase.rpc('get_order_tracking_details', {
        p_order_id: orderId,
      });

      if (error) {
        console.error(error.message, error.details);
        throw error;
      }

      const normalized = normalizeTrackingPayload(data, orderId);
      if (!normalized) {
        setOrder(null);
      } else {
        setOrder(normalized);
        if (typeof normalized.hasFeedback === 'boolean') {
          setHasFeedback(normalized.hasFeedback);
        }
      }
      setErrorMsg(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No pudimos consultar el estado de tu pedido.';
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void fetchTrackingDetails();
  }, [fetchTrackingDetails]);

  useEffect(() => {
    if (!order?.sedePrimaryColor) return;
    const validColor = isValidHexColor(order.sedePrimaryColor);
    if (validColor) {
      document.documentElement.style.setProperty('--brand-primary', validColor);
    }
    document.title = `Pedido ${order.orderNumber} · ${order.sedeName}`;
  }, [order?.sedePrimaryColor, order?.orderNumber, order?.sedeName]);

  // Limpiar pedido terminado, cargar otros pedidos activos de la sede y verificar feedback
  useEffect(() => {
    if (!order) return;
    const step = resolveStatusStepIndex(order.status);
    if (step === 3 || step === -1) {
      removeActiveOrder(order.id);
    }

    if (order.sedeId && isSupabaseConfigured) {
      const savedForSede = getActiveOrdersBySede(order.sedeId);
      const otherIds = savedForSede
        .filter((o) => o.order_id !== order.id)
        .map((o) => o.order_id);

      if (otherIds.length > 0) {
        void supabase
          .from('order_tracking')
          .select('order_id, order_number, status')
          .in('order_id', savedForSede.map((o) => o.order_id))
          .then(({ data }) => {
            if (!data) return;
            const liveRows = data as Pick<
              OrderTracking,
              'order_id' | 'order_number' | 'status'
            >[];
            const stillActiveIds = liveRows
              .filter((r) => {
                const st = resolveStatusStepIndex(r.status);
                return st !== 3 && st !== -1;
              })
              .map((r) => r.order_id);

            pruneFinishedActiveOrders(order.sedeId!, stillActiveIds);

            const stillActiveSet = new Set(stillActiveIds);
            const liveNumberMap = new Map(
              liveRows.map((r) => [r.order_id, r.order_number])
            );
            setOtherActiveOrders(
              savedForSede
                .filter(
                  (item) =>
                    item.order_id !== order.id &&
                    stillActiveSet.has(item.order_id)
                )
                .map((item) => ({
                  ...item,
                  order_number:
                    liveNumberMap.get(item.order_id) || item.order_number,
                }))
            );
          });
      } else {
        setOtherActiveOrders([]);
      }
    } else {
      setOtherActiveOrders([]);
    }

    if (step === 3 && order.hasFeedback === undefined && isSupabaseConfigured) {
      void supabase
        .from('order_feedback')
        .select('id')
        .eq('order_id', order.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data) setHasFeedback(true);
        });
    }
  }, [order]);

  useEffect(() => {
    if (!orderId || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`order-tracking-${orderId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'order_tracking',
          filter: `order_id=eq.${orderId}`,
        },
        (payload) => {
          if (
            (payload.eventType === 'INSERT' ||
              payload.eventType === 'UPDATE') &&
            payload.new
          ) {
            const nextEvent = payload.new as OrderTracking;
            setOrder((prev) => {
              if (!prev) return prev;
              const eventKey = `${nextEvent.order_id}-${nextEvent.status}-${nextEvent.updated_at}`;
              return {
                ...prev,
                status: String(nextEvent.status).toLowerCase(),
                tracking: [
                  nextEvent,
                  ...prev.tracking.filter(
                    (t) =>
                      `${t.order_id}-${t.status}-${t.updated_at}` !== eventKey
                  ),
                ],
              };
            });
          }
          void fetchTrackingDetails();
        }
      )
      .subscribe();

    const handleVisibilityOrOnline = () => {
      if (
        document.visibilityState === 'visible' ||
        navigator.onLine
      ) {
        void fetchTrackingDetails();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      void supabase.removeChannel(channel);
    };
  }, [orderId, fetchTrackingDetails]);

  const whatsAppUrl = useMemo(() => {
    if (!order?.sedeWhatsapp) return null;

    const trackingLink =
      typeof window !== 'undefined' ? window.location.href : '';

    const lines = [
      `¡Hola ${order.sedeName}! Acabo de hacer el pedido *#${order.orderNumber}*`,
      order.customerName ? `Nombre: ${order.customerName}` : '',
      order.deliveryType === 'retiro' || order.deliveryType === 'pickup'
        ? 'Modalidad: Retiro en sede'
        : `Modalidad: Domicilio${order.neighborhood ? ` (${order.neighborhood})` : ''}${
            order.deliveryAddress ? ` - ${order.deliveryAddress}` : ''
          }`,
      '',
      '*Detalle:*',
      ...order.items.map((item) => {
        const name = item.product_name ?? item.name ?? 'Producto';
        const extras = formatExtrasList(item.selected_extras);
        const extrasTxt = extras.length > 0 ? ` [${extras.join(', ')}]` : '';
        const notesTxt = item.notes ? ` (Nota: ${item.notes})` : '';
        return `• ${item.quantity}x ${name}${extrasTxt}${notesTxt}`;
      }),
      '',
      `*Total:* ${formatCOP(order.total)}`,
      `Pago: ${formatPaymentLabel(order.paymentMethod)}${
        order.cashChangeFor
          ? ` (paga con ${formatCOP(order.cashChangeFor)})`
          : ''
      }`,
      trackingLink ? '' : '',
      trackingLink ? `Seguimiento en vivo: ${trackingLink}` : '',
    ].filter(Boolean);

    return buildWhatsAppUrl(order.sedeWhatsapp, lines.join('\n'));
  }, [order]);

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || rating < 1 || rating > 5) {
      setFeedbackError('Selecciona de 1 a 5 estrellas para calificar.');
      return;
    }

    setFeedbackError(null);
    setSubmittingFeedback(true);

    const payload: SubmitOrderFeedbackParams = {
      p_order_id: order.id,
      p_rating: rating,
      p_taste_rating: tasteRating,
      p_speed_rating: speedRating,
      p_comment: comment.trim() || null,
      p_redirected_to_maps: false,
    };

    try {
      const { error } = await supabase.rpc('submit_order_feedback', payload);
      if (error) {
        console.error(error.message, error.details);
        setFeedbackError(
          error.message || 'No pudimos guardar tu calificación.'
        );
        return;
      }

      setSubmittedPayload(payload);
      setHasFeedback(true);
    } catch {
      setFeedbackError('Error de conexión al enviar tu calificación.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleOpenGoogleMapsReview = async () => {
    if (!order) return;
    const validMapsUrl = isValidReviewUrl(order.sedeGoogleMapsReviewUrl);
    if (!validMapsUrl) return;

    if (order.sedeId) {
      trackEvent({
        sedeId: order.sedeId,
        eventName: 'maps_review_click',
        orderId: order.id,
        metadata: {
          order_id: order.id,
          rating: submittedPayload?.p_rating ?? rating,
        },
      });
    }

    if (submittedPayload) {
      void supabase.rpc('submit_order_feedback', {
        ...submittedPayload,
        p_redirected_to_maps: true,
      });
    }

    window.open(validMapsUrl, '_blank', 'noopener,noreferrer');
  };

  const steps = useMemo(() => {
    const isPickup =
      order?.deliveryType === 'retiro' || order?.deliveryType === 'pickup';
    return [
      {
        key: 'received',
        label: 'Recibido',
        icon: Receipt,
        timestamp: order?.createdAt ?? null,
      },
      {
        key: 'preparing',
        label: 'En preparación',
        icon: ChefHat,
        timestamp: order?.preparingAt ?? null,
      },
      {
        key: 'ready',
        label: isPickup ? 'Listo para recoger' : 'En camino',
        icon: isPickup ? PackageCheck : Truck,
        timestamp: order?.dispatchedAt ?? null,
      },
      {
        key: 'delivered',
        label: 'Entregado',
        icon: CheckCircle2,
        timestamp: order?.deliveredAt ?? null,
      },
    ];
  }, [
    order?.deliveryType,
    order?.createdAt,
    order?.preparingAt,
    order?.dispatchedAt,
    order?.deliveredAt,
  ]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 px-4 py-8">
        <div className="mx-auto max-w-lg space-y-4">
          <div className="h-24 animate-pulse rounded-3xl bg-white shadow-xs" />
          <div className="h-44 animate-pulse rounded-3xl bg-white shadow-xs" />
          <div className="h-48 animate-pulse rounded-3xl bg-white shadow-xs" />
        </div>
      </div>
    );
  }

  if (errorMsg || !order) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-5">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-extrabold text-slate-900">
            {errorMsg ? 'Error al consultar pedido' : 'Pedido no encontrado'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {errorMsg ||
              'Verifica el enlace de seguimiento o vuelve al menú principal.'}
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void fetchTrackingDetails()}
              className="h-12 w-full rounded-2xl bg-slate-900 text-sm font-bold text-white"
            >
              Reintentar
            </button>
            <Link
              to="/"
              className="flex h-12 w-full items-center justify-center rounded-2xl border border-slate-200 text-sm font-bold text-slate-700"
            >
              Volver al menú
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentStep = resolveStatusStepIndex(order.status);
  const isCancelled = currentStep === -1;

  return (
    <div className="min-h-dvh bg-slate-50 pb-36">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3.5">
          <Link
            to={order.sedeSlug ? `/${order.sedeSlug}` : '/'}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-slate-100 px-3.5 text-xs font-bold text-slate-700 active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al menú
          </Link>

          <button
            type="button"
            onClick={() => void fetchTrackingDetails()}
            aria-label="Actualizar estado del pedido"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 active:scale-95"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4 pt-4">
        {otherActiveOrders.length > 0 && (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3 py-2">
            <span className="shrink-0 text-[11px] font-extrabold text-emerald-900">
              Otros pedidos activos:
            </span>
            {otherActiveOrders.map((other) => (
              <Link
                key={other.order_id}
                to={`/pedido/${other.order_id}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-extrabold text-emerald-700 ring-1 ring-emerald-200 shadow-2xs transition-transform active:scale-95"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {other.order_number
                  ? `#${other.order_number}`
                  : other.order_id.slice(0, 6).toUpperCase()}
              </Link>
            ))}
          </div>
        )}

        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {order.sedeName}
              </p>
              <h1 className="mt-0.5 text-2xl font-black tracking-tight text-slate-900">
                Pedido #{order.orderNumber}
              </h1>
              {order.createdAt && (
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  {formatColombianTime(order.createdAt)}
                </p>
              )}
            </div>

            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
                isCancelled
                  ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                  : 'text-white'
              }`}
              style={
                !isCancelled
                  ? { backgroundColor: 'var(--brand-primary)' }
                  : undefined
              }
            >
              {formatStatusLabel(order.status, order.deliveryType)}
            </span>
          </div>

          {isCancelled ? (
            <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
              <div className="flex items-start gap-3">
                <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold">Pedido cancelado</p>
                  {order.cancellationReason?.trim() ? (
                    <p className="mt-1 rounded-xl border border-rose-200 bg-white/80 px-3 py-2 text-xs font-bold text-rose-900">
                      Motivo: {order.cancellationReason.trim()}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-rose-700">
                      Si tienes dudas, escríbenos directamente por WhatsApp.
                    </p>
                  )}
                </div>
              </div>

              <Link
                to={order.sedeSlug ? `/${order.sedeSlug}` : '/'}
                className="mt-3.5 inline-flex h-10 w-full items-center justify-center rounded-xl border border-rose-200 bg-white px-4 text-xs font-extrabold text-rose-700 shadow-2xs transition-all hover:bg-rose-100/50 active:scale-[0.98]"
              >
                Ver menú para pedir otra opción
              </Link>
            </div>
          ) : (
            <div className="mt-6">
              <div className="relative mb-2 hidden sm:block">
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (currentStep / 3) * 100)}%`,
                      backgroundColor: 'var(--brand-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {steps.map((step, index) => {
                  const Icon = step.icon;
                  const completed = index <= currentStep;
                  const isCurrent = index === currentStep;
                  return (
                    <div
                      key={step.key}
                      className="flex flex-col items-center text-center"
                    >
                      <div className="relative">
                        {isCurrent && (
                          <span
                            className="absolute inset-0 animate-ping rounded-full opacity-35"
                            style={{ backgroundColor: 'var(--brand-primary)' }}
                          />
                        )}
                        <div
                          className={`relative flex h-11 w-11 items-center justify-center rounded-full border-2 transition-all duration-300 ${
                            completed
                              ? 'border-transparent text-white shadow-sm'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          } ${isCurrent ? 'scale-105 ring-4 ring-slate-100' : ''}`}
                          style={
                            completed
                              ? { backgroundColor: 'var(--brand-primary)' }
                              : undefined
                          }
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                      </div>
                      <span
                        className={`mt-2 text-[11px] leading-tight font-bold ${
                          completed ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        {step.label}
                      </span>
                      {completed && step.timestamp && (
                        <span className="mt-0.5 text-[10px] font-medium text-slate-400">
                          {new Intl.DateTimeFormat('es-CO', {
                            hour: 'numeric',
                            minute: '2-digit',
                          }).format(new Date(step.timestamp))}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {order.tracking.length > 0 && (
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
              Actualizaciones en vivo
            </h2>
            <ul className="mt-3 space-y-3">
              {order.tracking.map((event, idx) => (
                <li
                  key={`${event.order_id}-${event.status}-${event.updated_at}-${idx}`}
                  className="flex items-start gap-3"
                >
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        idx === 0 ? 'var(--brand-primary)' : '#cbd5e1',
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-800">
                        {formatStatusLabel(event.status, order.deliveryType)}
                      </span>
                      <span className="text-xs text-slate-400">
                        {formatColombianTime(event.updated_at)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
            Resumen del pedido
          </h2>

          <ul className="mt-3 divide-y divide-slate-100">
            {order.items.map((item, idx) => {
              const name = item.product_name ?? item.name ?? 'Producto';
              const extras = formatExtrasList(item.selected_extras);
              const lineTotal =
                item.line_total ??
                item.total_price ??
                (item.unit_price ? item.unit_price * item.quantity : 0);

              return (
                <li key={item.id ?? idx} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900">
                        {item.quantity}x {name}
                      </p>
                      {extras.length > 0 && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          Adicionales: {extras.join(', ')}
                        </p>
                      )}
                      {item.notes && (
                        <p className="mt-0.5 text-xs italic text-slate-500">
                          Nota: {item.notes}
                        </p>
                      )}
                    </div>
                    {lineTotal > 0 && (
                      <span className="shrink-0 text-sm font-bold text-slate-900">
                        {formatCOP(lineTotal)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            {order.subtotal > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatCOP(order.subtotal)}</span>
              </div>
            )}
            {order.deliveryFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Domicilio</span>
                <span>{formatCOP(order.deliveryFee)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-black text-slate-900">
              <span>Total</span>
              <span>{formatCOP(order.total)}</span>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1">
            <p>
              <strong className="font-bold text-slate-800">Modalidad:</strong>{' '}
              {order.deliveryType === 'retiro' || order.deliveryType === 'pickup'
                ? 'Retiro en sede'
                : 'Domicilio'}
            </p>
            {order.deliveryType !== 'retiro' &&
              order.deliveryType !== 'pickup' &&
              (order.neighborhood || order.deliveryAddress) && (
                <p>
                  <strong className="font-bold text-slate-800">Entrega:</strong>{' '}
                  {[order.neighborhood, order.deliveryAddress]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            {order.deliveryNotes && (
              <p>
                <strong className="font-bold text-slate-800">Nota:</strong>{' '}
                {order.deliveryNotes}
              </p>
            )}
            <p>
              <strong className="font-bold text-slate-800">Pago:</strong>{' '}
              {formatPaymentLabel(order.paymentMethod)}
              {order.cashChangeFor
                ? ` (pagas con ${formatCOP(order.cashChangeFor)})`
                : ''}
            </p>
          </div>

          {order.cashChangeFor && order.cashChangeFor > order.total && (
            <div className="mt-3 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              <span className="flex items-center gap-2 font-bold">
                <Banknote className="h-4 w-4 text-emerald-600" />
                Vueltas en efectivo
              </span>
              <span className="text-sm font-black text-emerald-700">
                {formatCOP(order.cashChangeFor - order.total)}
              </span>
            </div>
          )}
        </section>

        {/* Tarjeta de calificación post-entrega y embudo Google Maps */}
        {currentStep === 3 && (
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
            {hasFeedback ? (
              <div className="text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    ¡Gracias por tu calificación!
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {submittedPayload && submittedPayload.p_rating <= 3
                      ? 'Recibimos tus comentarios en privado y trabajaremos para mejorar tu próxima experiencia.'
                      : `Tu opinión ayuda a que ${order.sedeName} siga mejorando cada día.`}
                  </p>
                </div>

                {submittedPayload &&
                  submittedPayload.p_rating >= 4 &&
                  isValidReviewUrl(order.sedeGoogleMapsReviewUrl) && (
                    <button
                      type="button"
                      onClick={() => void handleOpenGoogleMapsReview()}
                      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-extrabold text-white shadow-md transition-all hover:brightness-95 active:scale-[0.97]"
                      style={{ backgroundColor: 'var(--brand-primary)' }}
                    >
                      <span>Dejar reseña en Google Maps ⭐</span>
                      <ExternalLink className="h-4 w-4" />
                    </button>
                  )}
              </div>
            ) : (
              <form onSubmit={handleSubmitFeedback} className="space-y-4">
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    ¿Cómo estuvo tu pedido?
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Califica tu experiencia con {order.sedeName}
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2 py-1">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= rating;
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={`${star} estrellas`}
                        onClick={() => setRating(star)}
                        className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50 transition-transform active:scale-90"
                      >
                        <Star
                          className={`h-7 w-7 transition-colors ${
                            active
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {rating > 0 && rating <= 3 && (
                  <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    Lamentamos que tu experiencia no haya sido de 5 estrellas.
                    Cuéntanos en privado qué pasó para corregirlo de inmediato.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <span className="block text-[11px] font-bold uppercase text-slate-500">
                      Sabor (opcional)
                    </span>
                    <div className="mt-1.5 flex gap-1">
                      {[1, 2, 3, 4, 5].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            setTasteRating(tasteRating === val ? null : val)
                          }
                          className="p-0.5 active:scale-90"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              tasteRating !== null && val <= tasteRating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50 p-3">
                    <span className="block text-[11px] font-bold uppercase text-slate-500">
                      Rapidez (opcional)
                    </span>
                    <div className="mt-1.5 flex gap-1">
                      {[1, 2, 3, 4, 5].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            setSpeedRating(speedRating === val ? null : val)
                          }
                          className="p-0.5 active:scale-90"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              speedRating !== null && val <= speedRating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="feedback-comment"
                    className="block text-xs font-bold uppercase text-slate-500"
                  >
                    Comentario (opcional)
                  </label>
                  <textarea
                    id="feedback-comment"
                    rows={2}
                    maxLength={300}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="¿Qué te gustó o qué podemos mejorar?"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:bg-white focus:outline-none"
                  />
                </div>

                {feedbackError && (
                  <p className="text-xs font-semibold text-rose-600">
                    {feedbackError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submittingFeedback || rating < 1}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold text-white shadow-sm transition-all active:scale-[0.97] disabled:opacity-50"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  {submittingFeedback ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    'Enviar calificación'
                  )}
                </button>
              </form>
            )}
          </section>
        )}
      </main>

      {whatsAppUrl && (
        <div
          className={`pb-safe fixed right-0 bottom-0 left-0 z-30 border-t px-4 pt-2.5 backdrop-blur-md ${
            currentStep === 0
              ? 'border-emerald-200 bg-emerald-50/95'
              : 'border-slate-200/80 bg-white/95'
          }`}
        >
          <div className="mx-auto max-w-lg space-y-2">
            {currentStep === 0 && (
              <p className="text-center text-[11px] font-bold text-emerald-900">
                Envía tu pedido por WhatsApp para guardar tu comprobante y el
                link de seguimiento en tu chat
              </p>
            )}
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-[#25D366] px-4 text-base font-bold text-white shadow-lg transition-all hover:brightness-95 active:scale-[0.98] ${
                currentStep === 0 ? 'ring-2 ring-emerald-400/70' : ''
              }`}
            >
              <MessageCircle className="h-5 w-5 fill-current" />
              Enviar y guardar recibo en WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
