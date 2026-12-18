import {
    Component, OnInit, OnDestroy, AfterViewInit, DestroyRef,
    computed, inject, signal, ViewChild, ElementRef, NgZone
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';
import * as L from 'leaflet';

import { RegionService } from '@core/services/region.service';
import { VendorService } from '@core/services/vendor.service';
import { Region, RegionStats } from '@shared/models/region.model';
import { Vendor } from '@shared/models/product.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

interface RegionDisplay extends Region {
    vendorCount: number;
    productCount: number;
    orderCount: number;
}

/** Échappe le texte provenant de l'API avant injection dans le HTML des tooltips Leaflet. */
function escapeHtml(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

type Rgb = [number, number, number];

/**
 * Lit la valeur calculée d'un token couleur (Leaflet dessine en SVG via des attributs,
 * où var(--…) n'est pas interprété) : on passe par un élément sonde pour obtenir « rgb(r, g, b) ».
 */
function readTokenRgb(token: string): Rgb {
    const probe = document.createElement('span');
    probe.style.color = `var(${token})`;
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    const [r = 0, g = 0, b = 0] = (value.match(/\d+(\.\d+)?/g) ?? []).map(Number);
    return [r, g, b];
}

const rgbString = ([r, g, b]: Rgb): string => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

@Component({
    selector: 'app-regions',
    standalone: true,
    imports: [CommonModule, RouterLink, MatIconModule, ErrorStateComponent],
    template: `
<div class="container page-content">
  <header class="page-header animate-in">
    <div>
      <span class="eyebrow"><mat-icon aria-hidden="true">map</mat-icon>Carte interactive</span>
      <h1>Les régions productrices</h1>
      <p class="page-subtitle">Choisissez une région sur la carte ou dans la liste pour découvrir ses boutiques et produits.</p>
    </div>
  </header>

  <ul class="kpis" aria-label="Chiffres clés">
    <li class="card"><strong>{{ stats().totalRegions }}</strong><span>Régions</span></li>
    <li class="card"><strong>{{ stats().totalVendors }}</strong><span>Boutiques</span></li>
    <li class="card"><strong>{{ stats().totalProducts }}</strong><span>Produits</span></li>
    <li class="card"><strong>{{ stats().activeRegions }}</strong><span>Zones livrées</span></li>
  </ul>

  <div class="explorer">
    <div class="map-wrap">
      <div #mapEl class="map" role="application" aria-label="Carte des régions du Burkina Faso. Utilisez la liste des régions pour une navigation au clavier."></div>
      @if (isLoading()) {
        <div class="map-state" aria-live="polite"><div class="skeleton map-sk"></div><span>Chargement de la carte…</span></div>
      }
      <!-- Fond OpenStreetMap à la demande : ses tuiles viennent d'un site tiers et coûtent des données mobiles. -->
      <button type="button" class="btn btn-secondary btn-sm map-tiles-toggle" [attr.aria-pressed]="tilesShown()" (click)="toggleTiles()">
        <mat-icon aria-hidden="true">{{ tilesShown() ? 'layers_clear' : 'layers' }}</mat-icon>
        {{ tilesShown() ? 'Masquer le fond de carte' : 'Afficher le fond de carte' }}
      </button>
    </div>

    <aside class="panel" aria-label="Régions">
      @if (hasError()) {
        <app-error-state message="Impossible de charger les régions." (retry)="loadRegions()"></app-error-state>
      }

      @if (selectedRegion(); as reg) {
        <section class="card detail animate-in" aria-labelledby="region-title">
          <div class="d-head">
            <span class="swatch lg" [style.background]="getRegionColor(reg)" aria-hidden="true"></span>
            <div>
              <h2 id="region-title" #regionTitle tabindex="-1">{{ reg.name }}</h2>
              <p class="muted"><mat-icon aria-hidden="true">place</mat-icon>Chef-lieu : {{ reg.capital }}</p>
            </div>
            <button type="button" class="btn btn-ghost btn-icon" (click)="clearSelection()" aria-label="Fermer le détail de la région">
              <mat-icon aria-hidden="true">close</mat-icon>
            </button>
          </div>

          <dl class="d-stats">
            <div><dt>Boutiques</dt><dd>{{ reg.vendorCount }}</dd></div>
            <div><dt>Produits</dt><dd>{{ reg.productCount }}</dd></div>
            <div><dt>Livraison</dt><dd>{{ reg.deliveryFee | number:'1.0-0' }} <small>FCFA</small></dd></div>
          </dl>

          <div class="d-bar">
            <div class="d-bar-lbl"><span>Intensité de production</span><strong>{{ getProductionPct(reg) }} %</strong></div>
            <div class="track" role="img" [attr.aria-label]="'Intensité de production : ' + getProductionPct(reg) + ' %'">
              <span [style.width.%]="getProductionPct(reg)"></span>
            </div>
          </div>

          @if (reg.population || reg.area) {
            <p class="muted d-meta">
              @if (reg.population) { <span><mat-icon aria-hidden="true">groups</mat-icon>{{ reg.population / 1000000 | number:'1.2-2' }} M hab.</span> }
              @if (reg.area) { <span><mat-icon aria-hidden="true">straighten</mat-icon>{{ reg.area | number:'1.0-0' }} km²</span> }
            </p>
          }

          @if (reg.provinces.length) {
            <ul class="provinces" aria-label="Provinces">
              @for (p of reg.provinces; track p) { <li class="badge">{{ p }}</li> }
            </ul>
          }

          <div class="d-vendors">
            <h3>Boutiques de la région</h3>
            @if (vendorsLoading()) {
              <div class="skeleton sk-l"></div><div class="skeleton sk-l"></div>
            } @else {
              <ul class="v-list">
                @for (v of regionVendors(); track v.id) {
                  <li>
                    <a [routerLink]="['/vendors', v.id]">{{ v.shopName }}</a>
                    <span class="muted">{{ v.location.city }} · {{ v.productCount }} produit{{ v.productCount > 1 ? 's' : '' }}</span>
                  </li>
                } @empty {
                  <li class="muted">Aucune boutique active dans cette région.</li>
                }
              </ul>
            }
          </div>
          <a class="btn btn-primary btn-block" [routerLink]="['/products']" [queryParams]="{ regionId: reg.id }">
            <mat-icon aria-hidden="true">storefront</mat-icon> Voir les produits de la région
          </a>
        </section>
      }

      <section class="card list-card" aria-labelledby="regions-list-title">
        <div class="l-head">
          <h2 id="regions-list-title">Toutes les régions</h2>
          <div class="legend" aria-hidden="true"><span>Faible</span><span class="legend-bar"></span><span>Forte</span></div>
        </div>
        @if (isLoading()) {
          @for (i of [1,2,3,4,5]; track i) { <div class="skeleton sk-item"></div> }
        }
        <ul class="r-list">
          @for (r of regions(); track r.id) {
            <li>
              <button type="button" class="r-item" [attr.aria-pressed]="selectedRegion()?.id === r.id" (click)="selectRegion(r, true)">
                <span class="swatch" [style.background]="getRegionColor(r)" aria-hidden="true"></span>
                <span class="r-body">
                  <span class="r-name">{{ r.name }}</span>
                  <span class="muted">{{ r.capital }}</span>
                </span>
                <span class="r-count"><strong>{{ r.vendorCount }}</strong> boutique{{ r.vendorCount > 1 ? 's' : '' }}</span>
                <mat-icon aria-hidden="true">chevron_right</mat-icon>
              </button>
            </li>
          }
        </ul>
      </section>
    </aside>
  </div>
</div>
    `,
    styles: [`
.muted { color: var(--text-muted); font-size: var(--text-sm); margin: 0; }
.muted mat-icon, .d-meta mat-icon { font-size: 16px; width: 16px; height: 16px; vertical-align: -3px; margin-right: 2px; }
.eyebrow mat-icon { font-size: 16px; width: 16px; height: 16px; }

.kpis { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-3); list-style: none; margin: 0 0 var(--space-6); padding: 0; }
.kpis .card { padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; }
.kpis strong { font-family: var(--font-heading); font-size: var(--text-2xl); color: var(--primary-strong); line-height: 1.2; }
.kpis span { font-size: var(--text-sm); color: var(--text-secondary); }

.explorer { display: grid; gap: var(--space-5); grid-template-columns: minmax(0, 1fr); }
.map-wrap { position: relative; }
.map-tiles-toggle { position: absolute; left: var(--space-3); bottom: var(--space-3); z-index: 1; box-shadow: var(--shadow-sm); }
.map { height: clamp(320px, 55vh, 460px); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface-muted); z-index: 0; }
.map-state { position: absolute; inset: 0; display: grid; place-items: center; border-radius: var(--radius-lg); overflow: hidden; color: var(--text-secondary); font-size: var(--text-sm); }
.map-sk { position: absolute; inset: 0; border-radius: inherit; }
.map-state span { position: relative; padding: var(--space-2) var(--space-4); border-radius: var(--radius-full); background: var(--surface); box-shadow: var(--shadow-sm); }

.panel { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
.panel h2 { font-size: var(--text-lg); margin: 0; }
.swatch { flex: none; width: 14px; height: 14px; border-radius: var(--radius-full); border: 1px solid var(--border-strong); }
.swatch.lg { width: 20px; height: 20px; margin-top: 4px; }

.detail { display: flex; flex-direction: column; gap: var(--space-4); }
.d-head { display: grid; grid-template-columns: auto 1fr auto; gap: var(--space-3); align-items: start; }
.d-head h2 { font-size: var(--text-xl); outline: none; }
.d-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); margin: 0; }
.d-stats div { padding: var(--space-3); border-radius: var(--radius-md); background: var(--surface-muted); text-align: center; }
.d-stats dt { font-size: var(--text-xs); color: var(--text-secondary); }
.d-stats dd { margin: 0; font-family: var(--font-heading); font-weight: 700; font-size: var(--text-lg); color: var(--text); }
.d-stats small { font-size: var(--text-xs); color: var(--text-muted); }
.d-bar-lbl { display: flex; justify-content: space-between; font-size: var(--text-sm); color: var(--text-secondary); margin-bottom: var(--space-1); }
.track { height: 8px; border-radius: var(--radius-full); background: var(--surface-sunken); overflow: hidden; }
.track span { display: block; height: 100%; border-radius: inherit; background: var(--primary); transition: width var(--dur-slow) var(--ease); }
.d-meta { display: flex; flex-wrap: wrap; gap: var(--space-4); }
.provinces { display: flex; flex-wrap: wrap; gap: var(--space-1); list-style: none; margin: 0; padding: 0; }
.d-vendors h3 { font-size: var(--text-base); margin-bottom: var(--space-2); }
.v-list { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; }
.v-list li { display: flex; flex-direction: column; padding: var(--space-2) 0; border-bottom: 1px solid var(--border); }
.v-list li:last-child { border-bottom: 0; }
.v-list a { font-weight: 600; }
.sk-l { height: 16px; margin-bottom: var(--space-2); }

.list-card { padding: var(--space-4) var(--space-2) var(--space-2); }
.l-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); padding: 0 var(--space-3) var(--space-3); }
.legend { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-xs); color: var(--text-muted); }
.legend-bar { width: 72px; height: 8px; border-radius: var(--radius-full); background: linear-gradient(90deg, var(--primary-soft), var(--primary), var(--primary-strong)); }
.r-list { list-style: none; margin: 0; padding: 0; }
.r-item { display: flex; align-items: center; gap: var(--space-3); width: 100%; min-height: 56px; padding: var(--space-2) var(--space-3);
  border: 0; border-radius: var(--radius-md); background: none; color: var(--text); text-align: left; cursor: pointer;
  transition: background-color var(--dur) var(--ease); }
.r-item:hover { background: var(--surface-muted); }
.r-item[aria-pressed='true'] { background: var(--primary-tint); box-shadow: inset 3px 0 0 var(--primary); }
.r-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.r-name { font-weight: 600; }
.r-count { font-size: var(--text-sm); color: var(--text-secondary); white-space: nowrap; }
.r-item mat-icon { color: var(--text-muted); }
.sk-item { height: 44px; margin: var(--space-2) var(--space-3); }

/* Éléments Leaflet (tooltips, légende, marqueurs) rendus dans la carte de ce composant */
:host ::ng-deep .leaflet-tooltip.lm-tt { padding: var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md);
  background: var(--surface); color: var(--text); box-shadow: var(--shadow-lg); font: var(--text-sm)/1.4 var(--font-body); white-space: normal; width: 220px; }
:host ::ng-deep .lm-tt strong { display: block; font-family: var(--font-heading); font-size: var(--text-base); }
:host ::ng-deep .lm-tt span { color: var(--text-secondary); display: block; }
:host ::ng-deep .lm-tt dl { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-1) var(--space-3); margin: var(--space-2) 0 0; }
:host ::ng-deep .lm-tt dd { margin: 0; font-weight: 700; }
:host ::ng-deep .lm-tt dt { font-size: var(--text-xs); color: var(--text-muted); }
:host ::ng-deep .lm-legend { padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--surface); box-shadow: var(--shadow-sm); font-size: var(--text-xs); color: var(--text-secondary); }
:host ::ng-deep .lm-legend i { display: block; width: 120px; height: 8px; margin: 4px 0; border-radius: var(--radius-full); background: linear-gradient(90deg, var(--primary-soft), var(--primary), var(--primary-strong)); }
:host ::ng-deep .lm-pin { display: grid; place-items: center; width: 32px; height: 32px; border: 3px solid var(--surface); border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg); background: var(--accent); box-shadow: var(--shadow-md); }
:host ::ng-deep .lm-pin b { transform: rotate(45deg); color: var(--on-accent); font: 700 var(--text-sm) var(--font-heading); }

@media (min-width: 640px) {
  .kpis { grid-template-columns: repeat(4, 1fr); }
}
@media (min-width: 1024px) {
  .explorer { grid-template-columns: minmax(0, 1fr) 380px; align-items: start; }
  .map-wrap { position: sticky; top: calc(var(--header-height) + var(--space-4)); }
  .map { height: calc(100dvh - var(--header-height) - var(--space-8)); min-height: 480px; max-height: 720px; }
}
    `]
})
export class RegionsComponent implements OnInit, AfterViewInit, OnDestroy {
    @ViewChild('mapEl') mapEl!: ElementRef<HTMLDivElement>;
    @ViewChild('regionTitle') regionTitle?: ElementRef<HTMLElement>;

    /** Palette de la carte issue des tokens (du plus clair au plus foncé). */
    private readonly palette = {
        stops: ['--primary-soft', '--primary-border', '--primary', '--primary-hover', '--primary-strong'].map(readTokenRgb),
        surface: rgbString(readTokenRgb('--surface'))
    };

    private readonly regionService = inject(RegionService);
    private readonly vendorService = inject(VendorService);
    private readonly router = inject(Router);
    private readonly zone = inject(NgZone);
    private readonly destroyRef = inject(DestroyRef);

    private map?: L.Map;
    private tiles?: L.TileLayer;
    private legend?: L.Control;
    private initTimer?: ReturnType<typeof setTimeout>;
    private zoneLayers = new Map<number, L.Circle>();
    private dotLayers = new Map<number, L.CircleMarker>();
    private vendorMarkers: L.Marker[] = [];

    readonly regions = signal<RegionDisplay[]>([]);
    readonly isLoading = signal(true);
    readonly tilesShown = signal(false);
    readonly hasError = signal(false);
    readonly selectedRegion = signal<RegionDisplay | null>(null);
    readonly regionVendors = signal<Vendor[]>([]);
    readonly vendorsLoading = signal(false);

    readonly stats = computed(() => {
        const regions = this.regions();
        return {
            totalRegions: regions.length,
            activeRegions: regions.filter(r => r.isActive).length,
            totalVendors: regions.reduce((s, r) => s + r.vendorCount, 0),
            totalProducts: regions.reduce((s, r) => s + r.productCount, 0)
        };
    });

    /** Taux de couverture (%) affichés dans les barres des métriques */
    readonly coverage = computed(() => {
        const regions = this.regions();
        const total = regions.length || 1;
        return {
            withVendors: Math.round((regions.filter(r => r.vendorCount > 0).length / total) * 100),
            withProducts: Math.round((regions.filter(r => r.productCount > 0).length / total) * 100),
            active: Math.round((regions.filter(r => r.isActive).length / total) * 100)
        };
    });

    readonly topRegions = computed(() =>
        [...this.regions()]
            .filter(r => r.productCount > 0)
            .sort((a, b) => b.productCount - a.productCount)
            .slice(0, 3)
    );

    private readonly maxProducts = computed(() => Math.max(0, ...this.regions().map(r => r.productCount)));

    constructor() {
        // Boutiques de la région sélectionnée (marqueurs + liste du panneau)
        toObservable(this.selectedRegion).pipe(
            map(region => region?.id ?? null),
            tap(() => this.clearVendorMarkers()),
            switchMap(regionId => {
                if (regionId === null) {
                    this.regionVendors.set([]);
                    return of(null);
                }
                this.vendorsLoading.set(true);
                return this.vendorService.getVendors({ regionId, size: 100 }).pipe(
                    map(page => page.items),
                    catchError(() => of<Vendor[]>([]))
                );
            }),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(vendors => {
            if (vendors === null) return;
            this.vendorsLoading.set(false);
            this.regionVendors.set(vendors);
            this.buildVendorMarkers(vendors);
        });
    }

    ngOnInit(): void {
        this.loadRegions();
    }

    ngAfterViewInit(): void {
        // Laisse le conteneur prendre sa taille avant d'initialiser Leaflet
        this.initTimer = setTimeout(() => this.initMap(), 80);
    }

    ngOnDestroy(): void {
        if (this.initTimer) clearTimeout(this.initTimer);
        this.map?.remove();
        this.map = undefined;
    }

    loadRegions(): void {
        this.isLoading.set(true);
        this.hasError.set(false);
        forkJoin({
            regions: this.regionService.getRegions(),
            stats: this.regionService.getRegionsStats().pipe(catchError(() => of<RegionStats[]>([])))
        }).pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: ({ regions, stats }) => {
                    const byId = new Map(stats.map(s => [s.regionId, s]));
                    this.regions.set(regions.map(r => {
                        const s = byId.get(r.id);
                        return {
                            ...r,
                            vendorCount: s?.vendorCount ?? 0,
                            productCount: s?.productCount ?? 0,
                            orderCount: s?.orderCount ?? 0
                        };
                    }));
                    this.isLoading.set(false);
                    this.buildLayers();
                },
                error: () => {
                    this.isLoading.set(false);
                    this.hasError.set(true);
                }
            });
    }

    /** Sélectionne une région ; depuis la liste, le focus passe au détail (clavier / lecteur d'écran). */
    selectRegion(region: RegionDisplay, fromList = false): void {
        if (fromList) {
            setTimeout(() => this.regionTitle?.nativeElement.focus());
        }
        const prev = this.selectedRegion();
        if (prev) {
            this.zoneLayers.get(prev.id)?.setStyle({ fillOpacity: 0.18, weight: 1.5, opacity: 0.45 });
        }

        this.selectedRegion.set(region);
        this.zoneLayers.get(region.id)?.setStyle({ fillOpacity: 0.38, weight: 2.5, opacity: 0.8 });

        if (region.coordinates && this.map) {
            this.map.flyTo([region.coordinates.lat, region.coordinates.lng], 9, { duration: 1.1 });
        }
    }

    clearSelection(): void {
        const prev = this.selectedRegion();
        if (prev) {
            this.zoneLayers.get(prev.id)?.setStyle({ fillOpacity: 0.18, weight: 1.5, opacity: 0.45 });
        }
        this.selectedRegion.set(null);
    }

    getRegionColor(region: RegionDisplay | null): string {
        if (!region) return rgbString(this.palette.stops[2]);
        return this.productionColor(region.productCount, this.maxProducts());
    }

    getProductionPct(region: RegionDisplay): number {
        const max = this.maxProducts();
        return max > 0 ? Math.round((region.productCount / max) * 100) : 0;
    }

    // --- Carte -----------------------------------------------------------------

    private initMap(): void {
        if (!this.mapEl) return;
        this.map = L.map(this.mapEl.nativeElement, {
            center: [12.36, -1.53],
            zoom: 6,
            zoomControl: false,
            scrollWheelZoom: true
        });

        if (this.tilesShown()) this.showTiles();

        L.control.zoom({ position: 'topright' }).addTo(this.map);

        requestAnimationFrame(() => this.map?.invalidateSize({ animate: false }));

        this.buildLayers();
        this.buildVendorMarkers(this.regionVendors());
    }

    /** Fond de carte OpenStreetMap : chargé seulement si le visiteur le demande (données mobiles, site tiers). */
    toggleTiles(): void {
        this.tilesShown.update(shown => !shown);
        if (this.tilesShown()) {
            this.showTiles();
        } else {
            this.tiles?.remove();
        }
    }

    private showTiles(): void {
        if (!this.map) return;
        this.tiles ??= L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            maxZoom: 19
        });
        this.tiles.addTo(this.map);
    }

    /** Construit les zones régionales (appelé quand la carte ET les données sont prêtes). */
    private buildLayers(): void {
        const leafletMap = this.map;
        const list = this.regions();
        if (!leafletMap || !list.length) return;

        this.zoneLayers.forEach(layer => layer.remove());
        this.dotLayers.forEach(layer => layer.remove());
        this.zoneLayers.clear();
        this.dotLayers.clear();
        this.legend?.remove();

        const maxProd = this.maxProducts();
        const maxArea = Math.max(1, ...list.map(r => r.area ?? 0));

        list.forEach(r => {
            if (!r.coordinates) return;
            const latlng: L.LatLngExpression = [r.coordinates.lat, r.coordinates.lng];
            const color = this.productionColor(r.productCount, maxProd);
            const pct = maxProd > 0 ? (r.productCount / maxProd) * 100 : 0;

            const zoneR = 18000 + Math.sqrt((r.area ?? 0) / maxArea) * 60000;
            const zone = L.circle(latlng, {
                radius: zoneR,
                fillColor: color,
                color: color,
                weight: 1.5,
                fillOpacity: 0.18,
                opacity: 0.45
            });

            zone.bindTooltip(this.buildTooltip(r, color, pct), {
                sticky: true,
                direction: 'top',
                offset: [0, -16],
                className: 'lm-tt',
                opacity: 1
            });

            zone.on('mouseover', () => {
                zone.setStyle({ fillOpacity: 0.38, weight: 2.5, opacity: 0.8 });
            });
            zone.on('mouseout', () => {
                const isSelected = this.selectedRegion()?.id === r.id;
                zone.setStyle({
                    fillOpacity: isSelected ? 0.32 : 0.18,
                    weight: isSelected ? 2.5 : 1.5,
                    opacity: isSelected ? 0.8 : 0.45
                });
            });
            zone.on('click', () => this.zone.run(() => this.selectRegion(r)));
            zone.addTo(leafletMap);
            this.zoneLayers.set(r.id, zone);

            const dot = L.circleMarker(latlng, {
                radius: 7,
                fillColor: this.palette.surface,
                color: color,
                weight: 3,
                fillOpacity: 1,
                interactive: false
            }).addTo(leafletMap);
            this.dotLayers.set(r.id, dot);
        });

        this.addLegend(leafletMap, maxProd);
    }

    private addLegend(leafletMap: L.Map, maxProd: number): void {
        const ctrl = new L.Control({ position: 'bottomleft' });
        ctrl.onAdd = () => {
            const div = L.DomUtil.create('div', 'lm-legend');
            div.innerHTML = `Intensité de production<i></i>Faible → ${escapeHtml(maxProd)} produits`;
            return div;
        };
        ctrl.addTo(leafletMap);
        this.legend = ctrl;
    }

    private buildTooltip(r: RegionDisplay, _color: string, pct: number): string {
        const pop = r.population ? escapeHtml((r.population / 1_000_000).toFixed(2) + ' M') : '—';
        return `
          <strong>${escapeHtml(r.name)}</strong>
          <span>${escapeHtml(r.capital)} · ${r.provinces.length} provinces</span>
          <dl>
            <div><dt>Boutiques</dt><dd>${r.vendorCount}</dd></div>
            <div><dt>Produits</dt><dd>${r.productCount}</dd></div>
            <div><dt>Population</dt><dd>${pop}</dd></div>
            <div><dt>Production</dt><dd>${Math.round(pct)} %</dd></div>
          </dl>`;
    }

    private clearVendorMarkers(): void {
        this.vendorMarkers.forEach(marker => marker.remove());
        this.vendorMarkers = [];
    }

    private buildVendorMarkers(vendors: Vendor[]): void {
        const leafletMap = this.map;
        if (!leafletMap) return;
        this.clearVendorMarkers();

        vendors.forEach(v => {
            const coords = v.location?.coordinates;
            if (!coords) return;

            const initial = escapeHtml((v.shopName || 'V').charAt(0).toUpperCase());
            const icon = L.divIcon({
                html: `<div class="lm-pin"><b>${initial}</b></div>`,
                className: '',
                iconSize: [32, 32],
                iconAnchor: [16, 38],
                tooltipAnchor: [0, -40]
            });

            const marker = L.marker([coords.lat, coords.lng], { icon, title: v.shopName, alt: v.shopName, keyboard: true });
            marker.bindTooltip(this.buildVendorTooltip(v), {
                direction: 'top',
                offset: [0, -4],
                className: 'lm-tt',
                opacity: 1,
                sticky: false
            });
            marker.on('click', () => this.zone.run(() => this.router.navigate(['/vendors', v.id])));
            marker.addTo(leafletMap);
            this.vendorMarkers.push(marker);
        });
    }

    private buildVendorTooltip(v: Vendor): string {
        return `
          <strong>${escapeHtml(v.shopName)}</strong>
          <span>${escapeHtml(v.category)} · ${escapeHtml(v.location?.city)}</span>
          <dl>
            <div><dt>Produits</dt><dd>${escapeHtml(v.productCount)}</dd></div>
            <div><dt>Note</dt><dd>${escapeHtml((v.rating ?? 0).toFixed(1))} ★ (${escapeHtml(v.reviewCount ?? 0)})</dd></div>
          </dl>`;
    }

    /** Couleur d'une région : interpolation linéaire entre les teintes de la palette (tokens). */
    private productionColor(count: number, max: number): string {
        const stops = this.palette.stops;
        const t = max > 0 ? count / max : 0;
        const idx = t * (stops.length - 1);
        const i = Math.min(Math.floor(idx), stops.length - 2);
        const f = idx - i;
        const [a, b] = [stops[i], stops[i + 1]];
        return rgbString([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
    }
}
