import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatMenuModule } from '@angular/material/menu';
import { MatTabsModule } from '@angular/material/tabs';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';

import { UserService } from '@core/services/user.service';
import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { User, UserRole, UserStatus } from '@shared/models/user.model';
import { Page } from '@shared/models/common.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';

const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'Administrateur',
  [UserRole.VENDOR]: 'Vendeur',
  [UserRole.CUSTOMER]: 'Client'
};

const ROLE_ICONS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'admin_panel_settings',
  [UserRole.VENDOR]: 'store',
  [UserRole.CUSTOMER]: 'person'
};

const ROLE_AVATARS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
  [UserRole.VENDOR]: 'linear-gradient(135deg, #3b82f6, #2563eb)',
  [UserRole.CUSTOMER]: 'linear-gradient(135deg, #10b981, #059669)'
};

const STATUS_LABELS: Record<UserStatus, string> = {
  [UserStatus.ACTIVE]: 'Actif',
  [UserStatus.INACTIVE]: 'Inactif',
  [UserStatus.SUSPENDED]: 'Suspendu',
  [UserStatus.PENDING]: 'En attente'
};

interface UserQuery {
  page: number;
  size: number;
  role: UserRole | '';
  status: UserStatus | '';
  q: string;
  reload: number;
}

type LoadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; page: Page<User> };

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatInputModule,
    MatFormFieldModule,
    MatSelectModule,
    MatMenuModule,
    MatTabsModule,
    MatDividerModule,
    ReactiveFormsModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <div class="users-container">
      <div class="page-header">
        <div>
          <h1>Gestion des utilisateurs</h1>
          <p>Gérez tous les utilisateurs de la plateforme</p>
        </div>
        <button mat-stroked-button (click)="refresh()">
          <mat-icon>refresh</mat-icon>
          Actualiser
        </button>
      </div>

      <!-- Stats Cards -->
      <div class="stats-grid">
        @for (card of roleCards; track card.role) {
          <div class="stat-card">
            <div class="stat-icon" [ngClass]="card.color">
              <mat-icon>{{ roleIcons[card.role] }}</mat-icon>
            </div>
            <div class="stat-info">
              <span class="stat-value">{{ roleCounts()[card.role] ?? '—' }}</span>
              <span class="stat-label">{{ card.label }}</span>
            </div>
          </div>
        }
      </div>

      <!-- Filters & Table -->
      <div class="table-container">
        <div class="table-header">
          <div class="search-bar">
            <mat-icon>search</mat-icon>
            <input
              type="text"
              [formControl]="searchControl"
              placeholder="Rechercher par nom, email, téléphone..."
              aria-label="Rechercher un utilisateur"
            >
          </div>
          <div class="filter-actions">
            <mat-form-field appearance="outline" class="status-filter" subscriptSizing="dynamic">
              <mat-label>Statut</mat-label>
              <mat-select [value]="query().status" (selectionChange)="setStatus($event.value)">
                <mat-option value="">Tous</mat-option>
                @for (s of statuses; track s) {
                  <mat-option [value]="s">{{ statusLabels[s] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
        </div>

        <!-- Onglets par rôle -->
        <mat-tab-group class="users-tabs" [selectedIndex]="roleTabIndex()" (selectedIndexChange)="setRoleTab($event)">
          @for (tab of roleTabs; track tab.label) {
            <mat-tab [label]="tab.label"></mat-tab>
          }
        </mat-tab-group>

        @switch (state().kind) {
          @case ('loading') {
            <app-loading-spinner message="Chargement des utilisateurs..."></app-loading-spinner>
          }
          @case ('error') {
            <app-error-state message="Impossible de charger les utilisateurs." (retry)="refresh()"></app-error-state>
          }
          @default {
            @if (users().length === 0) {
              <app-empty-state [compact]="true" icon="people" title="Aucun utilisateur"
                description="Aucun utilisateur ne correspond à ces critères."></app-empty-state>
            } @else {
              <div class="table-wrapper">
                <table mat-table [dataSource]="users()" class="users-table">

                  <ng-container matColumnDef="user">
                    <th mat-header-cell *matHeaderCellDef>Utilisateur</th>
                    <td mat-cell *matCellDef="let user">
                      <div class="user-cell">
                        @if (user.avatar) {
                          <img class="user-avatar" [src]="user.avatar" [alt]="user.firstName + ' ' + user.lastName">
                        } @else {
                          <div class="user-avatar" [style.background]="roleAvatars[asUser(user).role]" aria-hidden="true">
                            {{ initials(user) }}
                          </div>
                        }
                        <div class="user-info">
                          <h4>{{ user.firstName }} {{ user.lastName }}</h4>
                          <p>{{ user.email }}</p>
                          @if (user.phone) {
                            <p>{{ user.phone }}</p>
                          }
                        </div>
                      </div>
                    </td>
                  </ng-container>

                  <ng-container matColumnDef="role">
                    <th mat-header-cell *matHeaderCellDef>Rôle</th>
                    <td mat-cell *matCellDef="let user">
                      <span class="role-badge" [ngClass]="user.role">
                        <mat-icon>{{ roleIcons[asUser(user).role] }}</mat-icon>
                        <span>{{ roleLabels[asUser(user).role] }}</span>
                      </span>
                    </td>
                  </ng-container>

                  <ng-container matColumnDef="status">
                    <th mat-header-cell *matHeaderCellDef>Statut</th>
                    <td mat-cell *matCellDef="let user">
                      <span class="status-badge" [ngClass]="user.status">
                        <span class="status-dot"></span>
                        <span>{{ statusLabels[asUser(user).status] }}</span>
                      </span>
                    </td>
                  </ng-container>

                  <ng-container matColumnDef="joined">
                    <th mat-header-cell *matHeaderCellDef>Inscrit le</th>
                    <td mat-cell *matCellDef="let user">
                      <div class="date-cell">
                        <span>{{ user.createdAt | date:'dd MMM yyyy' }}</span>
                        <span class="time">
                          @if (user.lastLogin) {
                            Dernière connexion {{ user.lastLogin | date:'dd/MM/yyyy HH:mm' }}
                          } @else {
                            Jamais connecté
                          }
                        </span>
                      </div>
                    </td>
                  </ng-container>

                  <ng-container matColumnDef="actions">
                    <th mat-header-cell *matHeaderCellDef><span class="sr-only">Actions</span></th>
                    <td mat-cell *matCellDef="let user">
                      <div class="action-buttons">
                        @if (isSelf(user)) {
                          <span class="self-label">Vous</span>
                        } @else {
                          <button mat-icon-button [matMenuTriggerFor]="menu" class="action-menu"
                            [disabled]="busyId() === user.id"
                            [attr.aria-label]="'Actions pour ' + user.firstName + ' ' + user.lastName">
                            <mat-icon>more_vert</mat-icon>
                          </button>
                          <mat-menu #menu="matMenu">
                            <button mat-menu-item [matMenuTriggerFor]="roleMenu">
                              <mat-icon>badge</mat-icon>
                              <span>Changer le rôle</span>
                            </button>
                            <button mat-menu-item [matMenuTriggerFor]="statusMenu">
                              <mat-icon>toggle_on</mat-icon>
                              <span>Changer le statut</span>
                            </button>
                            <mat-divider></mat-divider>
                            <button mat-menu-item class="danger" (click)="deleteUser(user)">
                              <mat-icon color="warn">delete</mat-icon>
                              <span>Supprimer</span>
                            </button>
                          </mat-menu>
                          <mat-menu #roleMenu="matMenu">
                            @for (role of roles; track role) {
                              <button mat-menu-item [disabled]="user.role === role" (click)="changeRole(user, role)">
                                <mat-icon>{{ roleIcons[role] }}</mat-icon>
                                <span>{{ roleLabels[role] }}</span>
                              </button>
                            }
                          </mat-menu>
                          <mat-menu #statusMenu="matMenu">
                            @for (s of statuses; track s) {
                              <button mat-menu-item [disabled]="user.status === s" (click)="changeStatus(user, s)">
                                <span>{{ statusLabels[s] }}</span>
                              </button>
                            }
                          </mat-menu>
                        }
                      </div>
                    </td>
                  </ng-container>

                  <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
                  <tr mat-row *matRowDef="let row; columns: displayedColumns;" class="table-row"></tr>
                </table>
              </div>
            }

            <div class="table-footer">
              <span class="results-count">{{ rangeLabel() }}</span>
              <mat-paginator
                [length]="total()"
                [pageIndex]="query().page - 1"
                [pageSize]="query().size"
                [pageSizeOptions]="[10, 25, 50, 100]"
                (page)="onPage($event)"
                showFirstLastButtons
                aria-label="Pagination des utilisateurs">
              </mat-paginator>
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: [`
    .users-container {
      padding: 0;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 2rem;
    }

    .page-header h1 {
      font-size: 2rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .page-header p {
      color: #6b7280;
      margin: 0;
    }

    /* Stats Grid */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .stat-card {
      background: white;
      border-radius: 12px;
      padding: 1.5rem;
      display: flex;
      align-items: center;
      gap: 1rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      transition: all 0.3s ease;
    }

    .stat-card:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      transform: translateY(-2px);
    }

    .stat-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .stat-icon.purple {
      background: #ede9fe;
      color: #8b5cf6;
    }

    .stat-icon.blue {
      background: #dbeafe;
      color: #3b82f6;
    }

    .stat-icon.green {
      background: #d1fae5;
      color: #10b981;
    }

    .stat-icon.orange {
      background: #fed7aa;
      color: #f59e0b;
    }

    .stat-icon mat-icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }

    .stat-info {
      display: flex;
      flex-direction: column;
    }

    .stat-value {
      font-size: 1.75rem;
      font-weight: 800;
      color: #1f2937;
    }

    .stat-label {
      font-size: 0.9rem;
      color: #6b7280;
      font-weight: 500;
    }

    /* Table Container */
    .table-container {
      background: white;
      border-radius: 12px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      overflow: hidden;
    }

    .table-header {
      padding: 1.5rem;
      border-bottom: 1px solid #e5e7eb;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
    }

    .search-bar {
      flex: 1;
      min-width: 300px;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      background: #f9fafb;
      border: 2px solid #e5e7eb;
      border-radius: 8px;
      transition: all 0.3s ease;
    }

    .search-bar:focus-within {
      border-color: #10b981;
      background: white;
    }

    .search-bar mat-icon {
      color: #9ca3af;
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .search-bar input {
      flex: 1;
      border: none;
      background: transparent;
      outline: none;
      font-size: 0.95rem;
      color: #1f2937;
    }

    .search-bar input::placeholder {
      color: #9ca3af;
    }

    .filter-actions {
      display: flex;
      gap: 0.75rem;
    }

    /* Tabs */
    .users-tabs {
      ::ng-deep .mat-mdc-tab-labels {
        padding: 0 1.5rem;
        border-bottom: 1px solid #e5e7eb;
      }

      ::ng-deep .mat-mdc-tab {
        min-width: 120px;
      }
    }

    .tab-content {
      padding: 2rem;
      text-align: center;
      color: #6b7280;
    }

    /* Table */
    .table-wrapper {
      overflow-x: auto;
    }

    .users-table {
      width: 100%;
    }

    .users-table th {
      background: #f9fafb;
      font-weight: 700;
      color: #374151;
      font-size: 0.85rem;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 1rem 1.5rem;
    }

    .users-table td {
      padding: 1rem 1.5rem;
      border-bottom: 1px solid #f3f4f6;
    }

    .table-row {
      transition: background 0.2s ease;
    }

    .table-row:hover {
      background: #f9fafb;
    }

    /* User Cell */
    .user-cell {
      display: flex;
      align-items: center;
      gap: 1rem;
    }

    .user-avatar {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.9rem;
      color: white;
    }

    .user-info h4 {
      font-size: 0.95rem;
      font-weight: 600;
      color: #1f2937;
      margin: 0 0 0.25rem 0;
    }

    .user-info p {
      font-size: 0.85rem;
      color: #6b7280;
      margin: 0;
    }

    /* Role Badge */
    .role-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.75rem;
      border-radius: 8px;
      font-size: 0.85rem;
      font-weight: 600;
    }

    .role-badge mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }

    .role-badge.admin {
      background: #ede9fe;
      color: #8b5cf6;
    }

    .role-badge.vendor {
      background: #dbeafe;
      color: #3b82f6;
    }

    .role-badge.customer {
      background: #d1fae5;
      color: #10b981;
    }


    /* Status Badge */
    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.85rem;
      font-weight: 500;
      color: #374151;
    }

    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10b981;
    }

    .status-badge.inactive .status-dot {
      background: #ef4444;
    }

    /* Date Cell */
    .date-cell {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .date-cell span {
      font-size: 0.9rem;
      color: #374151;
    }

    .date-cell .time {
      font-size: 0.8rem;
      color: #9ca3af;
    }

    /* Actions */
    .action-buttons {
      display: flex;
      justify-content: flex-end;
    }

    .action-menu {
      color: #6b7280;
    }

    .danger {
      color: #ef4444 !important;
    }

    /* Table Footer */
    .table-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem 1.5rem;
      border-top: 1px solid #e5e7eb;
    }

    .results-count {
      font-size: 0.9rem;
      color: #6b7280;
    }
  
    .status-filter { width: 180px; }

    img.user-avatar { object-fit: cover; }

    .status-badge.suspended .status-dot { background: var(--danger); }
    .status-badge.inactive .status-dot { background: var(--text-muted); }
    .status-badge.pending .status-dot { background: var(--warning); }

    .self-label {
      font-size: 0.8rem;
      color: var(--text-muted);
      font-weight: 600;
      padding: 0 0.75rem;
    }

    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); border: 0;
    }
`]
})
export class AdminUsersComponent {
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly displayedColumns = ['user', 'role', 'status', 'joined', 'actions'];
  readonly searchControl = new FormControl('', { nonNullable: true });

  readonly roles = Object.values(UserRole);
  readonly statuses = Object.values(UserStatus);
  readonly roleLabels = ROLE_LABELS;
  readonly roleIcons = ROLE_ICONS;
  readonly roleAvatars = ROLE_AVATARS;
  readonly statusLabels = STATUS_LABELS;

  readonly roleCards: { role: UserRole; label: string; color: string }[] = [
    { role: UserRole.ADMIN, label: 'Administrateurs', color: 'purple' },
    { role: UserRole.VENDOR, label: 'Vendeurs', color: 'blue' },
    { role: UserRole.CUSTOMER, label: 'Clients', color: 'green' }
  ];

  readonly roleTabs: { role: UserRole | ''; label: string }[] = [
    { role: '', label: 'Tous' },
    { role: UserRole.ADMIN, label: 'Administrateurs' },
    { role: UserRole.VENDOR, label: 'Vendeurs' },
    { role: UserRole.CUSTOMER, label: 'Clients' }
  ];

  readonly query = signal<UserQuery>({ page: 1, size: 25, role: '', status: '', q: '', reload: 0 });
  readonly state = signal<LoadState>({ kind: 'loading' });
  readonly roleCounts = signal<Partial<Record<UserRole, number>>>({});
  readonly busyId = signal<number | null>(null);

  readonly users = computed(() => {
    const s = this.state();
    return s.kind === 'loaded' ? s.page.items : [];
  });
  readonly total = computed(() => {
    const s = this.state();
    return s.kind === 'loaded' ? s.page.total : 0;
  });
  readonly roleTabIndex = computed(() => this.roleTabs.findIndex(tab => tab.role === this.query().role));
  readonly rangeLabel = computed(() => {
    const total = this.total();
    if (!total) return '0 résultat';
    const { page, size } = this.query();
    const start = (page - 1) * size + 1;
    const end = Math.min(page * size, total);
    return `Affichage de ${start}-${end} sur ${total} résultat(s)`;
  });

  constructor() {
    toObservable(this.query).pipe(
      tap(() => this.state.set({ kind: 'loading' })),
      switchMap(q => this.userService.getUsers({
        page: q.page,
        size: q.size,
        role: q.role || undefined,
        status: q.status || undefined,
        q: q.q || undefined
      }).pipe(
        map((page): LoadState => ({ kind: 'loaded', page })),
        catchError(() => of<LoadState>({ kind: 'error' }))
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(state => this.state.set(state));

    this.searchControl.valueChanges.pipe(
      debounceTime(350),
      map(value => value.trim()),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(q => this.query.update(current => ({ ...current, q, page: 1 })));

    this.loadRoleCounts();
  }

  asUser(user: User): User {
    return user;
  }

  initials(user: User): string {
    return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
  }

  isSelf(user: User): boolean {
    return this.authService.currentUser()?.id === user.id;
  }

  setRoleTab(index: number): void {
    const role = this.roleTabs[index]?.role ?? '';
    this.query.update(current => ({ ...current, role, page: 1 }));
  }

  setStatus(status: UserStatus | ''): void {
    this.query.update(current => ({ ...current, status, page: 1 }));
  }

  onPage(event: PageEvent): void {
    this.query.update(current => ({ ...current, page: event.pageIndex + 1, size: event.pageSize }));
  }

  refresh(): void {
    this.query.update(current => ({ ...current, reload: current.reload + 1 }));
    this.loadRoleCounts();
  }

  changeRole(user: User, role: UserRole): void {
    this.update(user, { role }, `Rôle de ${user.firstName} ${user.lastName} : ${ROLE_LABELS[role]}`, true);
  }

  changeStatus(user: User, status: UserStatus): void {
    this.update(user, { status }, `Statut de ${user.firstName} ${user.lastName} : ${STATUS_LABELS[status]}`, false);
  }

  deleteUser(user: User): void {
    const data: ConfirmDialogData = {
      title: 'Supprimer cet utilisateur ?',
      message: `Le compte de ${user.firstName} ${user.lastName} (${user.email}) sera définitivement supprimé.`,
      confirmText: 'Supprimer',
      confirmColor: 'warn',
      icon: 'delete_forever'
    };
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { data, width: '440px' })
      .afterClosed()
      .pipe(
        filter(Boolean),
        tap(() => this.busyId.set(user.id)),
        switchMap(() => this.userService.deleteUser(user.id)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.notifications.success('Utilisateur supprimé');
          this.refresh();
        },
        error: () => this.busyId.set(null)
      });
  }

  private update(user: User, changes: Partial<Pick<User, 'role' | 'status'>>, message: string, refreshCounts: boolean): void {
    this.busyId.set(user.id);
    this.userService.updateUser(user.id, changes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.busyId.set(null);
          this.state.update(state => state.kind === 'loaded'
            ? { kind: 'loaded', page: { ...state.page, items: state.page.items.map(u => (u.id === updated.id ? updated : u)) } }
            : state);
          this.notifications.success(message);
          if (refreshCounts) this.loadRoleCounts();
        },
        error: () => this.busyId.set(null)
      });
  }

  /** Effectifs par rôle : un appel size=1 par rôle (seul `total` est lu). */
  private loadRoleCounts(): void {
    forkJoin(
      Object.fromEntries(this.roles.map(role => [
        role,
        this.userService.getUsers({ role, size: 1 }).pipe(map(page => page.total), catchError(() => of(undefined)))
      ]))
    ).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(counts => {
        const result: Partial<Record<UserRole, number>> = {};
        for (const role of this.roles) {
          const value = counts[role];
          if (value !== undefined) result[role] = value;
        }
        this.roleCounts.set(result);
      });
  }
}
