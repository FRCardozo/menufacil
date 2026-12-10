import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { CatalogPage } from './pages/CatalogPage';

const OrderTrackingPage = lazy(() =>
  import('./pages/OrderTrackingPage').then((m) => ({
    default: m.OrderTrackingPage,
  }))
);
const AdminLoginPage = lazy(() =>
  import('./pages/admin/AdminLoginPage').then((m) => ({
    default: m.AdminLoginPage,
  }))
);
const AdminLayout = lazy(() =>
  import('./pages/admin/AdminLayout').then((m) => ({
    default: m.AdminLayout,
  }))
);
const AdminOrdersPage = lazy(() =>
  import('./pages/admin/AdminOrdersPage').then((m) => ({
    default: m.AdminOrdersPage,
  }))
);
const AdminMenuPage = lazy(() =>
  import('./pages/admin/AdminMenuPage').then((m) => ({
    default: m.AdminMenuPage,
  }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({
    default: m.AdminSettingsPage,
  }))
);
const AdminMetricsPage = lazy(() =>
  import('./pages/admin/AdminMetricsPage').then((m) => ({
    default: m.AdminMetricsPage,
  }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50">
      <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<CatalogPage />} />
          <Route path="/pedido/:orderId" element={<OrderTrackingPage />} />

          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminOrdersPage />} />
            <Route path="menu" element={<AdminMenuPage />} />
            <Route path="metricas" element={<AdminMetricsPage />} />
            <Route path="negocio" element={<AdminSettingsPage />} />
          </Route>

          <Route path="/:sedeSlug" element={<CatalogPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
