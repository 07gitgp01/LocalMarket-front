import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, filter, forkJoin, of, switchMap, tap } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';

import { RegionService } from '@core/services/region.service';
import { NotificationService } from '@core/services/notification.service';
import { Region, RegionStats } from '@shared/models/region.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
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
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatMenuModule,
    MatDividerModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <div class="region-list-page">
      <!-- Header -->
      <div class="page-header">
        <div>
          <h1>Gestion des Régions</h1>
          <p class="text-gray-600">Régions de livraison et de rattachement des boutiques</p>
        </div>
        <div class="header-actions">
          <a mat-stroked-button routerLink="/regions">
            <mat-icon>map</mat-icon>
            Voir la carte publique
          </a>
          <button mat-raised-button color="primary" (click)="openForm(null)">
            <mat-icon>add</mat-icon>
            Ajouter une région
          </button>
        </div>
      </div>

      @if (isLoading()) {
        <app-loading-spinner message="Chargement des régions..."></app-loading-spinner>
      } @else if (hasError()) {
        <app-error-state message="Impossible de charger les régions." (retry)="loadRegions()"></app-error-state>
      } @else {
        <!-- Stats Cards -->
        <div class="stats-grid">
          <mat-card class="stat-card">
            <div class="stat-icon blue"><mat-icon>map</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Total Régions</p>
              <h3 class="stat-value">{{ summary().total }}</h3>
              <p class="stat-change">{{ summary().active }} actives</p>
            </div>
          </mat-card>

          <mat-card class="stat-card">
            <div class="stat-icon green"><mat-icon>store</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Boutiques</p>
              <h3 class="stat-value">{{ summary().vendors | number }}</h3>
              <p class="stat-change">Toutes régions</p>
            </div>
          </mat-card>

          <mat-card class="stat-card">
            <div class="stat-icon purple"><mat-icon>inventory_2</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Produits</p>
              <h3 class="stat-value">{{ summary().products | number }}</h3>
              <p class="stat-change">{{ summary().revenue | number:'1.0-0' }} FCFA de ventes</p>
            </div>
          </mat-card>

          <mat-card class="stat-card">
            <div class="stat-icon orange"><mat-icon>trending_up</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Région la plus active</p>
              <h3 class="stat-value">{{ summary().top?.name ?? '—' }}</h3>
              <p class="stat-change">{{ summary().top?.vendorCount ?? 0 }} boutiques</p>
            </div>
          </mat-card>
        </div>

        @if (regions().length === 0) {
          <app-empty-state icon="map" title="Aucune région trouvée"
            description="Commencez par ajouter les régions du Burkina Faso"
            actionLabel="Ajouter une région" actionIcon="add" [actionClick]="openCreate"></app-empty-state>
        } @else {
          <!-- Regions Grid -->
          <div class="regions-grid">
            @for (region of regions(); track region.id) {
              <mat-card class="region-card" [class.inactive]="!region.isActive">
                <div class="region-header">
                  <div class="region-title">
                    <h3>{{ region.name }}</h3>
                    <span class="status-pill" [class.active]="region.isActive">{{ region.isActive ? 'Active' : 'Inactive' }}</span>
                  </div>
                  <button mat-icon-button [matMenuTriggerFor]="menu" [disabled]="busyId() === region.id"
                    [attr.aria-label]="'Actions pour la région ' + region.name">
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #menu="matMenu">
                    <button mat-menu-item (click)="openForm(region)">
                      <mat-icon>edit</mat-icon>
                      <span>Modifier</span>
                    </button>
                    <button mat-menu-item (click)="toggleRegionStatus(region)">
                      <mat-icon>{{ region.isActive ? 'block' : 'check_circle' }}</mat-icon>
                      <span>{{ region.isActive ? 'Désactiver' : 'Activer' }}</span>
                    </button>
                    <a mat-menu-item routerLink="/admin/vendors" [queryParams]="{ regionId: region.id }">
                      <mat-icon>store</mat-icon>
                      <span>Voir les boutiques</span>
                    </a>
                    <mat-divider></mat-divider>
                    <button mat-menu-item (click)="deleteRegion(region)" class="danger">
                      <mat-icon>delete</mat-icon>
                      <span>Supprimer</span>
                    </button>
                  </mat-menu>
                </div>

                <div class="region-info">
                  <div class="info-item">
                    <mat-icon aria-hidden="true">location_city</mat-icon>
                    <span>Chef-lieu : <strong>{{ region.capital }}</strong></span>
                  </div>
                  <div class="info-item">
                    <mat-icon aria-hidden="true">code</mat-icon>
                    <span>Code : <strong>{{ region.code }}</strong></span>
                  </div>
                  <div class="info-item">
                    <mat-icon aria-hidden="true">local_shipping</mat-icon>
                    <span>Livraison : <strong>{{ region.deliveryFee | number:'1.0-0' }} FCFA</strong></span>
                  </div>
                  @if (region.population) {
                    <div class="info-item">
                      <mat-icon aria-hidden="true">groups</mat-icon>
                      <span>Population : <strong>{{ region.population | number }}</strong></span>
                    </div>
                  }
                  @if (region.provinces.length) {
                    <div class="info-item">
                      <mat-icon aria-hidden="true">account_tree</mat-icon>
                      <span>{{ region.provinces.length }} province(s) : {{ region.provinces.join(', ') }}</span>
                    </div>
                  }
                </div>

                <div class="region-stats">
                  <div class="stat-item">
                    <div class="stat-number">{{ region.stats?.vendorCount ?? 0 }}</div>
                    <div class="stat-label">Boutiques</div>
                  </div>
                  <div class="stat-item">
                    <div class="stat-number">{{ region.stats?.productCount ?? 0 }}</div>
                    <div class="stat-label">Produits</div>
                  </div>
                  <div class="stat-item">
                    <div class="stat-number">{{ region.stats?.orderCount ?? 0 }}</div>
                    <div class="stat-label">Commandes</div>
                  </div>
                </div>

                <div class="region-revenue">
                  <mat-icon aria-hidden="true">payments</mat-icon>
                  <span>{{ region.stats?.revenue ?? 0 | number:'1.0-0' }} FCFA</span>
                </div>

                <div class="region-actions">
                  <a mat-button color="primary" routerLink="/admin/vendors" [queryParams]="{ regionId: region.id }">
                    Boutiques de la région
                    <mat-icon>arrow_forward</mat-icon>
                  </a>
                </div>
              </mat-card>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [`
    .region-list-page {
      padding: 2rem;
      max-width: 1400px;
      margin: 0 auto;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 2rem;
    }

    .page-header h1 {
      font-size: 2rem;
      font-weight: 700;
      margin: 0 0 0.5rem 0;
      color: #1f2937;
    }

    /* Stats Grid */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .stat-card {
      display: flex;
      gap: 1rem;
      padding: 1.5rem !important;
    }

    .stat-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .stat-icon mat-icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }

    .stat-icon.blue { background: #dbeafe; color: #3b82f6; }
    .stat-icon.green { background: #d1fae5; color: #10b981; }
    .stat-icon.purple { background: #e9d5ff; color: #a855f7; }
    .stat-icon.orange { background: #fed7aa; color: #f97316; }

    .stat-content {
      flex: 1;
    }

    .stat-label {
      font-size: 0.875rem;
      color: #6b7280;
      margin: 0 0 0.5rem 0;
    }

    .stat-value {
      font-size: 1.875rem;
      font-weight: 700;
      margin: 0 0 0.25rem 0;
      color: #1f2937;
    }

    .stat-change {
      font-size: 0.875rem;
      color: #6b7280;
      margin: 0;
    }

    /* Regions Grid */
    .regions-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: 1.5rem;
    }

    .region-card {
      padding: 1.5rem !important;
      transition: all 0.3s ease;
    }

    .region-card:hover {
      transform: translateY(-4px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    }

    .region-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 1rem;
    }

    .region-title {
      flex: 1;
    }

    .region-title h3 {
      margin: 0 0 0.5rem 0;
      font-size: 1.25rem;
      font-weight: 600;
      color: #1f2937;
    }

    .region-info {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-bottom: 1rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid #e5e7eb;
    }

    .info-item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.875rem;
      color: #6b7280;
    }

    .info-item mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    .region-stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 1rem;
      margin-bottom: 1rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid #e5e7eb;
    }

    .stat-item {
      text-align: center;
    }

    .stat-number {
      font-size: 1.5rem;
      font-weight: 700;
      color: #1f2937;
    }

    .stat-label {
      font-size: 0.75rem;
      color: #6b7280;
      margin-top: 0.25rem;
    }

    .region-revenue {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem;
      background: #f0fdf4;
      border-radius: 8px;
      margin-bottom: 1rem;
      color: #065f46;
      font-weight: 600;
    }

    .region-revenue mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .region-actions {
      display: flex;
      justify-content: flex-end;
    }

    .header-actions { display: flex; gap: 0.75rem; flex-wrap: wrap; }

    .region-card.inactive { opacity: 0.75; }

    .status-pill {
      display: inline-block;
      padding: 0.25rem 0.625rem;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      background: #f3f4f6;
      color: #4b5563;
    }
    .status-pill.active { background: #d1fae5; color: #065f46; }

    .danger { color: var(--danger); }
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
