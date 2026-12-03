export interface WebsiteSettings {
  id: number;
  business_name: string;
  tagline: string;
  logo_url: string;
  hero_image_url: string;
  hero_headline: string;
  hero_subheadline: string;
  cta_label: string;
  primary_color: string;
  accent_color: string;
  surface_color: string;
  contact_phone: string;
  contact_email: string;
  business_location?: string;
  support_hours: string;
  meta_pixel_id: string;
  ga_measurement_id: string;
  privacy_notice: string;
  compliance_disclaimer: string;
  admin_whatsapp_number?: string;
  whatsapp_chat_phone?: string;
}

export interface DeliverySettings {
  domestic_delivery_enabled: number;
  international_delivery_enabled: number;
  pickup_enabled: number;
  pickup_hub_label: string;
  pickup_instructions: string;
  private_pickup_address?: string;
  default_fee_note: string;
}

export interface ProductInfo {
  id: number;
  name: string;
  description: string;
  ingredients: string;
  manufacturer_details: string;
  intended_use: string;
  instructions: string;
  warnings: string;
  regulatory_info: string;
}

export interface PackageItem {
  id: number;
  product_id: number;
  code: string;
  slug: string;
  name: string;
  subtitle: string;
  price_tzs: number;
  image_url: string;
  details: string;
  dosage_duration: string;
  emergency_phone: string;
  active: number;
  sort_order: number;
}

export interface PaymentMethod {
  id: number;
  provider_name: string;
  method_type: 'mobile_money' | 'bank' | 'other';
  account_number: string;
  account_holder_name: string;
  bank_name: string;
  bank_branch: string;
  instructions: string;
  reference_required: number;
  active: number;
}

export interface TransportCompany {
  id: number;
  name: string;
  provider_type: string;
  scope: 'domestic' | 'international';
  coverage_json: string;
  contact_phone: string;
  contact_info: string;
  fee_type: 'fixed' | 'quote';
  fixed_fee_tzs: number | null;
  fee_notes: string;
  enabled: number;
}

export interface TanzaniaRegion {
  id: number;
  code: string;
  name: string;
  zone: string;
  districts: string[];
}

export interface CountryOption {
  iso_code: string;
  name: string;
  phone_code: string;
}

export interface OrderRecord {
  id: number;
  order_number: string;
  tracking_token: string;
  customer_id: number;
  customer_name?: string;
  customer_phone?: string;
  customer_whatsapp_phone?: string;
  customer_alt_phone?: string;
  customer_email?: string;
  location_scope: 'tanzania' | 'international';
  country_code: string;
  country_name: string;
  region_name: string;
  district_name: string;
  state_province: string;
  city: string;
  postal_code: string;
  specific_location: string;
  fulfillment_method: 'delivery' | 'pickup';
  transport_company_id: number | null;
  transport_company_name: string;
  pickup_collector_type: 'self' | 'other' | null;
  collector_name: string;
  collector_phone: string;
  pickup_location_choice: string;
  package_id: number;
  package_name: string;
  package_price_tzs: number;
  delivery_fee_tzs: number | null;
  delivery_fee_pending: number;
  total_payable_tzs: number;
  payment_status: 'AWAITING_PAYMENT' | 'AWAITING_VERIFICATION' | 'VERIFIED_PAID' | 'REJECTED' | 'REFUNDED';
  order_status: 'NEW' | 'CONFIRMED' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  payment_method_id: number | null;
  payment_method_name: string;
  rejection_reason: string;
  more_info_request: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  evidence_count?: number;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppDispatchResult {
  mode: 'whatsapp_cloud_api' | 'whatsapp_click_to_chat' | 'not_configured';
  delivered: boolean;
  adminPhone?: string;
  clickToChatUrl?: string;
  evidenceImageUrl?: string;
  messagePreview: string;
  detail: string;
}

export interface CustomerNotificationResult {
  whatsappMode: 'whatsapp_cloud_api' | 'whatsapp_click_to_chat' | 'disabled' | 'no_phone';
  whatsappDelivered: boolean;
  whatsappPhone: string;
  whatsappUrl?: string;
  messageBody: string;
  detail: string;
  results: Array<{ channel: string; status: string; detail: string }>;
}

export interface TestimonialItem {
  id: number;
  author_name: string;
  author_location: string;
  package_name: string;
  media_type: 'image' | 'video' | 'audio';
  media_url: string;
  caption: string;
  active: number;
  sort_order: number;
  created_at: string;
}

export interface CustomerUser {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  whatsappPhone: string;
  authProvider: 'email' | 'google';
  emailVerified: boolean;
}

export interface CampaignLinkItem {
  id: number;
  user_id: number | null;
  title: string;
  slug_code: string;
  target_path: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  clicks_count: number;
  created_at: string;
  creator_name?: string;
  creator_email?: string;
}
export interface AdminNotificationItem {
  id: number;
  order_id: number | null;
  order_number: string;
  event_type: string;
  title: string;
  body: string;
  url: string;
  is_read: number;
  created_at: string;
}

export interface InitialAdminDashboardData {
  overview: {
    metrics: Record<string, number>;
    recentOrders: OrderRecord[];
  };
  notifications: AdminNotificationItem[];
  unreadCount: number;
  product?: ProductInfo | null;
  products?: ProductInfo[];
  packages?: PackageItem[];
}
