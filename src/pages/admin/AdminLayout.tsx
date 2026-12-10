import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
} from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BellRing,
  ClipboardList,
  ExternalLink,
  Loader2,
  LogOut,
  Settings,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { isValidHexColor } from '../../lib/format';
import {
  playNewOrderSound,
  playUnlockChime,
  unlockAudio,
} from '../../lib/sound';
import type { Order, Sede, StaffUser } from '../../types/database';

const ADMIN_SEDE_STORAGE_KEY = 'menufacil_admin_selected_sede';
const ADMIN_SOUND_STORAGE_KEY = 'admin_sound_enabled';

const SEDE_SELECT_FIELDS =
  'id, slug, name, tagline, municipality, whatsapp_phone, order_prefix, logo_url, banner_url, primary_color, is_open, opening_hours_text, google_maps_review_url, delivery_zones, nequi_number, daviplata_number, created_at';

const TERMINAL_ORDER_STATUSES = [
  'entregado',
  'delivered',
  'completed',
  'cancelado',
  'cancelled',
];

function isPendingOrderStatus(status: string): boolean {
  return !TERMINAL_ORDER_STATUSES.includes(status.toLowerCase());
}

export interface AdminOutletContext {
  staffUser: StaffUser;
  userEmail: string | null;
  sede: Sede;
  setSede: (updated: Sede) => void;
  refreshSede: () => Promise<void>;
  soundEnabled: boolean;
  toggleSound: () => Promise<void>;
  pendingOrdersCount: number;
  refreshPendingCount: () => Promise<void>;
  toggleStoreOpen: () => Promise<void>;
  togglingStoreOpen: boolean;
}

