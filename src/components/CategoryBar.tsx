import type { Category } from '../types/database';

interface CategoryBarProps {
  categories: Category[];
  activeCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
}

export function CategoryBar({
  categories,
  activeCategoryId,
  onSelectCategory,
}: CategoryBarProps) {
  if (categories.length === 0) return null;

  return (
    <nav
      aria-label="Categorías del menú"
      className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md"
    >
      <div className="mx-auto max-w-2xl px-4 py-2.5">
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => onSelectCategory(null)}
            className={`min-h-[40px] shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all active:scale-95 ${
              activeCategoryId === null
                ? 'text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            style={
              activeCategoryId === null
                ? { backgroundColor: 'var(--brand-primary)' }
                : undefined
            }
          >
            Todo el menú
          </button>

          {categories.map((category) => {
            const isActive = activeCategoryId === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => onSelectCategory(category.id)}
                className={`min-h-[40px] shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all active:scale-95 ${
                  isActive
                    ? 'text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
                style={
                  isActive
                    ? { backgroundColor: 'var(--brand-primary)' }
                    : undefined
                }
              >
                {category.name}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
