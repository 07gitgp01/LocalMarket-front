import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, filter, forkJoin, of, switchMap, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';

import { RegionService } from '@core/services/region.service';
import { NotificationService } from '@core/services/notification.service';
import { Region, RegionStats } from '@shared/models/region.model';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { RegionFormDialogComponent, RegionFormDialogData } from '../form/region-form-dialog.component';

interface RegionRow extends Region {
  stats: RegionStats | null;
}

@Component({
  selector: 'app-region-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Territoires du Burkina</span>
        <h1>Régions</h1>
        <p class="page-subtitle">Régions de livraison et de rattachement des boutiques.</p>
      </div>
      <div class="bo-page-actions">
        <a class="btn btn-outline" routerLink="/regions">
          <mat-icon aria-hidden="true">map</mat-icon> Carte publique
        </a>
        <button type="button" class="btn btn-accent" (click)="openForm(null)">
          <mat-icon aria-hidden="true">add</mat-icon> Ajouter une région
        </button>
      </div>
    </header>

    @if (isLoading()) {
      <div class="bo-stack" aria-busy="true" aria-label="Chargement des régions">
        <div class="bo-kpis">@for (i of [1, 2, 3, 4]; track i) { <div class="skeleton bo-skeleton-kpi"></div> }</div>
        <div class="rl-grid">@for (i of [1, 2, 3]; track i) { <div class="skeleton rl-skel"></div> }</div>
      </div>
    } @else if (hasError()) {
      <app-error-state message="Impossible de charger les régions." (retry)="loadRegions()"></app-error-state>
    } @else {
      <div class="bo-stack">
        <ul class="bo-kpis stagger" aria-label="Synthèse des régions">
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>map</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Régions</span><span class="bo-kpi-value">{{ summary().total }}</span>
              <span class="bo-kpi-meta">{{ summary().active }} actives</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="accent" aria-hidden="true"><mat-icon>store</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Boutiques</span><span class="bo-kpi-value">{{ summary().vendors | number }}</span>
              <span class="bo-kpi-meta">Toutes régions</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>inventory_2</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Produits</span><span class="bo-kpi-value">{{ summary().products | number }}</span>
              <span class="bo-kpi-meta">{{ summary().revenue | number:'1.0-0' }} FCFA de ventes</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="gold" aria-hidden="true"><mat-icon>trending_up</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Région la plus active</span><span class="bo-kpi-value rl-top">{{ summary().top?.name ?? '—' }}</span>
              <span class="bo-kpi-meta">{{ summary().top?.vendorCount ?? 0 }} boutiques</span></div>
          </li>
        </ul>

        @if (regions().length === 0) {
          <app-empty-state icon="map" title="Aucune région trouvée"
            description="Commencez par ajouter les régions du Burkina Faso"
            actionLabel="Ajouter une région" actionIcon="add" [actionClick]="openCreate"
            iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
        } @else {
          <ul class="rl-grid stagger">
            @for (region of regions(); track region.id) {
              <li class="rl-card card-interactive" [class.is-inactive]="!region.isActive">
                <div class="rl-head">
                  <div>
                    <h2 class="rl-name">{{ region.name }}</h2>
                    <span class="badge" [class.badge-success]="region.isActive">{{ region.isActive ? 'Active' : 'Inactive' }}</span>
                  </div>
                  <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [disabled]="busyId() === region.id"
                    [attr.aria-label]="'Actions pour la région ' + region.name">
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #menu="matMenu">
                    <button mat-menu-item (click)="openForm(region)"><mat-icon>edit</mat-icon><span>Modifier</span></button>
                    <button mat-menu-item (click)="toggleRegionStatus(region)">
                      <mat-icon>{{ region.isActive ? 'block' : 'check_circle' }}</mat-icon><span>{{ region.isActive ? 'Désactiver' : 'Activer' }}</span>
                    </button>
                    <a mat-menu-item routerLink="/admin/vendors" [queryParams]="{ regionId: region.id }"><mat-icon>store</mat-icon><span>Voir les boutiques</span></a>
                    <mat-divider></mat-divider>
                    <button mat-menu-item class="bo-danger-item" (click)="deleteRegion(region)"><mat-icon>delete</mat-icon><span>Supprimer…</span></button>
                  </mat-menu>
                </div>

                <dl class="rl-info">
                  <div><dt>Chef-lieu</dt><dd>{{ region.capital }}</dd></div>
                  <div><dt>Code</dt><dd class="bo-mono">{{ region.code }}</dd></div>
                  <div><dt>Livraison</dt><dd>{{ region.deliveryFee | number:'1.0-0' }} FCFA</dd></div>
                  @if (region.population) { <div><dt>Population</dt><dd>{{ region.population | number }}</dd></div> }
                </dl>
                @if (region.provinces.length) {
                  <p class="bo-cell-sub">{{ region.provinces.length }} province(s) : {{ region.provinces.join(', ') }}</p>
                }

                <dl class="rl-stats">
                  <div><dt>Boutiques</dt><dd>{{ region.stats?.vendorCount ?? 0 }}</dd></div>
                  <div><dt>Produits</dt><dd>{{ region.stats?.productCount ?? 0 }}</dd></div>
                  <div><dt>Commandes</dt><dd>{{ region.stats?.orderCount ?? 0 }}</dd></div>
                </dl>

                <div class="rl-foot">
                  <span class="price">{{ region.stats?.revenue ?? 0 | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                  <a class="btn btn-ghost btn-sm" routerLink="/admin/vendors" [queryParams]="{ regionId: region.id }">
                    Boutiques <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                  </a>
                </div>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
  styles: [`
    .rl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: var(--space-4); margin: 0; padding: 0; list-style: none; }
    .rl-skel { height: 300px; border-radius: var(--radius-lg); }
    .rl-top { font-size: var(--text-lg); }
    .rl-card {
      display: grid; gap: var(--space-3); align-content: start; padding: var(--space-4) var(--space-5);
      border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-xs);
    }
    .rl-card.is-inactive { background: var(--surface-muted); }
    .rl-card p { margin: 0; }
    .rl-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-2); }
    .rl-name { margin: 0 0 var(--space-1); font-size: var(--text-lg); }
    .rl-info { display: grid; gap: var(--space-1); margin: 0; font-size: var(--text-sm); }
    .rl-info div { display: flex; justify-content: space-between; gap: var(--space-3); }
    .rl-info dt { color: var(--text-muted); }
    .rl-info dd { margin: 0; color: var(--text); font-weight: 600; }
    .rl-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); margin: 0; padding: var(--space-3) 0; border-block: 1px solid var(--border); text-align: center; }
    .rl-stats dd { order: -1; margin: 0; font-family: var(--font-heading); font-size: var(--text-xl); font-weight: 700; color: var(--text); }
    .rl-stats div { display: flex; flex-direction: column; }
    .rl-stats dt { color: var(--text-muted); font-size: var(--text-xs); }
    .rl-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
  `]
})
export class RegionListComponent implements OnInit {
  private readonly regionService = inject(RegionService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly regions = signal<RegionRow[]>([]);
  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly busyId = signal<number | null>(null);

  readonly summary = computed(() => {
    const regions = this.regions();
    const stats = regions.map(r => r.stats).filter((s): s is RegionStats => s !== null);
    const top = [...stats].sort((a, b) => b.vendorCount - a.vendorCount)[0];
    return {
      total: regions.length,
      active: regions.filter(r => r.isActive).length,
      vendors: stats.reduce((sum, s) => sum + s.vendorCount, 0),
      products: stats.reduce((sum, s) => sum + s.productCount, 0),
      revenue: stats.reduce((sum, s) => sum + s.revenue, 0),
      top: top && top.vendorCount > 0 ? top : null
    };
  });

  /** Callback passé à app-empty-state */
  readonly openCreate = (): void => this.openForm(null);

  ngOnInit(): void {
    this.loadRegions();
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
          this.regions.set(regions.map(r => ({ ...r, stats: byId.get(r.id) ?? null })));
          this.isLoading.set(false);
        },
        error: () => {
          this.hasError.set(true);
          this.isLoading.set(false);
        }
      });
  }

  openForm(region: Region | null): void {
    this.dialog.open<RegionFormDialogComponent, RegionFormDialogData, Region>(RegionFormDialogComponent, {
      data: { region },
      width: '640px',
      maxWidth: '95vw'
    }).afterClosed()
      .pipe(filter((saved): saved is Region => !!saved), takeUntilDestroyed(this.destroyRef))
      .subscribe(saved => {
        this.notifications.success(region ? `Région ${saved.name} mise à jour` : `Région ${saved.name} créée`);
        this.loadRegions();
      });
  }

  toggleRegionStatus(region: RegionRow): void {
    this.busyId.set(region.id);
    this.regionService.toggleRegionStatus(region.id, !region.isActive)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.busyId.set(null);
          this.regions.update(list => list.map(r => (r.id === updated.id ? { ...updated, stats: r.stats } : r)));
          this.notifications.success(`Région ${updated.name} ${updated.isActive ? 'activée' : 'désactivée'}`);
        },
        error: () => this.busyId.set(null)
      });
  }

  deleteRegion(region: RegionRow): void {
    const data: ConfirmDialogData = {
      title: 'Supprimer cette région ?',
      message: `La région ${region.name} sera définitivement supprimée.`,
      confirmText: 'Supprimer',
      confirmColor: 'warn',
      icon: 'delete_forever'
    };
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { data, width: '440px' })
      .afterClosed()
      .pipe(
        filter(Boolean),
        tap(() => this.busyId.set(region.id)),
        switchMap(() => this.regionService.deleteRegion(region.id)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.notifications.success(`Région ${region.name} supprimée`);
          this.loadRegions();
        },
        error: () => this.busyId.set(null)
      });
  }
}
