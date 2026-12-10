import { useEffect, useState } from 'react';
import { Clock, History, MapPin, Store } from 'lucide-react';
import type { Sede } from '../types/database';

interface SedeHeaderProps {
  sede: Sede;
  onOpenRecentOrders?: () => void;
}

export function SedeHeader({ sede, onOpenRecentOrders }: SedeHeaderProps) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 110);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      {isScrolled && (
        <div className="fixed top-0 right-0 left-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md transition-all animate-fade-in">
          <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              {sede.logo_url ? (
                <img
                  src={sede.logo_url}
                  alt={sede.name}
                  className="h-8 w-8 shrink-0 rounded-xl object-cover shadow-xs"
                />
              ) : (
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  <Store className="h-4 w-4" />
                </div>
              )}
              <span className="truncate text-sm font-extrabold text-slate-900">
                {sede.name}
              </span>
            </div>

            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                sede.is_open
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
              }`}
            >
              <span className="relative flex h-2 w-2">
                {sede.is_open && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    sede.is_open ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
              </span>
              {sede.is_open ? 'Abierto' : 'Cerrado'}
            </span>
          </div>
        </div>
      )}

      <header className="relative bg-white border-b border-slate-100">
        {sede.banner_url ? (
          <div className="relative h-40 w-full overflow-hidden bg-slate-200 sm:h-48">
            <img
              src={sede.banner_url}
              alt={sede.name}
              className="h-full w-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(15,23,42,0.12) 0%, color-mix(in srgb, var(--brand-primary) 35%, rgba(15,23,42,0.65)) 100%)',
              }}
            />
          </div>
        ) : (
          <div
            className="h-28 w-full"
            style={{
              background:
                'linear-gradient(135deg, var(--brand-primary) 0%, color-mix(in srgb, var(--brand-primary) 55%, #0f172a) 100%)',
            }}
          />
        )}

        <div className="mx-auto max-w-2xl px-4 pb-4">
          <div className="-mt-11 relative z-10 flex items-end gap-3.5">
            {sede.logo_url ? (
              <img
                src={sede.logo_url}
                alt={`Logo ${sede.name}`}
                className="h-22 w-22 shrink-0 rounded-3xl border-4 border-white bg-white object-cover shadow-lg shadow-slate-900/10"
              />
            ) : (
              <div
                className="flex h-22 w-22 shrink-0 items-center justify-center rounded-3xl border-4 border-white text-white shadow-lg shadow-slate-900/10"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                <Store className="h-9 w-9" />
              </div>
            )}

            <div className="min-w-0 flex-1 pt-12">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="truncate text-xl font-black tracking-tight text-slate-900">
                  {sede.name}
                </h1>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold shadow-2xs ${
                    sede.is_open
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                  }`}
                >
                  <span className="relative flex h-2 w-2">
                    {sede.is_open && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-80" />
                    )}
                    <span
                      className={`relative inline-flex h-2 w-2 rounded-full ${
                        sede.is_open ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                  </span>
                  {sede.is_open ? 'Abierto' : 'Cerrado'}
                </span>
              </div>

              {sede.tagline && (
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                  {sede.tagline}
                </p>
              )}
            </div>
          </div>

          {(sede.opening_hours_text || sede.municipality || onOpenRecentOrders) && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                {sede.opening_hours_text && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-3 py-1">
                    <Clock className="h-3.5 w-3.5 text-slate-500" />
                    {sede.opening_hours_text}
                  </span>
                )}
                {sede.municipality && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-3 py-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-500" />
                    {sede.municipality}
                  </span>
                )}
              </div>

              {onOpenRecentOrders && (
                <button
                  type="button"
                  onClick={onOpenRecentOrders}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition-all hover:bg-slate-50 active:scale-95"
                >
                  <History className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  Mis pedidos
                </button>
              )}
            </div>
          )}

          {!sede.is_open && (
            <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              Estamos cerrados en este momento. Puedes explorar el menú, pero no es posible confirmar pedidos hasta que abramos.
            </div>
          )}
        </div>
      </header>
    </>
  );
}
