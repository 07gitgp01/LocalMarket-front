import { Coordinates } from './common.model';

export interface Region {
    id: number;
    name: string;
    code: string;
    capital: string;
    country: string;
    population: number | null;
    area: number | null;
    provinces: string[];
    coordinates: Coordinates | null;
    deliveryFee: number;
    isActive: boolean;
    createdAt: string;
    updatedAt: string | null;
}

export type RegionInput = Omit<Region, 'id' | 'createdAt' | 'updatedAt'>;

export interface RegionStats {
    regionId: number;
    name: string;
    vendorCount: number;
    productCount: number;
    orderCount: number;
    revenue: number;
    topVendors?: { vendorId: number; shopName: string; revenue: number; orders: number }[];
}
