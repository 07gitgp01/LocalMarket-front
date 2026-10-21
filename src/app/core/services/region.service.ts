import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay, tap } from 'rxjs';
import { ApiService } from './api.service';
import { Region, RegionInput, RegionStats } from '@shared/models/region.model';

@Injectable({ providedIn: 'root' })
export class RegionService {
    private readonly api = inject(ApiService);
    private regions$?: Observable<Region[]>;

    /** Régions (mises en cache pour la session). */
    getRegions(): Observable<Region[]> {
        this.regions$ ??= this.api.get<Region[]>('/regions').pipe(shareReplay({ bufferSize: 1, refCount: false }));
        return this.regions$;
    }

    getActiveRegions(): Observable<Region[]> {
        return this.api.get<Region[]>('/regions', { isActive: true });
    }

    getRegion(id: number): Observable<Region> {
        return this.api.get<Region>(`/regions/${id}`);
    }

    createRegion(region: RegionInput): Observable<Region> {
        return this.api.post<Region>('/regions', region).pipe(tap(() => this.invalidate()));
    }

    updateRegion(id: number, changes: Partial<RegionInput>): Observable<Region> {
        return this.api.patch<Region>(`/regions/${id}`, changes).pipe(tap(() => this.invalidate()));
    }

    toggleRegionStatus(id: number, isActive: boolean): Observable<Region> {
        return this.updateRegion(id, { isActive });
    }

    deleteRegion(id: number): Observable<void> {
        return this.api.delete(`/regions/${id}`).pipe(tap(() => this.invalidate())) as Observable<void>;
    }

    /** Statistiques de toutes les régions (boutiques, produits, commandes, CA). */
    getRegionsStats(): Observable<RegionStats[]> {
        return this.api.get<RegionStats[]>('/stats/regions');
    }

    getRegionStats(id: number): Observable<RegionStats> {
        return this.api.get<RegionStats>(`/stats/regions/${id}`);
    }

    private invalidate(): void {
        this.regions$ = undefined;
    }
}
