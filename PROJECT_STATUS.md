# Estado del Proyecto — PWA Pedidos Marca Blanca

> Documento vivo. Debe leerse y actualizarse al cierre de cada sprint.

## Estado Actual: Sprint 4 Completado — Lista para Producción

### Resumen del Sprint 4 (Cierre y Producción)
Se completaron las capacidades PWA instalables (manifest, iconos PNG `192x192` / `512x512` / maskable, `og-image.png` y caché offline Workbox), el tablero de métricas operativas en `/admin/metricas`, la suite de pruebas unitarias deterministas con Vitest y la configuración para despliegue SPA en Vercel.

### Tarea 1 — PWA Instalable + Iconos + Caché Offline + Vercel
- **`vite.config.ts` (`vite-plugin-pwa`):**
  - Web App Manifest generado (`display: "standalone"`, `start_url: "/"`, `lang: "es-CO"`, `name: "Menú Digital — Pedidos Directos"`, `short_name: "Menú Digital"`).
  - Workbox `generateSW` con `globPatterns` para activos estáticos y `runtimeCaching`: `NetworkFirst` (timeout 4s) para consultas de catálogo (`sedes`, `categories`, `products`) y `CacheFirst` para imágenes públicas de Supabase Storage (`/storage/v1/object/public/`).
  - Corregido tipado `url.toString()` en `urlPattern` para compatibilidad estricta con `tsconfig.node.json`.
- **Activos gráficos:**
  - `public/icons/icon-192x192.png`, `public/icons/icon-512x512.png`, `public/icons/icon-512x512-maskable.png`.
  - `public/og-image.png` (`1280x640`) para vista previa en WhatsApp y redes.
- **`index.html` y `vercel.json`:**
  - Etiquetas Open Graph (`og:type`, `og:locale`, `og:title`, `og:description`, `og:image`), Twitter Card, `apple-touch-icon` y `theme-color`.
  - `vercel.json` con rewrites SPA hacia `/index.html` y headers de caché adecuados para `sw.js`, `manifest.webmanifest` e `/icons/*`.

### Tarea 2 — Tablero de Métricas (`/admin/metricas`)
- **`src/pages/admin/AdminMetricsPage.tsx`:** Conectado vía `React.lazy` + `Suspense` en `src/App.tsx` bajo `/admin/metricas` y accesible desde la nueva pestaña **Métricas** en `src/pages/admin/AdminLayout.tsx`.
- Consulta por `sede.id` con selector de rango (**Hoy**, **Últimos 7 días**, **Últimos 30 días**):
  - KPIs: Ventas totales (COP), pedidos válidos, ticket promedio, tasa de cancelación (%) y calificación promedio (1-5 estrellas).
  - Tiempos promedio por etapa: preparación (`preparing_at - created_at`) y entrega/despacho (`delivered_at ?? dispatched_at - preparing_at`).
  - Ranking de productos más vendidos (unidades + ingresos COP).
  - Embudo de `analytics_events` (`page_view`, `add_to_cart`, `checkout_start`, `order_created`) y comentarios recientes de `order_feedback` resaltando alertas de 1 a 3 estrellas.

### Tarea 3 — Pruebas Deterministas con Vitest
- **`vitest.config.ts` y `package.json` (`"test": "vitest run"`):**
  - `src/lib/orderHelpers.ts`: helpers puros para totales, vueltas en efectivo, transiciones de estado y recibo WhatsApp.
  - `tests/formatAndTotals.test.ts` (4 pruebas): formato COP sin decimales, normalización de `delivery_zones`, totales con domicilio y vueltas en efectivo.
  - `tests/cartStore.test.ts` (4 pruebas): agregar ítems con extras/notas, fusión de duplicados, actualización de cantidades, rotación de `idempotency_key` y cambio de sede.
  - `tests/orderTransitionsAndWhatsApp.test.ts` (5 pruebas): normalización y transiciones `domicilio`/`retiro`, sanitización CO y generación de enlace `wa.me` con mensaje de recibo.

### Archivos creados y modificados en Sprint 4
- **Creados:**
  - `public/icons/icon-192x192.png`, `public/icons/icon-512x512.png`, `public/icons/icon-512x512-maskable.png`, `public/og-image.png`
  - `src/lib/orderHelpers.ts`
  - `src/pages/admin/AdminMetricsPage.tsx`
  - `tests/cartStore.test.ts`, `tests/formatAndTotals.test.ts`, `tests/orderTransitionsAndWhatsApp.test.ts`
  - `vercel.json`, `vitest.config.ts`
- **Modificados:**
  - `package.json`, `vite.config.ts`, `index.html`, `src/App.tsx`, `src/types/database.ts`, `src/pages/admin/AdminLayout.tsx`, `ARCHITECTURE.md`, `PROJECT_STATUS.md`

### Verificación Final (Vitest + Build de Producción)
- **`npm test` (`vitest run`):** **3 archivos de prueba, 13/13 pruebas en verde** (`tests/orderTransitionsAndWhatsApp.test.ts` 5/5, `tests/formatAndTotals.test.ts` 4/4, `tests/cartStore.test.ts` 4/4).
- **`npm run build` (`tsc -b && vite build`):** **Exit code `0`**, sin errores ni advertencias:
  - Chunk inicial cliente (`dist/assets/index-7CUDX7YY.js`): **`480.24 kB`** (`138.11 kB` gzip) < `500 kB`.
  - Chunks lazy destacados: `AdminMetricsPage` (`13.35 kB`), `AdminSettingsPage` (`13.36 kB`), `AdminOrdersPage` (`16.45 kB`), `AdminLayout` (`16.79 kB`), `OrderTrackingPage` (`24.00 kB`), `AdminMenuPage` (`26.33 kB`), `CheckoutForm` (`106.97 kB`).
  - PWA generada: `dist/sw.js`, `dist/workbox-f641ca17.js`, `dist/registerSW.js`, `dist/manifest.webmanifest` (`precache 34 entries`, `857.21 KiB`).

---

## Historial de Sprints Anteriores (Resumen)
- **Sprint 1:** Base Vite + React 18 + TS + Tailwind v4, catálogo dinámico por sede, carrito Zustand, checkout atómico (`create_order_atomic`) y seguimiento (`/pedido/:orderId`).
- **Sprint 2:** Elevación visual, skeletons shimmer, destacados, lazy-loading y panel operativo `/admin` (`AdminOrdersPage`, `AdminMenuPage` con compresión WebP y `AdminSettingsPage`).
- **Sprint 3:** Trazabilidad multi-pedido en `localStorage`, recibo WhatsApp con link de seguimiento, sonido persistente en `/admin`, historial por celular (`get_recent_orders_by_phone`) con repetir en 1 clic, calificación post-entrega (`submit_order_feedback`) + embudo Google Maps y motivo de cancelación en vivo.
