import { formatCOP } from './format';

export function calculateOrderGrandTotal(
  subtotal: number,
  deliveryFee = 0
): number {
  const safeSubtotal = Number.isFinite(subtotal) ? Math.max(0, Math.round(subtotal)) : 0;
  const safeFee = Number.isFinite(deliveryFee) ? Math.max(0, Math.round(deliveryFee)) : 0;
  return safeSubtotal + safeFee;
}

export function calculateCashChange(
  cashChangeFor: number | null | undefined,
  total: number
): number {
  if (typeof cashChangeFor !== 'number' || !Number.isFinite(cashChangeFor)) {
    return 0;
  }
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.round(total)) : 0;
  const safePaid = Math.round(cashChangeFor);
  return safePaid > safeTotal ? safePaid - safeTotal : 0;
}

export function normalizeOrderStatus(status: string): string {
  const s = status.trim().toLowerCase();
  if (s === 'received' || s === 'pending' || s === 'recibido') return 'recibido';
  if (
    s === 'preparing' ||
    s === 'confirmed' ||
    s === 'confirmado' ||
    s === 'en_preparacion'
  ) {
    return 'en_preparacion';
  }
  if (s === 'on_the_way' || s === 'en_camino') return 'en_camino';
  if (s === 'ready' || s === 'listo' || s === 'listo_para_recoger') {
    return 'listo_para_recoger';
  }
  if (s === 'delivered' || s === 'completed' || s === 'entregado') {
    return 'entregado';
  }
  if (s === 'cancelled' || s === 'cancelado') return 'cancelado';
  return s;
}

export interface OrderTransitionAction {
  label: string;
  nextStatus: string;
}

export function getNextOrderStatusTransition(
  status: string,
  deliveryType: string
): OrderTransitionAction | null {
  const normalized = normalizeOrderStatus(status);
  const isPickup =
    deliveryType.toLowerCase() === 'retiro' ||
    deliveryType.toLowerCase() === 'pickup';

  if (normalized === 'recibido') {
    return {
      label: 'Aceptar y Preparar',
      nextStatus: 'en_preparacion',
    };
  }
  if (normalized === 'en_preparacion') {
    return isPickup
      ? {
          label: 'Listo para Recoger',
          nextStatus: 'listo_para_recoger',
        }
      : {
          label: 'Despachar Domicilio',
          nextStatus: 'en_camino',
        };
  }
  if (normalized === 'en_camino' || normalized === 'listo_para_recoger') {
    return {
      label: 'Marcar Entregado',
      nextStatus: 'entregado',
    };
  }
  return null;
}

export function formatPaymentMethodLabel(method: string): string {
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

export interface ReceiptItemInput {
  name: string;
  quantity: number;
  extras?: string[];
  notes?: string | null;
}

export function buildOrderReceiptMessage(params: {
  sedeName: string;
  orderNumber: string;
  customerName?: string | null;
  deliveryType: string;
  neighborhood?: string | null;
  deliveryAddress?: string | null;
  items: ReceiptItemInput[];
  total: number;
  paymentMethod: string;
  cashChangeFor?: number | null;
  trackingUrl?: string;
}): string {
  const isPickup =
    params.deliveryType.toLowerCase() === 'retiro' ||
    params.deliveryType.toLowerCase() === 'pickup';

  const lines = [
    `¡Hola ${params.sedeName}! Acabo de hacer el pedido *#${params.orderNumber}*`,
    params.customerName ? `Nombre: ${params.customerName}` : '',
    isPickup
      ? 'Modalidad: Retiro en sede'
      : `Modalidad: Domicilio${params.neighborhood ? ` (${params.neighborhood})` : ''}${
          params.deliveryAddress ? ` - ${params.deliveryAddress}` : ''
        }`,
    '',
    '*Detalle:*',
    ...params.items.map((item) => {
      const extrasTxt =
        item.extras && item.extras.length > 0
          ? ` [${item.extras.join(', ')}]`
          : '';
      const notesTxt = item.notes ? ` (Nota: ${item.notes})` : '';
      return `• ${item.quantity}x ${item.name}${extrasTxt}${notesTxt}`;
    }),
    '',
    `*Total:* ${formatCOP(params.total)}`,
    `Pago: ${formatPaymentMethodLabel(params.paymentMethod)}${
      params.cashChangeFor
        ? ` (paga con ${formatCOP(params.cashChangeFor)})`
        : ''
    }`,
    params.trackingUrl ? `Seguimiento en vivo: ${params.trackingUrl}` : '',
  ].filter(Boolean);

  return lines.join('\n');
}
