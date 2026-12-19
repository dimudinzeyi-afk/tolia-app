import { useEffect, useRef, useState } from 'react';
import {
  startCourierLocationBroadcast,
  subscribeCourierLocations,
  type CourierLiveLocation,
} from '../lib/liveLocation';

interface CourierLocationPanelProps {
  userId: string;
  role: string;
  onNotify: (type: 'error' | 'success', message: string) => void;
}

function formatAge(iso: string | null): string {
  if (!iso) return 'Jamais';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 10) return 'À l’instant';
  if (sec < 60) return `Il y a ${sec}s`;
  const min = Math.floor(sec / 60);
  return `Il y a ${min} min`;
}

export function CourierLocationPanel({
  userId,
  role,
  onNotify,
}: CourierLocationPanelProps) {
  const isCourier = role === 'courier';
  const isVendorOrAdmin = role === 'vendor' || role === 'admin';

  const [sharing, setSharing] = useState(false);
  const [coordsLabel, setCoordsLabel] = useState<string | null>(null);
  const [couriers, setCouriers] = useState<CourierLiveLocation[]>([]);
  const stopBroadcastRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isVendorOrAdmin) return;
    const unsubscribe = subscribeCourierLocations(setCouriers);
    return unsubscribe;
  }, [isVendorOrAdmin]);

  useEffect(() => {
    return () => {
      stopBroadcastRef.current?.();
      stopBroadcastRef.current = null;
    };
  }, []);

  function toggleSharing() {
    if (sharing) {
      stopBroadcastRef.current?.();
      stopBroadcastRef.current = null;
      setSharing(false);
      onNotify('success', 'Localisation désactivée.');
      return;
    }

    const stop = startCourierLocationBroadcast(userId, (info) => {
      if (info.error) {
        setSharing(false);
        onNotify('error', info.error);
        return;
      }
      setSharing(info.active);
      if (typeof info.lat === 'number' && typeof info.lng === 'number') {
        setCoordsLabel(
          `${info.lat.toFixed(5)}, ${info.lng.toFixed(5)} (±${Math.round(info.accuracy ?? 0)}m)`
        );
      }
    });

    stopBroadcastRef.current = stop;
    setSharing(true);
    onNotify('success', 'Localisation activée en direct.');
  }

  return (
    <div className="form-stack">
      {isCourier ? (
        <section className="card form-stack">
          <div className="row-between">
            <div>
              <h3 style={{ margin: 0 }}>Ma localisation en direct</h3>
              <small style={{ color: 'var(--muted)' }}>
                {sharing
                  ? coordsLabel || 'Transmission GPS active...'
                  : 'Désactivée — l’établissement ne voit pas ta position'}
              </small>
            </div>
            <button
              type="button"
              className={`btn btn--sm ${sharing ? '' : 'btn--primary'}`}
              style={
                sharing
                  ? { backgroundColor: '#dc2626', color: '#fff', borderColor: '#dc2626' }
                  : undefined
              }
              onClick={toggleSharing}
            >
              {sharing ? 'Couper GPS' : 'Allumer GPS'}
            </button>
          </div>
        </section>
      ) : null}

      {isVendorOrAdmin ? (
        <section className="card form-stack">
          <div className="row-between">
            <h3 style={{ margin: 0 }}>Position des livreurs en direct</h3>
            <span className="tag">
              {couriers.filter((c) => c.location_sharing && c.lat != null).length} actif(s)
            </span>
          </div>

          {couriers.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>
              Aucun livreur enregistré.
            </p>
          ) : (
            couriers.map((c) => {
              const hasCoords = c.location_sharing && c.lat != null && c.lng != null;
              const mapsUrl = hasCoords
                ? `https://www.google.com/maps?q=${c.lat},${c.lng}`
                : null;

              return (
                <div key={c.id} className="list-item">
                  <div>
                    <div className="row-gap">
                      <strong>{c.full_name || c.phone || c.id.slice(0, 8)}</strong>
                      <span
                        className="tag"
                        style={{
                          background: hasCoords ? 'rgba(22,163,74,0.14)' : 'var(--bg-soft)',
                          color: hasCoords ? '#15803d' : 'var(--muted)',
                        }}
                      >
                        {hasCoords ? 'GPS actif' : 'GPS coupé'}
                      </span>
                    </div>
                    <small style={{ color: 'var(--muted)' }}>
                      {c.delivery_zone ? `Zone ${c.delivery_zone} · ` : ''}
                      {hasCoords
                        ? `${c.lat!.toFixed(5)}, ${c.lng!.toFixed(5)} · ${formatAge(c.location_updated_at)}`
                        : 'En attente d’activation par le livreur'}
                    </small>
                  </div>

                  {mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--sm btn--primary"
                      style={{ textDecoration: 'none' }}
                    >
                      Carte
                    </a>
                  ) : null}
                </div>
              );
            })
          )}
        </section>
      ) : null}
    </div>
  );
}
