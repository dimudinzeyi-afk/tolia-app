import { useMemo, useState } from 'react';
import type { Order } from '../lib/supabase';

interface OpsHistoryPanelProps {
  userId: string;
  role: string;
  orders: Order[];
}

type HistoryPeriod = 'daily' | 'monthly' | 'yearly' | 'all';

function formatCDF(amount: number): string {
  return `${amount.toLocaleString('fr-CD')} CDF`;
}

function isSamePeriod(isoDate: string, period: HistoryPeriod, now: Date): boolean {
  if (period === 'all') return true;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;

  const sameYear = d.getFullYear() === now.getFullYear();
  if (period === 'yearly') return sameYear;

  const sameMonth = sameYear && d.getMonth() === now.getMonth();
  if (period === 'monthly') return sameMonth;

  return sameMonth && d.getDate() === now.getDate();
}

export function OpsHistoryPanel({ userId, role, orders }: OpsHistoryPanelProps) {
  const [period, setPeriod] = useState<HistoryPeriod>('daily');
  const isCourier = role === 'courier';

  const myOrders = useMemo(() => {
    if (role === 'admin') return orders;
    if (isCourier) {
      return orders.filter((o) => o.courier_id === userId);
    }
    return orders.filter((o) => o.vendor_id === userId);
  }, [orders, role, isCourier, userId]);

  const filteredOrders = useMemo(() => {
    const now = new Date();
    return myOrders.filter((o) => {
      const refDate = o.delivered_at || o.picked_up_at || o.created_at;
      return isSamePeriod(refDate, period, now);
    });
  }, [myOrders, period]);

  const stats = useMemo(() => {
    const delivered = filteredOrders.filter((o) => o.status === 'delivered');
    const inProgress = filteredOrders.filter((o) =>
      ['pending', 'confirmed', 'preparing', 'out_for_delivery'].includes(o.status)
    );

    const totalRevenueCdf = delivered.reduce((sum, o) => sum + (o.total_cdf || 0), 0);
    const deliveryFeesCdf = delivered.reduce(
      (sum, o) => sum + (o.delivery_fee_cdf || 0),
      0
    );
    const netMealsCdf = Math.max(0, totalRevenueCdf - deliveryFeesCdf);

    return {
      totalCount: filteredOrders.length,
      deliveredCount: delivered.length,
      inProgressCount: inProgress.length,
      totalRevenueCdf,
      deliveryFeesCdf,
      netMealsCdf,
    };
  }, [filteredOrders]);

  const periodLabels: { key: HistoryPeriod; label: string }[] = [
    { key: 'daily', label: 'Journalier' },
    { key: 'monthly', label: 'Mensuel' },
    { key: 'yearly', label: 'Annuel' },
    { key: 'all', label: 'Tout' },
  ];

  return (
    <section className="card form-stack">
      <div className="row-between">
        <h3 style={{ margin: 0 }}>
          {isCourier ? 'Mon historique livreur' : 'Historique établissement'}
        </h3>
        <span className="tag">{stats.deliveredCount} livrée(s)</span>
      </div>

      <div className="chip-row">
        {periodLabels.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`chip ${period === item.key ? 'active' : ''}`}
            onClick={() => setPeriod(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 10,
        }}
      >
        <div
          style={{
            background: 'var(--bg-soft)',
            borderRadius: 14,
            padding: 12,
          }}
        >
          <small style={{ color: 'var(--muted)' }}>
            {isCourier ? 'Courses livrées' : 'Commandes livrées'}
          </small>
          <div style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: 2 }}>
            {stats.deliveredCount} / {stats.totalCount}
          </div>
          <small style={{ color: 'var(--muted)' }}>
            {stats.inProgressCount} en cours
          </small>
        </div>

        <div
          style={{
            background: 'var(--bg-soft)',
            borderRadius: 14,
            padding: 12,
          }}
        >
          <small style={{ color: 'var(--muted)' }}>
            {isCourier ? 'Gains livraison' : 'Recettes plats (hors trajet)'}
          </small>
          <div
            style={{
              fontSize: '1.05rem',
              fontWeight: 800,
              color: 'var(--accent-dark)',
              marginTop: 2,
            }}
          >
            {formatCDF(isCourier ? stats.deliveryFeesCdf : stats.netMealsCdf)}
          </div>
          {!isCourier ? (
            <small style={{ color: 'var(--muted)' }}>
              Total brut : {formatCDF(stats.totalRevenueCdf)}
            </small>
          ) : null}
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>
          Aucune opération enregistrée sur cette période.
        </p>
      ) : (
        <div className="form-stack">
          {filteredOrders.slice(0, 25).map((o) => {
            const eventDate = o.delivered_at || o.picked_up_at || o.created_at;
            return (
              <div key={o.id} className="list-item">
                <div>
                  <div className="row-gap">
                    <strong>#{o.id.slice(0, 8)}</strong>
                    <span className="tag">{o.status}</span>
                  </div>
                  <small style={{ color: 'var(--muted)' }}>
                    {o.commune} · {new Date(eventDate).toLocaleString('fr-CD')}
                  </small>
                </div>
                <strong>
                  {formatCDF(
                    isCourier
                      ? o.delivery_fee_cdf
                      : Math.max(0, o.total_cdf - o.delivery_fee_cdf)
                  )}
                </strong>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
