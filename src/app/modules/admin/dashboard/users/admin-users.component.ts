import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';

import { UserService } from '@core/services/user.service';
import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { User, UserRole, UserStatus } from '@shared/models/user.model';
import { Page } from '@shared/models/common.model';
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

/** Teinte de pastille et classe de badge par rôle / statut (classes globales .badge-*). */
const ROLE_TONE: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'accent',
  [UserRole.VENDOR]: 'info',
  [UserRole.CUSTOMER]: 'primary'
};
const ROLE_BADGE: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'badge-accent',
  [UserRole.VENDOR]: 'badge-info',
  [UserRole.CUSTOMER]: 'badge-primary'
};
const STATUS_BADGE: Record<UserStatus, string> = {
  [UserStatus.ACTIVE]: 'badge-success',
  [UserStatus.INACTIVE]: '',
  [UserStatus.SUSPENDED]: 'badge-danger',
  [UserStatus.PENDING]: 'badge-warning'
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
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    ReactiveFormsModule,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Comptes et rôles</span>
        <h1>Utilisateurs</h1>
        <p class="page-subtitle">Gérez les comptes, rôles et statuts de la plateforme.</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="refresh()">
          <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
        </button>
      </div>
    </header>

    <div class="bo-stack">
      <ul class="bo-kpis stagger" aria-label="Effectifs par rôle">
        @for (card of roleCards; track card.role) {
          <li class="bo-kpi">
            <span class="bo-kpi-icon" [attr.data-tone]="roleTone[card.role]" aria-hidden="true"><mat-icon>{{ roleIcons[card.role] }}</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">{{ card.label }}</span>
              <span class="bo-kpi-value">{{ roleCounts()[card.role] ?? '—' }}</span>
            </div>
          </li>
        }
      </ul>

      <div class="bo-toolbar" role="search">
        <label class="bo-search">
          <span class="sr-only">Rechercher un utilisateur</span>
          <mat-icon aria-hidden="true">search</mat-icon>
          <input type="search" [formControl]="searchControl" placeholder="Nom, e-mail, téléphone…">
        </label>
        <label class="sr-only" for="au-status">Statut</label>
        <select id="au-status" class="bo-select" [value]="query().status" (change)="setStatus($any($event.target).value)">
          <option value="">Tous les statuts</option>
          @for (s of statuses; track s) { <option [value]="s">{{ statusLabels[s] }}</option> }
        </select>
      </div>

      <div class="bo-chips" role="group" aria-label="Filtrer par rôle">
        @for (tab of roleTabs; track tab.label; let i = $index) {
          <button type="button" class="chip" [attr.aria-pressed]="roleTabIndex() === i" (click)="setRoleTab(i)">{{ tab.label }}</button>
        }
      </div>

      <div aria-live="polite">
        @switch (state().kind) {
          @case ('loading') {
            <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement des utilisateurs">
              @for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton"></div> }
            </div>
          }
          @case ('error') {
            <app-error-state message="Impossible de charger les utilisateurs." (retry)="refresh()"></app-error-state>
          }
          @default {
            @if (users().length === 0) {
              <app-empty-state [compact]="true" icon="people" title="Aucun utilisateur"
                description="Aucun utilisateur ne correspond à ces critères."
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            } @else {
              <div class="bo-table-card">
                <div class="bo-table-wrap">
                  <table class="bo-table">
                    <caption class="sr-only">Utilisateurs</caption>
                    <thead>
                      <tr>
                        <th scope="col">Utilisateur</th>
                        <th scope="col">Rôle</th>
                        <th scope="col">Statut</th>
                        <th scope="col">Inscription</th>
                        <th scope="col"><span class="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (user of users(); track user.id) {
                        <tr>
                          <td class="bo-td-main">
                            <div class="bo-cell-main">
                              <span class="bo-avatar" [attr.data-tone]="roleTone[user.role]">
                                @if (user.avatar) { <img [src]="user.avatar" alt=""> }
                                @else { <span aria-hidden="true">{{ initials(user) }}</span> }
                              </span>
                              <span class="bo-cell-text">
                                <span class="bo-cell-title">{{ user.firstName }} {{ user.lastName }}</span>
                                <span class="bo-cell-sub">{{ user.email }}</span>
                                @if (user.phone) { <span class="bo-cell-sub">{{ user.phone }}</span> }
                              </span>
                            </div>
                          </td>
                          <td data-label="Rôle">
                            <span class="badge" [ngClass]="roleBadge[user.role]">
                              <mat-icon class="au-badge-icon" aria-hidden="true">{{ roleIcons[user.role] }}</mat-icon>{{ roleLabels[user.role] }}
                            </span>
                          </td>
                          <td data-label="Statut">
                            <span class="badge" [ngClass]="statusBadge[user.status]">{{ statusLabels[user.status] }}</span>
                          </td>
                          <td data-label="Inscription">
                            <span class="bo-cell-text">
                              <span>{{ user.createdAt | date:'dd MMM yyyy' }}</span>
                              <span class="bo-cell-sub">
                                @if (user.lastLogin) { Vu le {{ user.lastLogin | date:'dd/MM/yyyy HH:mm' }} } @else { Jamais connecté }
                              </span>
                            </span>
                          </td>
                          <td class="bo-td-actions">
                            @if (isSelf(user)) {
                              <span class="badge badge-primary">Vous</span>
                            } @else {
                              <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [disabled]="busyId() === user.id"
                                [attr.aria-label]="'Actions pour ' + user.firstName + ' ' + user.lastName">
                                <mat-icon>more_vert</mat-icon>
                              </button>
                              <mat-menu #menu="matMenu">
                                <button mat-menu-item [matMenuTriggerFor]="roleMenu"><mat-icon>badge</mat-icon><span>Changer le rôle</span></button>
                                <button mat-menu-item [matMenuTriggerFor]="statusMenu"><mat-icon>toggle_on</mat-icon><span>Changer le statut</span></button>
                                <mat-divider></mat-divider>
                                <button mat-menu-item class="bo-danger-item" (click)="deleteUser(user)"><mat-icon>delete</mat-icon><span>Supprimer…</span></button>
                              </mat-menu>
                              <mat-menu #roleMenu="matMenu">
                                @for (role of roles; track role) {
                                  <button mat-menu-item [disabled]="user.role === role" (click)="changeRole(user, role)">
                                    <mat-icon>{{ roleIcons[role] }}</mat-icon><span>{{ roleLabels[role] }}</span>
                                  </button>
                                }
                              </mat-menu>
                              <mat-menu #statusMenu="matMenu">
                                @for (s of statuses; track s) {
                                  <button mat-menu-item [disabled]="user.status === s" (click)="changeStatus(user, s)"><span>{{ statusLabels[s] }}</span></button>
                                }
                              </mat-menu>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }
            <div class="bo-table-foot">
              <span class="bo-muted">{{ rangeLabel() }}</span>
              <mat-paginator [length]="total()" [pageIndex]="query().page - 1" [pageSize]="query().size"
                [pageSizeOptions]="[10, 25, 50, 100]" (page)="onPage($event)" showFirstLastButtons
                aria-label="Pagination des utilisateurs"></mat-paginator>
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: [`
    .au-badge-icon { font-size: 14px; width: 14px; height: 14px; }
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
  readonly roleTone = ROLE_TONE;
  readonly roleBadge = ROLE_BADGE;
  readonly statusBadge = STATUS_BADGE;
  readonly statusLabels = STATUS_LABELS;

  readonly roleCards: { role: UserRole; label: string }[] = [
    { role: UserRole.ADMIN, label: 'Administrateurs' },
    { role: UserRole.VENDOR, label: 'Vendeurs' },
    { role: UserRole.CUSTOMER, label: 'Clients' }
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
