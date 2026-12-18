import { PageQuery } from './common.model';

export enum OrderStatus {
    PENDING = 'pending',
    CONFIRMED = 'confirmed',
    PROCESSING = 'processing',
    SHIPPED = 'shipped',
    DELIVERED = 'delivered',
    CANCELLED = 'cancelled',
    REFUNDED = 'refunded'
}

export enum PaymentMethod {
    ORANGE_MONEY = 'orange_money',
    MOOV_MONEY = 'moov_money',
    WAVE = 'wave',
    CASH_ON_DELIVERY = 'cash_on_delivery',
    CARD = 'card'
}

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type DeliveryMethod = 'standard' | 'express' | 'pickup';

export interface ShippingAddress {
    fullName: string;
    phone: string;
    street: string;
    city: string;
    region: string;
    postalCode?: string;
    country?: string;
    instructions?: string | null;
}

export interface OrderItem {
    id: number;
    /** Sous-commande (colis d'une boutique) à laquelle appartient la ligne */
    vendorOrderId: number | null;
    productId: number;
    vendorId: number;
    name: string;
    productName: string;
    unit: string;
    image: string | null;
    price: number;
    quantity: number;
    total: number;
}

export interface OrderStatusEvent {
    status: OrderStatus;
    note: string | null;
    createdAt: string;
}

/** Sous-commande : la part d'une boutique dans une commande client (un colis). */
export interface VendorOrder {
    id: number;
    vendorId: number;
    shopName: string | null;
    number: string;
    status: OrderStatus;
    subtotal: number;
    /** Taux de commission figé à l'achat (0.08 = 8 %) */
    commissionRate: number;
    commissionAmount: number;
    /** Net reversé à la boutique (sous-total − commission) */
    payoutAmount: number;
    payoutId: number | null;
    shippedAt: string | null;
    deliveredAt: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    history: OrderStatusEvent[];
    /** Paiement à la livraison : espèces à remettre au livreur pour ce colis (null sinon). */
    cashDue?: number | null;
    /** Qui a encaissé les espèces (« platform » : livreur LocalMarket) ; null tant que non encaissé. */
    cashCollectedBy?: string | null;
    cashCollectedAmount?: number | null;
    cashCollectedAt?: string | null;
    /** Espèces remises par le livreur à LocalMarket (remise de caisse) : la part devient reversable. */
    cashRemittedAt?: string | null;
}

/** Colis encaissé en espèces par le livreur, pas encore remis à LocalMarket. */
export interface CashRemittanceDue {
    vendorOrderId: number;
    number: string;
    orderId: number;
    orderNumber: string;
    vendorId: number;
    shopName: string | null;
    amount: number;
    collectedAt: string;
}

export interface CashRemittanceResult {
    remitted: number;
    amount: number;
}

export interface Order {
    id: number;
    orderNumber: string;
    userId: number;
    status: OrderStatus;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    transactionId: string | null;
    deliveryMethod: DeliveryMethod;
    subtotal: number;
    shippingCost: number;
    tax: number;
    discount: number;
    total: number;
    shippingAddress: ShippingAddress;
    notes: string | null;
    estimatedDeliveryDate: string | null;
    deliveryDate: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    items: OrderItem[];
    history: OrderStatusEvent[];
    createdAt: string;
    updatedAt: string | null;
    /** Présent pour les vues vendeur et admin */
    customer: { id: number; firstName: string; lastName: string; email: string; phone: string } | null;
    /** Vue vendeur : total de ses seules lignes */
    vendorSubtotal: number | null;
    /** Montant à rembourser au client (parts annulées après paiement) */
    refundDue: number;
    /** Une sous-commande par boutique (vue vendeur : la sienne uniquement) */
    vendorOrders: VendorOrder[];
}

export interface CheckoutRequest {
    items: { productId: number; quantity: number }[];
    shippingAddress: ShippingAddress;
    paymentMethod: PaymentMethod;
    deliveryMethod: DeliveryMethod;
    notes?: string;
}

export interface ShippingQuote {
    shippingCost: number;
    freeShippingThreshold: number;
    estimatedDays: number;
}

export interface OrderFilters extends PageQuery {
    status?: string;
    q?: string;
}

// --- Reversements -------------------------------------------------------------
/** Solde d'une boutique. Disponible = livré + payé par le client, pas encore reversé. */
export interface VendorEarnings {
    vendorId: number;
    commissionRate: number;
    pending: number;
    available: number;
    paidOut: number;
    totalCommission: number;
    availableOrders: number;
}

export type PayoutMethod = 'mobile_money' | 'bank_transfer' | 'cash';

export interface VendorPayout {
    id: number;
    reference: string;
    vendorId: number;
    shopName: string | null;
    amount: number;
    ordersCount: number;
    method: PayoutMethod | string;
    note: string | null;
    createdAt: string;
}

/** Boutique ayant un solde disponible au reversement (vue admin). */
export interface PayoutDue {
    vendorId: number;
    shopName: string | null;
    amount: number;
    ordersCount: number;
}

export interface PayoutFilters extends PageQuery {
    vendorId?: number;
}

export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
    mobile_money: 'Mobile money',
    bank_transfer: 'Virement bancaire',
    cash: 'Espèces'
};

export function payoutMethodLabel(method: string): string {
    return PAYOUT_METHOD_LABELS[method as PayoutMethod] ?? method;
}

// --- Paiements ---------------------------------------------------------------
export interface PaymentMethodInfo {
    code: PaymentMethod;
    label: string;
    kind: 'mobile_money' | 'cash' | 'card';
    requiresPhone: boolean;
    requiresOtp: boolean;
    enabled: boolean;
    description: string;
}

export type PaymentState = 'pending' | 'awaiting_confirmation' | 'succeeded' | 'failed' | 'refunded' | 'cancelled';

export interface Payment {
    id: number;
    reference: string;
    orderId: number;
    method: PaymentMethod;
    amount: number;
    currency: string;
    status: PaymentState;
    phoneNumber: string | null;
    providerReference: string | null;
    failureReason: string | null;
    completedAt: string | null;
    createdAt: string;
    requiresOtp: boolean;
    instructions: string | null;
    redirectUrl: string | null;
}

// --- Libellés partagés -------------------------------------------------------
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
    pending: 'En attente',
    confirmed: 'Confirmée',
    processing: 'En préparation',
    shipped: 'Expédiée',
    delivered: 'Livrée',
    cancelled: 'Annulée',
    refunded: 'Remboursée'
};

/** Étapes affichées dans le suivi de commande */
export const ORDER_TRACKING_STEPS: OrderStatus[] = [
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED
];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    orange_money: 'Orange Money',
    moov_money: 'Moov Money',
    wave: 'Wave',
    cash_on_delivery: 'Paiement à la livraison',
    card: 'Carte bancaire'
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
    pending: 'En attente',
    paid: 'Payé',
    failed: 'Échoué',
    refunded: 'Remboursé'
};
