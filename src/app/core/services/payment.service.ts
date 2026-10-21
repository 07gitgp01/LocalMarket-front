import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { Payment, PaymentMethod, PaymentMethodInfo } from '@shared/models/order.model';

/** Paiements mobile money (Orange Money, Moov Money, Wave) et paiement à la livraison. */
@Injectable({ providedIn: 'root' })
export class PaymentService {
    private readonly api = inject(ApiService);
    private methods$?: Observable<PaymentMethodInfo[]>;

    getMethods(): Observable<PaymentMethodInfo[]> {
        this.methods$ ??= this.api.get<PaymentMethodInfo[]>('/payments/methods').pipe(shareReplay(1));
        return this.methods$;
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

function silent(): HttpContext {
    return new HttpContext().set(SKIP_ERROR_TOAST, true);
}
