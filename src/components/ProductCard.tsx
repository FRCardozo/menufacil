import { Flame, Image as ImageIcon, Plus } from 'lucide-react';
import type { Product } from '../types/database';
import { formatCOP } from '../lib/format';

interface ProductCardProps {
  product: Product;
  quantityInCart: number;
  onSelect: (product: Product) => void;
}

export function ProductCard({
  product,
  quantityInCart,
  onSelect,
}: ProductCardProps) {
  const isOutOfStock =
    product.track_inventory &&
    product.stock_quantity !== null &&
    product.stock_quantity <= 0;

  const isLowStock =
    product.track_inventory &&
    !isOutOfStock &&
    product.stock_quantity !== null &&
    product.low_stock_threshold !== null &&
    product.stock_quantity <= product.low_stock_threshold;

  return (
    <button
      type="button"
      onClick={() => onSelect(product)}
      disabled={isOutOfStock}
      className={`group flex w-full items-stretch gap-3.5 rounded-2xl border bg-white p-3 text-left transition-all duration-200 ${isOutOfStock
          ? 'cursor-not-allowed border-slate-200 opacity-60'
          : 'border-slate-200/80 shadow-sm shadow-slate-900/5 hover:border-slate-300 hover:shadow-md active:scale-[0.97]'
        }`}
    >
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-28 sm:w-28">
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 group-active:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-300">
            <ImageIcon className="h-8 w-8" />
          </div>
        )}

        {quantityInCart > 0 && (
          <span
            className="absolute top-1.5 left-1.5 inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-xs font-extrabold text-white shadow-md"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            {quantityInCart}
          </span>
        )}

        {isLowStock ? (
          <span className="absolute right-1.5 bottom-1.5 rounded-full bg-amber-500/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
            Últimas
          </span>
        ) : (
          product.is_featured &&
          !isOutOfStock && (
            <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
              <Flame className="h-2.5 w-2.5 text-amber-400" />
              Top
            </span>
          )
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div>
          <h3 className="text-base font-bold leading-snug text-slate-900">
            {product.name}
          </h3>

          {product.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 sm:text-sm">
              {product.description}
            </p>
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-base font-extrabold text-slate-900">
              {formatCOP(product.price)}
            </span>

            {isLowStock && (
              <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200">
                Últimas unidades
              </span>
            )}

            {isOutOfStock && (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                Agotado
              </span>
            )}
          </div>

          {!isOutOfStock && (
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-transform duration-150 group-hover:scale-105 group-active:scale-90"
              style={{ backgroundColor: 'var(--brand-primary)' }}
              aria-hidden="true"
            >
              <Plus className="h-5 w-5 stroke-[2.5]" />
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
