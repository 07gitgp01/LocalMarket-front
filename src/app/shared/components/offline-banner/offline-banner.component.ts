import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { NetworkService } from '@core/services/network.service';

/** Durée d'affichage du message « connexion rétablie ». */
const BACK_ONLINE_MS = 4_000;

/**
 * Bandeau hors-ligne : prévient que les pages déjà vues restent consultables
 * mais que commander ou payer attend le retour du réseau.
 */
@Component({
    selector: 'app-offline-banner',
    standalone: true,
    imports: [MatIconModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ob-live" role="status" aria-live="polite">
      @if (!network.online()) {
        <p class="ob ob-off">
          <mat-icon aria-hidden="true">cloud_off</mat-icon>
          <span><strong>Vous êtes hors ligne.</strong> Les pages déjà consultées restent disponibles ; commander et payer reprendront au retour du réseau.</span>
        </p>
      } @else if (backOnline()) {
        <p class="ob ob-on">
          <mat-icon aria-hidden="true">cloud_done</mat-icon>
          <span>Connexion rétablie.</span>
        </p>
      }
    </div>
  `,
    styles: [`
    .ob-live { position: sticky; top: 0; z-index: 60; }
    .ob { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; padding: var(--space-2) var(--space-4); font-size: var(--text-sm); line-height: 1.35; }
    .ob mat-icon { flex-shrink: 0; font-size: 20px; width: 20px; height: 20px; }
    .ob-off { background: var(--text); color: var(--surface); }
    .ob-on { background: var(--primary-soft); color: var(--primary-strong); }
  `]
})
export class OfflineBannerComponent {
    readonly network = inject(NetworkService);
    readonly backOnline = signal(false);
    private wasOffline = false;
    private timer: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        effect(() => {
            const online = this.network.online();
            if (!online) {
                this.wasOffline = true;
                this.setBackOnline(false);
            } else if (this.wasOffline) {
                this.wasOffline = false;
                this.setBackOnline(true);
                this.timer = setTimeout(() => this.backOnline.set(false), BACK_ONLINE_MS);
            }
        });
    }

    private setBackOnline(value: boolean): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.backOnline.set(value);
    }
}
