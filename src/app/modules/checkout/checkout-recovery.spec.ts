import { Order } from '@shared/models/order.model';
import { isSameRecentOrder } from './checkout.component';

function order(createdAt: string, productIds: number[]): Order {
    return { createdAt, items: productIds.map(productId => ({ productId })) } as unknown as Order;
}

describe('isSameRecentOrder (reprise après coupure réseau)', () => {
    const submittedAt = Date.parse('2026-12-18T10:00:00Z');

    it('reconnaît la commande créée pendant l’envoi', () => {
        expect(isSameRecentOrder(order('2026-12-18T10:00:05Z', [3, 7]), [7, 3], submittedAt)).toBeTrue();
    });

    it('ignore une commande plus ancienne ou avec d’autres produits', () => {
        expect(isSameRecentOrder(order('2026-12-18T09:50:00Z', [3, 7]), [3, 7], submittedAt)).toBeFalse();
        expect(isSameRecentOrder(order('2026-12-18T10:00:05Z', [3]), [3, 7], submittedAt)).toBeFalse();
    });
});
