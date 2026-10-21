import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Observable } from 'rxjs';

import { RegionService } from '@core/services/region.service';
import { Region, RegionInput } from '@shared/models/region.model';

export interface RegionFormDialogData {
    region: Region | null;
}

/** Création / édition d'une région. Ferme avec la région enregistrée, ou `undefined` si annulé. */
@Component({
    selector: 'app-region-form-dialog',
    standalone: true,
    imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSlideToggleModule],
    template: `
        <h2 mat-dialog-title>{{ data.region ? 'Modifier la région ' + data.region.name : 'Nouvelle région' }}</h2>
        <form [formGroup]="form" (ngSubmit)="save()">
            <mat-dialog-content class="form-grid">
                <mat-form-field appearance="outline">
                    <mat-label>Nom</mat-label>
                    <input matInput formControlName="name" required>
                    <mat-error>Nom obligatoire (2 caractères min.)</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Code</mat-label>
                    <input matInput formControlName="code" required maxlength="10">
                    <mat-error>Code obligatoire (2 à 10 caractères)</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Chef-lieu</mat-label>
                    <input matInput formControlName="capital" required>
                    <mat-error>Chef-lieu obligatoire</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Frais de livraison (FCFA)</mat-label>
                    <input matInput type="number" min="0" step="1" formControlName="deliveryFee" required>
                    <mat-error>Montant entier positif</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Population</mat-label>
                    <input matInput type="number" min="0" step="1" formControlName="population">
                    <mat-error>Valeur positive</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Superficie (km²)</mat-label>
                    <input matInput type="number" min="0" formControlName="area">
                    <mat-error>Valeur positive</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Latitude</mat-label>
                    <input matInput type="number" min="-90" max="90" step="any" formControlName="lat">
                    <mat-error>Entre -90 et 90</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Longitude</mat-label>
                    <input matInput type="number" min="-180" max="180" step="any" formControlName="lng">
                    <mat-error>Entre -180 et 180</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline" class="full">
                    <mat-label>Provinces (séparées par des virgules)</mat-label>
                    <textarea matInput rows="2" formControlName="provinces"></textarea>
                </mat-form-field>
                <mat-slide-toggle formControlName="isActive" class="full">Région active</mat-slide-toggle>
                @if (coordinatesIncomplete()) {
                    <p class="hint full">Renseignez la latitude et la longitude, ou aucune des deux.</p>
                }
            </mat-dialog-content>
            <mat-dialog-actions align="end">
                <button mat-stroked-button type="button" (click)="cancel()" [disabled]="saving()">Annuler</button>
                <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
                    {{ saving() ? 'Enregistrement…' : 'Enregistrer' }}
                </button>
            </mat-dialog-actions>
        </form>
    `,
    styles: [`
        .form-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0 1rem;
        }
        .full { grid-column: 1 / -1; }
        .hint { color: var(--danger); font-size: 0.85rem; margin: 0.5rem 0 0; }
        @media (max-width: 600px) { .form-grid { grid-template-columns: 1fr; } }
    `]
})
export class RegionFormDialogComponent {
    readonly data = inject<RegionFormDialogData>(MAT_DIALOG_DATA);
    private readonly dialogRef = inject<MatDialogRef<RegionFormDialogComponent, Region>>(MatDialogRef);
    private readonly regionService = inject(RegionService);
    private readonly fb = inject(FormBuilder);

    readonly saving = signal(false);
    readonly coordinatesIncomplete = signal(false);

    readonly form = this.fb.group({
        name: [this.data.region?.name ?? '', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
        code: [this.data.region?.code ?? '', [Validators.required, Validators.minLength(2), Validators.maxLength(10)]],
        capital: [this.data.region?.capital ?? '', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
        deliveryFee: [this.data.region?.deliveryFee ?? 1000, [Validators.required, Validators.min(0)]],
        population: [this.data.region?.population ?? null as number | null, [Validators.min(0)]],
        area: [this.data.region?.area ?? null as number | null, [Validators.min(0)]],
        lat: [this.data.region?.coordinates?.lat ?? null as number | null, [Validators.min(-90), Validators.max(90)]],
        lng: [this.data.region?.coordinates?.lng ?? null as number | null, [Validators.min(-180), Validators.max(180)]],
        provinces: [(this.data.region?.provinces ?? []).join(', ')],
        isActive: [this.data.region?.isActive ?? true]
    });

    save(): void {
        const v = this.form.getRawValue();
        const hasLat = v.lat !== null && v.lat !== undefined && `${v.lat}` !== '';
        const hasLng = v.lng !== null && v.lng !== undefined && `${v.lng}` !== '';
        this.coordinatesIncomplete.set(hasLat !== hasLng);
        if (this.form.invalid || hasLat !== hasLng) {
            this.form.markAllAsTouched();
            return;
        }

        const payload: RegionInput = {
            name: (v.name ?? '').trim(),
            code: (v.code ?? '').trim().toUpperCase(),
            capital: (v.capital ?? '').trim(),
            country: this.data.region?.country ?? 'BF',
            deliveryFee: Math.round(Number(v.deliveryFee ?? 0)),
            population: this.toNumber(v.population, true),
            area: this.toNumber(v.area, false),
            coordinates: hasLat && hasLng ? { lat: Number(v.lat), lng: Number(v.lng) } : null,
            provinces: (v.provinces ?? '').split(',').map(p => p.trim()).filter(Boolean),
            isActive: !!v.isActive
        };

        const request$: Observable<Region> = this.data.region
            ? this.regionService.updateRegion(this.data.region.id, payload)
            : this.regionService.createRegion(payload);

        this.saving.set(true);
        request$.subscribe({
            next: region => this.dialogRef.close(region),
            // Le toast d'erreur est affiché par l'intercepteur
            error: () => this.saving.set(false)
        });
    }

    cancel(): void {
        this.dialogRef.close(undefined);
    }

    private toNumber(value: number | null | undefined, integer: boolean): number | null {
        if (value === null || value === undefined || `${value}` === '') return null;
        return integer ? Math.round(Number(value)) : Number(value);
    }
}
