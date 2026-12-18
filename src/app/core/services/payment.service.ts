import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { Payment, PaymentMethod, PaymentMethodInfo } from '@shared/models/order.model';

/** Paiements mobile money (Orange Money, Moov Money, Wave) et paiement à la livraison. */
@Injectable({ providedIn: 'root' })
export class PaymentService {
    private readonly api = inject(ApiService);
    private methods$?: Observable<PaymentMethodInfo[]>;

    /** Moyens de paiement, triés pour le paiement (voir `sortPaymentMethods`). */
    getMethods(): Observable<PaymentMethodInfo[]> {
        this.methods$ ??= this.api.get<PaymentMethodInfo[]>('/payments/methods').pipe(map(sortPaymentMethods), shareReplay(1));
        return this.methods$;
    }

    /**
     * Codes des moyens réellement acceptés (activés côté API), pour les textes
     * d'accueil et le pied de page. Repli sur le périmètre du pilote si l'API ne répond pas.
     */
    getAcceptedCodes(): Observable<PaymentMethod[]> {
        return this.getMethods().pipe(
            map(methods => methods.filter(m => m.enabled).map(m => m.code)),
            map(codes => (codes.length ? codes : [...PILOT_PAYMENT_METHODS])),
            catchError(() => of([...PILOT_PAYMENT_METHODS]))
        );
    }

    initiate(orderId: number, phoneNumber: string | null, method?: PaymentMethod): Observable<Payment> {
        return this.api.post<Payment>('/payments', { orderId, phoneNumber, method }, { context: silent() });
    }

    confirm(paymentId: number, otp: string | null): Observable<Payment> {
        return this.api.post<Payment>(`/payments/${paymentId}/confirm`, { otp }, { context: silent() });
    }

    /** `silent` : pas de toast d'erreur (sondage automatique du statut). */
    getPayment(paymentId: number, options: { silent?: boolean } = {}): Observable<Payment> {
        return this.api.get<Payment>(`/payments/${paymentId}`, {}, options.silent ? { context: silent() } : {});
    }

    getOrderPayments(orderId: number): Observable<Payment[]> {
        return this.api.get<Payment[]>(`/payments/order/${orderId}`);
    }
}

/**
 * Ordre d'affichage du pilote (Ouagadougou, Bobo-Dioulasso) : Wave puis paiement
 * à la livraison en tête ; les moyens indisponibles (désactivés côté API) en dernier.
 */
export const PAYMENT_METHOD_ORDER: readonly PaymentMethod[] = [
    PaymentMethod.WAVE,
    PaymentMethod.CASH_ON_DELIVERY,
    PaymentMethod.ORANGE_MONEY,
    PaymentMethod.MOOV_MONEY,
    PaymentMethod.CARD
];

/** Périmètre du pilote (repli quand la liste de l'API est indisponible). */
export const PILOT_PAYMENT_METHODS: readonly PaymentMethod[] = [PaymentMethod.WAVE, PaymentMethod.CASH_ON_DELIVERY];

/** Libellés courts pour les textes : « Wave ou à la livraison ». */
export const PAYMENT_SHORT_LABELS: Record<PaymentMethod, string> = {
    [PaymentMethod.ORANGE_MONEY]: 'Orange Money',
    [PaymentMethod.MOOV_MONEY]: 'Moov Money',
    [PaymentMethod.WAVE]: 'Wave',
    [PaymentMethod.CASH_ON_DELIVERY]: 'à la livraison',
    [PaymentMethod.CARD]: 'carte bancaire'
};

/** « Wave ou à la livraison », « Orange Money, Wave ou à la livraison »… */
export function formatPaymentList(codes: readonly PaymentMethod[]): string {
    const labels = codes.map(code => PAYMENT_SHORT_LABELS[code] ?? code);
    if (labels.length <= 1) return labels[0] ?? '';
    return labels.slice(0, -1).join(', ') + ' ou ' + labels[labels.length - 1];
}

export function sortPaymentMethods(methods: PaymentMethodInfo[]): PaymentMethodInfo[] {
    const rank = (m: PaymentMethodInfo) => {
        const index = PAYMENT_METHOD_ORDER.indexOf(m.code);
        return (m.enabled ? 0 : 100) + (index === -1 ? PAYMENT_METHOD_ORDER.length : index);
    };
    return [...methods].sort((a, b) => rank(a) - rank(b));
}

function silent(): HttpContext {
    return new HttpContext().set(SKIP_ERROR_TOAST, true);
}
