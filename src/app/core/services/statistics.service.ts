import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { ApiService } from './api.service';
import { AdminStats, PublicStats, VendorStats } from '@shared/models/stats.model';

/** Tableaux de bord : tous les agrégats sont calculés par l'API. */
@Injectable({ providedIn: 'root' })
export class StatisticsService {
    private readonly api = inject(ApiService);
    private public$?: Observable<PublicStats>;

    getPublicStats(): Observable<PublicStats> {
        this.public$ ??= this.api.get<PublicStats>('/stats/public').pipe(shareReplay(1));
        return this.public$;
    }

    getAdminStats(): Observable<AdminStats> {
        return this.api.get<AdminStats>('/stats/admin');
    }

    /** Statistiques de la boutique du vendeur connecté. */
    getMyVendorStats(): Observable<VendorStats> {
        return this.api.get<VendorStats>('/stats/vendor');
    }

    getVendorStats(vendorId: number): Observable<VendorStats> {
        return this.api.get<VendorStats>(`/stats/vendors/${vendorId}`);
    }
}
