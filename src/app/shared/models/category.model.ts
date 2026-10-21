export interface Category {
    id: number;
    name: string;
    slug: string;
    description: string;
    icon: string;
    image: string | null;
    order: number;
    isActive: boolean;
    parentId: number | null;
    productCount: number;
}

export interface CategoryInput {
    name: string;
    description?: string;
    icon?: string;
    image?: string | null;
    order?: number;
    isActive?: boolean;
}
