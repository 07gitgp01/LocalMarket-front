import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { PaymentFlowComponent } from './payment-flow.component';
import { PaymentService } from '@core/services/payment.service';
import { Payment, PaymentMethod } from '@shared/models/order.model';

function payment(overrides: Partial<Payment> = {}): Payment {
    return {
        id: 77, reference: 'PAY-77', orderId: 12, method: PaymentMethod.ORANGE_MONEY, amount: 5000, currency: 'XOF',
        status: 'awaiting_confirmation', phoneNumber: '+22670000001', providerReference: null, failureReason: null,
        completedAt: null, createdAt: '2026-01-01T00:00:00Z', requiresOtp: true,
        instructions: 'Composez le *144*4*6# pour obtenir votre code', redirectUrl: null,
        ...overrides
    };
}

describe('PaymentFlowComponent', () => {
    let fixture: ComponentFixture<PaymentFlowComponent>;
    let component: PaymentFlowComponent;
    let service: jasmine.SpyObj<PaymentService>;
    let succeeded: Payment[];

    function create(method: PaymentMethod, phone: string | null = '+226 70 00 00 01'): void {
        fixture = TestBed.createComponent(PaymentFlowComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('orderId', 12);
        fixture.componentRef.setInput('method', method);
        fixture.componentRef.setInput('initialPhone', phone);
        fixture.componentRef.setInput('amount', 5000);
        succeeded = [];
        component.succeeded.subscribe(p => succeeded.push(p));
        fixture.detectChanges();
    }

    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
    function button(label: RegExp): HTMLButtonElement {
        const found = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
            .find(b => label.test(b.textContent ?? ''));
        if (!found) throw new Error(`Bouton introuvable : ${label}`);
        return found;
    }
    function click(label: RegExp): void {
        button(label).click();
        fixture.detectChanges();
    }
    function typeOtp(value: string): void {
        const input = fixture.nativeElement.querySelector('input[autocomplete="one-time-code"]') as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
    }

    beforeEach(() => {
        service = jasmine.createSpyObj<PaymentService>('PaymentService', ['initiate', 'confirm', 'getPayment']);
        TestBed.configureTestingModule({
            imports: [PaymentFlowComponent],
            providers: [{ provide: PaymentService, useValue: service }]
        });
    });

    it('bloque le lancement avec un numéro invalide', () => {
        create(PaymentMethod.ORANGE_MONEY, '12');
        click(/Lancer le paiement/);
        expect(service.initiate).not.toHaveBeenCalled();
        expect(text()).toContain('Numéro invalide');
    });

    describe('Orange Money (OTP)', () => {
        beforeEach(() => {
            service.initiate.and.returnValue(of(payment()));
            create(PaymentMethod.ORANGE_MONEY);
            click(/Lancer le paiement/);
        });

        it('affiche le champ OTP et le code USSD quand requiresOtp', () => {
            expect(service.initiate).toHaveBeenCalledOnceWith(12, '+226 70 00 00 01');
            expect(fixture.nativeElement.querySelector('input[autocomplete="one-time-code"]')).not.toBeNull();
            expect(text()).toContain('Code de confirmation (6 chiffres)');
            expect(fixture.nativeElement.querySelector('.pf-ussd code')?.textContent).toBe('*144*4*6#');
            expect(text()).not.toContain('J\'ai validé sur mon téléphone');
        });

        it('refuse un code mal formé sans appeler l\'API', () => {
            typeOtp('12');
            click(/Valider le code/);
            expect(service.confirm).not.toHaveBeenCalled();
            expect(text()).toContain('Le code comporte 6 chiffres');
        });

        it('code faux : reste en attente avec l\'erreur, puis succès au second essai', () => {
            service.confirm.and.returnValue(throwError(() =>
                new HttpErrorResponse({ status: 400, error: { code: 'invalid_otp', message: 'Code de confirmation incorrect' } })));
            typeOtp('000000');
            click(/Valider le code/);
            expect(service.confirm).toHaveBeenCalledWith(77, '000000');
            expect(component.state()).toBe('awaiting');
            expect(fixture.nativeElement.querySelector('.pf-err')?.textContent).toContain('Code de confirmation incorrect');
            expect(succeeded).toEqual([]);

            const ok = payment({ status: 'succeeded', completedAt: '2026-01-01T00:01:00Z' });
            service.confirm.and.returnValue(of(ok));
            typeOtp('123456');
            click(/Valider le code/);
            expect(service.confirm).toHaveBeenCalledWith(77, '123456');
            expect(text()).toContain('Paiement confirmé');
            expect(succeeded).toEqual([ok]);
        });

        it('échec (solde insuffisant) : affiche la raison et permet de réessayer', () => {
            service.confirm.and.returnValue(of(payment({ status: 'failed', failureReason: 'Solde insuffisant' })));
            typeOtp('123456');
            click(/Valider le code/);
            expect(component.state()).toBe('failed');
            expect(text()).toContain('Le paiement n\'a pas abouti');
            expect(text()).toContain('Solde insuffisant');

            service.initiate.calls.reset();
            click(/Réessayer/);
            expect(service.initiate).toHaveBeenCalledTimes(1);
            expect(component.state()).toBe('awaiting');
        });
    });

    it('opérateur sans OTP (Moov) : bouton « J\'ai validé » puis confirmation sans code', () => {
        service.initiate.and.returnValue(of(payment({ method: PaymentMethod.MOOV_MONEY, requiresOtp: false, instructions: null })));
        service.confirm.and.returnValue(of(payment({ method: PaymentMethod.MOOV_MONEY, status: 'succeeded' })));
        create(PaymentMethod.MOOV_MONEY);
        click(/Lancer le paiement/);
        expect(fixture.nativeElement.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
        click(/J'ai validé sur mon téléphone/);
        expect(service.confirm).toHaveBeenCalledOnceWith(77, null);
        expect(component.state()).toBe('succeeded');
    });

    it('échec dès l\'initiation : état « failed » avec le message de l\'API', () => {
        service.initiate.and.returnValue(throwError(() =>
            new HttpErrorResponse({ status: 422, error: { code: 'business_rule', message: 'Commande déjà payée' } })));
        create(PaymentMethod.ORANGE_MONEY);
        click(/Lancer le paiement/);
        expect(component.state()).toBe('failed');
        expect(text()).toContain('Commande déjà payée');
    });

    describe('Wave (redirection + sondage)', () => {
        const wave = (overrides: Partial<Payment> = {}) => payment({
            method: PaymentMethod.WAVE, status: 'pending', requiresOtp: false,
            instructions: 'Validez dans Wave', redirectUrl: 'https://pay.wave.com/c/abc', ...overrides
        });

        beforeEach(() => service.initiate.and.returnValue(of(wave())));

        it('sonde toutes les 4 s puis s\'arrête dès que le paiement aboutit', fakeAsync(() => {
            const sequence = [wave({ redirectUrl: null }), wave({ status: 'succeeded', redirectUrl: null })];
            service.getPayment.and.callFake(() => of(sequence.shift() ?? wave({ status: 'succeeded' })));
            create(PaymentMethod.WAVE);
            click(/Lancer le paiement/);
            expect(component.polling()).toBeTrue();
            const link = fixture.nativeElement.querySelector('a[href="https://pay.wave.com/c/abc"]');
            expect(link).not.toBeNull();
            // Même onglet : Wave renvoie ensuite sur /orders?payment=…
            expect(link?.getAttribute('target')).toBeNull();

            tick(3_999);
            expect(service.getPayment).not.toHaveBeenCalled();
            tick(1);
            expect(service.getPayment).toHaveBeenCalledOnceWith(77, { silent: true });
            fixture.detectChanges();
            // Le lien opérateur est conservé malgré la réponse sans redirectUrl.
            expect(fixture.nativeElement.querySelector('a[href="https://pay.wave.com/c/abc"]')).not.toBeNull();

            tick(4_000);
            expect(service.getPayment).toHaveBeenCalledTimes(2);
            expect(component.state()).toBe('succeeded');
            expect(component.polling()).toBeFalse();
            expect(succeeded.length).toBe(1);

            tick(60_000);
            expect(service.getPayment).toHaveBeenCalledTimes(2);
        }));

        it('abandonne le sondage après 3 minutes', fakeAsync(() => {
            service.getPayment.and.callFake(() => of(wave({ redirectUrl: null })));
            create(PaymentMethod.WAVE);
            click(/Lancer le paiement/);
            tick(3 * 60_000);
            expect(service.getPayment).toHaveBeenCalledTimes(45);
            expect(component.polling()).toBeFalse();
            fixture.detectChanges();
            expect(text()).toContain('Vérification automatique terminée');
            tick(60_000);
            expect(service.getPayment).toHaveBeenCalledTimes(45);
        }));

        it('ignore une erreur ponctuelle de sondage et continue', fakeAsync(() => {
            let calls = 0;
            service.getPayment.and.callFake(() => (++calls === 1
                ? throwError(() => new HttpErrorResponse({ status: 0 }))
                : of(wave({ status: 'succeeded' }))));
            create(PaymentMethod.WAVE);
            click(/Lancer le paiement/);
            tick(4_000);
            expect(component.state()).toBe('awaiting');
            tick(4_000);
            expect(component.state()).toBe('succeeded');
        }));

        it('s\'arrête à la destruction du composant', fakeAsync(() => {
            service.getPayment.and.callFake(() => of(wave()));
            create(PaymentMethod.WAVE);
            click(/Lancer le paiement/);
            tick(4_000);
            fixture.destroy();
            tick(40_000);
            expect(service.getPayment).toHaveBeenCalledTimes(1);
        }));

        it('« J\'ai payé » relit le paiement sans perdre le lien Wave ni le sondage', fakeAsync(() => {
            service.getPayment.and.callFake(() => of(wave({ redirectUrl: null, instructions: null })));
            create(PaymentMethod.WAVE);
            click(/Lancer le paiement/);
            click(/J'ai payé/);
            expect(service.getPayment).toHaveBeenCalledWith(77);
            expect(component.payment()?.redirectUrl).toBe('https://pay.wave.com/c/abc');
            expect(component.polling()).toBeTrue();
            fixture.detectChanges();
            expect(text()).toContain('Payer avec Wave');
            discardPeriodicTasks();
        }));
    });
});
