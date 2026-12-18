import { Page } from '@playwright/test';
import { expect } from './fixtures';

/** Étapes communes du tunnel de commande (adresse, livraison), partagées par les scénarios de paiement. */

/** Bouton visible de l'étape courante (les étapes inactives du stepper restent dans le DOM). */
export function visibleButton(page: Page, name: string | RegExp) {
    return page.getByRole('button', { name }).locator('visible=true');
}

/** Étape courante de l'indicateur « Étapes de la commande ». */
export async function expectStep(page: Page, label: string): Promise<void> {
    await expect(page.getByRole('navigation', { name: 'Étapes de la commande' }).locator('[aria-current="step"]')).toContainText(label);
}

export async function goToCheckout(page: Page, productName: string): Promise<void> {
    await page.goto('/cart');
    await expect(page.getByRole('region', { name: 'Articles du panier' }).getByRole('link', { name: productName })).toBeVisible();
    // Récapitulatif latéral (bureau) ou barre d'action collante (mobile) : même action.
    await page.getByRole('button', { name: 'Commander', exact: true }).locator('visible=true').first().click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Finaliser la commande' })).toBeVisible();
}

export async function chooseAddressAndDelivery(page: Page): Promise<void> {
    // 1. Adresse : l'adresse par défaut du carnet est présélectionnée.
    await expectStep(page, 'Adresse');
    await expect(page.getByRole('radio', { name: /Domicile/ })).toBeChecked();
    await visibleButton(page, 'Continuer').click();

    // 2. Livraison : standard par défaut.
    await expectStep(page, 'Livraison');
    await expect(page.getByRole('heading', { name: 'Mode de livraison' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Mode de livraison' }).getByRole('radio').first()).toBeChecked();
    await visibleButton(page, 'Continuer').click();
    await expectStep(page, 'Paiement');
    await expect(page.getByRole('heading', { name: 'Moyen de paiement' })).toBeVisible();
}
