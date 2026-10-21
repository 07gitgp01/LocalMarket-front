import { Injectable, inject } from '@angular/core';
import { ToastrService } from 'ngx-toastr';

@Injectable({
    providedIn: 'root'
})
export class NotificationService {

    private readonly toastr = inject(ToastrService);

    success(message: string, title: string = 'Succès') {
        this.toastr.success(message, title, {
            timeOut: 3000,
            progressBar: true,
            closeButton: true,
            positionClass: 'toast-top-right'
        });
    }

    error(message: string, title: string = 'Erreur') {
        this.toastr.error(message, title, {
            timeOut: 5000,
            progressBar: true,
            closeButton: true,
            positionClass: 'toast-top-right'
        });
    }

    warning(message: string, title: string = 'Attention') {
        this.toastr.warning(message, title, {
            timeOut: 4000,
            progressBar: true,
            closeButton: true,
            positionClass: 'toast-top-right'
        });
    }

    info(message: string, title: string = 'Information') {
        this.toastr.info(message, title, {
            timeOut: 3000,
            progressBar: true,
            closeButton: true,
            positionClass: 'toast-top-right'
        });
    }
}
