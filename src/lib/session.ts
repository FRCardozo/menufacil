import type { DeliveryType, PaymentMethod } from '../types/database';

const SESSION_ID_KEY = 'menufacil_session_id';
const IDEMPOTENCY_KEY = 'menufacil_checkout_idempotency_key';
const CUSTOMER_DATA_KEY = 'menufacil_customer_data';
const ACTIVE_ORDERS_KEY = 'menufacil_active_orders_list';
const LEGACY_ACTIVE_ORDERS_KEY = 'menufacil_active_orders_by_sede';
const HIDDEN_HISTORY_KEY = 'menufacil_hidden_history_orders';
const MAX_ACTIVE_ORDERS = 10;

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const created = generateUUID();
    localStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    return generateUUID();
  }
}

export function getCheckoutIdempotencyKey(): string {
  try {
    const existing = localStorage.getItem(IDEMPOTENCY_KEY);
    if (existing) return existing;
    const created = generateUUID();
    localStorage.setItem(IDEMPOTENCY_KEY, created);
    return created;
  } catch {
    return generateUUID();
  }
}

export function rotateCheckoutIdempotencyKey(): string {
  const nextKey = generateUUID();
  try {
    localStorage.setItem(IDEMPOTENCY_KEY, nextKey);
  } catch {
    // Ignorar errores de almacenamiento privado
  }
  return nextKey;
}

export interface SavedCustomerData {
  customerName: string;
  customerPhone: string;
  deliveryType: DeliveryType;
  neighborhood: string;
  deliveryAddress: string;
  deliveryNotes: string;
  paymentMethod: PaymentMethod;
  dataConsent: boolean;
}

const DEFAULT_CUSTOMER_DATA: SavedCustomerData = {
  customerName: '',
  customerPhone: '',
  deliveryType: 'domicilio',
  neighborhood: '',
  deliveryAddress: '',
  deliveryNotes: '',
  paymentMethod: 'efectivo',
  dataConsent: false,
};

function normalizeSavedDeliveryType(value: unknown): DeliveryType {
  if (value === 'retiro' || value === 'pickup') return 'retiro';
  return 'domicilio';
}

function normalizeSavedPaymentMethod(value: unknown): PaymentMethod {
  if (
    value === 'efectivo' ||
    value === 'nequi' ||
    value === 'daviplata' ||
    value === 'wompi' ||
    value === 'mercadopago'
  ) {
    return value;
  }
  if (value === 'transfer') return 'nequi';
  if (value === 'card') return 'wompi';
  return 'efectivo';
}

export function getSavedCustomerData(): SavedCustomerData {
  try {
    const raw = localStorage.getItem(CUSTOMER_DATA_KEY);
    if (!raw) return DEFAULT_CUSTOMER_DATA;
    const parsed = JSON.parse(raw) as Partial<SavedCustomerData>;
    return {
      ...DEFAULT_CUSTOMER_DATA,
      ...parsed,
      deliveryType: normalizeSavedDeliveryType(parsed.deliveryType),
      paymentMethod: normalizeSavedPaymentMethod(parsed.paymentMethod),
    };
  } catch {
    return DEFAULT_CUSTOMER_DATA;
  }
}

export function saveCustomerData(data: Partial<SavedCustomerData>): void {
  try {
    const current = getSavedCustomerData();
    const merged: SavedCustomerData = { ...current, ...data };
    localStorage.setItem(CUSTOMER_DATA_KEY, JSON.stringify(merged));
  } catch {
    // Ignorar errores de almacenamiento privado
  }
}

export interface ActiveOrderRef {
  order_id: string;
  order_number: string;
  sede_id: string;
  created_at: string;
}

function readActiveOrdersList(): ActiveOrderRef[] {
  try {
    const rawList = localStorage.getItem(ACTIVE_ORDERS_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is ActiveOrderRef =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as ActiveOrderRef).order_id === 'string' &&
            typeof (item as ActiveOrderRef).sede_id === 'string'
        );
      }
    }

    // Migración limpia desde el formato anterior de un solo pedido por sede
    const legacyRaw = localStorage.getItem(LEGACY_ACTIVE_ORDERS_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw) as unknown;
      if (legacyParsed && typeof legacyParsed === 'object' && !Array.isArray(legacyParsed)) {
        const migrated = Object.values(
          legacyParsed as Record<string, ActiveOrderRef>
        )
          .filter(
            (item): item is ActiveOrderRef =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof item.order_id === 'string' &&
              typeof item.sede_id === 'string'
          )
          .slice(0, MAX_ACTIVE_ORDERS);

        localStorage.setItem(ACTIVE_ORDERS_KEY, JSON.stringify(migrated));
        localStorage.removeItem(LEGACY_ACTIVE_ORDERS_KEY);
        return migrated;
      }
    }
    return [];
  } catch {
    return [];
  }
}

function writeActiveOrdersList(list: ActiveOrderRef[]): void {
  try {
    localStorage.setItem(
      ACTIVE_ORDERS_KEY,
      JSON.stringify(list.slice(0, MAX_ACTIVE_ORDERS))
    );
  } catch {
    // Ignorar errores de almacenamiento privado
  }
}

export function addActiveOrder(order: ActiveOrderRef): void {
  if (!order.sede_id || !order.order_id) return;
  const current = readActiveOrdersList();
  const deduped = [
    order,
    ...current.filter((item) => item.order_id !== order.order_id),
  ];
  writeActiveOrdersList(deduped);
}

export function getActiveOrdersBySede(sedeId: string): ActiveOrderRef[] {
  if (!sedeId) return [];
  return readActiveOrdersList().filter((item) => item.sede_id === sedeId);
}

export function removeActiveOrder(orderId: string): void {
  if (!orderId) return;
  const current = readActiveOrdersList();
  const next = current.filter((item) => item.order_id !== orderId);
  if (next.length !== current.length) {
    writeActiveOrdersList(next);
  }
}

export function pruneFinishedActiveOrders(
  sedeId: string,
  stillActiveOrderIds: string[]
): void {
  if (!sedeId) return;
  const activeSet = new Set(stillActiveOrderIds);
  const current = readActiveOrdersList();
  const next = current.filter(
    (item) => item.sede_id !== sedeId || activeSet.has(item.order_id)
  );
  if (next.length !== current.length) {
    writeActiveOrdersList(next);
  }
}

export function getHiddenHistoryOrderIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function hideOrderFromHistory(orderId: string): void {
  if (!orderId) return;
  try {
    const current = getHiddenHistoryOrderIds();
    if (current.includes(orderId)) return;
    localStorage.setItem(
      HIDDEN_HISTORY_KEY,
      JSON.stringify([orderId, ...current].slice(0, 50))
    );
  } catch {
    // Ignorar errores de almacenamiento privado
  }
}

export function clearHiddenHistoryOrders(): void {
  try {
    localStorage.removeItem(HIDDEN_HISTORY_KEY);
  } catch {
    // Ignorar errores de almacenamiento privado
  }
}
