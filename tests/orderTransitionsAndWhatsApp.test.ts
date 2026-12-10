import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppUrl,
  sanitizeColombianPhoneForWa,
} from '../src/lib/format';
import {
  buildOrderReceiptMessage,
  getNextOrderStatusTransition,
  normalizeOrderStatus,
} from '../src/lib/orderHelpers';

describe('Transiciones de estado y formateo de WhatsApp', () => {
  it('normaliza alias de estados en inglés y español', () => {
    expect(normalizeOrderStatus('received')).toBe('recibido');
    expect(normalizeOrderStatus('preparing')).toBe('en_preparacion');
    expect(normalizeOrderStatus('on_the_way')).toBe('en_camino');
    expect(normalizeOrderStatus('ready')).toBe('listo_para_recoger');
    expect(normalizeOrderStatus('delivered')).toBe('entregado');
    expect(normalizeOrderStatus('cancelled')).toBe('cancelado');
  });

  it('calcula transiciones correctas para domicilio', () => {
    expect(getNextOrderStatusTransition('recibido', 'domicilio')).toEqual({
      label: 'Aceptar y Preparar',
      nextStatus: 'en_preparacion',
    });
    expect(
      getNextOrderStatusTransition('en_preparacion', 'domicilio')
    ).toEqual({
      label: 'Despachar Domicilio',
      nextStatus: 'en_camino',
    });
    expect(getNextOrderStatusTransition('en_camino', 'domicilio')).toEqual({
      label: 'Marcar Entregado',
      nextStatus: 'entregado',
    });
    expect(getNextOrderStatusTransition('entregado', 'domicilio')).toBeNull();
    expect(getNextOrderStatusTransition('cancelado', 'domicilio')).toBeNull();
  });

  it('calcula transiciones correctas para retiro en sede', () => {
    expect(getNextOrderStatusTransition('en_preparacion', 'retiro')).toEqual({
      label: 'Listo para Recoger',
      nextStatus: 'listo_para_recoger',
    });
    expect(getNextOrderStatusTransition('listo_para_recoger', 'retiro')).toEqual(
      {
        label: 'Marcar Entregado',
        nextStatus: 'entregado',
      }
    );
  });

  it('sanitiza celulares colombianos y construye enlaces wa.me', () => {
    expect(sanitizeColombianPhoneForWa('3001234567')).toBe('573001234567');
    expect(sanitizeColombianPhoneForWa('+57 300 123 4567')).toBe(
      '573001234567'
    );
    expect(sanitizeColombianPhoneForWa('')).toBe('');

    const url = buildWhatsAppUrl('3001234567', 'Hola pedido #MIC-101');
    expect(url).toBe(
      'https://wa.me/573001234567?text=Hola%20pedido%20%23MIC-101'
    );
  });

  it('genera mensaje de recibo WhatsApp con extras, total y enlace de rastreo', () => {
    const msg = buildOrderReceiptMessage({
      sedeName: 'Micheladas La Sabana',
      orderNumber: 'MIC-1042',
      customerName: 'Carlos Pérez',
      deliveryType: 'domicilio',
      neighborhood: 'Centro',
      deliveryAddress: 'Cra 10 # 12-30',
      items: [
        {
          name: 'Michelada Mango',
          quantity: 2,
          extras: ['Chamoy', 'Tajín'],
          notes: 'Bien fría',
        },
      ],
      total: 32000,
      paymentMethod: 'efectivo',
      cashChangeFor: 50000,
      trackingUrl: 'https://menufacil.app/pedido/abc-123',
    });

    expect(msg).toContain('*#MIC-1042*');
    expect(msg).toContain('Modalidad: Domicilio (Centro) - Cra 10 # 12-30');
    expect(msg).toContain('• 2x Michelada Mango [Chamoy, Tajín] (Nota: Bien fría)');
    expect(msg).toContain('*Total:* $32.000');
    expect(msg).toContain('Pago: Efectivo (paga con $50.000)');
    expect(msg).toContain('Seguimiento en vivo: https://menufacil.app/pedido/abc-123');
  });
});
