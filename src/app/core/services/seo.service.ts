import { Injectable, Inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { DOCUMENT } from '@angular/common';
import { Product } from '@shared/models/product.model';

const STRUCTURED_DATA_ID = 'lm-structured-data';

@Injectable({
    providedIn: 'root'
})
export class SeoService {

    constructor(
        private title: Title,
        private meta: Meta,
        @Inject(DOCUMENT) private doc: Document
    ) { }

    /**
     * Définit le titre et les balises meta principales
     */
    updateTags(config: { title: string, description: string, image?: string, type?: string }) {
        // Title
        const fullTitle = `${config.title} | LocalMarket`;
        this.title.setTitle(fullTitle);

        // Meta Description
        this.meta.updateTag({ name: 'description', content: config.description });

        // Open Graph (Facebook, LinkedIn)
        this.meta.updateTag({ property: 'og:title', content: fullTitle });
        this.meta.updateTag({ property: 'og:description', content: config.description });
        this.meta.updateTag({ property: 'og:image', content: config.image || 'assets/social-share.png' });
        this.meta.updateTag({ property: 'og:type', content: config.type || 'website' });
        this.meta.updateTag({ property: 'og:url', content: this.doc.location.href });

        // Twitter
        this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
        this.meta.updateTag({ name: 'twitter:title', content: fullTitle });
        this.meta.updateTag({ name: 'twitter:description', content: config.description });
        this.meta.updateTag({ name: 'twitter:image', content: config.image || 'assets/social-share.png' });
    }

    /**
     * Injecte (ou remplace) les données structurées JSON-LD du produit affiché.
     * Un seul script est conservé : l'ancien est réutilisé d'une page produit à l'autre.
     */
    setProductStructuredData(product: Product): void {
        const data = {
            '@context': 'https://schema.org/',
            '@type': 'Product',
            name: product.name,
            image: product.images ?? [],
            description: product.description,
            sku: String(product.id),
            brand: {
                '@type': 'Brand',
                name: product.vendor?.shopName || 'LocalMarket'
            },
            ...(product.reviewCount > 0
                ? {
                      aggregateRating: {
                          '@type': 'AggregateRating',
                          ratingValue: product.rating,
                          reviewCount: product.reviewCount
                      }
                  }
                : {}),
            offers: {
                '@type': 'Offer',
                url: this.doc.location.href,
                priceCurrency: 'XOF',
                price: product.price,
                availability: product.inStock && product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                itemCondition: 'https://schema.org/NewCondition'
            }
        };
        let script = this.doc.head.querySelector<HTMLScriptElement>(`script#${STRUCTURED_DATA_ID}`);
        if (!script) {
            script = this.doc.createElement('script');
            script.type = 'application/ld+json';
            script.id = STRUCTURED_DATA_ID;
            this.doc.head.appendChild(script);
        }
        script.text = JSON.stringify(data);
    }

    /** Retire les données structurées (à appeler en quittant une page produit). */
    clearStructuredData(): void {
        this.doc.head.querySelector(`script#${STRUCTURED_DATA_ID}`)?.remove();
    }
}
