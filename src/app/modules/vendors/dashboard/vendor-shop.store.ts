import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';
import { VendorService } from '@core/services/vendor.service';
import { NotificationService } from '@core/services/notification.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import { Vendor } from '@shared/models/product.model';

export type VendorShopState = 'loading' | 'ready' | 'none' | 'error';

/**
 * Boutique du vendeur connecté, partagée par le shell et les pages de l'espace vendeur.
 * Fournie au niveau des routes de l'espace vendeur (une instance par visite).
 */
@Injectable()
export class VendorShopStore {
    private readonly vendorService = inject(VendorService);
    private readonly notification = inject(NotificationService);

    readonly vendor = signal<Vendor | null>(null);
    readonly state = signal<VendorShopState>('loading');
    readonly errorMessage = signal<string | null>(null);
    readonly isActive = computed(() => this.vendor()?.status === 'active');

    load(): Observable<Vendor | null> {
        this.state.set('loading');
        this.errorMessage.set(null);
        return this.vendorService.getMyVendorSilently().pipe(
            tap(vendor => {
                this.vendor.set(vendor);
                this.state.set('ready');
            }),
            catchError((err: unknown) => {
                this.vendor.set(null);
                if (apiErrorCode(err) === 'vendor_not_found') {
                    this.state.set('none');
                } else {
                    const message = apiErrorMessage(err);
                    this.errorMessage.set(message);
                    this.notification.error(message);
                    this.state.set('error');
                }
                return of(null);
            })
        );
    }

    set(vendor: Vendor): void {
        this.vendor.set(vendor);
        this.state.set('ready');
    }
}
