import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { Vendor, VendorFilters, VendorInput } from '@shared/models/product.model';
import { Page } from '@shared/models/common.model';

@Injectable({ providedIn: 'root' })
export class VendorService {
    private readonly api = inject(ApiService);

    /** Annuaire paginé. Le public ne reçoit que les boutiques actives ; l'admin peut filtrer par statut. */
    getVendors(filters: VendorFilters = {}): Observable<Page<Vendor>> {
        return this.api.get<Page<Vendor>>('/vendors', { ...filters });
    }

    getVendor(id: number): Observable<Vendor> {
        return this.api.get<Vendor>(`/vendors/${id}`);
    }

    /** Boutique du vendeur connecté. */
    getMyVendor(): Observable<Vendor> {
        return this.api.get<Vendor>('/vendors/me');
    }

    /**
     * Boutique du vendeur connecté, sans toast d'erreur global : l'appelant gère lui-même
     * le 404 `vendor_not_found` (compte vendeur sans boutique) et les autres erreurs.
     */
    getMyVendorSilently(): Observable<Vendor> {
        return this.api.get<Vendor>('/vendors/me', {}, { context: new HttpContext().set(SKIP_ERROR_TOAST, true) });
    }

    /** Candidature : crée la boutique (en attente de validation). */
    applyAsVendor(data: VendorInput & { shopName: string }): Observable<Vendor> {
        return this.api.post<Vendor>('/vendors', data);
    }

    updateVendor(id: number, changes: VendorInput): Observable<Vendor> {
        return this.api.patch<Vendor>(`/vendors/${id}`, changes);
    }

    approveVendor(id: number): Observable<Vendor> {
        return this.api.post<Vendor>(`/vendors/${id}/approve`);
    }

    rejectVendor(id: number, reason: string): Observable<Vendor> {
        return this.api.post<Vendor>(`/vendors/${id}/reject`, { reason });
    }

    suspendVendor(id: number, reason?: string): Observable<Vendor> {
        return this.api.post<Vendor>(`/vendors/${id}/suspend`, { reason: reason || null });
    }

    reactivateVendor(id: number): Observable<Vendor> {
        return this.api.post<Vendor>(`/vendors/${id}/reactivate`);
    }

    deleteVendor(id: number): Observable<void> {
        return this.api.delete(`/vendors/${id}`);
    }
}
