import { useEffect, useMemo, useState } from 'react';
import { Check, Image as ImageIcon, Minus, Plus, X } from 'lucide-react';
import type { Category, Product, ProductExtra } from '../types/database';
import { formatCOP } from '../lib/format';

interface ProductSheetProps {
  product: Product | null;
  category: Category | undefined;
  onClose: () => void;
  onAddToCart: (params: {
    product: Product;
    quantity: number;
    selectedExtras: ProductExtra[];
    notes: string;
  }) => void;
}

export function ProductSheet({
  product,
  category,
  onClose,
  onAddToCart,
}: ProductSheetProps) {
  const [selectedExtraNames, setSelectedExtraNames] = useState<string[]>([]);
  const [selectedQuickNotes, setSelectedQuickNotes] = useState<string[]>([]);
  const [freeNote, setFreeNote] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (!product) return;
    setSelectedExtraNames([]);
    setSelectedQuickNotes([]);
    setFreeNote('');
    setQuantity(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [product, onClose]);

  const extrasList = useMemo<ProductExtra[]>(() => {
    if (!product || !Array.isArray(product.extras)) return [];
    return product.extras.filter(
      (e): e is ProductExtra =>
        Boolean(e) && typeof e.name === 'string' && e.name.trim().length > 0
    );
  }, [product]);

  const quickNotesList = useMemo<string[]>(() => {
    if (!product) return [];
    const productNotes = Array.isArray(product.quick_notes)
      ? product.quick_notes
      : [];
    const categoryNotes = Array.isArray(category?.default_quick_notes)
      ? category.default_quick_notes
      : [];
    const merged = [...productNotes, ...categoryNotes]
      .map((n) => (typeof n === 'string' ? n.trim() : ''))
      .filter(Boolean);
    return Array.from(new Set(merged));
  }, [product, category]);

  if (!product) return null;

  const selectedExtras = extrasList.filter((e) =>
    selectedExtraNames.includes(e.name)
  );
  const extrasTotal = selectedExtras.reduce(
    (sum, extra) => sum + (Number(extra.price) || 0),
    0
  );
  const unitPrice = (Number(product.price) || 0) + extrasTotal;
  const totalPrice = unitPrice * quantity;

  const maxStock =
    product.track_inventory &&
    product.stock_quantity !== null &&
    product.stock_quantity > 0
      ? product.stock_quantity
      : null;

  const toggleExtra = (extraName: string) => {
    setSelectedExtraNames((prev) =>
      prev.includes(extraName)
        ? prev.filter((name) => name !== extraName)
        : [...prev, extraName]
    );
  };

  const toggleQuickNote = (note: string) => {
    setSelectedQuickNotes((prev) =>
      prev.includes(note) ? prev.filter((n) => n !== note) : [...prev, note]
    );
  };

  const handleConfirm = () => {
    const combinedNotes = [...selectedQuickNotes, freeNote.trim()]
      .filter(Boolean)
      .join(', ');

    onAddToCart({
      product,
      quantity,
      selectedExtras,
      notes: combinedNotes,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm animate-fade-in sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-sheet-title"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-sheet-up sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute top-2.5 left-1/2 z-20 h-1.5 w-11 -translate-x-1/2 rounded-full bg-white/80 shadow-xs sm:hidden" />
        <div className="relative shrink-0">
          {product.image_url ? (
            <div className="h-52 w-full bg-slate-100 sm:h-60">
              <img
                src={product.image_url}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="flex h-36 w-full items-center justify-center bg-slate-100 text-slate-300">
              <ImageIcon className="h-12 w-12" />
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del producto"
            className="absolute top-3.5 right-3.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md backdrop-blur-sm transition-transform active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h2
                id="product-sheet-title"
                className="text-xl font-extrabold text-slate-900"
              >
                {product.name}
              </h2>
              <span className="shrink-0 text-lg font-extrabold text-slate-900">
                {formatCOP(product.price)}
              </span>
            </div>

            {product.description && (
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {product.description}
              </p>
            )}

            {product.track_inventory &&
              product.stock_quantity !== null &&
              product.low_stock_threshold !== null &&
              product.stock_quantity > 0 &&
              product.stock_quantity <= product.low_stock_threshold && (
                <p className="mt-2 inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                  Últimas {product.stock_quantity} unidades disponibles
                </p>
              )}
          </div>

          {extrasList.length > 0 && (
            <section>
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Adicionales
              </h3>
              <div className="mt-2.5 space-y-2">
                {extrasList.map((extra) => {
                  const checked = selectedExtraNames.includes(extra.name);
                  return (
                    <button
                      key={extra.name}
                      type="button"
                      onClick={() => toggleExtra(extra.name)}
                      className={`flex min-h-[50px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all active:scale-[0.99] ${
                        checked
                          ? 'border-[var(--brand-primary)] bg-slate-50 ring-1 ring-[var(--brand-primary)]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            checked
                              ? 'border-[var(--brand-primary)] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                          style={
                            checked
                              ? { backgroundColor: 'var(--brand-primary)' }
                              : undefined
                          }
                        >
                          {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </span>
                        <span className="text-sm font-semibold text-slate-800">
                          {extra.name}
                        </span>
                      </div>

                      <span className="text-sm font-bold text-slate-700">
                        {extra.price > 0 ? `+${formatCOP(extra.price)}` : 'Gratis'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {quickNotesList.length > 0 && (
            <section>
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Notas rápidas
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {quickNotesList.map((note) => {
                  const active = selectedQuickNotes.includes(note);
                  return (
                    <button
                      key={note}
                      type="button"
                      onClick={() => toggleQuickNote(note)}
                      className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all active:scale-95 ${
                        active
                          ? 'border-transparent text-white shadow-xs'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                      style={
                        active
                          ? { backgroundColor: 'var(--brand-primary)' }
                          : undefined
                      }
                    >
                      {note}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <label
              htmlFor="product-free-note"
              className="block text-sm font-bold uppercase tracking-wide text-slate-500"
            >
              Nota especial (opcional)
            </label>
            <textarea
              id="product-free-note"
              rows={2}
              value={freeNote}
              onChange={(e) => setFreeNote(e.target.value)}
              maxLength={240}
              placeholder="Ej. Escribir alguna indicación o preferencia..."
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-primary)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
            />
          </section>
        </div>

        <div className="pb-safe shrink-0 border-t border-slate-100 bg-white px-5 pt-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-13 items-center rounded-2xl border border-slate-200 bg-slate-50 px-1.5">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                aria-label="Disminuir cantidad"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-white disabled:opacity-40 active:scale-90"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center text-base font-extrabold text-slate-900">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() =>
                  setQuantity((q) =>
                    maxStock !== null ? Math.min(maxStock, q + 1) : q + 1
                  )
                }
                disabled={maxStock !== null && quantity >= maxStock}
                aria-label="Aumentar cantidad"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-white disabled:opacity-40 active:scale-90"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              className="flex h-13 flex-1 items-center justify-center rounded-2xl px-4 text-base font-bold text-white shadow-md transition-all hover:brightness-95 active:scale-[0.98]"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              Agregar · {formatCOP(totalPrice)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
