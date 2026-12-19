import { useEffect, useState } from 'react';
import {
  supabase,
  type Order,
  type OrderMessage,
  type OrderStatus,
} from '../lib/supabase';

interface CourierLocationInfo {
  id: string;
  full_name: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  location_sharing: boolean;
  location_updated_at: string | null;
}

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'pending', label: 'Reçue' },
  { status: 'confirmed', label: 'Validée' },
  { status: 'preparing', label: 'Cuisine' },
  { status: 'out_for_delivery', label: 'En route' },
  { status: 'delivered', label: 'Livrée' },
];

function formatCDF(amount: number): string {
  return `${amount.toLocaleString('fr-CD')} CDF`;
}

function formatAge(iso: string | null): string {
  if (!iso) return 'Jamais';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 10) return 'À l’instant';
  if (sec < 60) return `Il y a ${sec}s`;
  const min = Math.floor(sec / 60);
  return `Il y a ${min} min`;
}

function dispatchBadge(status?: string): { text: string; color: string; bg: string } {
  switch (status) {
    case 'accepted':
      return { text: 'Livreur assigné', color: '#15803d', bg: 'rgba(22,163,74,0.14)' };
    case 'pending_courier':
      return {
        text: 'Recherche livreur...',
        color: '#b45309',
        bg: 'rgba(245,158,11,0.16)',
      };
    case 'declined':
      return {
        text: 'Livreur indisponible (nouvel essai)',
        color: '#dc2626',
        bg: 'rgba(220,38,38,0.12)',
      };
    case 'no_courier':
      return {
        text: 'Aucun livreur autour',
        color: '#dc2626',
        bg: 'rgba(220,38,38,0.14)',
      };
    default:
      return { text: 'En attente cuisine', color: '#57534e', bg: 'var(--bg-soft)' };
  }
}

export function OrderTrackingCard({
  initialOrder,
  initialMessages,
}: {
  initialOrder: Order;
  initialMessages: OrderMessage[];
}) {
  const [order, setOrder] = useState<Order>(initialOrder);
  const [messages, setMessages] = useState<OrderMessage[]>(initialMessages);
  const [courierLoc, setCourierLoc] = useState<CourierLocationInfo | null>(null);

  useEffect(() => {
    setOrder(initialOrder);
  }, [initialOrder]);

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    const channel = supabase
      .channel(`tolia-track-${order.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${order.id}`,
        },
        (payload) => {
          setOrder(payload.new as Order);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'order_messages',
          filter: `order_id=eq.${order.id}`,
        },
        (payload) => {
          const incoming = payload.new as OrderMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [order.id]);

  useEffect(() => {
    const courierId = order.courier_id;
    if (!courierId) {
      setCourierLoc(null);
      return;
    }

    let active = true;

    const loadCourier = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, phone, lat, lng, location_sharing, location_updated_at')
        .eq('id', courierId)
        .maybeSingle();

      if (active && data) {
        setCourierLoc(data as CourierLocationInfo);
      }
    };

    void loadCourier();

    const channel = supabase
      .channel(`tolia-courier-${order.id}-${courierId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${courierId}`,
        },
        (payload) => {
          if (active) {
            setCourierLoc(payload.new as CourierLocationInfo);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [order.id, order.courier_id]);

  const currentIdx = STEPS.findIndex((s) => s.status === order.status);
  const badge = dispatchBadge(order.dispatch_status);

  const hasLiveCoords =
    courierLoc &&
    courierLoc.location_sharing &&
    courierLoc.lat != null &&
    courierLoc.lng != null;

  const mapsUrl = hasLiveCoords
    ? `https://www.google.com/maps?q=${courierLoc.lat},${courierLoc.lng}`
    : null;

  return (
    <div className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="row-between">
        <div>
          <strong>#{order.id.slice(0, 8)}</strong> ·{' '}
          <span className="tag">{order.commune}</span>
        </div>
        <strong>{formatCDF(order.total_cdf)}</strong>
      </div>

      <div className="row-between" style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
        <span>
          {order.pickup_commune || 'Cuisine'} → {order.commune} · {order.delivery_window}
        </span>
        <span className="tag" style={{ background: badge.bg, color: badge.color }}>
          {badge.text}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${STEPS.length}, minmax(0, 1fr))`,
          gap: 6,
          marginTop: 4,
        }}
      >
        {STEPS.map((step, idx) => {
          const done = currentIdx >= idx && order.status !== 'cancelled';
          return (
            <div key={step.status} style={{ textAlign: 'center' }}>
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: done ? 'var(--accent)' : 'var(--border)',
                }}
              />
              <small
                style={{
                  display: 'block',
                  marginTop: 4,
                  fontSize: '0.7rem',
                  fontWeight: done ? 700 : 500,
                  color: done ? 'var(--text)' : 'var(--muted)',
                }}
              >
                {step.label}
              </small>
            </div>
          );
        })}
      </div>

      {order.courier_id && order.status !== 'delivered' && order.status !== 'cancelled' ? (
        <div
          className="row-between"
          style={{
            padding: '8px 10px',
            borderRadius: 12,
            background: 'var(--bg-soft)',
            fontSize: '0.8rem',
          }}
        >
          <div>
            <strong>Livreur : {courierLoc?.full_name || 'En route'}</strong>
            <div style={{ color: 'var(--muted)' }}>
              {hasLiveCoords
                ? `GPS actif · ${formatAge(courierLoc.location_updated_at)}`
                : 'Position GPS non partagée pour le moment'}
            </div>
          </div>

          {mapsUrl ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn--sm btn--primary"
              style={{ textDecoration: 'none', flexShrink: 0 }}
            >
              Voir sur Maps
            </a>
          ) : null}
        </div>
      ) : null}

      <small style={{ color: 'var(--muted)' }}>{order.delivery_address}</small>

      {order.picked_up_at ? (
        <small style={{ color: '#15803d', fontWeight: 600 }}>
          Prise en charge livreur :{' '}
          {new Date(order.picked_up_at).toLocaleTimeString('fr-CD', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </small>
      ) : null}

      {order.delivered_at ? (
        <small style={{ color: '#15803d', fontWeight: 600 }}>
          Livrée à :{' '}
          {new Date(order.delivered_at).toLocaleTimeString('fr-CD', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </small>
      ) : null}

      {messages.map((m) => {
        const senderLabel =
          m.sender_role === 'courier' ? 'Livreur' : 'Établissement';
        return (
          <div
            key={m.id}
            style={{
              padding: '8px 10px',
              borderRadius: 12,
              fontSize: '0.82rem',
              background: m.is_no_courier_alert
                ? 'rgba(220, 38, 38, 0.12)'
                : m.sender_role === 'courier'
                  ? 'rgba(22, 163, 74, 0.12)'
                  : 'var(--bg-soft)',
            }}
          >
            <strong>{senderLabel} :</strong> {m.body}
          </div>
        );
      })}
    </div>
  );
}
