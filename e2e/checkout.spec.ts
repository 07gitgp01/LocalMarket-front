import { ApiOrder, expect, test } from './support/fixtures';
import { chooseAddressAndDelivery, expectStep, goToCheckout, visibleButton } from './support/checkout';

test.describe('Client — commande', () => {
    test('paiement à la livraison en 4 étapes, puis visible dans « Mes commandes »', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);

        // 3. Paiement : Wave (pilote) proposé et présélectionné en premier
        const firstMethod = page.getByRole('radiogroup', { name: 'Moyen de paiement' }).getByRole('radio').first();
        await expect(firstMethod).toHaveAccessibleName(/Wave/);
        await expect(firstMethod).toBeChecked();
        await page.getByRole('radio', { name: /Paiement à la livraison/ }).check();
        await expect(page.getByRole('textbox', { name: /^Numéro/ })).toHaveCount(0);
        await visibleButton(page, 'Continuer').click();

        // 4. Récapitulatif
        await expectStep(page, 'Récapitulatif');
        await expect(page.getByRole('heading', { name: 'Vérifiez votre commande' })).toBeVisible();
        await expect(page.getByText('Paiement à la livraison').locator('visible=true').first()).toBeVisible();
        // Hors ligne, la commande ne peut pas partir (pas de requête perdue ni de doublon).
        await page.context().setOffline(true);
        await expect(visibleButton(page, /^Commander · [\d\s  ]+FCFA$/)).toBeDisabled();
        await page.context().setOffline(false);
        await visibleButton(page, /^Commander · [\d\s  ]+FCFA$/).click();

        await expect(page).toHaveURL(/\/checkout\/success\/\d+$/);
        await expect(page.getByRole('heading', { level: 1, name: 'Merci, commande confirmée !' })).toBeVisible();
        const copy = page.getByRole('button', { name: /^Copier le numéro de commande / });
        const orderNumber = (await copy.getAttribute('aria-label'))!.replace('Copier le numéro de commande ', '').trim();
        expect(orderNumber).toMatch(/^[A-Z]+-[\w-]+$/);
        await expect(page.getByText(orderNumber, { exact: true })).toBeVisible();

        await page.goto('/orders');
        await expect(page.getByRole('heading', { level: 1, name: 'Mes commandes' })).toBeVisible();
        const row = page.getByRole('link', { name: new RegExp(`^Commande ${orderNumber}, En attente`) });
        await expect(row).toBeVisible();
        await expect(row).toContainText('Paiement à la livraison');

        // Le panier a été vidé des articles commandés.
        await page.goto('/cart');
        await expect(page.getByRole('heading', { name: /Votre panier est vide/i })).toBeVisible();
    });

    test('Wave : sans numéro, caisse Wave dans le même onglet, puis retour sur le détail de la commande, confirmé', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);

        await expect(page.getByRole('radio', { name: /Wave/ })).toBeChecked();
        // Wave : le client paie dans l'application, aucun numéro demandé.
        await expect(page.getByRole('textbox', { name: /^Numéro/ })).toHaveCount(0);
        await visibleButton(page, 'Continuer').click();
        await expectStep(page, 'Récapitulatif');
        await visibleButton(page, /^Payer · [\d\s  ]+FCFA$/).click();

        const payLink = page.getByRole('link', { name: 'Payer avec Wave' });
        await expect(payLink).toBeVisible();
        await expect(payLink).not.toHaveAttribute('target', '_blank');
        await payLink.click();

        // Caisse Wave (simulée par l'API en sandbox, comme le vrai Checkout en production).
        await page.getByRole('button', { name: 'Payer' }).click();
        // Retour sur le détail de la commande (/orders/{id}?payment=success), paramètre retiré de l'URL.
        await expect(page).toHaveURL(/\/orders\/\d+$/);
        await expect(page.getByText(/^Paiement (transmis|confirmé)\./)).toBeVisible();
        await expect(page.getByText('Paiement confirmé.')).toBeVisible({ timeout: 15_000 });
    });

    test('espèces : le détail de commande indique le montant à remettre au livreur', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);
        await page.getByRole('radio', { name: /Paiement à la livraison/ }).check();
        await visibleButton(page, 'Continuer').click();
        await visibleButton(page, /^Commander · [\d\s  ]+FCFA$/).click();
        await expect(page).toHaveURL(/\/checkout\/success\/(\d+)$/);
        const orderId = page.url().split('/').pop();

        await page.goto(`/orders/${orderId}`);
        await expect(page.getByText('Espèces à remettre au livreur')).toBeVisible();
        await expect(page.locator('.od-cash-list')).toContainText(/[\d\s  ]+ FCFA/);
    });

    test('Orange Money : OTP faux refusé, puis réessai avec 123456 et commande payée', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);

        await page.getByRole('radio', { name: /Orange Money/ }).check();
        await page.getByRole('textbox', { name: 'Numéro Orange Money' }).fill('+226 70 11 22 33');
        await visibleButton(page, 'Continuer').click();
        await expect(page.getByRole('heading', { name: 'Vérifiez votre commande' })).toBeVisible();
        await visibleButton(page, /^Payer · /).click();

        // Paiement lancé automatiquement : saisie de l'OTP.
        await expect(page.getByRole('heading', { name: 'Paiement Orange Money' })).toBeVisible();
        const otp = page.getByRole('textbox', { name: 'Code de confirmation (6 chiffres)' });
        await otp.fill('000000');
        await page.getByRole('button', { name: 'Valider le code' }).click();

        await expect(page.getByText('Le paiement n\'a pas abouti')).toBeVisible();
        await expect(page.getByRole('alert').filter({ hasText: 'Code de validation invalide' })).toBeVisible();

        await page.getByRole('button', { name: 'Réessayer' }).click();
        await otp.fill('123456');
        await page.getByRole('button', { name: 'Valider le code' }).click();

        await expect(page).toHaveURL(/\/checkout\/success\/\d+$/);
        await expect(page.getByRole('heading', { level: 1, name: 'Merci, commande confirmée !' })).toBeVisible();
        const orderId = Number(page.url().split('/').pop());

        // Statut payé : côté API et dans le détail de commande.
        const order = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${orderId}`);
        expect(order.paymentStatus).toBe('paid');
        await page.goto(`/orders/${orderId}`);
        await expect(page.getByText(order.orderNumber).first()).toBeVisible();
        await expect(page.getByText('Payé', { exact: true }).first()).toBeVisible();
    });
});
