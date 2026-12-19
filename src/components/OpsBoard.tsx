import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  KINSHASA_COMMUNES,
  supabase,
  type Meal,
  type Order,
  type OrderMessage,
  type OrderStatus,
} from '../lib/supabase';
import { CourierLocationPanel } from './CourierLocationPanel';
import { OpsHistoryPanel } from './OpsHistoryPanel';

interface OpsBoardProps {
  userId: string;
  role: string;
  onNotify: (type: 'error' | 'success', message: string) => void;
}

interface StaffProfileRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  commune: string | null;
  business_name: string | null;
  business_address: string | null;
  opening_time: string | null;
  closing_time: string | null;
  delivery_zone: string | null;
  logo_url?: string | null;
  slogan?: string | null;
  announcement_title?: string | null;
  announcement_body?: string | null;
  announcement_updated_at?: string | null;
}

interface DeliveryOfferRow {
  id: string;
  order_id: string;
  vendor_id: string;
  courier_id: string;
  pickup_address: string;
  delivery_address: string;
  delivery_window: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
}

const KINSHASA_ZONES = ['Toutes zones', ...KINSHASA_COMMUNES];

const STAFF_EDGE_FUNCTION =
  import.meta.env.VITE_ADMIN_STAFF_FN_SLUG?.trim() || 'swift-handler';

const MEAL_BUCKET = 'meal-photos';
const BRAND_BUCKET = 'brand-assets';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 Mo

function formatCDF(amount: number): string {
  return `${amount.toLocaleString('fr-CD')} CDF`;
}

function normalizeCdPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('243')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return `+243${digits.slice(0, 9)}`;
}

function AdminStaffCreator({
  onNotify,
  onCreated,
}: {
  onNotify: (type: 'error' | 'success', message: string) => void;
  onCreated?: () => void;
}) {
  const [staffRole, setStaffRole] = useState<'vendor' | 'courier'>('vendor');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  const [businessName, setBusinessName] = useState('');
  const [businessCommune, setBusinessCommune] = useState('Gombe');
  const [businessAddress, setBusinessAddress] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00');
  const [closingTime, setClosingTime] = useState('16:00');
  const [deliveryZone, setDeliveryZone] = useState('Gombe');
  const [saving, setSaving] = useState(false);

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    const e164 = normalizeCdPhone(phone);
    if (e164.replace(/\D/g, '').length !== 12) {
      onNotify('error', 'Numéro invalide : 9 chiffres requis après +243.');
      return;
    }

    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke(STAFF_EDGE_FUNCTION, {
        body: {
          role: staffRole,
          phone: e164,
          password,
          full_name: fullName.trim() || businessName.trim(),
          commune: staffRole === 'vendor' ? businessCommune : deliveryZone,
          business_name: businessName.trim(),
          business_address: businessAddress.trim(),
          opening_time: openingTime,
          closing_time: closingTime,
          delivery_zone: deliveryZone,
        },
      });

      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'Échec de création.');
      }

      onNotify(
        'success',
        `${staffRole === 'vendor' ? 'Établissement' : 'Livreur'} créé (${e164}).`
      );
      setFullName('');
      setPhone('');
      setPassword('');
      setBusinessName('');
      setBusinessAddress('');
      onCreated?.();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur création.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h3>Ajouter un partenaire (Admin)</h3>

      <div className="segmented">
        <button
          type="button"
          className={staffRole === 'vendor' ? 'active' : ''}
          onClick={() => setStaffRole('vendor')}
        >
          Établissement
        </button>
        <button
          type="button"
          className={staffRole === 'courier' ? 'active' : ''}
          onClick={() => setStaffRole('courier')}
        >
          Livreur
        </button>
      </div>

      <form onSubmit={handleCreateStaff} className="form-stack">
        {staffRole === 'vendor' ? (
          <>
            <label className="field">
              Nom du restaurant / cuisine
              <input
                type="text"
                placeholder="Ex. Chez Mama Bénédicte"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required
              />
            </label>

            <label className="field">
              Nom du responsable
              <input
                type="text"
                placeholder="Ex. Bénédicte Kabongo"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </label>

            <label className="field">
              Commune de l’établissement
              <select
                value={businessCommune}
                onChange={(e) => setBusinessCommune(e.target.value)}
              >
                {KINSHASA_COMMUNES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              Adresse de la cuisine
              <input
                type="text"
                placeholder="Ex. Av. Wagenia, Gombe"
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                required
              />
            </label>

            <div className="row-gap">
              <label className="field" style={{ flex: 1 }}>
                Ouverture
                <input
                  type="time"
                  value={openingTime}
                  onChange={(e) => setOpeningTime(e.target.value)}
                />
              </label>
              <label className="field" style={{ flex: 1 }}>
                Fermeture
                <input
                  type="time"
                  value={closingTime}
                  onChange={(e) => setClosingTime(e.target.value)}
                />
              </label>
            </div>
          </>
        ) : (
          <>
            <label className="field">
              Nom complet du livreur
              <input
                type="text"
                placeholder="Ex. Patrick Ilunga"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </label>

            <label className="field">
              Zone principale d’affectation
              <select
                value={deliveryZone}
                onChange={(e) => setDeliveryZone(e.target.value)}
              >
                {KINSHASA_COMMUNES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <label className="field">
          Numéro de connexion (+243)
          <div className="phone-input-group">
            <span className="phone-prefix">+243</span>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              placeholder="891233909"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, ''))}
              required
            />
          </div>
        </label>

        <label className="field">
          Mot de passe initial
          <input
            type="password"
            placeholder="6 caractères minimum"
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving
            ? 'Création en cours...'
            : staffRole === 'vendor'
              ? 'Créer l’établissement'
              : 'Créer le livreur'}
        </button>
      </form>
    </section>
  );
}

