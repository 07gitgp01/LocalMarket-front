import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import {
    CashRemittanceDue,
    CashRemittanceResult,
    CheckoutRequest,
    DeliveryMethod,
    Order,
    OrderFilters,
    OrderStatus,
    PayoutDue,
    PayoutFilters,
    PayoutMethod,
    ShippingQuote,
    VendorEarnings,
    VendorPayout
} from '@shared/models/order.model';
import { Page } from '@shared/models/common.model';

@Injectable({ providedIn: 'root' })
export class OrderService {
    private readonly api = inject(ApiService);

    /** Client : ses commandes. Admin : toutes. */
    getOrders(filters: OrderFilters = {}): Observable<Page<Order>> {
        return this.api.get<Page<Order>>('/orders', { ...filters });
    }

    /** Vendeur : commandes contenant ses produits (uniquement ses lignes). */
    getVendorOrders(filters: OrderFilters = {}): Observable<Page<Order>> {
        return this.api.get<Page<Order>>('/orders/vendor', { ...filters });
    }

    /** Dernière commande du client, sans toast d'erreur (vérification après une coupure réseau). */
    getLatestOrder(): Observable<Order | null> {
        return this.api.get<Page<Order>>('/orders', { page: 1, size: 1 }, { context: new HttpContext().set(SKIP_ERROR_TOAST, true) })
            .pipe(map(page => page.items[0] ?? null));
    }

    getOrder(id: number): Observable<Order> {
        return this.api.get<Order>(`/orders/${id}`);
    }

    /** Le serveur recalcule prix, frais de port et total : seules quantités et adresse sont envoyées. */
    placeOrder(request: CheckoutRequest): Observable<Order> {
        return this.api.post<Order>('/orders', request, { context: new HttpContext().set(SKIP_ERROR_TOAST, true) });
    }

    updateOrderStatus(id: number, status: OrderStatus, note?: string): Observable<Order> {
        return this.api.patch<Order>(`/orders/${id}/status`, { status, note });
    }

    cancelOrder(id: number, reason?: string): Observable<Order> {
        return this.api.post<Order>(`/orders/${id}/cancel`, { reason });
    }

    getShippingQuote(subtotal: number, region: string | null, deliveryMethod: DeliveryMethod): Observable<ShippingQuote> {
        return this.api.post<ShippingQuote>('/orders/shipping-quote', { subtotal, region, deliveryMethod });
    }

    // --- Reversements ----------------------------------------------------------

    /** Vendeur : solde de sa boutique (en cours, disponible, déjà reversé). */
    getMyEarnings(): Observable<VendorEarnings> {
        return this.api.get<VendorEarnings>('/orders/vendor/earnings');
    }

    /** Admin : tous les reversements (filtrables par boutique). Vendeur : les siens. */
    getPayouts(filters: PayoutFilters = {}): Observable<Page<VendorPayout>> {
        return this.api.get<Page<VendorPayout>>('/orders/payouts', { ...filters });
    }

    /** Admin : boutiques ayant un solde disponible au reversement. */
    /** Admin : colis payés en espèces, encaissés par le livreur mais pas encore remis à LocalMarket. */
    getCashRemittancesPending(): Observable<CashRemittanceDue[]> {
        return this.api.get<CashRemittanceDue[]>('/orders/cash-remittances/pending');
    }

    /** Admin : enregistre la remise de caisse du livreur ; les parts deviennent reversables. */
    remitCash(vendorOrderIds: number[]): Observable<CashRemittanceResult> {
        return this.api.post<CashRemittanceResult>('/orders/cash-remittances', { vendorOrderIds });
    }

    getPayoutsDue(): Observable<PayoutDue[]> {
        return this.api.get<PayoutDue[]>('/orders/payouts/due');
    }

    /** Admin : enregistre le reversement de tout le solde disponible d'une boutique. */
    createPayout(vendorId: number, method: PayoutMethod, note?: string): Observable<VendorPayout> {
        return this.api.post<VendorPayout>('/orders/payouts', { vendorId, method, note: note || null });
    }
}
