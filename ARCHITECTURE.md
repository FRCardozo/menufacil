# Arquitectura del Sistema — PWA de Pedidos Marca Blanca

> Documento vivo. Debe leerse y actualizarse al cierre de cada sprint.

## 1. Stack Tecnológico

- **Frontend:** React 18 (`react@^18.3.1`, `react-dom@^18.3.1`) + TypeScript (`~5.7.2`)
- **Bundler y PWA:** Vite 6 (`vite@^6.2.0`, `@vitejs/plugin-react`, `vite-plugin-pwa` + Workbox) con code splitting vía `React.lazy` + `Suspense`, manifest instalable (`standalone`, `es-CO`) y caché offline
- **Estilos:** Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite`) con variables CSS dinámicas (`--brand-primary`), animaciones nativas CSS (`shimmer`, `sheetSlideUp`, `barSlideUp`, `fadeIn`) y micro-interacciones táctiles
- **Enrutamiento:** `react-router-dom`
  - Público: `/` y `/:sedeSlug` (`CatalogPage`), `/pedido/:orderId` (`OrderTrackingPage`)
  - Operativo `/admin/*`: `/admin/login` (`AdminLoginPage`), `/admin` (`AdminOrdersPage`), `/admin/menu` (`AdminMenuPage`), `/admin/metricas` (`AdminMetricsPage`), `/admin/negocio` (`AdminSettingsPage`) bajo `AdminLayout`
- **Estado global:** `zustand` con persistencia en `localStorage` (`menufacil-cart-storage`)
- **Formularios y validación:** `react-hook-form`, `zod`, `@hookform/resolvers` (lazy-loaded dentro de `CheckoutForm`)
- **Iconografía:** `lucide-react`
- **Pruebas:** `vitest` + `jsdom` para lógica determinista de dominio
- **Despliegue:** Vercel (`vercel.json` con rewrites SPA y headers para `sw.js`, `manifest.webmanifest` e iconos)
- **Backend / BaaS:** Supabase (`@supabase/supabase-js`) con Auth (`persistSession: true`), PostgreSQL, Realtime, Storage (`menu-assets`) y funciones RPC atómicas
- **Audio / Multimedia:** Web Audio API para alertas sonoras en cocina sin archivos externos y HTML5 Canvas para compresión automática de imágenes a WebP (máx. 800px, calidad 0.8)

---

## 2. Reglas de Contrato (Marca Blanca)

1. Todo el branding (`name`, `tagline`, `logo_url`, `banner_url`, `primary_color`, `whatsapp_phone`, `delivery_zones`, `nequi_number`, `daviplata_number`), categorías y productos provienen dinámicamente de Supabase.
2. Moneda en pesos colombianos (`COP`) sin decimales (ej. `$13.000`) y español de Colombia.
3. No inventar ni modificar tablas ni RPCs en el cliente.
4. En `create_order_atomic`, `p_items[].selected_extras` envía únicamente los nombres (`string[]`) de los extras; el servidor valida y calcula precios.

---

## 3. Esquema de Tablas en Supabase (PostgreSQL)

### `sedes`
- `id`, `slug`, `name`, `tagline`, `municipality`, `whatsapp_phone`, `order_prefix`, `logo_url`, `banner_url`, `primary_color`, `is_open`, `opening_hours_text`, `google_maps_review_url`, `delivery_zones`, `nequi_number`, `daviplata_number`, `created_at`

### `categories`
- `id`, `sede_id`, `name`, `slug`, `default_quick_notes`, `sort_order`, `is_active`, `created_at`

### `products`
- `id`, `sede_id`, `category_id`, `name`, `description`, `price`, `cost_estimated`, `image_url`, `quick_notes`, `extras`, `stock_quantity`, `low_stock_threshold`, `track_inventory`, `is_active`, `is_featured`, `sort_order`, `created_at`, `updated_at`

### `order_tracking`
- `order_id`, `sede_id`, `order_number`, `delivery_type`, `status`, `updated_at`

### `analytics_events`
- `id`, `sede_id`, `session_id`, `event_name`, `product_id`, `order_id`, `metadata`, `created_at`

### `staff_users`
- `id`, `sede_id`, `role`, `full_name`, `is_active`, `created_at`

### Otras tablas y Storage del dominio
- `customers` — Clientes registrados y consentimiento Ley 1581 de 2012.
- `orders` — Cabecera de pedidos confirmados.
- `order_items` — Líneas de producto, extras seleccionados y notas.
- `inventory_movements` — Movimientos de inventario asociados a productos/pedidos.
- `order_feedback` — Calificaciones y comentarios posteriores a la entrega.
- Bucket público `menu-assets` en Supabase Storage — Imágenes optimizadas a WebP para productos y branding de sedes.

---

## 4. Funciones RPC en Supabase

1. **`create_order_atomic(p_sede_id, p_idempotency_key, p_customer_name, p_customer_phone, p_delivery_type, p_neighborhood, p_delivery_address, p_delivery_notes, p_payment_method, p_cash_change_for, p_data_consent, p_items, p_session_id)`**
   - Crea el pedido de forma atómica e idempotente, valida precios/extras en el servidor y descuenta inventario cuando aplica.
2. **`get_order_tracking_details(p_order_id)`**
   - Retorna el detalle completo del pedido, sede, ítems e historial/estado de `order_tracking`.
3. **`update_order_status_safe(p_order_id, p_new_status, p_cancellation_reason)`**
   - Actualización segura del estado de un pedido desde el panel operativo `/admin`.
4. **`get_recent_orders_by_phone(p_sede_id, p_phone)`**
   - Retorna JSONB array con los últimos 5 pedidos del cliente e ítems con estado `is_active` y `current_price`.
5. **`submit_order_feedback(p_order_id, p_rating, p_taste_rating, p_speed_rating, p_comment, p_redirected_to_maps)`**
   - Registra calificación y reseña del cliente sobre un pedido entregado (e inserta `feedback_submitted` en `analytics_events`).

---

## 5. Estructura Actual de Carpetas

```text
menufacil/
├── public/
│   ├── icons/
│   │   ├── icon-192x192.png
│   │   ├── icon-512x512.png
│   │   └── icon-maskable-512x512.png
│   ├── favicon.svg
│   └── og-image.png
├── src/
│   ├── components/
│   │   ├── CartDrawer.tsx
│   │   ├── CategoryBar.tsx
│   │   ├── CheckoutForm.tsx
│   │   ├── ProductCard.tsx
│   │   ├── ProductSheet.tsx
│   │   ├── RecentOrdersSheet.tsx
│   │   ├── SedeHeader.tsx
│   │   └── WhatsAppFab.tsx
│   ├── hooks/
│   │   └── useAnalytics.ts
│   ├── lib/
│   │   ├── format.ts
│   │   ├── imageUpload.ts
│   │   ├── orderHelpers.ts
│   │   ├── session.ts
│   │   ├── sound.ts
│   │   └── supabase.ts
│   ├── pages/
│   │   ├── admin/
│   │   │   ├── AdminLayout.tsx
│   │   │   ├── AdminLoginPage.tsx
│   │   │   ├── AdminMenuPage.tsx
│   │   │   ├── AdminMetricsPage.tsx
│   │   │   ├── AdminOrdersPage.tsx
│   │   │   └── AdminSettingsPage.tsx
│   │   ├── CatalogPage.tsx
│   │   └── OrderTrackingPage.tsx
│   ├── store/
│   │   └── cartStore.ts
│   ├── types/
│   │   └── database.ts
│   ├── App.tsx
│   ├── index.css
│   ├── main.tsx
│   └── vite-env.d.ts
├── tests/
│   ├── cartStore.test.ts
│   ├── formatAndTotals.test.ts
│   └── orderTransitionsAndWhatsApp.test.ts
├── .env.example
├── ARCHITECTURE.md
├── PROJECT_STATUS.md
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vercel.json
├── vite.config.ts
└── vitest.config.ts
```
