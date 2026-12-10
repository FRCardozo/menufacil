import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Product, ProductExtra } from '../types/database';
import { rotateCheckoutIdempotencyKey } from '../lib/session';

export interface CartItem {
  cartItemId: string;
  sedeId: string;
  product: Product;
  quantity: number;
  selected_extras: ProductExtra[];
  notes: string;
  unitTotal: number;
  lineTotal: number;
}

interface CartState {
  sedeId: string | null;
  sedeSlug: string | null;
  items: CartItem[];
  addItem: (params: {
    sedeId: string;
    sedeSlug: string;
    product: Product;
    quantity: number;
    selectedExtras: ProductExtra[];
    notes?: string;
  }) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
  setSedeContext: (sedeId: string, sedeSlug: string) => void;
}

function buildCartItemKey(
  productId: string,
  extras: ProductExtra[],
  notes: string
): string {
  const sortedExtras = [...extras]
    .map((e) => `${e.name}:${e.price}`)
    .sort()
    .join('|');
  const cleanNotes = notes.trim().toLowerCase();
  return `${productId}__${sortedExtras}__${cleanNotes}`;
}

function computeUnitTotal(price: number, extras: ProductExtra[]): number {
  const extrasSum = extras.reduce((acc, extra) => acc + (Number(extra.price) || 0), 0);
  return (Number(price) || 0) + extrasSum;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      sedeId: null,
      sedeSlug: null,
      items: [],

      setSedeContext: (sedeId, sedeSlug) => {
        const currentSedeId = get().sedeId;
        if (currentSedeId && currentSedeId !== sedeId && get().items.length > 0) {
          set({ sedeId, sedeSlug, items: [] });
          rotateCheckoutIdempotencyKey();
          return;
        }
        if (currentSedeId !== sedeId || get().sedeSlug !== sedeSlug) {
          set({ sedeId, sedeSlug });
        }
      },

      addItem: ({ sedeId, sedeSlug, product, quantity, selectedExtras, notes = '' }) => {
        const cleanNotes = notes.trim();
        const safeQty = Math.max(1, Math.floor(quantity));
        const normalizedExtras = selectedExtras.map((e) => ({
          name: e.name,
          price: Number(e.price) || 0,
        }));
        const cartItemId = buildCartItemKey(product.id, normalizedExtras, cleanNotes);
        const unitTotal = computeUnitTotal(product.price, normalizedExtras);

        const state = get();
        const baseItems =
          state.sedeId && state.sedeId !== sedeId ? [] : [...state.items];

        const existingIndex = baseItems.findIndex((i) => i.cartItemId === cartItemId);
        if (existingIndex >= 0) {
          const existing = baseItems[existingIndex];
          const nextQty = existing.quantity + safeQty;
          baseItems[existingIndex] = {
            ...existing,
            product,
            quantity: nextQty,
            unitTotal,
            lineTotal: unitTotal * nextQty,
          };
        } else {
          baseItems.push({
            cartItemId,
            sedeId,
            product,
            quantity: safeQty,
            selected_extras: normalizedExtras,
            notes: cleanNotes,
            unitTotal,
            lineTotal: unitTotal * safeQty,
          });
        }

        set({
          sedeId,
          sedeSlug,
          items: baseItems,
        });
        rotateCheckoutIdempotencyKey();
      },

      updateQuantity: (cartItemId, quantity) => {
        const safeQty = Math.floor(quantity);
        if (safeQty <= 0) {
          get().removeItem(cartItemId);
          return;
        }

        const nextItems = get().items.map((item) => {
          if (item.cartItemId !== cartItemId) return item;
          const unitTotal = computeUnitTotal(item.product.price, item.selected_extras);
          return {
            ...item,
            quantity: safeQty,
            unitTotal,
            lineTotal: unitTotal * safeQty,
          };
        });

        set({ items: nextItems });
        rotateCheckoutIdempotencyKey();
      },

      removeItem: (cartItemId) => {
        const nextItems = get().items.filter((i) => i.cartItemId !== cartItemId);
        set({ items: nextItems });
        rotateCheckoutIdempotencyKey();
      },

      clearCart: () => {
        set({ items: [] });
        rotateCheckoutIdempotencyKey();
      },
    }),
    {
      name: 'menufacil-cart-storage',
      partialize: (state) => ({
        sedeId: state.sedeId,
        sedeSlug: state.sedeSlug,
        items: state.items,
      }),
    }
  )
);

export function selectCartCount(state: CartState): number {
  return state.items.reduce((acc, item) => acc + item.quantity, 0);
}

export function selectCartSubtotal(state: CartState): number {
  return state.items.reduce((acc, item) => acc + item.lineTotal, 0);
}
