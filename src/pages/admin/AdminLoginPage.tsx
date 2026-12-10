import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [checkingSession, setCheckingSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Ingreso Operativo · Menú Digital';

    const checkExisting = async () => {
      if (!isSupabaseConfigured) {
        setCheckingSession(false);
        return;
      }
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          setCheckingSession(false);
          return;
        }

        const { data: staff, error } = await supabase
          .from('staff_users')
          .select('id, sede_id, role, full_name, is_active, created_at')
          .eq('id', user.id)
          .eq('is_active', true)
          .maybeSingle();

        if (error) {
          console.error(error.message, error.details);
          setCheckingSession(false);
          return;
        }

        if (staff) {
          navigate('/admin', { replace: true });
          return;
        }

        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // Ignorar fallo de verificación inicial
      } finally {
        setCheckingSession(false);
      }
    };

    void checkExisting();
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg('Falta configurar Supabase en el archivo .env.');
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg('Ingresa tu correo y contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

      if (authError || !authData.user) {
        if (authError) {
          console.error(authError.message);
        }
        setErrorMsg('Correo o contraseña incorrectos.');
        return;
      }

      const { data: staff, error: staffError } = await supabase
        .from('staff_users')
        .select('id, sede_id, role, full_name, is_active, created_at')
        .eq('id', authData.user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (staffError) {
        console.error(staffError.message, staffError.details);
        await supabase.auth.signOut({ scope: 'local' });
        setErrorMsg('No pudimos verificar tus permisos de acceso.');
        return;
      }

      if (!staff) {
        await supabase.auth.signOut({ scope: 'local' });
        setErrorMsg(
          'Acceso denegado: tu usuario no está activo en staff_users.'
        );
        return;
      }

      navigate('/admin', { replace: true });
    } catch {
      setErrorMsg('Error de conexión al iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-slate-50 px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs ring-1 ring-slate-200/80 active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al menú público
        </Link>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>

          <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900">
            Panel Operativo
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ingresa con tu cuenta de staff para gestionar pedidos, menú y sede.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMsg && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Correo electrónico
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operacion@tudominio.com"
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Contraseña
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-base font-bold text-white shadow-md transition-all hover:bg-slate-800 active:scale-[0.97] disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Verificando...
                </>
              ) : (
                'Ingresar al panel'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
