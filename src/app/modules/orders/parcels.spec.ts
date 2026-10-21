import { Order, OrderItem, OrderStatus, VendorOrder } from '@shared/models/order.model';
import { itemsOfParcel, parcelSteps, parcelSummary, shopCount } from './parcels';

function parcel(id: number, status: OrderStatus, history: { status: OrderStatus; createdAt: string }[] = []): VendorOrder {
    return {
        id, vendorId: id * 10, shopName: `Boutique ${id}`, number: `LM-1-${id}`, status,
        subtotal: 1000, commissionRate: 0.08, commissionAmount: 80, payoutAmount: 920, payoutId: null,
        shippedAt: null, deliveredAt: null, cancelledAt: null, cancelReason: null,
        history: history.map(h => ({ ...h, note: null }))
    };
}

function withParcels(...statuses: OrderStatus[]): Pick<Order, 'vendorOrders'> {
    return { vendorOrders: statuses.map((s, i) => parcel(i + 1, s)) };
}

describe('parcels', () => {
    describe('parcelSummary', () => {
        it('ne résume pas une commande mono-boutique', () => {
            expect(parcelSummary(withParcels(OrderStatus.SHIPPED))).toBeNull();
            expect(parcelSummary({ vendorOrders: [] })).toBeNull();
        });

        it('ne résume pas des colis au même statut', () => {
            expect(parcelSummary(withParcels(OrderStatus.CONFIRMED, OrderStatus.CONFIRMED))).toBeNull();
        });

        it('met en avant le colis le plus avancé', () => {
            expect(parcelSummary(withParcels(OrderStatus.SHIPPED, OrderStatus.CONFIRMED))).toBe('1 colis expédié sur 2');
            expect(parcelSummary(withParcels(OrderStatus.DELIVERED, OrderStatus.DELIVERED, OrderStatus.SHIPPED)))
                .toBe('2 colis livrés sur 3');
            expect(parcelSummary(withParcels(OrderStatus.PROCESSING, OrderStatus.PENDING))).toBe('1 colis en préparation sur 2');
        });

        it('signale les colis annulés', () => {
            expect(parcelSummary(withParcels(OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.SHIPPED)))
                .toBe('1 colis livré sur 3 · 1 annulé');
            expect(parcelSummary(withParcels(OrderStatus.PENDING, OrderStatus.CANCELLED))).toBe('1 colis annulé sur 2');
        });
    });

    it('compte les boutiques', () => {
        expect(shopCount(withParcels(OrderStatus.PENDING, OrderStatus.PENDING))).toBe(2);
        expect(shopCount({ vendorOrders: undefined as unknown as VendorOrder[] })).toBe(0);
    });

    it('rattache les lignes à leur colis (vendorOrderId, sinon boutique)', () => {
        const p = parcel(1, OrderStatus.PENDING);
        const items = [
            { id: 1, vendorOrderId: 1, vendorId: 10 },
            { id: 2, vendorOrderId: 2, vendorId: 20 },
            { id: 3, vendorOrderId: null, vendorId: 10 }
        ] as OrderItem[];
        expect(itemsOfParcel({ items }, p).map(i => i.id)).toEqual([1, 3]);
    });

    describe('parcelSteps', () => {
        it('date les étapes atteintes et marque l\'étape courante', () => {
            const steps = parcelSteps(parcel(1, OrderStatus.SHIPPED, [
                { status: OrderStatus.PENDING, createdAt: '2026-10-01T08:00:00Z' },
                { status: OrderStatus.CONFIRMED, createdAt: '2026-10-01T09:00:00Z' },
                { status: OrderStatus.SHIPPED, createdAt: '2026-10-02T10:00:00Z' }
            ]));
            expect(steps.map(s => s.label)).toEqual(['En attente', 'Confirmé', 'En préparation', 'Expédié', 'Livré']);
            expect(steps.filter(s => s.done).map(s => s.status)).toEqual([OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING]);
            expect(steps.find(s => s.current)?.status).toBe(OrderStatus.SHIPPED);
            expect(steps[3].date).toBe('2026-10-02T10:00:00Z');
            expect(steps[2].date).toBeNull();
        });

        it('un colis annulé n\'a pas d\'étape en cours', () => {
            const steps = parcelSteps(parcel(1, OrderStatus.CANCELLED, [
                { status: OrderStatus.PENDING, createdAt: '2026-10-01T08:00:00Z' },
                { status: OrderStatus.CONFIRMED, createdAt: '2026-10-01T09:00:00Z' },
                { status: OrderStatus.CANCELLED, createdAt: '2026-10-01T10:00:00Z' }
            ]));
            expect(steps.some(s => s.current)).toBeFalse();
            expect(steps.filter(s => s.done).map(s => s.status)).toEqual([OrderStatus.PENDING, OrderStatus.CONFIRMED]);
        });

        it('un colis livré est entièrement terminé', () => {
            const steps = parcelSteps(parcel(1, OrderStatus.DELIVERED));
            expect(steps.every(s => s.done)).toBeTrue();
        });
    });
});
