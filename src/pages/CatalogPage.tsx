import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Flame,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { formatCOP, isValidHexColor } from '../lib/format';
import {
  getActiveOrdersBySede,
  getHiddenHistoryOrderIds,
  getSavedCustomerData,
  pruneFinishedActiveOrders,
  removeActiveOrder,
} from '../lib/session';
import {
  selectCartCount,
  selectCartSubtotal,
  useCartStore,
} from '../store/cartStore';
import { useAnalytics } from '../hooks/useAnalytics';
import type {
  Category,
  OrderTracking,
  Product,
  ProductExtra,
  RecentOrder,
  Sede,
} from '../types/database';
import { SedeHeader } from '../components/SedeHeader';
import { CategoryBar } from '../components/CategoryBar';
import { ProductCard } from '../components/ProductCard';
import { ProductSheet } from '../components/ProductSheet';
import { CartDrawer } from '../components/CartDrawer';
import { WhatsAppFab } from '../components/WhatsAppFab';

const RecentOrdersSheet = lazy(() =>
  import('../components/RecentOrdersSheet').then((m) => ({
    default: m.RecentOrdersSheet,
  }))
);

function isTerminalStatus(status: string): boolean {
  const s = status.toLowerCase();
  return (
    s === 'entregado' ||
    s === 'delivered' ||
    s === 'completed' ||
    s === 'cancelado' ||
    s === 'cancelled'
  );
}

function formatBannerOrderStatus(status: string, deliveryType: string): string {
  const s = status.toLowerCase();
  if (s === 'recibido' || s === 'received' || s === 'pending') return 'Recibido';
  if (s === 'en_preparacion' || s === 'preparing' || s === 'confirmed')
    return 'En preparación';
  if (s === 'en_camino' || s === 'on_the_way') return 'En camino';
  if (s === 'listo_para_recoger' || s === 'ready' || s === 'listo') {
    return deliveryType === 'retiro' || deliveryType === 'pickup'
      ? 'Listo para recoger'
      : 'Listo';
  }
  return status;
}

const DEFAULT_SEDE_SLUG =
  import.meta.env.VITE_DEFAULT_SEDE_SLUG?.trim() || 'since';

