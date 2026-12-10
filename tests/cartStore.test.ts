import { beforeEach, describe, expect, it } from 'vitest';
import {
  selectCartCount,
  selectCartSubtotal,
  useCartStore,
} from '../src/store/cartStore';
import { getCheckoutIdempotencyKey } from '../src/lib/session';
import type { Product } from '../src/types/database';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    sede_id: 'sede-since',
    category_id: 'cat-1',
    name: 'Michelada Clásica',
    description: 'Bien fría',
    price: 13000,
    cost_estimated: 6000,
    image_url: null,
    quick_notes: ['Con sal'],
    extras: [
      { name: 'Borde de chamoy', price: 2000 },
      { name: 'Mango biche extra', price: 3000 },
    ],
    stock_quantity: 10,
    low_stock_threshold: 3,
    track_inventory: false,
    is_active: true,
    is_featured: true,
    sort_order: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('cartStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.setState({ sedeId: null, sedeSlug: null, items: [] });
  });

  it('agrega ítems con adicionales y calcula subtotales correctamente', () => {
    const prod = makeProduct();
    useCartStore.getState().addItem({
      sedeId: 'sede-since',
      sedeSlug: 'since',
      product: prod,
      quantity: 2,
      selectedExtras: [{ name: 'Borde de chamoy', price: 2000 }],
      notes: 'Poco hielo',
    });

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].unitTotal).toBe(15000);
    expect(state.items[0].lineTotal).toBe(30000);
    expect(selectCartCount(state)).toBe(2);
    expect(selectCartSubtotal(state)).toBe(30000);
  });

  it('fusiona ítems idénticos y separa ítems con diferentes extras o notas', () => {
    const prod = makeProduct();
    const store = useCartStore.getState();

    store.addItem({
      sedeId: 'sede-since',
      sedeSlug: 'since',
      product: prod,
      quantity: 1,
      selectedExtras: [{ name: 'Borde de chamoy', price: 2000 }],
      notes: 'Sin hielo',
    });

    store.addItem({
      sedeId: 'sede-since',
      sedeSlug: 'since',
      product: prod,
      quantity: 2,
      selectedExtras: [{ name: 'Borde de chamoy', price: 2000 }],
      notes: 'sin hielo',
    });

    store.addItem({
      sedeId: 'sede-since',
      sedeSlug: 'since',
      product: prod,
      quantity: 1,
      selectedExtras: [],
      notes: '',
    });

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(2);
    expect(selectCartCount(state)).toBe(4);
    expect(selectCartSubtotal(state)).toBe(3 * 15000 + 13000);
  });

  it('actualiza cantidades, elimina con 0 y rota idempotency_key al limpiar', () => {
    const prod = makeProduct({ price: 10000 });
    useCartStore.getState().addItem({
      sedeId: 'sede-since',
      sedeSlug: 'since',
      product: prod,
      quantity: 1,
      selectedExtras: [],
    });

    const keyBeforeUpdate = getCheckoutIdempotencyKey();
    const itemId = useCartStore.getState().items[0].cartItemId;

    useCartStore.getState().updateQuantity(itemId, 3);
    expect(selectCartSubtotal(useCartStore.getState())).toBe(30000);
    expect(getCheckoutIdempotencyKey()).not.toBe(keyBeforeUpdate);

    const keyBeforeClear = getCheckoutIdempotencyKey();
    useCartStore.getState().clearCart();
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(getCheckoutIdempotencyKey()).not.toBe(keyBeforeClear);
  });

  it('reinicia carrito al cambiar de sede', () => {
    const prodA = makeProduct({ id: 'a', sede_id: 'sede-1', price: 12000 });
    const prodB = makeProduct({ id: 'b', sede_id: 'sede-2', price: 15000 });

    useCartStore.getState().addItem({
      sedeId: 'sede-1',
      sedeSlug: 'since',
      product: prodA,
      quantity: 2,
      selectedExtras: [],
    });

    useCartStore.getState().addItem({
      sedeId: 'sede-2',
      sedeSlug: 'galeras',
      product: prodB,
      quantity: 1,
      selectedExtras: [],
    });

    const state = useCartStore.getState();
    expect(state.sedeId).toBe('sede-2');
    expect(state.items).toHaveLength(1);
    expect(selectCartSubtotal(state)).toBe(15000);
  });
});
