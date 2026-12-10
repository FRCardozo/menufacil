import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  Store,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  isValidHexColor,
  normalizeDeliveryZones,
  type NormalizedZone,
} from '../../lib/format';
import { uploadMenuAsset } from '../../lib/imageUpload';
import type { Sede } from '../../types/database';
import { useAdminContext } from './AdminLayout';

const SEDE_SELECT_FIELDS =
  'id, slug, name, tagline, municipality, whatsapp_phone, order_prefix, logo_url, banner_url, primary_color, is_open, opening_hours_text, google_maps_review_url, delivery_zones, nequi_number, daviplata_number, created_at';

export function AdminSettingsPage() {
  const { sede, setSede } = useAdminContext();

  const [name, setName] = useState(sede.name);
  const [tagline, setTagline] = useState(sede.tagline ?? '');
  const [orderPrefix, setOrderPrefix] = useState(sede.order_prefix ?? '');
  const [primaryColor, setPrimaryColor] = useState(
    isValidHexColor(sede.primary_color) ?? '#e11d48'
  );
  const [logoUrl, setLogoUrl] = useState(sede.logo_url ?? '');
  const [bannerUrl, setBannerUrl] = useState(sede.banner_url ?? '');
  const [whatsappPhone, setWhatsappPhone] = useState(sede.whatsapp_phone ?? '');
  const [openingHoursText, setOpeningHoursText] = useState(
    sede.opening_hours_text ?? ''
  );
  const [googleMapsReviewUrl, setGoogleMapsReviewUrl] = useState(
    sede.google_maps_review_url ?? ''
  );
  const [nequiNumber, setNequiNumber] = useState(sede.nequi_number ?? '');
  const [daviplataNumber, setDaviplataNumber] = useState(
    sede.daviplata_number ?? ''
  );
  const [zones, setZones] = useState<NormalizedZone[]>(() =>
    normalizeDeliveryZones(sede.delivery_zones)
  );

  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setName(sede.name);
    setTagline(sede.tagline ?? '');
    setOrderPrefix(sede.order_prefix ?? '');
    setPrimaryColor(isValidHexColor(sede.primary_color) ?? '#e11d48');
    setLogoUrl(sede.logo_url ?? '');
    setBannerUrl(sede.banner_url ?? '');
    setWhatsappPhone(sede.whatsapp_phone ?? '');
    setOpeningHoursText(sede.opening_hours_text ?? '');
    setGoogleMapsReviewUrl(sede.google_maps_review_url ?? '');
    setNequiNumber(sede.nequi_number ?? '');
    setDaviplataNumber(sede.daviplata_number ?? '');
    setZones(normalizeDeliveryZones(sede.delivery_zones));
  }, [sede]);

  const handleUploadBrandingImage = async (
    file: File,
    target: 'logo' | 'banner'
  ) => {
    setErrorMsg(null);
    if (target === 'logo') setUploadingLogo(true);
    else setUploadingBanner(true);

    try {
      const publicUrl = await uploadMenuAsset({
        file,
        sedeId: sede.id,
        folder: 'branding',
        maxWidth: target === 'logo' ? 512 : 800,
      });
      if (target === 'logo') setLogoUrl(publicUrl);
      else setBannerUrl(publicUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo subir la imagen.'
      );
    } finally {
      if (target === 'logo') setUploadingLogo(false);
      else setUploadingBanner(false);
    }
  };

  const handleAddZone = () => {
    const cleanName = newZoneName.trim();
    const numericFee = Number(newZoneFee || '0');
    if (!cleanName || !Number.isFinite(numericFee)) return;

    setZones((prev) => [
      ...prev,
      { name: cleanName, fee: Math.max(0, Math.round(numericFee)) },
    ]);
    setNewZoneName('');
    setNewZoneFee('');
  };

  const handleZoneChange = (
    idx: number,
    field: 'name' | 'fee',
    value: string
  ) => {
    setZones((prev) =>
      prev.map((z, i) => {
        if (i !== idx) return z;
        if (field === 'name') return { ...z, name: value };
        const parsed = Number(value || '0');
        return {
          ...z,
          fee: Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0,
        };
      })
    );
  };

  const handleRemoveZone = (idx: number) => {
    setZones((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedBanner(false);

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('El nombre del negocio es obligatorio.');
      return;
    }

    const validColor = isValidHexColor(primaryColor) ?? '#e11d48';
    const cleanZones = zones
      .map((z) => ({
        name: z.name.trim(),
        fee: Math.max(0, Math.round(Number(z.fee) || 0)),
      }))
      .filter((z) => z.name.length > 0);

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('sedes')
        .update({
          name: cleanName,
          tagline: tagline.trim() || null,
          order_prefix: orderPrefix.trim().toUpperCase() || null,
          primary_color: validColor,
          logo_url: logoUrl.trim() || null,
          banner_url: bannerUrl.trim() || null,
          whatsapp_phone: whatsappPhone.trim() || null,
          opening_hours_text: openingHoursText.trim() || null,
          google_maps_review_url: googleMapsReviewUrl.trim() || null,
          nequi_number: nequiNumber.trim() || null,
          daviplata_number: daviplataNumber.trim() || null,
          delivery_zones: cleanZones,
        })
        .eq('id', sede.id)
        .select(SEDE_SELECT_FIELDS)
        .single();

      if (error) {
        console.error(error.message, error.details);
        setErrorMsg(error.message);
        return;
      }

      setSede(data as Sede);
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 3500);
    } catch {
      setErrorMsg('Error de conexión al guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 pb-6">
      <div>
        <h1 className="text-xl font-black tracking-tight text-slate-900">
          Marca Blanca y Negocio
        </h1>
        <p className="text-xs font-medium text-slate-500">
          Personaliza la identidad visual, pagos y barrios de {sede.name}
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800 animate-fade-in">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>Cambios guardados y publicados en tiempo real.</span>
        </div>
      )}

      {/* Identidad y Branding */}
      <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
          Identidad Visual
        </h2>

        {/* Banner */}
        <div>
          <span className="block text-xs font-bold uppercase text-slate-600">
            Banner de portada
          </span>
          <div className="relative mt-1.5 h-32 w-full overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
            {bannerUrl ? (
              <img
                src={bannerUrl}
                alt="Banner de sede"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-400">
                <ImageIcon className="h-8 w-8" />
              </div>
            )}

            <label className="absolute right-3 bottom-3 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-white/95 px-3 text-xs font-bold text-slate-800 shadow-md backdrop-blur-xs active:scale-95">
              {uploadingBanner ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              {uploadingBanner ? 'Subiendo...' : 'Cambiar banner'}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadBrandingImage(file, 'banner');
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Logo */}
        <div className="flex items-center gap-3.5">
          <div className="relative h-18 w-18 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Logo"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-400">
                <Store className="h-7 w-7" />
              </div>
            )}
          </div>

          <div>
            <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 active:scale-95">
              {uploadingLogo ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              {uploadingLogo ? 'Subiendo logo...' : 'Cambiar logo'}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadBrandingImage(file, 'logo');
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
            <p className="mt-1 text-[11px] text-slate-500">
              Optimizado automáticamente a WebP en menu-assets.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600">
              Nombre del negocio *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600">
              Prefijo de pedidos
            </label>
            <input
              type="text"
              maxLength={8}
              value={orderPrefix}
              onChange={(e) => setOrderPrefix(e.target.value.toUpperCase())}
              placeholder="Ej. MIC"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-mono uppercase focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold uppercase text-slate-600">
              Tagline / Descripción corta
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Ej. Las mejores bebidas artesanales de la ciudad"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold uppercase text-slate-600">
              Color principal (Marca)
            </label>
            <div className="mt-1.5 flex items-center gap-3">
              <input
                type="color"
                aria-label="Selector de color"
                value={isValidHexColor(primaryColor) ?? '#e11d48'}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="h-11 w-14 cursor-pointer rounded-xl border border-slate-200 bg-white p-1"
              />
              <input
                type="text"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                placeholder="#e11d48"
                className="h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-mono focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Contacto y Pagos */}
      <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
          Contacto, Horarios y Pagos
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600">
              WhatsApp de pedidos
            </label>
            <input
              type="tel"
              value={whatsappPhone}
              onChange={(e) => setWhatsappPhone(e.target.value)}
              placeholder="573001234567"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600">
              Horario visible
            </label>
            <input
              type="text"
              value={openingHoursText}
              onChange={(e) => setOpeningHoursText(e.target.value)}
              placeholder="Lun - Dom · 2:00 PM - 11:00 PM"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600">
              Número Nequi
            </label>
            <input
              type="tel"
              value={nequiNumber}
              onChange={(e) => setNequiNumber(e.target.value)}
              placeholder="3001234567"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600">
              Número Daviplata
            </label>
            <input
              type="tel"
              value={daviplataNumber}
              onChange={(e) => setDaviplataNumber(e.target.value)}
              placeholder="3001234567"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold uppercase text-slate-600">
              Enlace reseñas Google Maps
            </label>
            <input
              type="url"
              value={googleMapsReviewUrl}
              onChange={(e) => setGoogleMapsReviewUrl(e.target.value)}
              placeholder="https://g.page/r/..."
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Zonas de entrega */}
      <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div>
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
            Barrios y Tarifas de Domicilio (COP)
          </h2>
          <p className="text-xs text-slate-500">
            Aparecen dinámicamente en el selector de barrios del checkout.
          </p>
        </div>

        {zones.length > 0 && (
          <div className="space-y-2">
            {zones.map((zone, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={zone.name}
                  onChange={(e) =>
                    handleZoneChange(idx, 'name', e.target.value)
                  }
                  placeholder="Barrio"
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold focus:border-slate-900 focus:bg-white focus:outline-none"
                />
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={zone.fee}
                  onChange={(e) => handleZoneChange(idx, 'fee', e.target.value)}
                  placeholder="Tarifa"
                  className="h-10 w-24 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-sm font-bold focus:border-slate-900 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveZone(idx)}
                  aria-label="Eliminar barrio"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 active:scale-90"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
          <input
            type="text"
            value={newZoneName}
            onChange={(e) => setNewZoneName(e.target.value)}
            placeholder="Nuevo barrio..."
            className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
          />
          <input
            type="number"
            min="0"
            step="500"
            value={newZoneFee}
            onChange={(e) => setNewZoneFee(e.target.value)}
            placeholder="Tarifa COP"
            className="h-10 w-28 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddZone}
            className="flex h-10 items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Agregar
          </button>
        </div>
      </section>

      <button
        type="submit"
        disabled={saving || uploadingLogo || uploadingBanner}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-extrabold text-white shadow-lg transition-all hover:brightness-95 active:scale-[0.97] disabled:opacity-50"
        style={{ backgroundColor: 'var(--brand-primary)' }}
      >
        {saving ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            Guardando...
          </>
        ) : (
          <>
            <Save className="h-5 w-5" />
            Guardar cambios de sede
          </>
        )}
      </button>
    </form>
  );
}
