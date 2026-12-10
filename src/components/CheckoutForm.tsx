import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Bike,
  CreditCard,
  Loader2,
  Smartphone,
  Store,
} from 'lucide-react';
import type { CreateOrderAtomicParams, Sede } from '../types/database';
import type { CartItem } from '../store/cartStore';
import { supabase } from '../lib/supabase';
import {
  addActiveOrder,
  getCheckoutIdempotencyKey,
  getSavedCustomerData,
  getSessionId,
  saveCustomerData,
} from '../lib/session';
import { formatCOP, normalizeDeliveryZones } from '../lib/format';

const checkoutSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(2, 'Ingresa tu nombre completo (mínimo 2 caracteres).')
      .max(100, 'El nombre es demasiado largo.'),
    customerPhone: z
      .string()
      .transform((val) => val.replace(/\D/g, ''))
      .refine((val) => /^3\d{9}$/.test(val), {
        message: 'Ingresa un celular colombiano de 10 dígitos (ej. 3001234567).',
      }),
    deliveryType: z.enum(['domicilio', 'retiro']),
    neighborhood: z.string().trim().optional(),
    deliveryAddress: z.string().trim().optional(),
    deliveryNotes: z.string().trim().max(240).optional(),
    paymentMethod: z.enum([
      'efectivo',
      'nequi',
      'daviplata',
      'wompi',
      'mercadopago',
    ]),
    cashChangeFor: z.string().trim().optional(),
    dataConsent: z.boolean().refine((val) => val === true, {
      message: 'Debes autorizar el tratamiento de datos (Ley 1581 de 2012).',
    }),
  })
  .superRefine((data, ctx) => {
    if (data.deliveryType === 'domicilio') {
      if (!data.neighborhood || data.neighborhood.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['neighborhood'],
          message: 'Selecciona tu barrio o zona de entrega.',
        });
      }
      if (!data.deliveryAddress || data.deliveryAddress.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['deliveryAddress'],
          message: 'Ingresa una dirección completa para el domicilio.',
        });
      }
    }
  });

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

interface CheckoutFormProps {
  sede: Sede;
  items: CartItem[];
  subtotal: number;
  onBack: () => void;
  onOrderCreated: (orderId: string) => void;
}

function extractOrderResult(
  data: unknown
): { orderId: string; orderNumber: string } | null {
  if (typeof data === 'string' && data.trim()) {
    return { orderId: data.trim(), orderNumber: '' };
  }
  if (Array.isArray(data) && data.length > 0) {
    return extractOrderResult(data[0]);
  }
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    const id =
      typeof record.order_id === 'string' && record.order_id
        ? record.order_id
        : typeof record.id === 'string' && record.id
          ? record.id
          : null;
    if (id) {
      const orderNumber =
        typeof record.order_number === 'string' ? record.order_number : '';
      return { orderId: id, orderNumber };
    }
  }
  return null;
}

