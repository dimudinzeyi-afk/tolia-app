import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Variables VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY manquantes dans .env.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type UserRole = 'client' | 'vendor' | 'courier' | 'admin';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type DispatchStatus =
  | 'unassigned'
  | 'pending_courier'
  | 'accepted'
  | 'declined'
  | 'no_courier';

export interface Profile {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: UserRole;
  commune: string | null;
  business_name: string | null;
  business_address: string | null;
  opening_time: string | null;
  closing_time: string | null;
  delivery_zone: string | null;
  logo_url: string | null;
  slogan: string | null;
  announcement_title: string | null;
  announcement_body: string | null;
  announcement_updated_at: string | null;
}

export interface VendorStorefront {
  id: string;
  business_name: string | null;
  business_address: string | null;
  commune: string | null;
  opening_time: string | null;
  closing_time: string | null;
  logo_url: string | null;
  slogan: string | null;
  announcement_title: string | null;
  announcement_body: string | null;
  announcement_updated_at: string | null;
}

export interface Meal {
  id: string;
  vendor_id: string;
  title: string;
  description: string | null;
  price_cdf: number;
  available: boolean;
  daily_quota: number;
  image_url: string | null;
}

export interface Order {
  id: string;
  client_id: string;
  vendor_id?: string | null;
  courier_id: string | null;
  commune: string;
  pickup_commune?: string | null;
  pickup_address?: string | null;
  delivery_address: string;
  delivery_window: string;
  payment_method: string;
  status: OrderStatus;
  dispatch_status?: DispatchStatus;
  delivery_fee_cdf: number;
  total_cdf: number;
  picked_up_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
}

export interface OrderMessage {
  id: string;
  order_id: string;
  sender_id: string;
  sender_role: string;
  body: string;
  is_no_courier_alert: boolean;
  created_at: string;
}

export const KINSHASA_COMMUNES = [
  'Gombe',
  'Ngaliema',
  'Limete',
  'Kalamu',
  'Mont-Ngafula',
  'Kasa-Vubu',
  'Bandalungwa',
  'Kinshasa',
  'Lingwala',
  'Lemba',
  'Matete',
  'Ngaba',
  'Selembao',
  'Bumbu',
  'Makala',
  'Kisenso',
  'Masina',
  'Ndjili',
  'Kimbanseke',
  'Nsele',
  'Maluku',
];

export async function getDeliveryFeeByRoute(
  pickupCommune: string,
  dropoffCommune: string
): Promise<{ feeCdf: number; etaMinutes: number }> {
  const cleanPickup = pickupCommune.trim() || 'Gombe';
  const cleanDropoff = dropoffCommune.trim() || 'Gombe';

  const { data } = await supabase
    .from('delivery_rates')
    .select('fee_cdf, eta_minutes')
    .eq('pickup_commune', cleanPickup)
    .eq('dropoff_commune', cleanDropoff)
    .maybeSingle();

  if (data && typeof data.fee_cdf === 'number') {
    return {
      feeCdf: data.fee_cdf,
      etaMinutes: data.eta_minutes ?? 35,
    };
  }

  const sameCommune =
    cleanPickup.toLowerCase() === cleanDropoff.toLowerCase();

  return {
    feeCdf: sameCommune ? 3000 : 6000,
    etaMinutes: sameCommune ? 25 : 45,
  };
}
