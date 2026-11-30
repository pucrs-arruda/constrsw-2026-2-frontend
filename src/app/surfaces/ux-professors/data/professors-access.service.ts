import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { IdentityApi } from '../../../shell/identity-api';

@Injectable()
export class ProfessorsAccess {
  readonly canWrite = toSignal(
    inject(IdentityApi)
      .me()
      .pipe(
        map((identity) => identity.papeis?.includes('administrator') ?? false),
        catchError(() => of(false)),
      ),
    { initialValue: false },
  );
}
