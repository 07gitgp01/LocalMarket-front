import { PaymentMethod, PaymentMethodInfo } from '@shared/models/order.model';
import { formatPaymentList, sortPaymentMethods } from './payment.service';

function method(code: PaymentMethod, enabled: boolean): PaymentMethodInfo {
    return { code, label: code, kind: 'mobile_money', requiresPhone: true, requiresOtp: false, enabled, description: '' };
}

describe('sortPaymentMethods', () => {
    it('met Wave et le paiement à la livraison en tête, les moyens indisponibles en dernier', () => {
        const sorted = sortPaymentMethods([
            method(PaymentMethod.ORANGE_MONEY, false),
            method(PaymentMethod.CARD, false),
            method(PaymentMethod.CASH_ON_DELIVERY, true),
            method(PaymentMethod.MOOV_MONEY, true),
            method(PaymentMethod.WAVE, true)
        ]);
        expect(sorted.map(m => m.code)).toEqual([
            PaymentMethod.WAVE,
            PaymentMethod.CASH_ON_DELIVERY,
            PaymentMethod.MOOV_MONEY,
            PaymentMethod.ORANGE_MONEY,
            PaymentMethod.CARD
        ]);
    });
});

describe('formatPaymentList', () => {
    it('énumère les moyens acceptés en français', () => {
        expect(formatPaymentList([PaymentMethod.WAVE, PaymentMethod.CASH_ON_DELIVERY])).toBe('Wave ou à la livraison');
        expect(formatPaymentList([PaymentMethod.ORANGE_MONEY, PaymentMethod.WAVE, PaymentMethod.CASH_ON_DELIVERY]))
            .toBe('Orange Money, Wave ou à la livraison');
        expect(formatPaymentList([PaymentMethod.WAVE])).toBe('Wave');
        expect(formatPaymentList([])).toBe('');
    });
});
