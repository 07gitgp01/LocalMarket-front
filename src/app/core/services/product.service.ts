import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import { ApiService } from './api.service';
import { Product, ProductFilters, ProductInput } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { CreateReviewRequest, Review, ReviewSort } from '@shared/models/review.model';
import { Page, PageQuery } from '@shared/models/common.model';

@Injectable({ providedIn: 'root' })
export class ProductService {
    private readonly api = inject(ApiService);
    private categories$?: Observable<Category[]>;

    /** Catalogue public paginé, filtré et trié côté serveur. */
    getProducts(filters: ProductFilters = {}): Observable<Page<Product>> {
        return this.api.get<Page<Product>>('/products', { ...filters });
    }

    getProduct(id: number | string): Observable<Product> {
        return this.api.get<Product>(`/products/${id}`);
    }

    /** Catalogue du vendeur connecté (produits désactivés inclus). */
    getMyProducts(query: PageQuery & { q?: string; sort?: string } = {}): Observable<Page<Product>> {
        return this.api.get<Page<Product>>('/products/mine', { ...query });
    }

    /** Vue administrateur de tout le catalogue. */
    getAdminProducts(query: PageQuery & { q?: string; category?: string; vendorId?: number; sort?: string } = {}): Observable<Page<Product>> {
        return this.api.get<Page<Product>>('/products/admin', { ...query });
    }

    createProduct(product: ProductInput): Observable<Product> {
        return this.api.post<Product>('/products', product);
    }

    updateProduct(id: number, changes: Partial<ProductInput>): Observable<Product> {
        return this.api.patch<Product>(`/products/${id}`, changes);
    }

    deleteProduct(id: number): Observable<void> {
        return this.api.delete(`/products/${id}`);
    }

    /** Catégories (mises en cache pour la session). */
    getCategories(): Observable<Category[]> {
        this.categories$ ??= this.api.get<Category[]>('/categories').pipe(shareReplay({ bufferSize: 1, refCount: false }));
        return this.categories$;
    }

    getProductReviews(productId: number, query: PageQuery & { sort?: ReviewSort; rating?: number } = {}): Observable<Page<Review>> {
        return this.api.get<Page<Review>>(`/products/${productId}/reviews`, { ...query });
    }

    addProductReview(productId: number, review: CreateReviewRequest): Observable<Review> {
        return this.api.post<Review>(`/products/${productId}/reviews`, review);
    }

    markReviewHelpful(reviewId: number): Observable<Review> {
        return this.api.post<Review>(`/reviews/${reviewId}/helpful`);
    }

    getMyReviews(query: PageQuery = {}): Observable<Page<Review>> {
        return this.api.get<Page<Review>>('/reviews/me', { ...query });
    }

    deleteReview(reviewId: number): Observable<void> {
        return this.api.delete(`/reviews/${reviewId}`);
    }

    /** Raccourci : liste simple d'items (ex. produits mis en avant). */
    getProductList(filters: ProductFilters = {}): Observable<Product[]> {
        return this.getProducts(filters).pipe(map(page => page.items));
    }
}
