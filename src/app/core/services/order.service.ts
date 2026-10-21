import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import {
    CheckoutRequest,
    DeliveryMethod,
    Order,
    OrderFilters,
    OrderStatus,
    ShippingQuote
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
}
