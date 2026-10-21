export enum UserRole {
    ADMIN = 'admin',
    VENDOR = 'vendor',
    CUSTOMER = 'customer'
}

export enum UserStatus {
    ACTIVE = 'active',
    INACTIVE = 'inactive',
    SUSPENDED = 'suspended',
    PENDING = 'pending'
}

/** Adresse enregistrée dans le carnet d'adresses du client. */
export interface Address {
    id: number;
    label: string;
    fullName: string | null;
    phone: string | null;
    street: string;
    city: string;
    region: string;
    postalCode: string;
    country: string;
    isDefault: boolean;
}

export type AddressInput = Omit<Address, 'id'>;

export interface User {
    id: number;
    email: string;
    firstName: string;
    lastName: string;
    role: UserRole;
    phone: string;
    status: UserStatus;
    avatar: string | null;
    /** Adresse par défaut */
    address: Address | null;
    createdAt: string;
    updatedAt: string | null;
    lastLogin: string | null;
}

export interface LoginRequest {
    email: string;
    password: string;
}

export interface RegisterRequest {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone: string;
    role?: 'customer' | 'vendor';
    shopName?: string;
    taxId?: string;
}

export interface UpdateProfileRequest {
    firstName?: string;
    lastName?: string;
    phone?: string;
    avatar?: string;
}

export interface AuthResponse {
    user: User;
    accessToken: string;
    refreshToken: string;
    tokenType: string;
    expiresIn: number;
}
