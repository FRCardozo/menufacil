import type { DeliveryZone } from '../types/database';

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatCOP(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return copFormatter.format(safe).replace(/\s+/g, '');
}

export interface NormalizedZone {
  name: string;
  fee: number;
  estimatedTime?: string;
}

export function normalizeDeliveryZones(
  zones: DeliveryZone[] | null | undefined
): NormalizedZone[] {
  if (!Array.isArray(zones)) return [];

  const result: NormalizedZone[] = [];
  for (const z of zones) {
    if (typeof z === 'string') {
      const trimmed = z.trim();
      if (trimmed) {
        result.push({ name: trimmed, fee: 0 });
      }
    } else if (z && typeof z === 'object' && typeof z.name === 'string') {
      if (z.is_active === false) continue;
      const fee =
        typeof z.delivery_fee === 'number'
          ? z.delivery_fee
          : typeof z.fee === 'number'
            ? z.fee
            : 0;
      result.push({
        name: z.name.trim(),
        fee,
        estimatedTime: z.estimated_time,
      });
    }
  }
  return result;
}

export function sanitizeColombianPhoneForWa(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('57') && digits.length >= 12) {
    return digits;
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message?: string
): string | null {
  const waNumber = sanitizeColombianPhoneForWa(phone);
  if (!waNumber) return null;
  const base = `https://wa.me/${waNumber}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function isValidHexColor(color: string | null | undefined): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}
