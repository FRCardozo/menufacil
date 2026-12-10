export type DeliveryZone =
  | string
  | {
      name: string;
      fee?: number;
      delivery_fee?: number;
      estimated_time?: string;
      is_active?: boolean;
    };

export interface Sede {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  municipality: string | null;
  whatsapp_phone: string | null;
  order_prefix: string | null;
  logo_url: string | null;
  banner_url: string | null;
  primary_color: string | null;
  is_open: boolean;
  opening_hours_text: string | null;
  google_maps_review_url: string | null;
  delivery_zones: DeliveryZone[] | null;
  nequi_number: string | null;
  daviplata_number: string | null;
  created_at: string;
}

export interface Category {
  id: string;
  sede_id: string;
  name: string;
  slug: string;
  default_quick_notes: string[] | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface ProductExtra {
  name: string;
  price: number;
}

export interface Product {
  id: string;
  sede_id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  cost_estimated: number | null;
  image_url: string | null;
  quick_notes: string[] | null;
  extras: ProductExtra[] | null;
  stock_quantity: number | null;
  low_stock_threshold: number | null;
  track_inventory: boolean;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  sede_id: string | null;
  name: string;
  phone: string;
  neighborhood?: string | null;
  delivery_address?: string | null;
  data_consent: boolean;
  data_consent_at?: string | null;
  created_at: string;
}

export type DeliveryType = 'domicilio' | 'retiro';

export type PaymentMethod =
  | 'efectivo'
  | 'nequi'
  | 'daviplata'
  | 'wompi'
  | 'mercadopago';

export type OrderStatus =
  | 'received'
  | 'preparing'
  | 'ready'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled';

export interface Order {
  id: string;
  sede_id: string;
  customer_id: string | null;
  order_number: string;
  status: OrderStatus | string;
  delivery_type: DeliveryType | string;
  customer_name: string;
  customer_phone: string;
  neighborhood: string | null;
  delivery_address: string | null;
  delivery_notes: string | null;
  payment_method: PaymentMethod | string;
  cash_change_for: number | null;
  subtotal: number;
  delivery_fee: number;
  total: number;
  data_consent: boolean;
  idempotency_key: string;
  session_id: string | null;
  cancellation_reason?: string | null;
  preparing_at?: string | null;
  dispatched_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface OrderWithItems extends Order {
  order_items?: OrderItem[];
}

export interface StaffUser {
  id: string;
  sede_id: string | null;
  role: 'super_admin' | 'admin' | 'staff' | string;
  full_name: string | null;
  is_active: boolean;
  created_at: string;
}

export interface UpdateOrderStatusSafeParams {
  p_order_id: string;
  p_new_status: string;
  p_cancellation_reason: string | null;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  notes: string | null;
  selected_extras: ProductExtra[] | string[] | null;
  extras_total?: number;
  line_total: number;
  created_at?: string;
}

export interface OrderTracking {
  order_id: string;
  sede_id: string;
  order_number: string;
  delivery_type: DeliveryType | string;
  status: OrderStatus | string;
  updated_at: string;
}

export interface InventoryMovement {
  id: string;
  sede_id: string;
  product_id: string;
  order_id: string | null;
  quantity_delta: number;
  reason: string;
  created_at: string;
}

export interface OrderFeedback {
  id: string;
  order_id: string;
  sede_id: string;
  rating: number;
  taste_rating?: number | null;
  speed_rating?: number | null;
  comment: string | null;
  redirected_to_maps?: boolean;
  created_at: string;
}

export type AnalyticsEventName =
  | 'page_view'
  | 'view_product'
  | 'add_to_cart'
  | 'checkout_start'
  | 'order_created'
  | 'order_status_changed'
  | 'feedback_submitted'
  | 'repeat_order_click'
  | 'maps_review_click';

export interface AnalyticsEvent {
  id?: string;
  sede_id: string;
  session_id: string;
  event_name: AnalyticsEventName | string;
  product_id?: string | null;
  order_id?: string | null;
  metadata: Record<string, unknown>;
  created_at?: string;
}

export interface CreateOrderItemPayload {
  product_id: string;
  quantity: number;
  notes: string | null;
  selected_extras: string[];
}

export interface CreateOrderAtomicParams {
  p_sede_id: string;
  p_idempotency_key: string;
  p_customer_name: string;
  p_customer_phone: string;
  p_delivery_type: DeliveryType;
  p_neighborhood: string | null;
  p_delivery_address: string | null;
  p_delivery_notes: string | null;
  p_payment_method: PaymentMethod;
  p_cash_change_for: number | null;
  p_data_consent: boolean;
  p_items: CreateOrderItemPayload[];
  p_session_id: string;
}

export interface OrderTrackingItemView {
  id?: string;
  product_id?: string;
  product_name?: string;
  name?: string;
  quantity: number;
  unit_price?: number;
  line_total?: number;
  total_price?: number;
  notes?: string | null;
  selected_extras?: ProductExtra[] | string[] | null;
}

export interface OrderTrackingDetailsRaw {
  order?: Partial<Order> & {
    id?: string;
    order_number?: string;
    status?: string;
    has_feedback?: boolean;
    cancellation_reason?: string | null;
    preparing_at?: string | null;
    dispatched_at?: string | null;
    delivered_at?: string | null;
  };
  sede?: Partial<Sede>;
  items?: OrderTrackingItemView[];
  order_items?: OrderTrackingItemView[];
  tracking?: OrderTracking[];
  tracking_history?: OrderTracking[];
  order_tracking?: OrderTracking[];
  has_feedback?: boolean;
  cancellation_reason?: string | null;
  preparing_at?: string | null;
  dispatched_at?: string | null;
  delivered_at?: string | null;
  // Respaldo plano si el RPC retorna fila directa
  id?: string;
  order_id?: string;
  order_number?: string;
  status?: string;
  delivery_type?: string;
  customer_name?: string;
  customer_phone?: string;
  neighborhood?: string | null;
  delivery_address?: string | null;
  delivery_notes?: string | null;
  payment_method?: string;
  cash_change_for?: number | null;
  subtotal?: number;
  delivery_fee?: number;
  total?: number;
  created_at?: string;
  updated_at?: string;
  sede_id?: string;
  sede_slug?: string;
  sede_name?: string;
  sede_whatsapp_phone?: string | null;
  sede_whatsapp?: string | null;
  sede_primary_color?: string | null;
  sede_logo_url?: string | null;
  sede_google_maps_review_url?: string | null;
  google_maps_review_url?: string | null;
}

export interface RecentOrderItem {
  product_id: string;
  product_name: string;
  quantity: number;
  selected_extras: string[] | ProductExtra[] | null;
  notes: string | null;
  is_active: boolean;
  current_price: number;
}

export interface RecentOrder {
  order_id: string;
  order_number: string;
  status: string;
  total: number;
  created_at: string;
  items: RecentOrderItem[];
}

export interface SubmitOrderFeedbackParams {
  p_order_id: string;
  p_rating: number;
  p_taste_rating: number | null;
  p_speed_rating: number | null;
  p_comment: string | null;
  p_redirected_to_maps: boolean;
}
