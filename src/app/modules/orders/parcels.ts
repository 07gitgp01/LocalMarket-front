import { ORDER_TRACKING_STEPS, Order, OrderItem, OrderStatus, VendorOrder } from '@shared/models/order.model';

/** Libellés au masculin : ils qualifient un « colis » (une sous-commande). */
export const PARCEL_STATUS_LABELS: Record<OrderStatus, string> = {
    pending: 'En attente',
    confirmed: 'Confirmé',
    processing: 'En préparation',
    shipped: 'Expédié',
    delivered: 'Livré',
    cancelled: 'Annulé',
    refunded: 'Remboursé'
};

/** Statuts que le résumé met en avant, du plus avancé au moins avancé. */
const SUMMARY_ORDER: { status: OrderStatus; singular: string; plural: string }[] = [
    { status: OrderStatus.DELIVERED, singular: 'livré', plural: 'livrés' },
    { status: OrderStatus.SHIPPED, singular: 'expédié', plural: 'expédiés' },
    { status: OrderStatus.PROCESSING, singular: 'en préparation', plural: 'en préparation' },
    { status: OrderStatus.CONFIRMED, singular: 'confirmé', plural: 'confirmés' }
];

/** Nombre de boutiques (colis) d'une commande. */
export function shopCount(order: Pick<Order, 'vendorOrders'>): number {
    return order.vendorOrders?.length ?? 0;
}

/**
 * Résumé discret de l'avancement d'une commande multi-boutiques,
 * ex. « 1 colis expédié sur 2 » ou « 1 colis livré sur 3 · 1 annulé ».
 * `null` pour une commande mono-boutique ou si tous les colis ont le même statut.
 */
export function parcelSummary(order: Pick<Order, 'vendorOrders'>): string | null {
    const parcels = order.vendorOrders ?? [];
    const total = parcels.length;
    if (total < 2) return null;
    const counts = new Map<OrderStatus, number>();
    for (const p of parcels) counts.set(p.status, (counts.get(p.status) ?? 0) + 1);
    if (counts.size < 2) return null;

    const pieces: string[] = [];
    const lead = SUMMARY_ORDER.find(s => (counts.get(s.status) ?? 0) > 0);
    if (lead) {
        const n = counts.get(lead.status)!;
        pieces.push(`${n} colis ${n > 1 ? lead.plural : lead.singular} sur ${total}`);
    }
    const cancelled = counts.get(OrderStatus.CANCELLED) ?? 0;
    if (cancelled) pieces.push(lead ? `${cancelled} annulé${cancelled > 1 ? 's' : ''}` : `${cancelled} colis annulé${cancelled > 1 ? 's' : ''} sur ${total}`);
    const refunded = counts.get(OrderStatus.REFUNDED) ?? 0;
    if (refunded) pieces.push(`${refunded} remboursé${refunded > 1 ? 's' : ''}`);
    return pieces.length ? pieces.join(' · ') : null;
}

/** Lignes de la commande appartenant à un colis (repli sur la boutique pour les anciennes données). */
export function itemsOfParcel(order: Pick<Order, 'items'>, parcel: VendorOrder): OrderItem[] {
    return order.items.filter(item =>
        item.vendorOrderId != null ? item.vendorOrderId === parcel.id : item.vendorId === parcel.vendorId);
}

export interface ParcelStep {
    status: OrderStatus;
    label: string;
    date: string | null;
    done: boolean;
    current: boolean;
}

/** Mini-suivi d'un colis, daté à partir de son historique. */
export function parcelSteps(parcel: VendorOrder): ParcelStep[] {
    const reached = new Map<OrderStatus, string>();
    for (const event of parcel.history ?? []) {
        if (!reached.has(event.status)) reached.set(event.status, event.createdAt);
    }
    const terminated = parcel.status === OrderStatus.CANCELLED || parcel.status === OrderStatus.REFUNDED;
    const currentIndex = ORDER_TRACKING_STEPS.indexOf(parcel.status);
    const lastReached = currentIndex >= 0
        ? currentIndex
        : Math.max(0, ...ORDER_TRACKING_STEPS.map((s, i) => (reached.has(s) ? i : -1)));
    return ORDER_TRACKING_STEPS.map((status, index) => ({
        status,
        label: PARCEL_STATUS_LABELS[status],
        date: reached.get(status) ?? null,
        done: index < lastReached || (index === lastReached && (terminated || status === OrderStatus.DELIVERED)),
        current: !terminated && index === currentIndex && status !== OrderStatus.DELIVERED
    }));
}
