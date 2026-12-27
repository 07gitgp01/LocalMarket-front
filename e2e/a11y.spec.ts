import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

/** Pages auditées et ce qui doit être affiché avant l'audit (contenu chargé). */
const PAGES: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
    { name: 'accueil', path: '/', ready: p => expect(p.getByRole('region', { name: 'Produits du moment' }).getByRole('article').first()).toBeVisible() },
    { name: 'catalogue', path: '/products', ready: p => expect(p.getByRole('region', { name: 'Résultats' }).getByRole('article').first()).toBeVisible() },
    { name: 'fiche produit', path: '/products/2', ready: p => expect(p.getByRole('heading', { level: 1 })).toBeVisible() },
    { name: 'boutiques', path: '/vendors', ready: p => expect(p.getByRole('article').first()).toBeVisible() },
    { name: 'page boutique', path: '/vendors/1', ready: p => expect(p.getByRole('heading', { level: 1 })).toBeVisible() },
    { name: 'régions', path: '/regions', ready: p => expect(p.getByRole('heading', { level: 1, name: /17 régions/ })).toBeVisible() },
    { name: 'connexion', path: '/auth/login', ready: p => expect(p.getByRole('button', { name: /Se connecter/ }).first()).toBeVisible() },
    { name: 'inscription', path: '/auth/register', ready: p => expect(p.getByRole('heading', { level: 1, name: 'Créer un compte' })).toBeVisible() },
    { name: 'page introuvable', path: '/page-inexistante', ready: p => expect(p.getByRole('heading', { level: 1 })).toBeVisible() },
    { name: 'panier', path: '/cart', ready: p => expect(p.getByRole('heading', { level: 1, name: 'Mon panier' })).toBeVisible() }
];

for (const { name, path, ready } of PAGES) {
    test(`accessibilité (axe WCAG 2 A/AA) : ${name}`, async ({ page }) => {
        if (name === 'panier') {
            // Panier non vide : le récapitulatif et les contrôles de quantité sont audités.
            await page.goto('/products/2');
            await page.getByRole('button', { name: 'Ajouter au panier', exact: true }).first().click();
        }
        await page.goto(path);
        await ready(page);
        await page.waitForLoadState('networkidle');
        // Animations d'apparition (fondu des cartes) terminées : sinon axe mesure des couleurs intermédiaires.
        await page.waitForFunction(() => document.getAnimations()
            .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
            .every(a => a.playState !== 'running'));

        const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze();

        const blocking = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
        const report = blocking.map(v =>
            `[${v.impact}] ${v.id} — ${v.help}\n` + v.nodes.slice(0, 5).map(n => `    ${n.target.join(' ')} : ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`).join('\n')
        ).join('\n');
        expect(blocking.map(v => v.id), report).toEqual([]);
    });
}