export function useAdminContext() {
  return useOutletContext<AdminOutletContext>();
}

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [accessDeniedMsg, setAccessDeniedMsg] = useState<string | null>(null);
  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [availableSedes, setAvailableSedes] = useState<Sede[]>([]);
  const [activeSede, setActiveSede] = useState<Sede | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ADMIN_SOUND_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const [togglingStoreOpen, setTogglingStoreOpen] = useState(false);
  const [newOrderToast, setNewOrderToast] = useState<{
    orderId: string;
    orderNumber: string;
  } | null>(null);

  const loadSessionAndSede = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      setAccessDeniedMsg('Falta configurar Supabase en .env');
      return;
    }

    setLoading(true);
    setAccessDeniedMsg(null);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        navigate('/admin/login', { replace: true });
        return;
      }

      const { data: staffData, error: staffError } = await supabase
        .from('staff_users')
        .select('id, sede_id, role, full_name, is_active, created_at')
        .eq('id', user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (staffError) {
        console.error(staffError.message, staffError.details);
        await supabase.auth.signOut({ scope: 'local' });
        setAccessDeniedMsg('No se pudo validar tu perfil operativo.');
        return;
      }

      if (!staffData) {
        await supabase.auth.signOut({ scope: 'local' });
        setAccessDeniedMsg(
          'Acceso denegado: tu cuenta no está habilitada como personal activo.'
        );
        return;
      }

      const typedStaff = staffData as StaffUser;
      setStaffUser(typedStaff);
      setUserEmail(user.email ?? null);

      if (typedStaff.role === 'super_admin' && !typedStaff.sede_id) {
        const { data: sedesData, error: sedesError } = await supabase
          .from('sedes')
          .select(SEDE_SELECT_FIELDS)
          .order('name', { ascending: true });

        if (sedesError) {
          console.error(sedesError.message, sedesError.details);
          throw sedesError;
        }

        const list = (sedesData ?? []) as Sede[];
        setAvailableSedes(list);

        const savedId = localStorage.getItem(ADMIN_SEDE_STORAGE_KEY);
        const initial =
          list.find((s) => s.id === savedId) ?? list[0] ?? null;
        setActiveSede(initial);
      } else if (typedStaff.sede_id) {
        const { data: sedeData, error: sedeError } = await supabase
          .from('sedes')
          .select(SEDE_SELECT_FIELDS)
          .eq('id', typedStaff.sede_id)
          .maybeSingle();

        if (sedeError) {
          console.error(sedeError.message, sedeError.details);
          throw sedeError;
        }

        const singleSede = (sedeData as Sede | null) ?? null;
        setAvailableSedes(singleSede ? [singleSede] : []);
        setActiveSede(singleSede);
      } else {
        setAccessDeniedMsg('Tu usuario no tiene una sede asignada.');
      }
    } catch {
      setAccessDeniedMsg('Error de conexión cargando el panel administrativo.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void loadSessionAndSede();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        navigate('/admin/login', { replace: true });
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [loadSessionAndSede, navigate]);

  const activeSedeId = activeSede?.id ?? null;

  useEffect(() => {
    if (!activeSede?.primary_color && !activeSede?.name) return;
    const brandColor = isValidHexColor(activeSede.primary_color) ?? '#e11d48';
    document.documentElement.style.setProperty('--brand-primary', brandColor);
    document.title = `Panel · ${activeSede.name}`;
  }, [activeSede?.primary_color, activeSede?.name]);

  const handleUpdateSede = useCallback((updated: Sede) => {
    setActiveSede(updated);
    setAvailableSedes((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  }, []);

  const handleUpdateSedeRef = useRef(handleUpdateSede);
  handleUpdateSedeRef.current = handleUpdateSede;

  const refreshPendingCount = useCallback(async () => {
    if (!activeSedeId) return;
    const { data, error } = await supabase
      .from('orders')
      .select('id, status')
      .eq('sede_id', activeSedeId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      console.error(error.message, error.details);
      return;
    }

    const activeCount = (data ?? []).filter((row) =>
      isPendingOrderStatus(String(row.status ?? ''))
    ).length;
    setPendingOrdersCount(activeCount);
  }, [activeSedeId]);

  const refreshPendingCountRef = useRef(refreshPendingCount);
  refreshPendingCountRef.current = refreshPendingCount;

  useEffect(() => {
    void refreshPendingCount();
  }, [refreshPendingCount]);

  // Despertar AudioContext pasivamente tras inactividad cuando sonido está activo
  useEffect(() => {
    if (!soundEnabled) return;

    const handleWakeAudio = () => {
      void unlockAudio();
    };

    window.addEventListener('pointerdown', handleWakeAudio, { passive: true });
    window.addEventListener('keydown', handleWakeAudio, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleWakeAudio);
      window.removeEventListener('keydown', handleWakeAudio);
    };
  }, [soundEnabled]);

  // Suscripción global persistente: depende únicamente de activeSedeId (string primitivo)
  useEffect(() => {
    if (!activeSedeId || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`admin-global-${activeSedeId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `sede_id=eq.${activeSedeId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            const inserted = payload.new as Order;
            const statusNorm = String(inserted.status ?? '').toLowerCase();
            if (
              statusNorm === 'recibido' ||
              statusNorm === 'received' ||
              statusNorm === 'pending'
            ) {
              if (soundEnabledRef.current) {
                void playNewOrderSound();
              }
              setNewOrderToast({
                orderId: inserted.id,
                orderNumber: inserted.order_number,
              });
            }
          }
          void refreshPendingCountRef.current();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sedes',
          filter: `id=eq.${activeSedeId}`,
        },
        (payload) => {
          if (payload.new) {
            handleUpdateSedeRef.current(payload.new as Sede);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeSedeId]);

  useEffect(() => {
    if (!newOrderToast) return;
    const timer = window.setTimeout(() => setNewOrderToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [newOrderToast]);

  const handleToggleSound = useCallback(async () => {
    const next = !soundEnabledRef.current;
    setSoundEnabled(next);
    try {
      localStorage.setItem(ADMIN_SOUND_STORAGE_KEY, String(next));
    } catch {
      // Ignorar errores de almacenamiento privado
    }

    if (next) {
      await playUnlockChime();
    }
  }, []);

  const handleToggleStoreOpen = useCallback(async () => {
    if (!activeSede || togglingStoreOpen) return;
    const nextOpen = !activeSede.is_open;
    setTogglingStoreOpen(true);
    try {
      const { data, error } = await supabase
        .from('sedes')
        .update({ is_open: nextOpen })
        .eq('id', activeSede.id)
        .select(SEDE_SELECT_FIELDS)
        .single();

      if (error) {
        console.error(error.message, error.details);
        return;
      }
      if (data) {
        handleUpdateSede(data as Sede);
      }
    } finally {
      setTogglingStoreOpen(false);
    }
  }, [activeSede, handleUpdateSede, togglingStoreOpen]);

  const handleSelectSede = (sedeId: string) => {
    const found = availableSedes.find((s) => s.id === sedeId);
    if (!found) return;
    setActiveSede(found);
    setNewOrderToast(null);
    try {
      localStorage.setItem(ADMIN_SEDE_STORAGE_KEY, found.id);
    } catch {
      // Ignorar errores de almacenamiento privado
    }
  };

  const handleRefreshSede = useCallback(async () => {
    if (!activeSede) return;
    const { data, error } = await supabase
      .from('sedes')
      .select(SEDE_SELECT_FIELDS)
      .eq('id', activeSede.id)
      .maybeSingle();

    if (error) {
      console.error(error.message, error.details);
      return;
    }
    if (data) {
      handleUpdateSede(data as Sede);
    }
  }, [activeSede, handleUpdateSede]);

  const handleLogout = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    navigate('/admin/login', { replace: true });
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
        <p className="text-sm font-semibold">Cargando panel operativo...</p>
      </div>
    );
  }

  if (accessDeniedMsg || !staffUser || !activeSede) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-5">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-extrabold text-slate-900">
            Acceso restringido
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {accessDeniedMsg || 'No encontramos una sede activa para gestionar.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/admin/login', { replace: true })}
            className="mt-5 h-12 w-full rounded-2xl bg-slate-900 text-sm font-bold text-white active:scale-[0.97]"
          >
            Ir al inicio de sesión
          </button>
        </div>
      </div>
    );
  }

  const isSuperAdminSelector =
    staffUser.role === 'super_admin' &&
    !staffUser.sede_id &&
    availableSedes.length > 1;

  return (
    <div className="min-h-dvh bg-slate-100/80 pb-24">
      {/* Toast flotante global para nuevos pedidos */}
      {newOrderToast && (
        <div className="fixed top-16 right-4 left-4 z-50 mx-auto max-w-md animate-bar-up">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-slate-900 px-4 py-3 text-white shadow-xl">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black">
                🔔 Nuevo pedido #{newOrderToast.orderNumber}
              </p>
              <p className="text-[11px] text-slate-300">
                Acaba de ingresar en estado recibido
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {location.pathname !== '/admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setNewOrderToast(null);
                    navigate('/admin');
                  }}
                  className="rounded-xl px-3 py-1.5 text-xs font-extrabold text-white active:scale-95"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  Ir a pedidos
                </button>
              )}
              <button
                type="button"
                onClick={() => setNewOrderToast(null)}
                aria-label="Cerrar notificación"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {activeSede.logo_url ? (
              <img
                src={activeSede.logo_url}
                alt={activeSede.name}
                className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
              />
            ) : (
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                <Store className="h-4 w-4" />
              </div>
            )}

            <div className="min-w-0">
              {isSuperAdminSelector ? (
                <select
                  aria-label="Seleccionar sede"
                  value={activeSede.id}
                  onChange={(e) => handleSelectSede(e.target.value)}
                  className="max-w-[130px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-extrabold text-slate-900 focus:border-slate-900 focus:outline-none sm:max-w-xs sm:text-sm"
                >
                  {availableSedes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.slug})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="truncate text-xs font-extrabold text-slate-900 sm:text-sm">
                  {activeSede.name}
                </p>
              )}
              {userEmail && (
                <p className="hidden truncate text-[10px] font-medium text-slate-400 sm:block">
                  {userEmail}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Switch rápido Abrir/Cerrar tienda */}
            <button
              type="button"
              disabled={togglingStoreOpen}
              onClick={() => void handleToggleStoreOpen()}
              aria-label={
                activeSede.is_open ? 'Cerrar tienda' : 'Abrir tienda'
              }
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-extrabold shadow-2xs transition-all active:scale-95 disabled:opacity-60 ${
                activeSede.is_open
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  activeSede.is_open ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                }`}
              />
              <span>{activeSede.is_open ? 'Abierta' : 'Cerrada'}</span>
            </button>

            {/* Botón global de sonido persistente */}
            <button
              type="button"
              onClick={() => void handleToggleSound()}
              aria-label={soundEnabled ? 'Silenciar alertas' : 'Activar sonido'}
              className={`inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-extrabold shadow-2xs transition-all active:scale-95 ${
                soundEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'border border-amber-300 bg-amber-50 text-amber-800'
              }`}
            >
              {soundEnabled ? (
                <>
                  <BellRing className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sonido</span>
                </>
              ) : (
                <>
                  <Bell className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Activar 🔔</span>
                </>
              )}
            </button>

            <Link
              to={`/${activeSede.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Ver tienda pública"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-700 hover:bg-slate-100 active:scale-95"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Cerrar sesión"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2 text-xs font-bold text-rose-700 hover:bg-rose-100 active:scale-95"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-4">
        <Outlet
          context={{
            staffUser,
            userEmail,
            sede: activeSede,
            setSede: handleUpdateSede,
            refreshSede: handleRefreshSede,
            soundEnabled,
            toggleSound: handleToggleSound,
            pendingOrdersCount,
            refreshPendingCount,
            toggleStoreOpen: handleToggleStoreOpen,
            togglingStoreOpen,
          }}
        />
      </main>

      <nav
        aria-label="Navegación operativa"
        className="pb-safe fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/80 bg-white/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-4 gap-1 px-2 pt-1.5">
          <NavLink
            to="/admin"
            end
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition-all active:scale-95 ${
                isActive
                  ? 'text-[var(--brand-primary)] bg-slate-100/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            <div className="relative">
              <ClipboardList className="h-5 w-5" />
              {pendingOrdersCount > 0 && (
                <span
                  className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-black text-white shadow-xs"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  {pendingOrdersCount > 99 ? '99+' : pendingOrdersCount}
                </span>
              )}
            </div>
            Pedidos
          </NavLink>

          <NavLink
            to="/admin/menu"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition-all active:scale-95 ${
                isActive
                  ? 'text-[var(--brand-primary)] bg-slate-100/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            <UtensilsCrossed className="h-5 w-5" />
            Menú
          </NavLink>

          <NavLink
            to="/admin/metricas"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition-all active:scale-95 ${
                isActive
                  ? 'text-[var(--brand-primary)] bg-slate-100/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            <BarChart3 className="h-5 w-5" />
            Métricas
          </NavLink>

          <NavLink
            to="/admin/negocio"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition-all active:scale-95 ${
                isActive
                  ? 'text-[var(--brand-primary)] bg-slate-100/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            <Settings className="h-5 w-5" />
            Negocio
          </NavLink>
        </div>
      </nav>
    </div>
  );
}
