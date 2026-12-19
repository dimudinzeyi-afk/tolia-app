import { supabase } from './supabase';

export interface CourierLiveLocation {
  id: string;
  full_name: string | null;
  phone: string | null;
  delivery_zone: string | null;
  lat: number | null;
  lng: number | null;
  location_accuracy_m: number | null;
  location_updated_at: string | null;
  location_sharing: boolean;
}

export interface GpsStatusInfo {
  active: boolean;
  lat?: number;
  lng?: number;
  accuracy?: number;
  error?: string;
}

const MIN_PUSH_INTERVAL_MS = 5000;

export function startCourierLocationBroadcast(
  userId: string,
  onStatus: (info: GpsStatusInfo) => void
): () => void {
  const isSecure =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (!isSecure) {
    onStatus({
      active: false,
      error: 'Le GPS navigateur exige HTTPS (ou localhost).',
    });
    return () => {};
  }

  if (!('geolocation' in navigator)) {
    onStatus({ active: false, error: 'GPS non supporté sur cet appareil.' });
    return () => {};
  }

  let lastPushMs = 0;
  let stopped = false;

  const pushCoords = async (latitude: number, longitude: number, accuracy: number) => {
    if (stopped) return;
    const now = Date.now();
    lastPushMs = now;

    const { error } = await supabase
      .from('profiles')
      .update({
        lat: latitude,
        lng: longitude,
        location_accuracy_m: accuracy,
        location_sharing: true,
        location_updated_at: new Date(now).toISOString(),
      })
      .eq('id', userId);

    if (error && !stopped) {
      onStatus({
        active: false,
        error: `Échec envoi GPS : ${error.message}`,
      });
    }
  };

  void supabase
    .from('profiles')
    .update({ location_sharing: true, location_updated_at: new Date().toISOString() })
    .eq('id', userId);

  // 1) Position immédiate au clic
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (stopped) return;
      const { latitude, longitude, accuracy } = pos.coords;
      onStatus({ active: true, lat: latitude, lng: longitude, accuracy });
      void pushCoords(latitude, longitude, accuracy);
    },
    (err) => {
      if (stopped) return;
      onStatus({
        active: false,
        error:
          err.code === err.PERMISSION_DENIED
            ? 'Autorisation GPS refusée.'
            : `Position initiale impossible : ${err.message}`,
      });
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
  );

  // 2) Suivi continu
  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (stopped) return;
      const { latitude, longitude, accuracy } = pos.coords;
      onStatus({ active: true, lat: latitude, lng: longitude, accuracy });

      if (Date.now() - lastPushMs >= MIN_PUSH_INTERVAL_MS) {
        void pushCoords(latitude, longitude, accuracy);
      }
    },
    (err) => {
      if (stopped) return;
      onStatus({
        active: false,
        error:
          err.code === err.PERMISSION_DENIED
            ? 'Autorisation GPS refusée dans le navigateur.'
            : `Erreur suivi GPS : ${err.message}`,
      });
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
  );

  return () => {
    stopped = true;
    navigator.geolocation.clearWatch(watchId);
    void supabase
      .from('profiles')
      .update({ location_sharing: false })
      .eq('id', userId);
  };
}

export function subscribeCourierLocations(
  onChange: (rows: CourierLiveLocation[]) => void
): () => void {
  const fetchCouriers = async () => {
    const { data } = await supabase
      .from('profiles')
      .select(
        'id, full_name, phone, delivery_zone, lat, lng, location_accuracy_m, location_updated_at, location_sharing'
      )
      .eq('role', 'courier');

    if (data) {
      onChange(data as CourierLiveLocation[]);
    }
  };

  void fetchCouriers();

  const channel = supabase
    .channel('tolia-courier-live-locations')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'profiles',
        filter: 'role=eq.courier',
      },
      () => {
        void fetchCouriers();
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
