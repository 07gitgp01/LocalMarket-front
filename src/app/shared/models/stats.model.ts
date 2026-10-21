export interface MonthlySales {
    month: string; // YYYY-MM
    revenue: number;
    orders: number;
}

export interface TopProduct {
    productId: number;
    name: string;
    quantity: number;
    revenue: number;
}

export interface PublicStats {
    products: number;
    vendors: number;
    regions: number;
    customers: number;
}

export interface ProductCounts {
    total: number;
    active: number;
    featured: number;
    outOfStock: number;
    lowStock: number;
}

export interface AdminStats {
    totals: {
        users: number;
        customers: number;
        vendors: number;
        orders: number;
        revenue: number;
        averageOrderValue: number;
    };
    ordersByStatus: Record<string, number>;
    usersByRole: Record<string, number>;
    vendorsByStatus: Record<string, number>;
    products: ProductCounts;
    productsByCategory: Record<string, number>;
    paymentMethods: Record<string, number>;
    salesByMonth: MonthlySales[];
    topProducts: TopProduct[];
    topVendors: { vendorId: number; shopName: string; revenue: number; orders: number }[];
}

export interface VendorStats {
    vendorId: number;
    rating: number;
    orders: {
        count: number;
        byStatus: Record<string, number>;
        revenue: number;
        unitsSold: number;
        customers: number;
    };
    products: ProductCounts;
    productsByCategory: Record<string, number>;
    salesByMonth: MonthlySales[];
    topProducts: TopProduct[];
}
