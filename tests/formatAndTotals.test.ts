import { describe, expect, it } from 'vitest';
import { formatCOP, normalizeDeliveryZones } from '../src/lib/format';
import {
  calculateCashChange,
  calculateOrderGrandTotal,
} from '../src/lib/orderHelpers';

describe('Formato COP y cálculos de totales y vueltas', () => {
  it('formatea precios colombianos sin decimales', () => {
    expect(formatCOP(0)).toBe('$0');
    expect(formatCOP(13000)).toBe('$13.000');
    expect(formatCOP(25500.4)).toBe('$25.500');
    expect(formatCOP(Number.NaN)).toBe('$0');
  });

  it('normaliza zonas de entrega en string y objeto filtrando inactivas', () => {
    const zones = normalizeDeliveryZones([
      'Centro',
      { name: 'La Esperanza', fee: 3500 },
      { name: 'Norte', delivery_fee: 5000, is_active: true },
      { name: 'Cerrada', fee: 4000, is_active: false },
    ]);

    expect(zones).toEqual([
      { name: 'Centro', fee: 0 },
      { name: 'La Esperanza', fee: 3500, estimatedTime: undefined },
      { name: 'Norte', fee: 5000, estimatedTime: undefined },
    ]);
  });

  it('calcula total con domicilio de forma segura', () => {
    expect(calculateOrderGrandTotal(26000, 4000)).toBe(30000);
    expect(calculateOrderGrandTotal(18500, 0)).toBe(18500);
    expect(calculateOrderGrandTotal(-500, 3000)).toBe(3000);
  });

  it('calcula vueltas en efectivo correctamente', () => {
    expect(calculateCashChange(50000, 32000)).toBe(18000);
    expect(calculateCashChange(32000, 32000)).toBe(0);
    expect(calculateCashChange(20000, 32000)).toBe(0);
    expect(calculateCashChange(null, 32000)).toBe(0);
  });
});
