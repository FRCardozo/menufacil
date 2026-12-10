import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Edit3,
  Flame,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCOP } from '../../lib/format';
import { uploadMenuAsset } from '../../lib/imageUpload';
import type { Category, Product, ProductExtra } from '../../types/database';
import { useAdminContext } from './AdminLayout';

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface ProductFormState {
  id: string | null;
  name: string;
  description: string;
  category_id: string;
  price: string;
  cost_estimated: string;
  image_url: string;
  stock_quantity: string;
  low_stock_threshold: string;
  track_inventory: boolean;
  is_featured: boolean;
  is_active: boolean;
  quick_notes: string[];
  extras: ProductExtra[];
}

function createEmptyProductForm(defaultCategoryId: string): ProductFormState {
  return {
    id: null,
    name: '',
    description: '',
    category_id: defaultCategoryId,
    price: '',
    cost_estimated: '',
    image_url: '',
    stock_quantity: '0',
    low_stock_threshold: '5',
    track_inventory: false,
    is_featured: false,
    is_active: true,
    quick_notes: [],
    extras: [],
  };
}

export function AdminMenuPage() {
  const { sede, setSede } = useAdminContext();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [togglingOpen, setTogglingOpen] = useState(false);

  const [selectedCatFilter, setSelectedCatFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal Nueva Categoría
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catSlugManual, setCatSlugManual] = useState(false);
  const [catNotesText, setCatNotesText] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  // Modal Producto
  const [productForm, setProductForm] = useState<ProductFormState | null>(null);
  const [newQuickNote, setNewQuickNote] = useState('');
  const [newExtraName, setNewExtraName] = useState('');
  const [newExtraPrice, setNewExtraPrice] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const fetchMenuData = useCallback(async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const [catRes, prodRes] = await Promise.all([
        supabase
          .from('categories')
          .select(
            'id, sede_id, name, slug, default_quick_notes, sort_order, is_active, created_at'
          )
          .eq('sede_id', sede.id)
          .order('sort_order', { ascending: true }),
        supabase
          .from('products')
          .select(
            'id, sede_id, category_id, name, description, price, cost_estimated, image_url, quick_notes, extras, stock_quantity, low_stock_threshold, track_inventory, is_active, is_featured, sort_order, created_at, updated_at'
          )
          .eq('sede_id', sede.id)
          .order('sort_order', { ascending: true }),
      ]);

      if (catRes.error) {
        console.error(catRes.error.message, catRes.error.details);
        throw catRes.error;
      }
      if (prodRes.error) {
        console.error(prodRes.error.message, prodRes.error.details);
        throw prodRes.error;
      }

      setCategories((catRes.data ?? []) as Category[]);
      setProducts((prodRes.data ?? []) as Product[]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No pudimos cargar el menú.'
      );
    } finally {
      setLoading(false);
    }
  }, [sede.id]);

  useEffect(() => {
    void fetchMenuData();
  }, [fetchMenuData]);

  const handleToggleStoreOpen = async () => {
    const nextOpen = !sede.is_open;
    setTogglingOpen(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('sedes')
        .update({ is_open: nextOpen })
        .eq('id', sede.id)
        .select(
          'id, slug, name, tagline, municipality, whatsapp_phone, order_prefix, logo_url, banner_url, primary_color, is_open, opening_hours_text, google_maps_review_url, delivery_zones, nequi_number, daviplata_number, created_at'
        )
        .single();

      if (error) {
        console.error(error.message, error.details);
        setErrorMsg(error.message);
        return;
      }

      setSede(data as typeof sede);
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleToggleCategoryActive = async (category: Category) => {
    const nextActive = !category.is_active;
    setCategories((prev) =>
      prev.map((c) =>
        c.id === category.id ? { ...c, is_active: nextActive } : c
      )
    );

    const { error } = await supabase
      .from('categories')
      .update({ is_active: nextActive })
      .eq('id', category.id);

    if (error) {
      console.error(error.message, error.details);
      setCategories((prev) =>
        prev.map((c) =>
          c.id === category.id ? { ...c, is_active: category.is_active } : c
        )
      );
      setErrorMsg(error.message);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = catName.trim();
    const cleanSlug = slugify(catSlug || cleanName);
    if (!cleanName || !cleanSlug) {
      setErrorMsg('Ingresa un nombre válido para la categoría.');
      return;
    }

    const parsedNotes = catNotesText
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);

    const maxSort = categories.reduce(
      (max, c) => Math.max(max, c.sort_order),
      0
    );

    setSavingCategory(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('categories')
        .insert({
          sede_id: sede.id,
          name: cleanName,
          slug: cleanSlug,
          default_quick_notes: parsedNotes.length > 0 ? parsedNotes : null,
          sort_order: maxSort + 10,
          is_active: true,
        })
        .select(
          'id, sede_id, name, slug, default_quick_notes, sort_order, is_active, created_at'
        )
        .single();

      if (error) {
        console.error(error.message, error.details);
        setErrorMsg(error.message);
        return;
      }

      setCategories((prev) => [...prev, data as Category]);
      setIsCategoryModalOpen(false);
      setCatName('');
      setCatSlug('');
      setCatSlugManual(false);
      setCatNotesText('');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleToggleProductActive = async (product: Product) => {
    const nextActive = !product.is_active;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === product.id ? { ...p, is_active: nextActive } : p
      )
    );

    const { error } = await supabase
      .from('products')
      .update({ is_active: nextActive })
      .eq('id', product.id);

    if (error) {
      console.error(error.message, error.details);
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, is_active: product.is_active } : p
        )
      );
      setErrorMsg(error.message);
    }
  };

  const handleQuickAdjustStock = async (product: Product, delta: number) => {
    const current = product.stock_quantity ?? 0;
    const nextStock = Math.max(0, current + delta);
    setProducts((prev) =>
      prev.map((p) =>
        p.id === product.id ? { ...p, stock_quantity: nextStock } : p
      )
    );

    const { error } = await supabase
      .from('products')
      .update({ stock_quantity: nextStock })
      .eq('id', product.id);

    if (error) {
      console.error(error.message, error.details);
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, stock_quantity: current } : p
        )
      );
      setErrorMsg(error.message);
    }
  };

  const openEditProduct = (product: Product) => {
    setProductForm({
      id: product.id,
      name: product.name,
      description: product.description ?? '',
      category_id: product.category_id,
      price: String(product.price),
      cost_estimated:
        product.cost_estimated !== null ? String(product.cost_estimated) : '',
      image_url: product.image_url ?? '',
      stock_quantity:
        product.stock_quantity !== null ? String(product.stock_quantity) : '0',
      low_stock_threshold:
        product.low_stock_threshold !== null
          ? String(product.low_stock_threshold)
          : '5',
      track_inventory: Boolean(product.track_inventory),
      is_featured: Boolean(product.is_featured),
      is_active: Boolean(product.is_active),
      quick_notes: Array.isArray(product.quick_notes)
        ? product.quick_notes
        : [],
      extras: Array.isArray(product.extras) ? product.extras : [],
    });
    setNewQuickNote('');
    setNewExtraName('');
    setNewExtraPrice('');
  };

  const handleProductPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !productForm) return;

    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const publicUrl = await uploadMenuAsset({
        file,
        sedeId: sede.id,
        folder: 'products',
      });
      setProductForm((prev) =>
        prev ? { ...prev, image_url: publicUrl } : null
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error subiendo la foto.'
      );
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm) return;

    const cleanName = productForm.name.trim();
    const numericPrice = Number(productForm.price);
    if (!cleanName || !productForm.category_id || !Number.isFinite(numericPrice)) {
      setErrorMsg('Completa nombre, categoría y precio válido.');
      return;
    }

    const numericCost = productForm.cost_estimated.trim()
      ? Number(productForm.cost_estimated)
      : null;
    const numericStock = productForm.stock_quantity.trim()
      ? Math.max(0, Math.floor(Number(productForm.stock_quantity)))
      : 0;
    const numericThreshold = productForm.low_stock_threshold.trim()
      ? Math.max(0, Math.floor(Number(productForm.low_stock_threshold)))
      : 5;

    const payload = {
      sede_id: sede.id,
      category_id: productForm.category_id,
      name: cleanName,
      description: productForm.description.trim() || null,
      price: Math.max(0, Math.round(numericPrice)),
      cost_estimated:
        numericCost !== null && Number.isFinite(numericCost)
          ? Math.max(0, Math.round(numericCost))
          : null,
      image_url: productForm.image_url.trim() || null,
      quick_notes:
        productForm.quick_notes.length > 0 ? productForm.quick_notes : null,
      extras: productForm.extras.length > 0 ? productForm.extras : null,
      stock_quantity: numericStock,
      low_stock_threshold: numericThreshold,
      track_inventory: productForm.track_inventory,
      is_featured: productForm.is_featured,
      is_active: productForm.is_active,
    };

    setSavingProduct(true);
    setErrorMsg(null);
    try {
      if (productForm.id) {
        const { data, error } = await supabase
          .from('products')
          .update(payload)
          .eq('id', productForm.id)
          .select(
            'id, sede_id, category_id, name, description, price, cost_estimated, image_url, quick_notes, extras, stock_quantity, low_stock_threshold, track_inventory, is_active, is_featured, sort_order, created_at, updated_at'
          )
          .single();

        if (error) {
          console.error(error.message, error.details);
          setErrorMsg(error.message);
          return;
        }

        setProducts((prev) =>
          prev.map((p) => (p.id === productForm.id ? (data as Product) : p))
        );
      } else {
        const maxSort = products.reduce(
          (max, p) => Math.max(max, p.sort_order),
          0
        );
        const { data, error } = await supabase
          .from('products')
          .insert({ ...payload, sort_order: maxSort + 10 })
          .select(
            'id, sede_id, category_id, name, description, price, cost_estimated, image_url, quick_notes, extras, stock_quantity, low_stock_threshold, track_inventory, is_active, is_featured, sort_order, created_at, updated_at'
          )
          .single();

        if (error) {
          console.error(error.message, error.details);
          setErrorMsg(error.message);
          return;
        }

        setProducts((prev) => [...prev, data as Product]);
      }

      setProductForm(null);
    } finally {
      setSavingProduct(false);
    }
  };

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCatFilter !== 'all' && p.category_id !== selectedCatFilter) {
        return false;
      }
      if (term && !p.name.toLowerCase().includes(term)) {
        return false;
      }
      return true;
    });
  }, [products, selectedCatFilter, searchTerm]);

  return (
    <div className="space-y-5">
      {/* Switch Maestro Tienda Abierta / Cerrada */}
      <section className="flex items-center justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Estado de la tienda
          </p>
          <p className="mt-0.5 text-base font-black text-slate-900">
            {sede.is_open ? 'Abierta recibiendo pedidos' : 'Cerrada temporalmente'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={sede.is_open}
          disabled={togglingOpen}
          onClick={() => void handleToggleStoreOpen()}
          className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full p-1 transition-colors active:scale-95 ${
            sede.is_open ? 'bg-emerald-500' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-7 w-7 rounded-full bg-white shadow-md transition-transform ${
              sede.is_open ? 'translate-x-7' : 'translate-x-0'
            }`}
          />
        </button>
      </section>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Categorías */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-slate-900">Categorías</h2>
            <p className="text-xs text-slate-500">
              Activa o pausa categorías completas al instante
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsCategoryModalOpen(true)}
            className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold text-white shadow-xs active:scale-95"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <Plus className="h-4 w-4" />
            Nueva Categoría
          </button>
        </div>

        {loading ? (
          <div className="mt-3 space-y-2">
            <div className="h-12 rounded-2xl animate-shimmer" />
            <div className="h-12 rounded-2xl animate-shimmer" />
          </div>
        ) : categories.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No hay categorías creadas aún.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p
                    className={`truncate text-sm font-bold ${
                      cat.is_active ? 'text-slate-900' : 'text-slate-400 line-through'
                    }`}
                  >
                    {cat.name}
                  </p>
                  {cat.default_quick_notes && cat.default_quick_notes.length > 0 && (
                    <p className="truncate text-[11px] text-slate-500">
                      Notas: {cat.default_quick_notes.join(', ')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={cat.is_active}
                  aria-label={`Activar o pausar ${cat.name}`}
                  onClick={() => void handleToggleCategoryActive(cat)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                    cat.is_active ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
                      cat.is_active ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Productos */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-slate-900">
              Productos ({filteredProducts.length})
            </h2>
          </div>
          <button
            type="button"
            disabled={categories.length === 0}
            onClick={() =>
              setProductForm(createEmptyProductForm(categories[0]?.id ?? ''))
            }
            className="inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-white shadow-sm active:scale-95 disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <Plus className="h-4 w-4" />
            Nuevo Producto
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar producto..."
              className="h-11 w-full rounded-2xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por categoría"
            value={selectedCatFilter}
            onChange={(e) => setSelectedCatFilter(e.target.value)}
            className="h-11 rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-2xl border border-slate-200 bg-white p-3 animate-shimmer"
              />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No hay productos que coincidan con el filtro.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredProducts.map((product) => (
              <div
                key={product.id}
                className={`rounded-2xl border bg-white p-3 shadow-2xs transition-opacity ${
                  product.is_active
                    ? 'border-slate-200/90'
                    : 'border-slate-200 opacity-70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-300">
                        <ImageIcon className="h-6 w-6" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate text-sm font-extrabold text-slate-900">
                            {product.name}
                          </h3>
                          {product.is_featured && (
                            <Flame className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {categoryNameMap.get(product.category_id) ?? 'Sin categoría'}{' '}
                          · {formatCOP(product.price)}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={product.is_active}
                        aria-label={`Disponibilidad de ${product.name}`}
                        onClick={() => void handleToggleProductActive(product)}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          product.is_active ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
                            product.is_active ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500">
                          Stock:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleQuickAdjustStock(product, -1)
                          }
                          className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-700 active:scale-90"
                        >
                          -1
                        </button>
                        <span className="min-w-[26px] text-center text-xs font-extrabold text-slate-900">
                          {product.track_inventory
                            ? product.stock_quantity ?? 0
                            : '∞'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleQuickAdjustStock(product, 5)
                          }
                          className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-700 active:scale-90"
                        >
                          +5
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditProduct(product)}
                        className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 active:scale-95"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal Nueva Categoría */}
      {isCategoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm animate-fade-in sm:items-center"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsCategoryModalOpen(false)}
        >
          <form
            onSubmit={handleCreateCategory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl animate-sheet-up sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">
                Nueva Categoría
              </h3>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Nombre *
                </label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCatName(val);
                    if (!catSlugManual) setCatSlug(slugify(val));
                  }}
                  placeholder="Ej. Bebidas especiales"
                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Slug automático
                </label>
                <input
                  type="text"
                  required
                  value={catSlug}
                  onChange={(e) => {
                    setCatSlugManual(true);
                    setCatSlug(slugify(e.target.value));
                  }}
                  placeholder="bebidas-especiales"
                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-mono text-slate-700 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Notas rápidas por defecto (separadas por coma)
                </label>
                <input
                  type="text"
                  value={catNotesText}
                  onChange={(e) => setCatNotesText(e.target.value)}
                  placeholder="Ej. Sin hielo, Poco picante, Con pitillo"
                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="pb-safe mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="h-12 flex-1 rounded-2xl border border-slate-200 text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingCategory}
                className="flex h-12 flex-1 items-center justify-center rounded-2xl text-sm font-bold text-white active:scale-[0.97] disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                {savingCategory ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Crear categoría'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sheet Crear / Editar Producto */}
      {productForm && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm animate-fade-in sm:items-center"
          role="dialog"
          aria-modal="true"
          onClick={() => setProductForm(null)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-sheet-up sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-lg font-black text-slate-900">
                {productForm.id ? 'Editar Producto' : 'Nuevo Producto'}
              </h3>
              <button
                type="button"
                onClick={() => setProductForm(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Subida foto WebP */}
              <div className="flex items-center gap-3.5">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
                  {productForm.image_url ? (
                    <img
                      src={productForm.image_url}
                      alt="Vista previa"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <ImageIcon className="h-7 w-7" />
                    </div>
                  )}
                  {uploadingPhoto && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 active:scale-95">
                    <Camera className="h-4 w-4" />
                    {uploadingPhoto ? 'Comprimiendo WebP...' : 'Subir foto'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleProductPhotoChange}
                      className="hidden"
                    />
                  </label>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Se optimiza automáticamente a WebP (máx. 800px) para 4G.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Nombre *
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) =>
                      setProductForm({ ...productForm, name: e.target.value })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Descripción corta
                  </label>
                  <textarea
                    rows={2}
                    value={productForm.description}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        description: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Categoría *
                  </label>
                  <select
                    required
                    value={productForm.category_id}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        category_id: e.target.value,
                      })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Precio COP *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    required
                    value={productForm.price}
                    onChange={(e) =>
                      setProductForm({ ...productForm, price: e.target.value })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Costo estimado COP
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={productForm.cost_estimated}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        cost_estimated: e.target.value,
                      })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Stock disponible
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.stock_quantity}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        stock_quantity: e.target.value,
                      })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Alerta stock bajo
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.low_stock_threshold}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        low_stock_threshold: e.target.value,
                      })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Switches */}
              <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 p-3">
                <label className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>Controlar inventario (track_inventory)</span>
                  <input
                    type="checkbox"
                    checked={productForm.track_inventory}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        track_inventory: e.target.checked,
                      })
                    }
                    className="h-5 w-5 accent-[var(--brand-primary)]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>Destacado ("Los más pedidos 🔥")</span>
                  <input
                    type="checkbox"
                    checked={productForm.is_featured}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        is_featured: e.target.checked,
                      })
                    }
                    className="h-5 w-5 accent-[var(--brand-primary)]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>Activo en el catálogo</span>
                  <input
                    type="checkbox"
                    checked={productForm.is_active}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        is_active: e.target.checked,
                      })
                    }
                    className="h-5 w-5 accent-[var(--brand-primary)]"
                  />
                </label>
              </div>

              {/* Editor de quick_notes (chips) */}
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Notas rápidas (chips)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={newQuickNote}
                    onChange={(e) => setNewQuickNote(e.target.value)}
                    placeholder="Ej. Sin sal, Bien fría..."
                    className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newQuickNote.trim();
                      if (!clean) return;
                      if (!productForm.quick_notes.includes(clean)) {
                        setProductForm({
                          ...productForm,
                          quick_notes: [...productForm.quick_notes, clean],
                        });
                      }
                      setNewQuickNote('');
                    }}
                    className="h-10 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white"
                  >
                    Agregar
                  </button>
                </div>

                {productForm.quick_notes.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {productForm.quick_notes.map((note) => (
                      <span
                        key={note}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
                      >
                        {note}
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm({
                              ...productForm,
                              quick_notes: productForm.quick_notes.filter(
                                (n) => n !== note
                              ),
                            })
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Editor de extras */}
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Adicionales / Extras
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={newExtraName}
                    onChange={(e) => setNewExtraName(e.target.value)}
                    placeholder="Nombre del extra"
                    className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={newExtraPrice}
                    onChange={(e) => setNewExtraPrice(e.target.value)}
                    placeholder="Precio"
                    className="h-10 w-24 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cleanName = newExtraName.trim();
                      const priceNum = Number(newExtraPrice || '0');
                      if (!cleanName || !Number.isFinite(priceNum)) return;
                      setProductForm({
                        ...productForm,
                        extras: [
                          ...productForm.extras,
                          {
                            name: cleanName,
                            price: Math.max(0, Math.round(priceNum)),
                          },
                        ],
                      });
                      setNewExtraName('');
                      setNewExtraPrice('');
                    }}
                    className="h-10 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white"
                  >
                    +
                  </button>
                </div>

                {productForm.extras.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {productForm.extras.map((extra, idx) => (
                      <div
                        key={`${extra.name}-${idx}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="font-bold text-slate-800">
                          {extra.name} · {formatCOP(extra.price)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm({
                              ...productForm,
                              extras: productForm.extras.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pb-safe shrink-0 border-t border-slate-100 bg-white px-5 pt-3">
              <button
                type="submit"
                disabled={savingProduct || uploadingPhoto}
                className="flex h-13 w-full items-center justify-center rounded-2xl text-base font-bold text-white shadow-md active:scale-[0.97] disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                {savingProduct ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : productForm.id ? (
                  'Guardar cambios'
                ) : (
                  'Crear producto'
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
