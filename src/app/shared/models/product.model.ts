import { Coordinates, PageQuery } from './common.model';

export type ProductUnit = 'kg' | 'g' | 'l' | 'ml' | 'pièce' | 'carton' | 'sac' | 'm' | 'botte' | 'tas' | 'litre';
export const PRODUCT_UNITS: ProductUnit[] = ['kg', 'g', 'l', 'ml', 'pièce', 'carton', 'sac', 'botte', 'tas'];

export type ProductSort = 'price_asc' | 'price_desc' | 'newest' | 'rating' | 'popularity' | 'name';

/** Résumé de la boutique embarqué dans chaque produit. */
export interface VendorSummary {
    id: number;
    shopName: string;
    slug: string;
    logo: string | null;
    rating: number;
    verified: boolean;
    regionId: number | null;
    location: { city: string; region: string };
}

export interface Product {
    id: number;
    vendorId: number;
    regionId: number | null;
    name: string;
    slug: string;
    description: string;
    category: string;
    categoryId: number | null;
    subCategory: string | null;
    price: number;
    compareAtPrice: number | null;
    unit: ProductUnit;
    images: string[];
    stock: number;
    inStock: boolean;
    minOrder: number;
    maxOrder: number | null;
    rating: number;
    reviewCount: number;
    soldCount: number;
    featured: boolean;
    tags: string[];
    attributes: Record<string, string>;
    isActive: boolean;
    createdAt: string;
    updatedAt: string | null;
    vendor: VendorSummary | null;
}

export interface ProductInput {
    name: string;
    description?: string;
    categoryId?: number | null;
    category?: string;
    subCategory?: string | null;
    price: number;
    compareAtPrice?: number | null;
    unit?: ProductUnit;
    images?: string[];
    stock?: number;
    minOrder?: number;
    maxOrder?: number | null;
    tags?: string[];
    attributes?: Record<string, string>;
    isActive?: boolean;
    featured?: boolean;
}

export interface ProductFilters extends PageQuery {
    q?: string;
    category?: string;
    categoryId?: number;
    subCategory?: string;
    minPrice?: number;
    maxPrice?: number;
    vendorId?: number;
    regionId?: number;
    featured?: boolean;
    inStock?: boolean;
    minRating?: number;
    ids?: number[];
    sort?: ProductSort;
}

// --- Vendeurs ----------------------------------------------------------------
export type VendorStatus = 'pending' | 'active' | 'suspended' | 'rejected';

export interface Vendor {
    id: number;
    userId: number;
    shopName: string;
    slug: string;
    description: string;
    logo: string | null;
    banner: string | null;
    category: string;
    rating: number;
    reviewCount: number;
    productCount: number;
    verified: boolean;
    status: VendorStatus;
    regionId: number | null;
    location: { street: string; city: string; region: string; coordinates: Coordinates | null };
    contact: { phone: string; email: string; whatsapp: string | null };
    businessHours: Record<string, string>;
    createdAt: string;
    updatedAt: string | null;
    // Vue propriétaire / admin
    taxId?: string | null;
    rejectionReason?: string | null;
    suspensionReason?: string | null;
    approvedAt?: string | null;
    rejectedAt?: string | null;
    suspendedAt?: string | null;
}

export interface VendorInput {
    shopName?: string;
    description?: string;
    logo?: string | null;
    banner?: string | null;
    category?: string;
    taxId?: string | null;
    regionId?: number | null;
    location?: { street: string; city: string; region: string; coordinates?: Coordinates | null };
    contact?: { phone: string; email: string; whatsapp?: string | null };
    businessHours?: Record<string, string>;
}

export interface VendorFilters extends PageQuery {
    status?: VendorStatus;
    regionId?: number;
    region?: string;
    category?: string;
    q?: string;
    sort?: 'name' | 'date' | 'rating' | 'products';
}
