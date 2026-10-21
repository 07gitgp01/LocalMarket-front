import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { Address, AddressInput, User, UserRole, UserStatus } from '@shared/models/user.model';
import { Page, PageQuery } from '@shared/models/common.model';

export interface UserFilters extends PageQuery {
    role?: UserRole;
    status?: UserStatus;
    q?: string;
}

@Injectable({ providedIn: 'root' })
export class UserService {
    private readonly api = inject(ApiService);

    // --- Carnet d'adresses de l'utilisateur connecté --------------------------
    getMyAddresses(): Observable<Address[]> {
        return this.api.get<Address[]>('/users/me/addresses');
    }

    addAddress(address: Partial<AddressInput>): Observable<Address> {
        return this.api.post<Address>('/users/me/addresses', address);
    }

    updateAddress(id: number, changes: Partial<AddressInput>): Observable<Address> {
        return this.api.patch<Address>(`/users/me/addresses/${id}`, changes);
    }

    deleteAddress(id: number): Observable<void> {
        return this.api.delete(`/users/me/addresses/${id}`);
    }

    // --- Administration ------------------------------------------------------
    getUsers(filters: UserFilters = {}): Observable<Page<User>> {
        return this.api.get<Page<User>>('/users', { ...filters });
    }

    getUser(id: number): Observable<User> {
        return this.api.get<User>(`/users/${id}`);
    }

    updateUser(id: number, changes: Partial<Pick<User, 'firstName' | 'lastName' | 'phone' | 'role' | 'status'>>): Observable<User> {
        return this.api.patch<User>(`/users/${id}`, changes);
    }

    deleteUser(id: number): Observable<void> {
        return this.api.delete(`/users/${id}`);
    }
}
