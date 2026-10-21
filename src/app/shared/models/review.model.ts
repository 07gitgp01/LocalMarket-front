export interface Review {
    id: number;
    productId: number;
    vendorId: number;
    userId: number;
    rating: number;
    title: string;
    comment: string;
    helpful: number;
    /** Achat vérifié (commande livrée contenant le produit) */
    verified: boolean;
    createdAt: string;
    updatedAt: string | null;
    user: { firstName: string; lastName: string; avatar: string | null } | null;
    productName: string | null;
    productImage: string | null;
}

export interface CreateReviewRequest {
    rating: number;
    title?: string;
    comment: string;
}

export type ReviewSort = 'date_desc' | 'rating_desc' | 'rating_asc' | 'helpful_desc';