export function CatalogPage() {
  const { sedeSlug } = useParams<{ sedeSlug?: string }>();
  const navigate = useNavigate();
  const activeSlug = (sedeSlug?.trim() || DEFAULT_SEDE_SLUG).toLowerCase();

  const [sede, setSede] = useState<Sede | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isRecentOrdersOpen, setIsRecentOrdersOpen] = useState(false);

  const [activeOrdersList, setActiveOrdersList] = useState<
    {
      orderId: string;
      orderNumber: string;
      status: string;
      deliveryType: string;
    }[]
  >([]);
  const [isOrdersBannerExpanded, setIsOrdersBannerExpanded] = useState(false);
  const activeOrderIdsRef = useRef<Set<string>>(new Set());
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [hiddenHistoryIds, setHiddenHistoryIds] = useState<string[]>(() =>
    getHiddenHistoryOrderIds()
  );
  const [repeatNotice, setRepeatNotice] = useState<string | null>(null);

  const { trackEvent } = useAnalytics();

  const cartItems = useCartStore((state) => state.items);
  const cartCount = useCartStore(selectCartCount);
  const cartSubtotal = useCartStore(selectCartSubtotal);
  const addItem = useCartStore((state) => state.addItem);
  const setSedeContext = useCartStore((state) => state.setSedeContext);

  const loadCatalog = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      setErrorMsg(
        'Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el entorno.'
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const { data: sedeData, error: sedeError } = await supabase
        .from('sedes')
        .select(
          'id, slug, name, tagline, municipality, whatsapp_phone, order_prefix, logo_url, banner_url, primary_color, is_open, opening_hours_text, google_maps_review_url, delivery_zones, nequi_number, daviplata_number, created_at'
        )
        .eq('slug', activeSlug)
        .maybeSingle();

      if (sedeError) {
        console.error(sedeError.message, sedeError.details);
        throw sedeError;
      }

      if (!sedeData) {
        setSede(null);
        setCategories([]);
        setProducts([]);
        setLoading(false);
        return;
      }

      const typedSede = sedeData as Sede;
      setSede(typedSede);
      setSedeContext(typedSede.id, typedSede.slug);

      const [categoriesRes, productsRes] = await Promise.all([
        supabase
          .from('categories')
          .select(
            'id, sede_id, name, slug, default_quick_notes, sort_order, is_active, created_at'
          )
          .eq('sede_id', typedSede.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('products')
          .select(
            'id, sede_id, category_id, name, description, price, cost_estimated, image_url, quick_notes, extras, stock_quantity, low_stock_threshold, track_inventory, is_active, is_featured, sort_order, created_at, updated_at'
          )
          .eq('sede_id', typedSede.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
      ]);

      if (categoriesRes.error) {
        console.error(
          categoriesRes.error.message,
          categoriesRes.error.details
        );
        throw categoriesRes.error;
      }
      if (productsRes.error) {
        console.error(productsRes.error.message, productsRes.error.details);
        throw productsRes.error;
      }

      setCategories((categoriesRes.data ?? []) as Category[]);
      setProducts((productsRes.data ?? []) as Product[]);
    } catch (err) {
      if (err && typeof err === 'object' && 'message' in err) {
        const pgErr = err as { message: string; details?: string };
        console.error(pgErr.message, pgErr.details ?? null);
      }
      const message =
        err instanceof Error
          ? err.message
          : 'No fue posible cargar el catálogo.';
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  }, [activeSlug, setSedeContext]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (!sede) return;
    const brandColor = isValidHexColor(sede.primary_color) ?? '#e11d48';
    document.documentElement.style.setProperty('--brand-primary', brandColor);
    document.title = sede.name;

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', brandColor);
    }
  }, [sede]);

  useEffect(() => {
    if (!sede?.id) return;
    trackEvent({
      sedeId: sede.id,
      eventName: 'page_view',
      metadata: { slug: sede.slug },
    });
  }, [sede?.id, sede?.slug, trackEvent]);

  useEffect(() => {
    if (!sede?.id || !isSupabaseConfigured) return;

    const sedeId = sede.id;
    const channel = supabase
      .channel(`catalog-realtime-${sedeId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sedes',
          filter: `id=eq.${sedeId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setSede(null);
            return;
          }
          const updated = payload.new as Sede;
          setSede(updated);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'categories',
          filter: `sede_id=eq.${sedeId}`,
        },
        (payload) => {
          setCategories((prev) => {
            if (payload.eventType === 'DELETE') {
              const oldRow = payload.old as Partial<Category>;
              return prev.filter((c) => c.id !== oldRow.id);
            }
            const nextRow = payload.new as Category;
            const filtered = prev.filter((c) => c.id !== nextRow.id);
            if (!nextRow.is_active) {
              return filtered;
            }
            return [...filtered, nextRow].sort(
              (a, b) => a.sort_order - b.sort_order
            );
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'products',
          filter: `sede_id=eq.${sedeId}`,
        },
        (payload) => {
          setProducts((prev) => {
            if (payload.eventType === 'DELETE') {
              const oldRow = payload.old as Partial<Product>;
              return prev.filter((p) => p.id !== oldRow.id);
            }
            const nextRow = payload.new as Product;
            const filtered = prev.filter((p) => p.id !== nextRow.id);
            if (!nextRow.is_active) {
              return filtered;
            }
            return [...filtered, nextRow].sort(
              (a, b) => a.sort_order - b.sort_order
            );
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [sede?.id]);

  // Verificar todos los pedidos activos guardados en localStorage y suscribirse por sede_id
  useEffect(() => {
    const sedeId = sede?.id;
    if (!sedeId || !isSupabaseConfigured) {
      activeOrderIdsRef.current = new Set();
      setActiveOrdersList([]);
      return;
    }

    const savedOrders = getActiveOrdersBySede(sedeId);
    if (savedOrders.length === 0) {
      activeOrderIdsRef.current = new Set();
      setActiveOrdersList([]);
      return;
    }

    activeOrderIdsRef.current = new Set(savedOrders.map((o) => o.order_id));
    let cancelled = false;

    const loadTrackingList = async () => {
      const latestSavedOrders = getActiveOrdersBySede(sedeId);
      if (latestSavedOrders.length === 0) {
        activeOrderIdsRef.current = new Set();
        setActiveOrdersList([]);
        return;
      }

      const ids = latestSavedOrders.map((o) => o.order_id);
      activeOrderIdsRef.current = new Set(ids);

      const { data, error } = await supabase
        .from('order_tracking')
        .select(
          'order_id, sede_id, order_number, delivery_type, status, updated_at'
        )
        .in('order_id', ids);

      if (cancelled) return;
      if (error) {
        console.error(error.message, error.details);
        return;
      }

      const rowsMap = new Map<string, OrderTracking>();
      for (const row of (data ?? []) as OrderTracking[]) {
        rowsMap.set(row.order_id, row);
      }

      const nextList: {
        orderId: string;
        orderNumber: string;
        status: string;
        deliveryType: string;
      }[] = [];

      for (const saved of latestSavedOrders) {
        const row = rowsMap.get(saved.order_id);
        if (!row || isTerminalStatus(row.status)) continue;
        nextList.push({
          orderId: row.order_id,
          orderNumber: row.order_number || saved.order_number,
          status: row.status,
          deliveryType: row.delivery_type,
        });
      }

      const stillActiveIds = nextList.map((item) => item.orderId);
      pruneFinishedActiveOrders(sedeId, stillActiveIds);
      activeOrderIdsRef.current = new Set(stillActiveIds);
      setActiveOrdersList(nextList);
    };

    void loadTrackingList();

    const channel = supabase
      .channel(`catalog-active-orders-${sedeId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'order_tracking',
          filter: `sede_id=eq.${sedeId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<OrderTracking>;
            if (!oldRow.order_id || !activeOrderIdsRef.current.has(oldRow.order_id)) {
              return;
            }
            removeActiveOrder(oldRow.order_id);
            activeOrderIdsRef.current.delete(oldRow.order_id);
            setActiveOrdersList((prev) =>
              prev.filter((item) => item.orderId !== oldRow.order_id)
            );
            return;
          }

          const updated = payload.new as OrderTracking;
          if (!updated?.order_id || !activeOrderIdsRef.current.has(updated.order_id)) {
            return;
          }

          if (isTerminalStatus(updated.status)) {
            removeActiveOrder(updated.order_id);
            activeOrderIdsRef.current.delete(updated.order_id);
            setActiveOrdersList((prev) =>
              prev.filter((item) => item.orderId !== updated.order_id)
            );
            return;
          }

          setActiveOrdersList((prev) =>
            prev.map((item) =>
              item.orderId === updated.order_id
                ? {
                    orderId: updated.order_id,
                    orderNumber: updated.order_number || item.orderNumber,
                    status: updated.status,
                    deliveryType: updated.delivery_type,
                  }
                : item
            )
          );
        }
      )
      .subscribe();

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible' || navigator.onLine) {
        void loadTrackingList();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      void supabase.removeChannel(channel);
    };
  }, [sede?.id]);

  // Consultar pedidos recientes si el cliente ya tiene celular guardado
  useEffect(() => {
    if (!sede?.id || !isSupabaseConfigured) {
      setRecentOrders([]);
      return;
    }
    const savedPhone = getSavedCustomerData().customerPhone.replace(/\D/g, '');
    if (!/^3\d{9}$/.test(savedPhone)) {
      setRecentOrders([]);
      return;
    }

    let cancelled = false;
    void supabase
      .rpc('get_recent_orders_by_phone', {
        p_sede_id: sede.id,
        p_phone: savedPhone,
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error(error.message, error.details);
          return;
        }
        setRecentOrders(Array.isArray(data) ? (data as RecentOrder[]) : []);
      });

    return () => {
      cancelled = true;
    };
  }, [sede?.id]);

  const productCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      map.set(
        item.product.id,
        (map.get(item.product.id) ?? 0) + item.quantity
      );
    }
    return map;
  }, [cartItems]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) {
      map.set(c.id, c);
    }
    return map;
  }, [categories]);

  const groupedSections = useMemo(() => {
    const sections = categories
      .map((cat) => ({
        category: cat,
        items: products.filter((p) => p.category_id === cat.id),
      }))
      .filter((section) => section.items.length > 0);

    const uncategorized = products.filter(
      (p) => !categoryMap.has(p.category_id)
    );
    if (uncategorized.length > 0) {
      sections.push({
        category: {
          id: 'uncategorized',
          sede_id: sede?.id ?? '',
          name: 'Otros',
          slug: 'otros',
          sort_order: 9999,
          is_active: true,
          default_quick_notes: null,
          created_at: '',
        },
        items: uncategorized,
      });
    }

    return sections;
  }, [categories, products, categoryMap, sede?.id]);

  const featuredProducts = useMemo(
    () => products.filter((p) => p.is_featured),
    [products]
  );

  const handleSelectCategory = (categoryId: string | null) => {
    setActiveCategoryId(categoryId);
    if (!categoryId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.getElementById(`category-${categoryId}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleOpenProduct = (product: Product) => {
    setSelectedProduct(product);
    if (sede) {
      trackEvent({
        sedeId: sede.id,
        eventName: 'view_product',
        productId: product.id,
      });
    }
  };

  const handleAddToCart = ({
    product,
    quantity,
    selectedExtras,
    notes,
  }: {
    product: Product;
    quantity: number;
    selectedExtras: ProductExtra[];
    notes: string;
  }) => {
    if (!sede) return;
    addItem({
      sedeId: sede.id,
      sedeSlug: sede.slug,
      product,
      quantity,
      selectedExtras,
      notes,
    });
    trackEvent({
      sedeId: sede.id,
      eventName: 'add_to_cart',
      productId: product.id,
      metadata: {
        quantity,
        extras_count: selectedExtras.length,
      },
    });
  };

  const handleCheckoutStart = () => {
    if (!sede) return;
    trackEvent({
      sedeId: sede.id,
      eventName: 'checkout_start',
      metadata: {
        items_count: cartCount,
        subtotal: cartSubtotal,
      },
    });
  };

  const handleRepeatOrder = (order: RecentOrder) => {
    if (!sede) return;
    const skippedNames: string[] = [];
    let addedCount = 0;

    for (const item of order.items ?? []) {
      if (!item.is_active) {
        skippedNames.push(item.product_name);
        continue;
      }

      const catalogProduct = products.find((p) => p.id === item.product_id);
      if (
        catalogProduct &&
        catalogProduct.track_inventory &&
        catalogProduct.stock_quantity !== null &&
        catalogProduct.stock_quantity <= 0
      ) {
        skippedNames.push(item.product_name);
        continue;
      }

      const resolvedExtras: ProductExtra[] = [];
      if (Array.isArray(item.selected_extras)) {
        for (const rawExtra of item.selected_extras) {
          const extraName =
            typeof rawExtra === 'string' ? rawExtra : rawExtra?.name ?? '';
          if (!extraName) continue;
          const match = catalogProduct?.extras?.find(
            (e) => e.name.toLowerCase() === extraName.toLowerCase()
          );
          resolvedExtras.push({
            name: match?.name ?? extraName,
            price:
              match?.price ??
              (typeof rawExtra === 'object' ? Number(rawExtra.price) || 0 : 0),
          });
        }
      }

      const targetProduct: Product = catalogProduct
        ? {
            ...catalogProduct,
            price:
              typeof item.current_price === 'number' && item.current_price >= 0
                ? item.current_price
                : catalogProduct.price,
          }
        : {
            id: item.product_id,
            sede_id: sede.id,
            category_id: categories[0]?.id ?? '',
            name: item.product_name,
            description: null,
            price: Number(item.current_price) || 0,
            cost_estimated: null,
            image_url: null,
            quick_notes: null,
            extras: resolvedExtras.length > 0 ? resolvedExtras : null,
            stock_quantity: null,
            low_stock_threshold: null,
            track_inventory: false,
            is_active: true,
            is_featured: false,
            sort_order: 0,
            created_at: '',
            updated_at: '',
          };

      addItem({
        sedeId: sede.id,
        sedeSlug: sede.slug,
        product: targetProduct,
        quantity: Math.max(1, item.quantity),
        selectedExtras: resolvedExtras,
        notes: item.notes ?? '',
      });
      addedCount++;
    }

    if (skippedNames.length > 0) {
      setRepeatNotice(
        `Algunos productos no están disponibles y se omitieron: ${skippedNames.join(', ')}.`
      );
    } else {
      setRepeatNotice(null);
    }

    trackEvent({
      sedeId: sede.id,
      eventName: 'repeat_order_click',
      metadata: {
        order_id: order.order_id,
        added_count: addedCount,
      },
    });

    setIsRecentOrdersOpen(false);
    if (addedCount > 0) {
      setIsCartOpen(true);
    }
  };

  const repeatableLastOrder = useMemo(() => {
    const hiddenSet = new Set(hiddenHistoryIds);
    return (
      recentOrders.find((order) => {
        if (hiddenSet.has(order.order_id)) return false;
        const s = order.status.toLowerCase();
        if (s === 'cancelado' || s === 'cancelled') return false;
        return Array.isArray(order.items) && order.items.some((i) => i.is_active);
      }) ?? null
    );
  }, [recentOrders, hiddenHistoryIds]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50">
        <div className="h-32 w-full animate-shimmer" />
        <div className="mx-auto max-w-2xl px-4 pb-6">
          <div className="-mt-10 flex items-end gap-3.5">
            <div className="h-22 w-22 shrink-0 rounded-3xl border-4 border-white animate-shimmer shadow-md" />
            <div className="flex-1 space-y-2 pb-1">
              <div className="h-6 w-44 rounded-lg animate-shimmer" />
              <div className="h-4 w-60 rounded-lg animate-shimmer" />
            </div>
          </div>

          <div className="mt-5 flex gap-2 overflow-hidden">
            <div className="h-10 w-24 shrink-0 rounded-full animate-shimmer" />
            <div className="h-10 w-28 shrink-0 rounded-full animate-shimmer" />
            <div className="h-10 w-24 shrink-0 rounded-full animate-shimmer" />
          </div>

          <div className="mt-5 flex gap-3 overflow-hidden">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="w-40 shrink-0 rounded-2xl border border-slate-200/80 bg-white p-2.5 space-y-2"
              >
                <div className="h-24 w-full rounded-xl animate-shimmer" />
                <div className="h-4 w-3/4 rounded animate-shimmer" />
                <div className="h-4 w-1/2 rounded animate-shimmer" />
              </div>
            ))}
          </div>

          <div className="mt-6 space-y-3">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-3"
              >
                <div className="h-24 w-24 shrink-0 rounded-xl animate-shimmer" />
                <div className="flex-1 space-y-2.5 py-1">
                  <div className="h-5 w-3/4 rounded-lg animate-shimmer" />
                  <div className="h-3.5 w-full rounded animate-shimmer" />
                  <div className="h-5 w-20 rounded-lg animate-shimmer" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-slate-900">
            No pudimos cargar el menú
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">{errorMsg}</p>
          <button
            type="button"
            onClick={() => void loadCatalog()}
            className="mt-5 h-12 w-full rounded-2xl bg-slate-900 text-sm font-bold text-white active:scale-98"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!sede) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Store className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-slate-900">
            Sede no disponible
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            No encontramos una sede activa para &ldquo;{activeSlug}&rdquo;.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 pb-28">
      <SedeHeader
        sede={sede}
        onOpenRecentOrders={() => setIsRecentOrdersOpen(true)}
      />

      <CategoryBar
        categories={categories}
        activeCategoryId={activeCategoryId}
        onSelectCategory={handleSelectCategory}
      />

      <main className="mx-auto max-w-2xl px-4 pt-4">
        {activeOrdersList.length === 1 && (
          <Link
            to={`/pedido/${activeOrdersList[0].orderId}`}
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 shadow-xs transition-all active:scale-[0.98]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-80" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-emerald-950">
                  Pedido activo{' '}
                  {activeOrdersList[0].orderNumber
                    ? `#${activeOrdersList[0].orderNumber}`
                    : ''}{' '}
                  ·{' '}
                  {formatBannerOrderStatus(
                    activeOrdersList[0].status,
                    activeOrdersList[0].deliveryType
                  )}
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-xs">
              Ver seguimiento
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        )}

        {activeOrdersList.length >= 2 && (
          <section className="mb-4 overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50/90 shadow-xs">
            <button
              type="button"
              onClick={() => setIsOrdersBannerExpanded((prev) => !prev)}
              aria-expanded={isOrdersBannerExpanded}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-emerald-100/60"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="relative flex h-3 w-3 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-80" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-black text-emerald-950">
                    Tienes {activeOrdersList.length} pedidos activos
                  </p>
                  <p className="truncate text-xs font-semibold text-emerald-800">
                    Más reciente:{' '}
                    {activeOrdersList[0].orderNumber
                      ? `#${activeOrdersList[0].orderNumber}`
                      : 'Pedido'}{' '}
                    ·{' '}
                    {formatBannerOrderStatus(
                      activeOrdersList[0].status,
                      activeOrdersList[0].deliveryType
                    )}
                  </p>
                </div>
              </div>

              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xs">
                {isOrdersBannerExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </button>

            {isOrdersBannerExpanded && (
              <div className="divide-y divide-emerald-200/70 border-t border-emerald-200/70 bg-white/80 px-4 py-1 animate-fade-in">
                {activeOrdersList.map((activeItem) => (
                  <Link
                    key={activeItem.orderId}
                    to={`/pedido/${activeItem.orderId}`}
                    className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-emerald-50/40"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900">
                        {activeItem.orderNumber
                          ? `#${activeItem.orderNumber}`
                          : 'Pedido en curso'}
                      </p>
                      <p className="text-xs font-semibold text-emerald-700">
                        {formatBannerOrderStatus(
                          activeItem.status,
                          activeItem.deliveryType
                        )}
                      </p>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-extrabold text-white">
                      Ver
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {repeatNotice && (
          <div className="mb-4 flex items-start justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
            <span>{repeatNotice}</span>
            <button
              type="button"
              onClick={() => setRepeatNotice(null)}
              aria-label="Cerrar aviso"
              className="shrink-0 text-amber-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {repeatableLastOrder && (
          <section className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-3 shadow-xs">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold uppercase tracking-wide text-slate-400">
                ¿Repetir tu último pedido?
              </p>
              <p className="truncate text-sm font-bold text-slate-900">
                #{repeatableLastOrder.order_number} ·{' '}
                {formatCOP(repeatableLastOrder.total)}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsRecentOrdersOpen(true)}
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 active:scale-95"
              >
                Historial
              </button>
              <button
                type="button"
                onClick={() => handleRepeatOrder(repeatableLastOrder)}
                className="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold text-white shadow-xs active:scale-95"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Repetir
              </button>
            </div>
          </section>
        )}
        {featuredProducts.length > 0 && (
          <section className="mb-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-lg font-black tracking-tight text-slate-900">
                <span>Los más pedidos</span>
                <span aria-hidden="true">🔥</span>
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                <Flame className="h-3 w-3" />
                Destacados
              </span>
            </div>

            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
              {featuredProducts.map((product) => {
                const isOutOfStock =
                  product.track_inventory &&
                  product.stock_quantity !== null &&
                  product.stock_quantity <= 0;
                const qtyInCart = productCountMap.get(product.id) ?? 0;

                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => handleOpenProduct(product)}
                    className={`group flex w-44 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-white text-left transition-all duration-200 ${
                      isOutOfStock
                        ? 'cursor-not-allowed border-slate-200 opacity-60'
                        : 'border-slate-200/80 shadow-sm shadow-slate-900/5 hover:shadow-md active:scale-[0.97]'
                    }`}
                  >
                    <div className="relative h-28 w-full overflow-hidden bg-slate-100">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <ImageIcon className="h-7 w-7" />
                        </div>
                      )}

                      {qtyInCart > 0 && (
                        <span
                          className="absolute top-2 left-2 inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-xs font-extrabold text-white shadow"
                          style={{ backgroundColor: 'var(--brand-primary)' }}
                        >
                          {qtyInCart}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-900">
                        {product.name}
                      </h3>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-sm font-extrabold text-slate-900">
                          {formatCOP(product.price)}
                        </span>
                        {!isOutOfStock && (
                          <span
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-white shadow-xs transition-transform group-active:scale-90"
                            style={{ backgroundColor: 'var(--brand-primary)' }}
                          >
                            <Plus className="h-4 w-4 stroke-[2.5]" />
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {groupedSections.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-base font-bold text-slate-800">
              Aún no hay productos disponibles
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Pronto verás el catálogo actualizado en esta sede.
            </p>
          </div>
        ) : (
          <div className="space-y-7">
            {groupedSections.map(({ category, items }) => (
              <section
                key={category.id}
                id={`category-${category.id}`}
                className="scroll-mt-20"
              >
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                    {category.name}
                  </h2>
                  <span className="text-xs font-semibold text-slate-400">
                    {items.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {items.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      quantityInCart={productCountMap.get(product.id) ?? 0}
                      onSelect={handleOpenProduct}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      <WhatsAppFab
        phone={sede.whatsapp_phone}
        sedeName={sede.name}
        hasCartBar={cartCount > 0}
      />

      {cartCount > 0 && (
        <div className="pb-safe fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/70 bg-white/90 px-4 pt-3 backdrop-blur-md animate-bar-up">
          <div className="mx-auto max-w-2xl">
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="flex h-14 w-full items-center justify-between rounded-2xl px-4 text-white shadow-lg shadow-slate-900/15 transition-all hover:brightness-95 active:scale-[0.97]"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-white/20 px-2 text-xs font-extrabold">
                  {cartCount}
                </span>
                <span className="flex items-center gap-1.5 text-base font-bold">
                  <ShoppingBag className="h-4 w-4" />
                  Ver pedido
                </span>
              </div>

              <span className="text-base font-extrabold">
                {formatCOP(cartSubtotal)}
              </span>
            </button>
          </div>
        </div>
      )}

      <ProductSheet
        product={selectedProduct}
        category={
          selectedProduct
            ? categoryMap.get(selectedProduct.category_id)
            : undefined
        }
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        isOpen={isCartOpen}
        sede={sede}
        onClose={() => setIsCartOpen(false)}
        onCheckoutStart={handleCheckoutStart}
        onOrderCreated={(orderId) => navigate(`/pedido/${orderId}`)}
      />

      {isRecentOrdersOpen && (
        <Suspense fallback={null}>
          <RecentOrdersSheet
            isOpen={isRecentOrdersOpen}
            sede={sede}
            initialOrders={recentOrders}
            onClose={() => setIsRecentOrdersOpen(false)}
            onRepeatOrder={handleRepeatOrder}
            onHistoryVisibilityChange={() =>
              setHiddenHistoryIds(getHiddenHistoryOrderIds())
            }
          />
        </Suspense>
      )}
    </div>
  );
}
