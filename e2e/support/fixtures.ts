import { deflateSync } from 'node:zlib';
import { APIRequestContext, Browser, BrowserContext, Page, TestInfo, expect, request, test as base } from '@playwright/test';

/** Comptes de démo (seed) — mot de passe commun. */
export const PASSWORD = 'Password123!';
export const ACCOUNTS = {
    admin: 'admin@localmarket.bf',
    vendor: 'user5@localmarket.bf',
    customer: 'user2@localmarket.bf'
} as const;
export type Role = keyof typeof ACCOUNTS;

/**
 * Vendeurs de démo secondaires (autres boutiques que `ACCOUNTS.vendor`), pour les commandes multi-boutiques.
 * Un compte par projet Playwright : les reversements d'un projet ne vident pas le solde utilisé par l'autre.
 */
export const OTHER_VENDORS = {
    desktop: 'user10@localmarket.bf',
    mobile: 'user20@localmarket.bf'
} as const;

export interface Session {
    accessToken: string;
    refreshToken: string;
    user: { id: number; email: string; firstName: string; lastName: string; role: string; phone: string };
}

export interface ApiProduct {
    id: number;
    name: string;
    stock: number;
    minOrder: number;
    maxOrder: number | null;
    isActive: boolean;
    images: string[];
}

export type PaymentMethod = 'orange_money' | 'moov_money' | 'wave' | 'cash_on_delivery';

export interface ApiVendorOrder {
    id: number;
    vendorId: number;
    shopName: string | null;
    number: string;
    status: string;
    payoutAmount: number;
}

export interface ApiOrder {
    id: number;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    vendorOrders?: ApiVendorOrder[];
}

/** Identifiant unique (horodaté) pour des données de test rejouables. */
export function uniqueId(): string {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Client HTTP de l'API (même origine que le front : nginx relaie /api/v1). */
export class Api {
    constructor(private readonly http: APIRequestContext, private readonly token: string | null = null) {}

    withToken(token: string): Api {
        return new Api(this.http, token);
    }

    async call<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: unknown): Promise<T> {
        const response = await this.http.fetch(`/api/v1${path}`, {
            method,
            data,
            headers: this.token ? { Authorization: `Bearer ${this.token}` } : {}
        });
        const text = await response.text();
        expect(response.ok(), `${method} ${path} → ${response.status()} ${text}`).toBeTruthy();
        return (text ? JSON.parse(text) : null) as T;
    }

    login(email: string, password = PASSWORD): Promise<Session> {
        return this.call<Session>('POST', '/auth/login', { email, password });
    }

    /** Crée un client neuf (e-mail unique) avec une adresse par défaut : aucun état partagé entre tests. */
    async newCustomer(): Promise<Session> {
        const id = uniqueId();
        const session = await this.call<Session>('POST', '/auth/register', {
            email: `e2e.client.${id}@example.com`,
            password: PASSWORD,
            firstName: 'Client',
            lastName: `E2E ${id}`,
            phone: '70112233',
            role: 'customer'
        });
        await this.withToken(session.accessToken).call('POST', '/users/me/addresses', {
            label: 'Domicile',
            fullName: `Client E2E ${id}`,
            phone: '+226 70 11 22 33',
            street: 'Secteur 15, rue des tests',
            city: 'Ouagadougou',
            region: 'Kadiogo',
            postalCode: '',
            country: 'Burkina Faso',
            isDefault: true
        });
        return session;
    }

    /** Produit actif du vendeur de démo, avec du stock (le plus fourni). */
    async vendorProductInStock(vendor: Session): Promise<ApiProduct> {
        const mine = await this.withToken(vendor.accessToken).call<{ items: ApiProduct[] } | ApiProduct[]>('GET', '/products/mine?pageSize=100');
        const items = Array.isArray(mine) ? mine : mine.items;
        const candidates = items
            .filter(p => p.isActive && p.stock >= Math.max(5, p.minOrder))
            .sort((a, b) => b.stock - a.stock);
        expect(candidates.length, 'le vendeur de démo doit avoir un produit actif en stock').toBeGreaterThan(0);
        return candidates[0];
    }

    async fillCart(customer: Session, product: ApiProduct, quantity = Math.max(1, product.minOrder)): Promise<void> {
        await this.withToken(customer.accessToken).call('POST', '/cart/items', { productId: product.id, quantity });
    }

    async placeCashOrder(customer: Session, product: ApiProduct): Promise<ApiOrder> {
        return this.placeCashOrderFor(customer, [product]);
    }

    /** Commande « paiement à la livraison » sur plusieurs produits (éventuellement de boutiques différentes). */
    async placeCashOrderFor(customer: Session, products: ApiProduct[]): Promise<ApiOrder> {
        return this.placeOrderFor(customer, products, 'cash_on_delivery');
    }

    /** Commande via l'API avec le moyen de paiement choisi (le paiement mobile money n'est pas lancé). */
    async placeOrderFor(customer: Session, products: ApiProduct[], paymentMethod: PaymentMethod): Promise<ApiOrder> {
        return this.withToken(customer.accessToken).call<ApiOrder>('POST', '/orders', {
            items: products.map(product => ({ productId: product.id, quantity: Math.max(1, product.minOrder) })),
            shippingAddress: {
                fullName: `${customer.user.firstName} ${customer.user.lastName}`,
                phone: '+226 70 11 22 33',
                street: 'Secteur 15, rue des tests',
                city: 'Ouagadougou',
                region: 'Kadiogo'
            },
            paymentMethod,
            deliveryMethod: 'standard'
        });
    }

    /** Le vendeur fait avancer SA sous-commande jusqu'au statut demandé. */
    async advanceVendorPart(vendor: Session, orderId: number, until: 'confirmed' | 'processing' | 'shipped' | 'delivered'): Promise<ApiOrder> {
        const steps = ['confirmed', 'processing', 'shipped', 'delivered'];
        let order: ApiOrder | null = null;
        for (const status of steps.slice(0, steps.indexOf(until) + 1)) {
            order = await this.withToken(vendor.accessToken).call<ApiOrder>('PATCH', `/orders/${orderId}/status`, { status });
        }
        return order!;
    }

    /** Statut HTTP brut d'un appel (pour vérifier les refus 401/403/404 sans faire échouer le test). */
    async status(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: unknown): Promise<number> {
        const response = await this.http.fetch(`/api/v1${path}`, {
            method,
            data,
            headers: this.token ? { Authorization: `Bearer ${this.token}` } : {}
        });
        return response.status();
    }

    /** Produit neuf et dédié au test (stock connu, non partagé avec les scénarios parallèles). */
    async newVendorProduct(vendor: Session, stock = 10): Promise<ApiProduct> {
        return this.withToken(vendor.accessToken).call<ApiProduct>('POST', '/products', {
            name: `Produit E2E ${uniqueId()}`,
            description: 'Produit créé par un test de bout en bout.',
            category: 'cereales-graines',
            price: 1500,
            unit: 'kg',
            stock,
            minOrder: 1
        });
    }

    async product(id: number): Promise<ApiProduct> {
        return this.call<ApiProduct>('GET', `/products/${id}`);
    }
}

