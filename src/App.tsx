import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  getDeliveryFeeByRoute,
  KINSHASA_COMMUNES,
  supabase,
  type Meal,
  type Order,
  type OrderMessage,
  type Profile,
  type VendorStorefront,
} from './lib/supabase';
import { OpsBoard } from './components/OpsBoard';
import { OrderTrackingCard } from './components/OrderTrackingCard';

interface BannerNotification {
  type: 'error' | 'success';
  message: string;
}

const DELIVERY_WINDOWS = [
  '12:00 – 13:00',
  '13:00 – 14:00',
  '14:00 – 15:00',
  '18:30 – 19:30',
  '19:30 – 20:30',
];

const PAYMENT_METHODS = [
  'Cash à la livraison',
  'M-Pesa',
  'Airtel Money',
  'Orange Money',
];

function formatCDF(amount: number): string {
  return `${amount.toLocaleString('fr-CD')} CDF`;
}

function normalizeCdDigits(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('243')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 9);
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [notification, setNotification] = useState<BannerNotification | null>(null);
  const [showAuthCard, setShowAuthCard] = useState(false);

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<'client' | 'ops'>('client');

  const [vendors, setVendors] = useState<VendorStorefront[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [clientCommune, setClientCommune] = useState('Gombe');
  const [onlyNearbyVendors, setOnlyNearbyVendors] = useState(false);
  const [selectedVendorId, setSelectedVendorId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [cart, setCart] = useState<Record<string, number>>({});
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryWindow, setDeliveryWindow] = useState(DELIVERY_WINDOWS[0]);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [routeFeeCdf, setRouteFeeCdf] = useState(3000);
  const [routeEtaMinutes, setRouteEtaMinutes] = useState(25);
  const [submittingOrder, setSubmittingOrder] = useState(false);

  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [orderMessages, setOrderMessages] = useState<Record<string, OrderMessage[]>>({});

  const checkoutRef = useRef<HTMLElement | null>(null);
  const vendorsSectionRef = useRef<HTMLElement | null>(null);

  function notify(type: 'error' | 'success', message: string) {
    setNotification({ type, message });
  }

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setProfile(null);
      setMyOrders([]);
      setOrderMessages({});
      return;
    }

    let cancelled = false;
    supabase
      .from('profiles')
      .select(
        'id, full_name, phone, role, commune, business_name, business_address, opening_time, closing_time, delivery_zone, logo_url, slogan, announcement_title, announcement_body, announcement_updated_at'
      )
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const p = (data as Profile | null) ?? null;
        setProfile(p);
        setShowAuthCard(false);
        if (p && ['admin', 'vendor', 'courier'].includes(p.role)) {
          setActiveTab('ops');
        } else {
          setActiveTab('client');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  async function loadCatalogAndOrders() {
    const [vendorsRes, mealsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select(
          'id, business_name, business_address, commune, opening_time, closing_time, logo_url, slogan, announcement_title, announcement_body, announcement_updated_at'
        )
        .eq('role', 'vendor')
        .order('commune', { ascending: true }),
      supabase
        .from('meals')
        .select(
          'id, vendor_id, title, description, price_cdf, available, daily_quota, image_url'
        )
        .eq('available', true)
        .order('created_at', { ascending: false }),
    ]);

    if (!vendorsRes.error && vendorsRes.data) {
      setVendors(vendorsRes.data as VendorStorefront[]);
    }
    if (!mealsRes.error && mealsRes.data) {
      setMeals(mealsRes.data as Meal[]);
    }

    if (!session?.user) {
      return;
    }

    const { data: ordersData, error: ordersErr } = await supabase
      .from('orders')
      .select(
        'id, client_id, vendor_id, courier_id, commune, pickup_commune, pickup_address, delivery_address, delivery_window, payment_method, status, dispatch_status, delivery_fee_cdf, total_cdf, created_at'
      )
      .eq('client_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (ordersErr) return;

    const list = (ordersData as Order[] | null) ?? [];
    setMyOrders(list);

    if (list.length > 0) {
      const ids = list.map((o) => o.id);
      const { data: msgs } = await supabase
        .from('order_messages')
        .select(
          'id, order_id, sender_id, sender_role, body, is_no_courier_alert, created_at'
        )
        .in('order_id', ids)
        .order('created_at', { ascending: true });

      const grouped: Record<string, OrderMessage[]> = {};
      for (const m of (msgs as OrderMessage[] | null) ?? []) {
        if (!grouped[m.order_id]) grouped[m.order_id] = [];
        grouped[m.order_id].push(m);
      }
      setOrderMessages(grouped);
    }
  }

  useEffect(() => {
    void loadCatalogAndOrders();
  }, [session?.user?.id]);

  const visibleVendors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...vendors].sort((a, b) => {
      const aSame = (a.commune || '') === clientCommune ? 0 : 1;
      const bSame = (b.commune || '') === clientCommune ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return (a.business_name || '').localeCompare(b.business_name || '', 'fr');
    });

    return sorted.filter((v) => {
      if (onlyNearbyVendors && (v.commune || 'Gombe') !== clientCommune) {
        return false;
      }
      if (!q) return true;
      return (
        (v.business_name || '').toLowerCase().includes(q) ||
        (v.commune || '').toLowerCase().includes(q) ||
        (v.slogan || '').toLowerCase().includes(q)
      );
    });
  }, [vendors, clientCommune, onlyNearbyVendors, searchQuery]);

  const activeVendor = useMemo(() => {
    if (selectedVendorId !== 'all') {
      return vendors.find((v) => v.id === selectedVendorId) ?? null;
    }
    const firstCartMealId = Object.keys(cart).find((id) => (cart[id] ?? 0) > 0);
    if (firstCartMealId) {
      const meal = meals.find((m) => m.id === firstCartMealId);
      if (meal) return vendors.find((v) => v.id === meal.vendor_id) ?? null;
    }
    return visibleVendors[0] ?? null;
  }, [selectedVendorId, vendors, cart, meals, visibleVendors]);

  useEffect(() => {
    let active = true;
    const pickupCommune = activeVendor?.commune || clientCommune;
    getDeliveryFeeByRoute(pickupCommune, clientCommune).then((res) => {
      if (!active) return;
      setRouteFeeCdf(res.feeCdf);
      setRouteEtaMinutes(res.etaMinutes);
    });
    return () => {
      active = false;
    };
  }, [activeVendor?.id, activeVendor?.commune, clientCommune]);

  const visibleMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const allowedVendorIds = new Set(visibleVendors.map((v) => v.id));

    return meals.filter((m) => {
      if (selectedVendorId !== 'all' && m.vendor_id !== selectedVendorId) {
        return false;
      }
      if (
        selectedVendorId === 'all' &&
        onlyNearbyVendors &&
        !allowedVendorIds.has(m.vendor_id)
      ) {
        return false;
      }
      if (!q) return true;
      const vName = vendors.find((v) => v.id === m.vendor_id)?.business_name || '';
      return (
        m.title.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        vName.toLowerCase().includes(q)
      );
    });
  }, [meals, visibleVendors, selectedVendorId, onlyNearbyVendors, searchQuery, vendors]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([mealId, qty]) => {
        const meal = meals.find((m) => m.id === mealId);
        return meal ? { meal, qty } : null;
      })
      .filter((x): x is { meal: Meal; qty: number } => x !== null);
  }, [cart, meals]);

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems]
  );

  const subtotalCdf = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.meal.price_cdf * item.qty, 0),
    [cartItems]
  );

  function addToCart(meal: Meal) {
    const existingVendorId = cartItems[0]?.meal.vendor_id;
    if (existingVendorId && existingVendorId !== meal.vendor_id) {
      setCart({ [meal.id]: 1 });
      setSelectedVendorId(meal.vendor_id);
      notify('success', 'Panier basculé sur ce nouvel établissement.');
      return;
    }
    setCart((prev) => ({ ...prev, [meal.id]: (prev[meal.id] ?? 0) + 1 }));
    setSelectedVendorId(meal.vendor_id);
  }

  function updateCartQty(mealId: string, delta: number) {
    setCart((prev) => {
      const next = (prev[mealId] ?? 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[mealId];
        return copy;
      }
      return { ...prev, [mealId]: next };
    });
  }

  function handleSwitchVendorFromAlert(rejectedVendorId?: string | null) {
    setSelectedVendorId('all');
    setOnlyNearbyVendors(true);
    setCart({});
    if (rejectedVendorId) {
      setVendors((prev) => prev.filter((v) => v.id !== rejectedVendorId));
    }
    vendorsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    notify('success', `Choisis un autre établissement proche de ${clientCommune}.`);
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    const digits = normalizeCdDigits(phoneInput);
    if (digits.length !== 9) {
      notify('error', 'Entre 9 chiffres valides après +243.');
      return;
    }
    const internalEmail = `u243${digits}@tolia-kinshasa.com`;
    const e164Phone = `+243${digits}`;
    setAuthSubmitting(true);

    try {
      if (authMode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: internalEmail,
          password: passwordInput,
          options: {
            data: {
              full_name: fullNameInput.trim() || e164Phone,
              phone: e164Phone,
              role: 'client',
            },
          },
        });
        if (error) throw new Error(error.message);
        if (data.user) {
          await supabase.from('profiles').upsert(
            {
              id: data.user.id,
              full_name: fullNameInput.trim() || e164Phone,
              phone: e164Phone,
              role: 'client',
            },
            { onConflict: 'id' }
          );
        }
        notify('success', 'Compte créé.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password: passwordInput,
        });
        if (error) throw new Error('Numéro ou mot de passe incorrect.');
        notify('success', 'Connecté.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur connexion.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handlePlaceOrder(e: FormEvent) {
    e.preventDefault();
    if (!session?.user) {
      setShowAuthCard(true);
      notify('error', 'Connecte-toi pour valider ta commande.');
      return;
    }
    if (cartItems.length === 0) return;
    if (!deliveryAddress.trim()) {
      notify('error', 'Indique ton adresse précise.');
      return;
    }

    const vendorId = cartItems[0].meal.vendor_id;
    const vendor = vendors.find((v) => v.id === vendorId);
    const pickupCommune = vendor?.commune || clientCommune;

    setSubmittingOrder(true);
    try {
      const { feeCdf } = await getDeliveryFeeByRoute(pickupCommune, clientCommune);
      const { error } = await supabase.from('orders').insert({
        client_id: session.user.id,
        vendor_id: vendorId,
        commune: clientCommune,
        pickup_commune: pickupCommune,
        pickup_address:
          vendor?.business_address ||
          `${vendor?.business_name || 'Cuisine'} (${pickupCommune})`,
        delivery_address: deliveryAddress.trim(),
        delivery_window: deliveryWindow,
        payment_method: paymentMethod,
        status: 'pending',
        dispatch_status: 'unassigned',
        delivery_fee_cdf: feeCdf,
        total_cdf: subtotalCdf + feeCdf,
      });
      if (error) throw new Error(error.message);

      setCart({});
      setDeliveryAddress('');
      notify('success', 'Commande envoyée à l’établissement.');
      await loadCatalogAndOrders();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur commande.');
    } finally {
      setSubmittingOrder(false);
    }
  }

  const isStaff = profile && ['admin', 'vendor', 'courier'].includes(profile.role);

  return (
    <div className="tolia-frame">
      {notification ? (
        <div
          className="toast-banner"
          style={{
            background: notification.type === 'error' ? 'var(--danger)' : 'var(--ok)',
          }}
        >
          <span>{notification.message}</span>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => setNotification(null)}
          >
            OK
          </button>
        </div>
      ) : null}

      <header className="tolia-topbar">
        <div className="tolia-brand">
          <div className="tolia-brand-mark">T</div>
          <div>
            <strong style={{ fontSize: '1.05rem' }}>TOLIA</strong>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              Kinshasa · {clientCommune}
            </div>
          </div>
        </div>

        <div className="row-gap">
          {isStaff ? (
            <>
              <button
                type="button"
                className={`chip ${activeTab === 'client' ? 'active' : ''}`}
                onClick={() => setActiveTab('client')}
              >
                Client
              </button>
              <button
                type="button"
                className={`chip ${activeTab === 'ops' ? 'active' : ''}`}
                onClick={() => setActiveTab('ops')}
              >
                Ops
              </button>
            </>
          ) : null}

          {session ? (
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => void supabase.auth.signOut()}
            >
              Sortir
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={() => setShowAuthCard((v) => !v)}
            >
              Connexion
            </button>
          )}
        </div>
      </header>

      {!session && !authLoading && showAuthCard ? (
        <section className="card form-stack" style={{ marginBottom: 14 }}>
          <div className="segmented">
            <button
              type="button"
              className={authMode === 'login' ? 'active' : ''}
              onClick={() => setAuthMode('login')}
            >
              Connexion
            </button>
            <button
              type="button"
              className={authMode === 'register' ? 'active' : ''}
              onClick={() => setAuthMode('register')}
            >
              Inscription
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="form-stack">
            {authMode === 'register' ? (
              <label className="field">
                Nom complet
                <input
                  type="text"
                  placeholder="Ex. Jean-Marc Mbala"
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  required
                />
              </label>
            ) : null}

            <label className="field">
              Téléphone (+243)
              <div className="phone-input-group">
                <span className="phone-prefix">+243</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="891233909"
                  value={phoneInput}
                  onChange={(e) =>
                    setPhoneInput(e.target.value.replace(/[^\d\s]/g, ''))
                  }
                  required
                />
              </div>
            </label>

            <label className="field">
              Mot de passe
              <input
                type="password"
                minLength={6}
                placeholder="6 caractères minimum"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                required
              />
            </label>

            <button type="submit" className="btn btn--primary" disabled={authSubmitting}>
              {authSubmitting
                ? 'Patiente...'
                : authMode === 'login'
                  ? 'Se connecter'
                  : 'Créer mon compte'}
            </button>
          </form>
        </section>
      ) : null}

      {session && isStaff && activeTab === 'ops' ? (
        <OpsBoard userId={session.user.id} role={profile.role} onNotify={notify} />
      ) : (
        <div className="form-stack">
          <section className="tolia-hero">
            <span className="tag">Livraison locale</span>
            <h1>Savoure les cuisines de Kinshasa</h1>

            <div className="tolia-search">
              <input
                type="search"
                placeholder="Rechercher un plat, un slogan ou un resto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                aria-label="Commune de livraison"
                style={{ maxWidth: 132, fontWeight: 700 }}
                value={clientCommune}
                onChange={(e) => {
                  setClientCommune(e.target.value);
                  setSelectedVendorId('all');
                }}
              >
                {KINSHASA_COMMUNES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="chip-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className={`chip ${!onlyNearbyVendors && selectedVendorId === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setOnlyNearbyVendors(false);
                  setSelectedVendorId('all');
                }}
              >
                Tous
              </button>
              <button
                type="button"
                className={`chip ${onlyNearbyVendors ? 'active' : ''}`}
                onClick={() => {
                  setOnlyNearbyVendors(true);
                  setSelectedVendorId('all');
                }}
              >
                Près de {clientCommune}
              </button>
              {vendors.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`chip ${selectedVendorId === v.id ? 'active' : ''}`}
                  onClick={() => setSelectedVendorId(v.id)}
                >
                  {v.business_name || 'Établissement'}
                </button>
              ))}
            </div>
          </section>

          <section ref={vendorsSectionRef} className="card form-stack">
            <div className="row-between">
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Établissements</h3>
              <small style={{ color: 'var(--muted)' }}>{visibleVendors.length}</small>
            </div>

            {visibleVendors.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem' }}>
                Aucun établissement trouvé pour ce filtre.
              </p>
            ) : (
              visibleVendors.map((v) => (
                <div
                  key={v.id}
                  className="list-item"
                  onClick={() => setSelectedVendorId(v.id)}
                  style={{
                    cursor: 'pointer',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    borderColor:
                      selectedVendorId === v.id ? 'var(--accent)' : 'var(--border)',
                  }}
                >
                  <div className="row-gap">
                    {v.logo_url ? (
                      <img
                        src={v.logo_url}
                        alt={v.business_name || 'Logo'}
                        style={{
                          width: 50,
                          height: 50,
                          borderRadius: 15,
                          objectFit: 'cover',
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <div className="tolia-brand-mark" style={{ flexShrink: 0 }}>
                        {(v.business_name || 'E').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-between">
                        <strong style={{ fontSize: '0.96rem' }}>
                          {v.business_name || 'Établissement'}
                        </strong>
                        <span className="tag">{v.commune || 'Kinshasa'}</span>
                      </div>
                      {v.slogan ? (
                        <div
                          style={{
                            fontSize: '0.8rem',
                            color: 'var(--muted)',
                            fontStyle: 'italic',
                          }}
                        >
                          « {v.slogan} »
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {v.announcement_title || v.announcement_body ? (
                    <div
                      style={{
                        background: 'var(--bg-soft)',
                        borderRadius: 12,
                        padding: '8px 10px',
                        fontSize: '0.8rem',
                      }}
                    >
                      {v.announcement_title ? (
                        <strong>{v.announcement_title} : </strong>
                      ) : null}
                      <span>{v.announcement_body}</span>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </section>

          <section className="form-stack">
            <div className="row-between">
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Menu du jour</h3>
              <small style={{ color: 'var(--muted)' }}>
                {visibleMeals.length} plat(s)
              </small>
            </div>

            {visibleMeals.length === 0 ? (
              <div className="card">
                <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem' }}>
                  Aucun plat disponible pour cette sélection.
                </p>
              </div>
            ) : (
              <div className="meals-grid">
                {visibleMeals.map((meal) => {
                  const vendor = vendors.find((v) => v.id === meal.vendor_id);
                  const qty = cart[meal.id] ?? 0;
                  return (
                    <div key={meal.id} className="meal-tile">
                      {meal.image_url ? (
                        <img src={meal.image_url} alt={meal.title} />
                      ) : null}
                      <div>
                        <strong style={{ fontSize: '0.92rem' }}>{meal.title}</strong>
                        <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                          {vendor?.business_name || 'Cuisine'}
                        </div>
                      </div>
                      <div className="row-between">
                        <strong
                          style={{ color: 'var(--accent-dark)', fontSize: '0.86rem' }}
                        >
                          {formatCDF(meal.price_cdf)}
                        </strong>
                        <div className="row-gap">
                          {qty > 0 ? (
                            <>
                              <button
                                type="button"
                                className="btn btn--sm"
                                onClick={() => updateCartQty(meal.id, -1)}
                              >
                                -
                              </button>
                              <strong style={{ fontSize: '0.84rem' }}>{qty}</strong>
                            </>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn--sm btn--primary"
                            onClick={() => addToCart(meal)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {cartItems.length > 0 ? (
            <section ref={checkoutRef} className="card">
              <h3 style={{ marginTop: 0 }}>Finaliser la commande</h3>
              <form onSubmit={handlePlaceOrder} className="form-stack">
                {cartItems.map(({ meal, qty }) => (
                  <div
                    key={meal.id}
                    className="row-between"
                    style={{ fontSize: '0.9rem' }}
                  >
                    <span>
                      {qty} × {meal.title}
                    </span>
                    <strong>{formatCDF(meal.price_cdf * qty)}</strong>
                  </div>
                ))}

                <div
                  style={{
                    background: 'var(--bg-soft)',
                    borderRadius: 14,
                    padding: 12,
                    fontSize: '0.84rem',
                  }}
                >
                  <div className="row-between">
                    <span>
                      Trajet ({activeVendor?.commune || clientCommune} →{' '}
                      {clientCommune} · ~{routeEtaMinutes} min)
                    </span>
                    <strong>{formatCDF(routeFeeCdf)}</strong>
                  </div>
                  <div className="row-between" style={{ marginTop: 6 }}>
                    <strong>Total</strong>
                    <strong>{formatCDF(subtotalCdf + routeFeeCdf)}</strong>
                  </div>
                </div>

                <label className="field">
                  Adresse exacte ({clientCommune})
                  <input
                    type="text"
                    placeholder="Ex. Av. Wagenia n°12"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    required
                  />
                </label>

                <div className="row-gap">
                  <label className="field" style={{ flex: 1 }}>
                    Heure
                    <select
                      value={deliveryWindow}
                      onChange={(e) => setDeliveryWindow(e.target.value)}
                    >
                      {DELIVERY_WINDOWS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field" style={{ flex: 1 }}>
                    Paiement
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={submittingOrder}
                >
                  {submittingOrder
                    ? 'Envoi...'
                    : `Commander · ${formatCDF(subtotalCdf + routeFeeCdf)}`}
                </button>
              </form>
            </section>
          ) : null}

          {session && myOrders.length > 0 ? (
            <section className="card form-stack">
              <h3 style={{ margin: 0 }}>Mes commandes</h3>
              {myOrders.map((o) => {
                const msgs = orderMessages[o.id] ?? [];
                const showSwitchVendor =
                  o.dispatch_status === 'no_courier' ||
                  msgs.some((m) => m.is_no_courier_alert);

                return (
                  <div key={o.id} className="form-stack">
                    <OrderTrackingCard initialOrder={o} initialMessages={msgs} />
                    {showSwitchVendor ? (
                      <button
                        type="button"
                        className="btn btn--sm btn--brand"
                        onClick={() => handleSwitchVendorFromAlert(o.vendor_id)}
                      >
                        Choisir un autre établissement proche
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ) : null}
        </div>
      )}

      {cartCount > 0 && !(session && isStaff && activeTab === 'ops') ? (
        <div className="floating-cart">
          <div>
            <strong>{cartCount} article(s)</strong>
            <div style={{ fontSize: '0.78rem', opacity: 0.8 }}>
              Sous-total {formatCDF(subtotalCdf)} + {formatCDF(routeFeeCdf)} trajet
            </div>
          </div>
          <button
            type="button"
            className="btn btn--sm btn--primary"
            onClick={() =>
              checkoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          >
            Valider
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default App;