export function CheckoutForm({
  sede,
  items,
  subtotal,
  onBack,
  onOrderCreated,
}: CheckoutFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const zones = useMemo(
    () => normalizeDeliveryZones(sede.delivery_zones),
    [sede.delivery_zones]
  );

  const saved = useMemo(() => getSavedCustomerData(), []);

  const defaultNeighborhood = useMemo(() => {
    if (saved.neighborhood) {
      if (zones.length === 0 || zones.some((z) => z.name === saved.neighborhood)) {
        return saved.neighborhood;
      }
    }
    return zones[0]?.name ?? '';
  }, [saved.neighborhood, zones]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      customerName: saved.customerName,
      customerPhone: saved.customerPhone,
      deliveryType: saved.deliveryType === 'retiro' ? 'retiro' : 'domicilio',
      neighborhood: defaultNeighborhood,
      deliveryAddress: saved.deliveryAddress,
      deliveryNotes: saved.deliveryNotes,
      paymentMethod: saved.paymentMethod,
      cashChangeFor: '',
      dataConsent: saved.dataConsent,
    },
  });

  const deliveryType = watch('deliveryType');
  const selectedNeighborhood = watch('neighborhood');
  const paymentMethod = watch('paymentMethod');
  const cashChangeForRaw = watch('cashChangeFor');

  const deliveryFee = useMemo(() => {
    if (deliveryType !== 'domicilio' || !selectedNeighborhood) return 0;
    const match = zones.find((z) => z.name === selectedNeighborhood);
    return match ? match.fee : 0;
  }, [deliveryType, selectedNeighborhood, zones]);

  const grandTotal = subtotal + deliveryFee;

  const quickCashBills = useMemo(() => {
    const bills = [20000, 50000, 100000];
    return bills.filter((b) => b >= grandTotal);
  }, [grandTotal]);

  const onSubmit = async (values: CheckoutFormValues) => {
    setSubmitError(null);

    if (!sede.is_open) {
      setSubmitError('Esta sede está cerrada en este momento.');
      return;
    }

    let parsedCashChange: number | null = null;
    if (values.paymentMethod === 'efectivo' && values.cashChangeFor) {
      const digits = values.cashChangeFor.replace(/\D/g, '');
      if (digits) {
        const numeric = Number(digits);
        if (numeric < grandTotal) {
          setSubmitError(
            `El monto con el que pagas (${formatCOP(numeric)}) debe ser mayor o igual al total (${formatCOP(grandTotal)}).`
          );
          return;
        }
        parsedCashChange = numeric;
      }
    }

    saveCustomerData({
      customerName: values.customerName,
      customerPhone: values.customerPhone,
      deliveryType: values.deliveryType,
      neighborhood: values.neighborhood ?? '',
      deliveryAddress: values.deliveryAddress ?? '',
      deliveryNotes: values.deliveryNotes ?? '',
      paymentMethod: values.paymentMethod,
      dataConsent: values.dataConsent,
    });

    const payload: CreateOrderAtomicParams = {
      p_sede_id: sede.id,
      p_idempotency_key: getCheckoutIdempotencyKey(),
      p_customer_name: values.customerName,
      p_customer_phone: values.customerPhone,
      p_delivery_type: values.deliveryType,
      p_neighborhood:
        values.deliveryType === 'domicilio'
          ? values.neighborhood || null
          : null,
      p_delivery_address:
        values.deliveryType === 'domicilio'
          ? values.deliveryAddress || null
          : null,
      p_delivery_notes: values.deliveryNotes || null,
      p_payment_method: values.paymentMethod,
      p_cash_change_for: parsedCashChange,
      p_data_consent: values.dataConsent,
      p_items: items.map((item) => ({
        product_id: item.product.id,
        quantity: item.quantity,
        notes: item.notes || null,
        selected_extras: item.selected_extras.map((extra) => extra.name),
      })),
      p_session_id: getSessionId(),
    };

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('create_order_atomic', payload);

      if (error) {
        console.error(error.message, error.details);
        setSubmitError(
          error.message ||
            'No pudimos registrar tu pedido. Verifica tus datos e intenta de nuevo.'
        );
        return;
      }

      const created = extractOrderResult(data);
      if (!created) {
        setSubmitError(
          'El pedido fue procesado, pero no recibimos el identificador de seguimiento.'
        );
        return;
      }

      addActiveOrder({
        order_id: created.orderId,
        order_number: created.orderNumber,
        sede_id: sede.id,
        created_at: new Date().toISOString(),
      });

      onOrderCreated(created.orderId);
    } catch {
      setSubmitError(
        'Error de conexión al enviar tu pedido. Revisa tu internet e intenta nuevamente.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="flex h-full flex-col overflow-hidden"
      noValidate
    >
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver al carrito"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            Finalizar pedido
          </h2>
          <p className="text-xs text-slate-500">
            Completa tus datos para enviar el pedido a {sede.name}
          </p>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {submitError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{submitError}</span>
          </div>
        )}

        <div>
          <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">
            ¿Cómo quieres recibirlo?
          </span>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                setValue('deliveryType', 'domicilio', { shouldValidate: true })
              }
              className={`flex min-h-[50px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold transition-all active:scale-[0.98] ${
                deliveryType === 'domicilio'
                  ? 'border-[var(--brand-primary)] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
              style={
                deliveryType === 'domicilio'
                  ? { backgroundColor: 'var(--brand-primary)' }
                  : undefined
              }
            >
              <Bike className="h-4 w-4" />
              Domicilio
            </button>

            <button
              type="button"
              onClick={() =>
                setValue('deliveryType', 'retiro', { shouldValidate: true })
              }
              className={`flex min-h-[50px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold transition-all active:scale-[0.98] ${
                deliveryType === 'retiro'
                  ? 'border-[var(--brand-primary)] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
              style={
                deliveryType === 'retiro'
                  ? { backgroundColor: 'var(--brand-primary)' }
                  : undefined
              }
            >
              <Store className="h-4 w-4" />
              Retiro en sede
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="checkout-name"
              className="block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Nombre *
            </label>
            <input
              id="checkout-name"
              type="text"
              autoComplete="name"
              placeholder="Ej. Laura Martínez"
              {...register('customerName')}
              className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:bg-white focus:outline-none"
            />
            {errors.customerName && (
              <p className="mt-1 text-xs font-medium text-rose-600">
                {errors.customerName.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="checkout-phone"
              className="block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Celular (WhatsApp) *
            </label>
            <input
              id="checkout-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={10}
              placeholder="3001234567"
              {...register('customerPhone')}
              className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:bg-white focus:outline-none"
            />
            {errors.customerPhone && (
              <p className="mt-1 text-xs font-medium text-rose-600">
                {errors.customerPhone.message}
              </p>
            )}
          </div>
        </div>

        {deliveryType === 'domicilio' && (
          <div className="space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div>
              <label
                htmlFor="checkout-neighborhood"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Barrio / Zona *
              </label>
              {zones.length > 0 ? (
                <select
                  id="checkout-neighborhood"
                  {...register('neighborhood')}
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[var(--brand-primary)] focus:outline-none"
                >
                  <option value="">Selecciona tu barrio...</option>
                  {zones.map((zone) => (
                    <option key={zone.name} value={zone.name}>
                      {zone.name}
                      {zone.fee > 0 ? ` (+${formatCOP(zone.fee)})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="checkout-neighborhood"
                  type="text"
                  placeholder="Nombre de tu barrio"
                  {...register('neighborhood')}
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:outline-none"
                />
              )}
              {errors.neighborhood && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {errors.neighborhood.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="checkout-address"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Dirección exacta *
              </label>
              <input
                id="checkout-address"
                type="text"
                autoComplete="street-address"
                placeholder="Ej. Cra 15 # 24 - 30, Apto 201"
                {...register('deliveryAddress')}
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:outline-none"
              />
              {errors.deliveryAddress && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {errors.deliveryAddress.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="checkout-notes"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Nota para el domiciliario (opcional)
              </label>
              <input
                id="checkout-notes"
                type="text"
                placeholder="Ej. Casa esquinera, llamar al llegar"
                {...register('deliveryNotes')}
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div>
          <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">
            Método de pago
          </span>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(
              [
                { key: 'efectivo', label: 'Efectivo', icon: Banknote },
                { key: 'nequi', label: 'Nequi', icon: Smartphone },
                { key: 'daviplata', label: 'Daviplata', icon: Smartphone },
                { key: 'wompi', label: 'Wompi', icon: CreditCard },
                { key: 'mercadopago', label: 'Mercado Pago', icon: CreditCard },
              ] as const
            ).map((option) => {
              const Icon = option.icon;
              const selected = paymentMethod === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setValue('paymentMethod', option.key)}
                  className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                    selected
                      ? 'border-[var(--brand-primary)] text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: 'var(--brand-primary)' }
                      : undefined
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {paymentMethod === 'nequi' && sede.nequi_number && (
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-700">
            <p className="font-bold uppercase tracking-wide text-slate-500">
              Transferencia Nequi
            </p>
            <p className="mt-1">
              <strong className="font-bold text-slate-900">Número Nequi:</strong>{' '}
              {sede.nequi_number}
            </p>
          </div>
        )}

        {paymentMethod === 'daviplata' && sede.daviplata_number && (
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-700">
            <p className="font-bold uppercase tracking-wide text-slate-500">
              Transferencia Daviplata
            </p>
            <p className="mt-1">
              <strong className="font-bold text-slate-900">
                Número Daviplata:
              </strong>{' '}
              {sede.daviplata_number}
            </p>
          </div>
        )}

        {paymentMethod === 'efectivo' && (
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <label
              htmlFor="checkout-cash-change"
              className="block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              ¿Con cuánto pagas? (opcional, para llevar devuelta)
            </label>
            <input
              id="checkout-cash-change"
              type="text"
              inputMode="numeric"
              placeholder={`Ej. ${formatCOP(50000)}`}
              {...register('cashChangeFor')}
              className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:outline-none"
            />
            {quickCashBills.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {quickCashBills.map((bill) => {
                  const isSelected =
                    cashChangeForRaw?.replace(/\D/g, '') === String(bill);
                  return (
                    <button
                      key={bill}
                      type="button"
                      onClick={() => setValue('cashChangeFor', String(bill))}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'border-[var(--brand-primary)] bg-white text-[var(--brand-primary)]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {formatCOP(bill)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setValue('cashChangeFor', String(grandTotal))}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Pago exacto
                </button>
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              {...register('dataConsent')}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-[var(--brand-primary)]"
            />
            <span className="text-xs leading-relaxed text-slate-600">
              Autorizo el tratamiento de mis datos personales de acuerdo con la{' '}
              <strong className="font-semibold text-slate-800">
                Ley 1581 de 2012
              </strong>{' '}
              para gestionar la entrega y seguimiento de mi pedido.
            </span>
          </label>
          {errors.dataConsent && (
            <p className="mt-1.5 text-xs font-medium text-rose-600">
              {errors.dataConsent.message}
            </p>
          )}
        </div>
      </div>

      <div className="pb-safe shrink-0 border-t border-slate-100 bg-white px-5 pt-3.5">
        <div className="mb-3 space-y-1 text-sm">
          <div className="flex items-center justify-between text-slate-600">
            <span>Subtotal</span>
            <span>{formatCOP(subtotal)}</span>
          </div>
          {deliveryType === 'domicilio' && (
            <div className="flex items-center justify-between text-slate-600">
              <span>Domicilio</span>
              <span>{deliveryFee > 0 ? formatCOP(deliveryFee) : 'Por confirmar / $0'}</span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-100 pt-1.5 text-base font-extrabold text-slate-900">
            <span>Total a pagar</span>
            <span>{formatCOP(grandTotal)}</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !sede.is_open}
          className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-bold text-white shadow-md transition-all hover:brightness-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          style={{ backgroundColor: 'var(--brand-primary)' }}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Confirmando pedido...
            </>
          ) : !sede.is_open ? (
            'Sede cerrada en este momento'
          ) : (
            `Confirmar Pedido · ${formatCOP(grandTotal)}`
          )}
        </button>
      </div>
    </form>
  );
}