/** Options de contexte du projet courant (desktop / mobile) à réutiliser pour un second contexte. */
function contextOptions(testInfo: TestInfo) {
    const use = testInfo.project.use;
    return {
        baseURL: use.baseURL,
        viewport: use.viewport,
        isMobile: use.isMobile,
        hasTouch: use.hasTouch,
        deviceScaleFactor: use.deviceScaleFactor,
        locale: use.locale,
        timezoneId: use.timezoneId,
        serviceWorkers: use.serviceWorkers
    };
}

/** État de stockage injectant la session (clés lues par AuthService). */
export function storageStateFor(baseURL: string, session: Session) {
    return {
        cookies: [],
        origins: [{
            origin: new URL(baseURL).origin,
            localStorage: [
                { name: 'lm.accessToken', value: session.accessToken },
                { name: 'lm.refreshToken', value: session.refreshToken },
                { name: 'lm.user', value: JSON.stringify(session.user) }
            ]
        }]
    };
}

interface WorkerFixtures {
    /** Session API par rôle, ouverte une seule fois par worker. */
    sessionFor: (role: Role) => Promise<Session>;
}

interface TestFixtures {
    api: Api;
    /** Nouvelle page déjà connectée (session injectée dans le localStorage, sans passer par le formulaire). */
    pageAs: (who: Role | Session) => Promise<Page>;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
    sessionFor: [async ({}, use, workerInfo) => {
        const baseURL = (workerInfo.project.use.baseURL as string | undefined) ?? 'http://localhost:8080';
        const http = await request.newContext({ baseURL });
        const api = new Api(http);
        const cache = new Map<Role, Promise<Session>>();
        await use(role => {
            if (!cache.has(role)) cache.set(role, api.login(ACCOUNTS[role]));
            return cache.get(role)!;
        });
        await http.dispose();
    }, { scope: 'worker' }],

    api: async ({ request: http }, use) => {
        await use(new Api(http));
    },

    pageAs: async ({ browser, sessionFor }, use, testInfo) => {
        const contexts: BrowserContext[] = [];
        await use(async who => {
            const session = typeof who === 'string' ? await sessionFor(who) : who;
            const context = await newContext(browser, testInfo, session);
            contexts.push(context);
            return context.newPage();
        });
        await Promise.all(contexts.map(c => c.close()));
    }
});

async function newContext(browser: Browser, testInfo: TestInfo, session: Session): Promise<BrowserContext> {
    const options = contextOptions(testInfo);
    return browser.newContext({ ...options, storageState: storageStateFor(options.baseURL ?? 'http://localhost:8080', session) });
}

export { expect };

/**
 * Compteur du panier : lien « Mon panier, N article(s) » de l'en-tête (bureau) ou
 * « Panier[, N article(s)] » de la barre basse (mobile).
 */
export async function cartCount(page: Page): Promise<number> {
    const header = page.getByRole('banner').getByRole('link', { name: /^Mon panier, \d+ article/ });
    if (await header.isVisible()) {
        const name = (await header.getAttribute('aria-label')) ?? '';
        return Number(name.match(/(\d+)/)?.[1] ?? NaN);
    }
    const bottom = page.getByRole('navigation', { name: 'Navigation principale mobile' }).getByRole('link', { name: /^Panier/ });
    const name = (await bottom.getAttribute('aria-label')) ?? '';
    return Number(name.match(/(\d+)/)?.[1] ?? 0);
}

/** PNG valide généré en mémoire (dégradé 64×64), pour les téléversements. */
export function makePng(width = 64, height = 64): Buffer {
    const crcTable = Array.from({ length: 256 }, (_, n) => {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        return c >>> 0;
    });
    const crc32 = (buf: Buffer) => {
        let c = 0xffffffff;
        for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type: string, data: Buffer) => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // profondeur
    header[9] = 2; // RVB
    const rows: Buffer[] = [];
    for (let y = 0; y < height; y++) {
        const row = Buffer.alloc(1 + width * 3);
        for (let x = 0; x < width; x++) {
            row[1 + x * 3] = Math.round((x / width) * 255);
            row[2 + x * 3] = 140;
            row[3 + x * 3] = Math.round((y / height) * 255);
        }
        rows.push(row);
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(Buffer.concat(rows))),
        chunk('IEND', Buffer.alloc(0))
    ]);
}
