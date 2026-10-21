import { Product } from './product.model';

export interface CartItem {
    /** Identifiant serveur, ou identifiant local négatif pour le panier invité */
    id: number;
    productId: number;
    quantity: number;
    addedAt: string;
    product: Product | null;
}

export interface Cart {
    items: CartItem[];
    totalItems: number;
    totalAmount: number;
}

export interface WishlistItem {
    id: number;
    productId: number;
    addedAt: string;
    product: Product | null;
}
