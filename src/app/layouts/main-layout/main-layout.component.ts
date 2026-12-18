import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './header/header.component';
import { FooterComponent } from './footer/footer.component';
import { BottomNavComponent } from './bottom-nav/bottom-nav.component';
import { OfflineBannerComponent } from '@shared/components/offline-banner/offline-banner.component';

@Component({
    selector: 'app-main-layout',
    standalone: true,
    imports: [RouterOutlet, HeaderComponent, FooterComponent, BottomNavComponent, OfflineBannerComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <a class="skip-link" href="#contenu">Aller au contenu</a>
    <div class="shell">
      <app-offline-banner />
      <app-header />
      <main id="contenu" class="shell-main" tabindex="-1">
        <router-outlet />
      </main>
      <app-footer />
      <app-bottom-nav />
    </div>
  `,
    styles: [`
    .shell {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      background: var(--bg);
    }
    .shell-main {
      flex: 1 0 auto;
      display: flex;
      flex-direction: column;
      min-width: 0;
      outline: none;
    }
    /* Réserve la place de la barre basse sur mobile */
    @media (max-width: 767.98px) {
      .shell { padding-bottom: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom)); }
    }
  `]
})
export class MainLayoutComponent { }