export function OpsBoard({ userId, role, onNotify }: OpsBoardProps) {
  const isAdmin = role === 'admin';
  const isVendor = role === 'vendor' || isAdmin;
  const isCourier = role === 'courier' || isAdmin;

  const [orders, setOrders] = useState<Order[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [staff, setStaff] = useState<StaffProfileRow[]>([]);
  const [offersByOrder, setOffersByOrder] = useState<
    Record<string, DeliveryOfferRow[]>
  >({});
  const [messagesByOrder, setMessagesByOrder] = useState<
    Record<string, OrderMessage[]>
  >({});
  const [selectedCourierByOrder, setSelectedCourierByOrder] = useState<
    Record<string, string>
  >({});
  const [clientNoteByOrder, setClientNoteByOrder] = useState<
    Record<string, string>
  >({});

  const [zoneFilter, setZoneFilter] = useState('Toutes zones');
  const [vendorCommuneFilter, setVendorCommuneFilter] = useState('Toutes zones');
  const [loading, setLoading] = useState(true);
  const [dispatchBusyId, setDispatchBusyId] = useState<string | null>(null);

  const [mealTitle, setMealTitle] = useState('');
  const [mealDesc, setMealDesc] = useState('');
  const [mealPrice, setMealPrice] = useState('15000');
  const [mealQuota, setMealQuota] = useState('30');
  const [mealFile, setMealFile] = useState<File | null>(null);
  const [mealPreview, setMealPreview] = useState<string | null>(null);
  const [creatingMeal, setCreatingMeal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [shopName, setShopName] = useState('');
  const [shopCommune, setShopCommune] = useState('Gombe');
  const [shopAddress, setShopAddress] = useState('');
  const [openTime, setOpenTime] = useState('09:00');
  const [closeTime, setCloseTime] = useState('16:00');
  const [slogan, setSlogan] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [announcementUpdatedAt, setAnnouncementUpdatedAt] = useState<string | null>(
    null
  );
  const [savingShop, setSavingShop] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  async function loadOpsData() {
    setLoading(true);

    const [ordersRes, mealsRes, profileRes, offersRes, msgsRes] = await Promise.all([
      supabase
        .from('orders')
        .select(
          'id, client_id, vendor_id, courier_id, commune, pickup_commune, pickup_address, delivery_address, delivery_window, payment_method, status, dispatch_status, delivery_fee_cdf, total_cdf, picked_up_at, delivered_at, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('meals')
        .select(
          'id, vendor_id, title, description, price_cdf, available, daily_quota, image_url'
        )
        .order('created_at', { ascending: true }),
      supabase
        .from('profiles')
        .select(
          'id, full_name, phone, role, commune, business_name, business_address, opening_time, closing_time, delivery_zone, logo_url, slogan, announcement_title, announcement_body, announcement_updated_at'
        )
        .eq('id', userId)
        .single(),
      supabase
        .from('delivery_offers')
        .select(
          'id, order_id, vendor_id, courier_id, pickup_address, delivery_address, delivery_window, status, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('order_messages')
        .select(
          'id, order_id, sender_id, sender_role, body, is_no_courier_alert, created_at'
        )
        .order('created_at', { ascending: true })
        .limit(300),
    ]);

    if (!ordersRes.error && ordersRes.data) {
      setOrders(ordersRes.data as Order[]);
    }
    if (!mealsRes.error && mealsRes.data) {
      setMeals(mealsRes.data as Meal[]);
    }
    if (!profileRes.error && profileRes.data) {
      const p = profileRes.data as StaffProfileRow;
      setShopName(p.business_name ?? '');
      setShopCommune(p.commune ?? 'Gombe');
      setShopAddress(p.business_address ?? '');
      setOpenTime(p.opening_time ?? '09:00');
      setCloseTime(p.closing_time ?? '16:00');
      setSlogan(p.slogan ?? '');
      setLogoUrl(p.logo_url ?? null);
      setAnnouncementTitle(p.announcement_title ?? '');
      setAnnouncementBody(p.announcement_body ?? '');
      setAnnouncementUpdatedAt(p.announcement_updated_at ?? null);
      if (role === 'courier' && p.delivery_zone) {
        setZoneFilter(p.delivery_zone);
      }
    }

    const groupedOffers: Record<string, DeliveryOfferRow[]> = {};
    for (const off of (offersRes.data as DeliveryOfferRow[] | null) ?? []) {
      if (!groupedOffers[off.order_id]) groupedOffers[off.order_id] = [];
      groupedOffers[off.order_id].push(off);
    }
    setOffersByOrder(groupedOffers);

    const groupedMsgs: Record<string, OrderMessage[]> = {};
    for (const m of (msgsRes.data as OrderMessage[] | null) ?? []) {
      if (!groupedMsgs[m.order_id]) groupedMsgs[m.order_id] = [];
      groupedMsgs[m.order_id].push(m);
    }
    setMessagesByOrder(groupedMsgs);

    if (isVendor) {
      const { data: staffRows } = await supabase
        .from('profiles')
        .select(
          'id, full_name, phone, role, commune, business_name, business_address, opening_time, closing_time, delivery_zone, logo_url, slogan, announcement_title, announcement_body'
        )
        .in('role', ['vendor', 'courier'])
        .order('role', { ascending: true });
      if (staffRows) {
        setStaff(staffRows as StaffProfileRow[]);
      }
    }

    setLoading(false);
  }

  useEffect(() => {
    void loadOpsData();
  }, [userId, role]);

  useEffect(() => {
    const channel = supabase
      .channel(`tolia-ops-live-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          void loadOpsData();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'order_messages' },
        (payload) => {
          const msg = payload.new as OrderMessage;
          if (msg.sender_id !== userId && msg.sender_role === 'courier') {
            onNotify(
              'success',
              `Livreur (#${msg.order_id.slice(0, 8)}) : ${msg.body}`
            );
          }
          void loadOpsData();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    return () => {
      if (mealPreview) URL.revokeObjectURL(mealPreview);
    };
  }, [mealPreview]);

  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  function handleSelectMealPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setMealFile(null);
      setMealPreview(null);
      return;
    }

    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Sélectionne uniquement une image (JPG, PNG, WebP).');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      onNotify('error', 'La photo ne doit pas dépasser 5 Mo.');
      e.target.value = '';
      return;
    }

    if (mealPreview) URL.revokeObjectURL(mealPreview);
    setMealFile(file);
    setMealPreview(URL.createObjectURL(file));
  }

  function handleSelectLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setLogoFile(null);
      setLogoPreview(null);
      return;
    }

    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Le logo doit être une image (PNG, JPG, WebP).');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      onNotify('error', 'Le logo ne doit pas dépasser 5 Mo.');
      e.target.value = '';
      return;
    }

    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  }

  async function handleSaveShop(e: FormEvent) {
    e.preventDefault();
    setSavingShop(true);
    try {
      let nextLogoUrl = logoUrl;

      if (logoFile) {
        const ext = (logoFile.name.split('.').pop() || 'png')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
        const filePath = `${userId}/logo-${Date.now()}.${ext || 'png'}`;

        const { error: uploadError } = await supabase.storage
          .from(BRAND_BUCKET)
          .upload(filePath, logoFile, {
            cacheControl: '3600',
            contentType: logoFile.type,
            upsert: true,
          });

        if (uploadError) {
          throw new Error(`Envoi logo : ${uploadError.message}`);
        }

        const { data: publicUrlData } = supabase.storage
          .from(BRAND_BUCKET)
          .getPublicUrl(filePath);
        nextLogoUrl = publicUrlData.publicUrl;
      }

      const trimmedTitle = announcementTitle.trim();
      const trimmedBody = announcementBody.trim();
      const hasAnnouncement = Boolean(trimmedTitle || trimmedBody);
      const nextUpdatedAt = hasAnnouncement ? new Date().toISOString() : null;

      const { error } = await supabase
        .from('profiles')
        .update({
          business_name: shopName.trim() || null,
          commune: shopCommune,
          business_address: shopAddress.trim() || null,
          opening_time: openTime,
          closing_time: closeTime,
          slogan: slogan.trim() || null,
          logo_url: nextLogoUrl,
          announcement_title: trimmedTitle || null,
          announcement_body: trimmedBody || null,
          announcement_updated_at: nextUpdatedAt,
        })
        .eq('id', userId);

      if (error) {
        throw new Error(`Boutique : ${error.message}`);
      }

      setLogoUrl(nextLogoUrl);
      setLogoFile(null);
      if (logoPreview) URL.revokeObjectURL(logoPreview);
      setLogoPreview(null);
      if (logoInputRef.current) logoInputRef.current.value = '';
      setAnnouncementUpdatedAt(nextUpdatedAt);

      onNotify('success', 'Identité, commune, slogan et annonce enregistrés.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.'
      );
    } finally {
      setSavingShop(false);
    }
  }

  async function handleClearAnnouncement() {
    setSavingShop(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        announcement_title: null,
        announcement_body: null,
        announcement_updated_at: null,
      })
      .eq('id', userId);
    setSavingShop(false);

    if (error) {
      onNotify('error', `Annonce : ${error.message}`);
      return;
    }

    setAnnouncementTitle('');
    setAnnouncementBody('');
    setAnnouncementUpdatedAt(null);
    onNotify('success', 'Annonce retirée.');
  }

  async function handleAddMeal(e: FormEvent) {
    e.preventDefault();
    const price = Number(mealPrice);
    const quota = Number(mealQuota);

    if (!mealTitle.trim() || !Number.isFinite(price) || price <= 0) {
      onNotify('error', 'Renseigne un titre et un prix valide en CDF.');
      return;
    }

    if (!mealFile) {
      onNotify('error', 'La photo du plat depuis ta galerie est obligatoire.');
      return;
    }

    setCreatingMeal(true);
    try {
      const ext = (mealFile.name.split('.').pop() || 'jpg')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      const filePath = `${userId}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext || 'jpg'}`;

      const { error: uploadError } = await supabase.storage
        .from(MEAL_BUCKET)
        .upload(filePath, mealFile, {
          cacheControl: '3600',
          contentType: mealFile.type,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Envoi photo : ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from(MEAL_BUCKET)
        .getPublicUrl(filePath);

      const { error: insertError } = await supabase.from('meals').insert({
        vendor_id: userId,
        title: mealTitle.trim(),
        description: mealDesc.trim() || null,
        price_cdf: Math.round(price),
        daily_quota: Number.isFinite(quota) && quota > 0 ? Math.round(quota) : 20,
        available: true,
        image_url: publicUrlData.publicUrl,
      });

      if (insertError) {
        throw new Error(`Ajout plat : ${insertError.message}`);
      }

      setMealTitle('');
      setMealDesc('');
      setMealFile(null);
      if (mealPreview) URL.revokeObjectURL(mealPreview);
      setMealPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      onNotify('success', 'Plat et photo publiés dans le menu.');
      await loadOpsData();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erreur lors de la publication.'
      );
    } finally {
      setCreatingMeal(false);
    }
  }

  async function toggleMealAvailable(meal: Meal) {
    const { error } = await supabase
      .from('meals')
      .update({ available: !meal.available })
      .eq('id', meal.id);
    if (error) {
      onNotify('error', error.message);
      return;
    }
    await loadOpsData();
  }

  async function updateOrderStatus(orderId: string, nextStatus: OrderStatus) {
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = { status: nextStatus };

    if (nextStatus === 'out_for_delivery') {
      patch.courier_id = userId;
      patch.picked_up_at = nowIso;
    }
    if (nextStatus === 'delivered') {
      patch.delivered_at = nowIso;
    }

    const { error } = await supabase
      .from('orders')
      .update(patch)
      .eq('id', orderId);

    if (error) {
      onNotify('error', `Mise à jour : ${error.message}`);
      return;
    }

    if (nextStatus === 'out_for_delivery' || nextStatus === 'delivered') {
      const body =
        nextStatus === 'out_for_delivery'
          ? 'Commande prise en charge par le livreur. Livraison en cours.'
          : 'Commande livrée avec succès au client.';

      const { error: msgErr } = await supabase.rpc('send_order_message', {
        p_order_id: orderId,
        p_body: body,
        p_is_no_courier_alert: false,
      });

      if (msgErr) {
        onNotify('error', `Notification : ${msgErr.message}`);
      }
    }

    onNotify(
      'success',
      nextStatus === 'delivered'
        ? `Commande #${orderId.slice(0, 8)} livrée : client et établissement notifiés.`
        : `Commande #${orderId.slice(0, 8)} → ${nextStatus}.`
    );
    await loadOpsData();
  }

  async function handleDispatchToCourier(order: Order, courierId: string) {
    if (!courierId) {
      onNotify('error', 'Sélectionne un livreur proche avant d’envoyer.');
      return;
    }

    setDispatchBusyId(order.id);
    try {
      const pickupAddr =
        order.pickup_address ||
        shopAddress ||
        `${shopName || 'Restaurant'} (${order.pickup_commune || shopCommune})`;

      const { error: offerErr } = await supabase.from('delivery_offers').insert({
        order_id: order.id,
        vendor_id: userId,
        courier_id: courierId,
        pickup_address: pickupAddr,
        delivery_address: `${order.commune} · ${order.delivery_address}`,
        delivery_window: order.delivery_window,
        delivery_fee_cdf: order.delivery_fee_cdf,
        status: 'pending',
      });
      if (offerErr) throw new Error(offerErr.message);

      const { error: ordErr } = await supabase
        .from('orders')
        .update({
          dispatch_status: 'pending_courier',
          dispatched_at: new Date().toISOString(),
        })
        .eq('id', order.id);
      if (ordErr) throw new Error(ordErr.message);

      onNotify('success', 'Course envoyée au livreur (adresse resto + client + heure).');
      await loadOpsData();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erreur envoi livreur.');
    } finally {
      setDispatchBusyId(null);
    }
  }

  async function handleCourierOfferDecision(
    offer: DeliveryOfferRow,
    decision: 'accepted' | 'declined'
  ) {
    setDispatchBusyId(offer.order_id);
    try {
      const nowIso = new Date().toISOString();
      const { error: offErr } = await supabase
        .from('delivery_offers')
        .update({ status: decision, responded_at: nowIso })
        .eq('id', offer.id)
        .eq('courier_id', userId);
      if (offErr) throw new Error(offErr.message);

      const orderPatch =
        decision === 'accepted'
          ? {
              courier_id: userId,
              dispatch_status: 'accepted',
              status: 'out_for_delivery',
              picked_up_at: nowIso,
              responded_at: nowIso,
            }
          : {
              dispatch_status: 'declined',
              responded_at: nowIso,
            };

      const { error: ordErr } = await supabase
        .from('orders')
        .update(orderPatch)
        .eq('id', offer.order_id);
      if (ordErr) throw new Error(ordErr.message);

      if (decision === 'accepted') {
        const { error: msgErr } = await supabase.rpc('send_order_message', {
          p_order_id: offer.order_id,
          p_body:
            'Le livreur a reçu la commande auprès de l’établissement et est en route vers vous.',
          p_is_no_courier_alert: false,
        });
        if (msgErr) {
          onNotify('error', `Notification : ${msgErr.message}`);
        }
      }

      onNotify(
        decision === 'accepted' ? 'success' : 'error',
        decision === 'accepted'
          ? 'Commande reçue : client et établissement notifiés.'
          : 'Livraison refusée.'
      );
      await loadOpsData();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erreur réponse livreur.');
    } finally {
      setDispatchBusyId(null);
    }
  }

  async function handleSendClientMessage(order: Order, noCourierAlert: boolean) {
    const rawText = (clientNoteByOrder[order.id] ?? '').trim();
    const body =
      rawText ||
      (noCourierAlert
        ? 'Aucun livreur disponible autour de notre établissement pour ce créneau. Nous vous invitons à choisir un autre établissement proche de chez vous.'
        : '');
    if (!body) {
      onNotify('error', 'Écris un message pour le client.');
      return;
    }

    setDispatchBusyId(order.id);
    try {
      const { error } = await supabase.rpc('send_order_message', {
        p_order_id: order.id,
        p_body: body,
        p_is_no_courier_alert: noCourierAlert,
      });
      if (error) throw new Error(error.message);

      if (noCourierAlert) {
        await supabase
          .from('orders')
          .update({ dispatch_status: 'no_courier' })
          .eq('id', order.id);
      }

      setClientNoteByOrder((prev) => ({ ...prev, [order.id]: '' }));
      onNotify('success', 'Message transmis au client.');
      await loadOpsData();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erreur envoi message.');
    } finally {
      setDispatchBusyId(null);
    }
  }

  const visibleOrders = useMemo(() => {
    if (zoneFilter === 'Toutes zones') return orders;
    return orders.filter((o) => o.commune === zoneFilter);
  }, [orders, zoneFilter]);

  const vendorsByCommune = useMemo(() => {
    const vendors = staff.filter((row) => row.role === 'vendor');
    const filtered =
      vendorCommuneFilter === 'Toutes zones'
        ? vendors
        : vendors.filter(
            (v) => (v.commune || 'Commune non définie') === vendorCommuneFilter
          );

    const grouped = new Map<string, StaffProfileRow[]>();
    for (const v of filtered) {
      const key = v.commune?.trim() || 'Commune non définie';
      const list = grouped.get(key) ?? [];
      list.push(v);
      grouped.set(key, list);
    }

    return Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'fr'))
      .map(
        ([commune, rows]) =>
          [
            commune,
            [...rows].sort((x, y) =>
              (x.business_name || x.full_name || '').localeCompare(
                y.business_name || y.full_name || '',
                'fr'
              )
            ),
          ] as const
      );
  }, [staff, vendorCommuneFilter]);

  const couriers = useMemo(
    () => staff.filter((row) => row.role === 'courier'),
    [staff]
  );

  const activeLogoSrc = logoPreview || logoUrl;

  return (
    <div className="form-stack">
      <div className="row-between">
        <div>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Tableau opérationnel</h2>
          <small style={{ color: 'var(--muted)' }}>
            {loading ? 'Synchronisation...' : `${visibleOrders.length} commande(s)`}
          </small>
        </div>
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => void loadOpsData()}
        >
          Actualiser
        </button>
      </div>

      <CourierLocationPanel userId={userId} role={role} onNotify={onNotify} />

      <OpsHistoryPanel userId={userId} role={role} orders={orders} />

      {isAdmin ? (
        <>
          <AdminStaffCreator onNotify={onNotify} onCreated={() => void loadOpsData()} />

          <section className="card">
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>Établissements par commune</h3>
              <select
                style={{ maxWidth: 190 }}
                value={vendorCommuneFilter}
                onChange={(e) => setVendorCommuneFilter(e.target.value)}
              >
                {KINSHASA_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            {vendorsByCommune.length === 0 ? (
              <p
                style={{
                  margin: '10px 0 0',
                  color: 'var(--muted)',
                  fontSize: '0.86rem',
                }}
              >
                Aucun établissement pour cette commune.
              </p>
            ) : (
              <div className="form-stack" style={{ marginTop: 12 }}>
                {vendorsByCommune.map(([commune, rows]) => (
                  <div key={commune} className="form-stack">
                    <div className="row-between">
                      <span className="tag">{commune}</span>
                      <small style={{ color: 'var(--muted)' }}>
                        {rows.length} établissement(s)
                      </small>
                    </div>
                    {rows.map((row) => (
                      <div key={row.id} className="list-item">
                        <div className="row-gap">
                          {row.logo_url ? (
                            <img
                              src={row.logo_url}
                              alt={row.business_name || row.full_name || 'Logo'}
                              style={{
                                width: 40,
                                height: 40,
                                borderRadius: 10,
                                objectFit: 'cover',
                                flexShrink: 0,
                              }}
                            />
                          ) : null}
                          <div>
                            <strong>
                              {row.business_name || row.full_name || 'Sans nom'}
                            </strong>
                            {row.slogan ? (
                              <div style={{ fontSize: '0.8rem', fontStyle: 'italic' }}>
                                « {row.slogan} »
                              </div>
                            ) : null}
                            <small style={{ color: 'var(--muted)' }}>
                              {row.phone || 'Numéro non défini'}
                              {row.business_address ? ` · ${row.business_address}` : ''}
                            </small>
                            {row.announcement_title || row.announcement_body ? (
                              <div style={{ fontSize: '0.78rem', marginTop: 4 }}>
                                <strong>Annonce :</strong> {row.announcement_title}{' '}
                                {row.announcement_body ? `— ${row.announcement_body}` : ''}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h3>Livreurs enregistrés ({couriers.length})</h3>
            {couriers.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem' }}>
                Aucun livreur enregistré.
              </p>
            ) : (
              <div className="form-stack">
                {couriers.map((row) => (
                  <div key={row.id} className="list-item">
                    <div>
                      <div className="row-gap">
                        <span className="tag">courier</span>
                        <strong>{row.full_name || 'Sans nom'}</strong>
                      </div>
                      <small style={{ color: 'var(--muted)' }}>
                        {row.phone || 'Numéro non défini'}
                        {row.delivery_zone ? ` · Zone : ${row.delivery_zone}` : ''}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}

      {isCourier ? (
        <section className="card">
          <div className="row-between">
            <h3 style={{ margin: 0 }}>Commandes par zone</h3>
            <select
              style={{ maxWidth: 190 }}
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
            >
              {KINSHASA_ZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>
        </section>
      ) : null}

      <section className="card">
        <h3>Flux des commandes</h3>
        {visibleOrders.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem' }}>
            Aucune commande pour ce filtre.
          </p>
        ) : (
          <div className="form-stack">
            {visibleOrders.map((order) => {
              const offers = offersByOrder[order.id] ?? [];
              const msgs = messagesByOrder[order.id] ?? [];
              const myPendingOffer = offers.find(
                (off) => off.courier_id === userId && off.status === 'pending'
              );
              const pickupCommune = order.pickup_commune || shopCommune;
              const sortedCouriers = [...couriers].sort((a, b) => {
                const aNear = a.delivery_zone === pickupCommune ? 0 : 1;
                const bNear = b.delivery_zone === pickupCommune ? 0 : 1;
                return aNear - bNear;
              });
              const chosenCourierId =
                selectedCourierByOrder[order.id] || sortedCouriers[0]?.id || '';

              return (
                <div
                  key={order.id}
                  className="list-item"
                  style={{ flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <div className="row-between">
                    <div>
                      <strong>#{order.id.slice(0, 8)}</strong> ·{' '}
                      <span className="tag">{order.commune}</span>{' '}
                      <span className="tag">{order.status}</span>
                    </div>
                    <strong>{formatCDF(order.total_cdf)}</strong>
                  </div>

                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                    {order.delivery_address} · Créneau {order.delivery_window} · Frais
                    trajet : {formatCDF(order.delivery_fee_cdf)}
                  </div>

                  <div className="row-gap" style={{ flexWrap: 'wrap' }}>
                    {isVendor && order.status === 'pending' ? (
                      <button
                        type="button"
                        className="btn btn--sm btn--primary"
                        onClick={() => void updateOrderStatus(order.id, 'confirmed')}
                      >
                        Valider cuisine
                      </button>
                    ) : null}
                    {isVendor && order.status === 'confirmed' ? (
                      <button
                        type="button"
                        className="btn btn--sm btn--brand"
                        onClick={() => void updateOrderStatus(order.id, 'preparing')}
                      >
                        Mettre en préparation
                      </button>
                    ) : null}
                    {isCourier && order.status === 'out_for_delivery' ? (
                      <button
                        type="button"
                        className="btn btn--sm"
                        style={{
                          backgroundColor: '#16a34a',
                          color: '#fff',
                          borderColor: '#16a34a',
                        }}
                        onClick={() => void updateOrderStatus(order.id, 'delivered')}
                      >
                        Marquer livrée
                      </button>
                    ) : null}
                  </div>

                  {role === 'courier' && myPendingOffer ? (
                    <div
                      style={{
                        marginTop: 8,
                        padding: 10,
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                      }}
                    >
                      <strong>Course proposée par l’établissement</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: 4 }}>
                        Retrait : {myPendingOffer.pickup_address}
                        <br />
                        Livraison : {myPendingOffer.delivery_address}
                        <br />
                        Heure souhaitée : {myPendingOffer.delivery_window}
                      </div>
                      <div className="row-gap" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn--sm"
                          style={{ backgroundColor: '#16a34a', color: '#fff' }}
                          disabled={dispatchBusyId === order.id}
                          onClick={() =>
                            void handleCourierOfferDecision(myPendingOffer, 'accepted')
                          }
                        >
                          Accepter (commande reçue)
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm"
                          style={{ backgroundColor: '#dc2626', color: '#fff' }}
                          disabled={dispatchBusyId === order.id}
                          onClick={() =>
                            void handleCourierOfferDecision(myPendingOffer, 'declined')
                          }
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {offers.length > 0 ? (
                    <div className="form-stack" style={{ marginTop: 6 }}>
                      {offers.map((off) => {
                        const isAccepted = off.status === 'accepted';
                        const isDeclined = off.status === 'declined';
                        const badgeColor = isAccepted
                          ? '#16a34a'
                          : isDeclined
                            ? '#dc2626'
                            : '#ca8a04';
                        const badgeText = isAccepted
                          ? 'ACCEPTÉ PAR LE LIVREUR'
                          : isDeclined
                            ? 'REFUSÉ PAR LE LIVREUR'
                            : 'EN ATTENTE DE RÉPONSE DU LIVREUR';
                        const courierObj = couriers.find(
                          (c) => c.id === off.courier_id
                        );
                        return (
                          <div
                            key={off.id}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: `1px solid ${badgeColor}`,
                              color: badgeColor,
                              fontSize: '0.8rem',
                              fontWeight: 600,
                            }}
                          >
                            {courierObj?.full_name || off.courier_id.slice(0, 8)} —{' '}
                            {badgeText}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {msgs.length > 0 ? (
                    <div className="form-stack" style={{ marginTop: 6 }}>
                      {msgs.map((m) => (
                        <div
                          key={m.id}
                          style={{
                            fontSize: '0.8rem',
                            padding: 8,
                            borderRadius: 8,
                            background: m.is_no_courier_alert
                              ? 'rgba(220,38,38,0.12)'
                              : m.sender_role === 'courier'
                                ? 'rgba(22,163,74,0.12)'
                                : 'rgba(0,0,0,0.04)',
                          }}
                        >
                          <strong>
                            {m.sender_role === 'courier' ? 'Livreur' : m.sender_role} :
                          </strong>{' '}
                          {m.body}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {isVendor ? (
                    <div
                      className="form-stack"
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <div className="row-gap">
                        <select
                          style={{ flex: 1 }}
                          value={chosenCourierId}
                          onChange={(e) =>
                            setSelectedCourierByOrder((prev) => ({
                              ...prev,
                              [order.id]: e.target.value,
                            }))
                          }
                        >
                          {sortedCouriers.length === 0 ? (
                            <option value="">Aucun livreur enregistré</option>
                          ) : (
                            sortedCouriers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {(c.delivery_zone === pickupCommune ? '★ ' : '') +
                                  (c.full_name || c.phone || c.id.slice(0, 8)) +
                                  (c.delivery_zone ? ` (${c.delivery_zone})` : '')}
                              </option>
                            ))
                          )}
                        </select>
                        <button
                          type="button"
                          className="btn btn--sm btn--primary"
                          disabled={dispatchBusyId === order.id || !chosenCourierId}
                          onClick={() =>
                            void handleDispatchToCourier(order, chosenCourierId)
                          }
                        >
                          Envoyer au livreur
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Écrire au client (ou laisser vide pour message d'absence de livreur)..."
                        value={clientNoteByOrder[order.id] ?? ''}
                        onChange={(e) =>
                          setClientNoteByOrder((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                      />

                      <div className="row-gap" style={{ flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn--sm"
                          disabled={dispatchBusyId === order.id}
                          onClick={() => void handleSendClientMessage(order, false)}
                        >
                          Envoyer message au client
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm"
                          style={{ backgroundColor: '#dc2626', color: '#fff' }}
                          disabled={dispatchBusyId === order.id}
                          onClick={() => void handleSendClientMessage(order, true)}
                        >
                          Pas de livreur → orienter vers autre resto
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {isVendor ? (
        <>
          {role === 'vendor' ? (
            <section className="card">
              <h3>Mon établissement, logo, slogan & annonces</h3>
              <form onSubmit={handleSaveShop} className="form-stack">
                <div className="row-gap" style={{ alignItems: 'center' }}>
                  {activeLogoSrc ? (
                    <img
                      src={activeLogoSrc}
                      alt="Logo de l'établissement"
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 14,
                        objectFit: 'cover',
                        border: '1px solid var(--border)',
                        flexShrink: 0,
                      }}
                    />
                  ) : null}
                  <label className="field" style={{ flex: 1 }}>
                    Logo de l’établissement (galerie)
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleSelectLogo}
                    />
                  </label>
                </div>

                <label className="field">
                  Nom commercial
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    required
                  />
                </label>

                <label className="field">
                  Commune
                  <select
                    value={shopCommune}
                    onChange={(e) => setShopCommune(e.target.value)}
                  >
                    {KINSHASA_COMMUNES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  Slogan de l’établissement
                  <input
                    type="text"
                    maxLength={140}
                    placeholder="Ex. Le goût maison, livré chaud à Gombe"
                    value={slogan}
                    onChange={(e) => setSlogan(e.target.value)}
                  />
                </label>

                <label className="field">
                  Adresse
                  <input
                    type="text"
                    value={shopAddress}
                    onChange={(e) => setShopAddress(e.target.value)}
                  />
                </label>

                <div className="row-gap">
                  <label className="field" style={{ flex: 1 }}>
                    Ouverture
                    <input
                      type="time"
                      value={openTime}
                      onChange={(e) => setOpenTime(e.target.value)}
                    />
                  </label>
                  <label className="field" style={{ flex: 1 }}>
                    Fermeture
                    <input
                      type="time"
                      value={closeTime}
                      onChange={(e) => setCloseTime(e.target.value)}
                    />
                  </label>
                </div>

                <hr style={{ width: '100%', opacity: 0.2, margin: '4px 0' }} />

                <label className="field">
                  Titre de l’annonce (promo, rupture, horaire spécial)
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Ex. Livraison offerte dès 30 000 CDF"
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                  />
                </label>

                <label className="field">
                  Message de l’annonce
                  <textarea
                    rows={3}
                    maxLength={320}
                    placeholder="Détails visibles par les clients sur ta fiche établissement..."
                    value={announcementBody}
                    onChange={(e) => setAnnouncementBody(e.target.value)}
                  />
                </label>

                {announcementUpdatedAt ? (
                  <small style={{ color: 'var(--muted)' }}>
                    Dernière mise à jour :{' '}
                    {new Date(announcementUpdatedAt).toLocaleString('fr-CD')}
                  </small>
                ) : null}

                <div className="row-gap">
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={savingShop}
                    style={{ flex: 1 }}
                  >
                    {savingShop ? 'Enregistrement...' : 'Enregistrer l’établissement'}
                  </button>
                  {announcementTitle || announcementBody ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={savingShop}
                      onClick={() => void handleClearAnnouncement()}
                    >
                      Retirer l’annonce
                    </button>
                  ) : null}
                </div>
              </form>
            </section>
          ) : null}

          <section className="card">
            <h3>Ajouter un plat au menu</h3>
            <form onSubmit={handleAddMeal} className="form-stack">
              <label className="field">
                Nom du plat
                <input
                  type="text"
                  placeholder="Ex. Poulet DG + riz"
                  value={mealTitle}
                  onChange={(e) => setMealTitle(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                Description
                <input
                  type="text"
                  placeholder="Accompagnement, portion..."
                  value={mealDesc}
                  onChange={(e) => setMealDesc(e.target.value)}
                />
              </label>
              <div className="row-gap">
                <label className="field" style={{ flex: 1 }}>
                  Prix (CDF)
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={mealPrice}
                    onChange={(e) => setMealPrice(e.target.value)}
                    required
                  />
                </label>
                <label className="field" style={{ flex: 1 }}>
                  Quota jour
                  <input
                    type="number"
                    min={1}
                    value={mealQuota}
                    onChange={(e) => setMealQuota(e.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                Photo du plat (galerie obligatoire · max 5 Mo)
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleSelectMealPhoto}
                  required
                />
              </label>
              {mealPreview ? (
                <div
                  style={{
                    borderRadius: 12,
                    overflow: 'hidden',
                    border: '1px solid var(--border)',
                    maxHeight: 200,
                  }}
                >
                  <img
                    src={mealPreview}
                    alt="Aperçu du plat"
                    style={{
                      width: '100%',
                      height: 180,
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                </div>
              ) : null}
              <button
                type="submit"
                className="btn btn--brand"
                disabled={creatingMeal || !mealFile}
              >
                {creatingMeal ? 'Envoi photo & publication...' : 'Publier le plat'}
              </button>
            </form>
          </section>

          <section className="card">
            <h3>Plats actifs ({meals.length})</h3>
            <div className="form-stack">
              {meals.map((meal) => (
                <div key={meal.id} className="list-item">
                  <div className="row-gap">
                    {meal.image_url ? (
                      <img
                        src={meal.image_url}
                        alt={meal.title}
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 10,
                          objectFit: 'cover',
                          flexShrink: 0,
                        }}
                      />
                    ) : null}
                    <div>
                      <strong>{meal.title}</strong> · {formatCDF(meal.price_cdf)}
                      <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                        Quota : {meal.daily_quota}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn--sm ${meal.available ? '' : 'btn--primary'}`}
                    onClick={() => void toggleMealAvailable(meal)}
                  >
                    {meal.available ? 'Suspendre' : 'Activer'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
