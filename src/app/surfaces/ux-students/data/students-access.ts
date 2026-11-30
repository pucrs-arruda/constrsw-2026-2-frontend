import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { catchError, of } from 'rxjs';
import { IdentityApi } from '../../../shell/identity-api';

/** Papéis de realm que o serviço students aceita em POST/PUT/PATCH/DELETE. */
const WRITER_ROLES = ['administrator', 'coordinator'] as const;

export function canWriteStudents(papeis: readonly string[] | null | undefined): boolean {
  return (papeis ?? []).some((papel) => (WRITER_ROLES as readonly string[]).includes(papel));
}

/**
 * Papéis de quem usa a UX-STUDENTS, lidos de `GET /api/v1/identidade/me`.
 *
 * Não é controle de acesso: quem recusa a escrita é o domínio (403, mostrado no banner).
 * Serve só para não oferecer botões que o servidor vai negar. Sem identidade, a tela fica
 * em modo leitura.
 */
@Injectable({ providedIn: 'root' })
export class StudentsAccess {
  private readonly identity = inject(IdentityApi);
  private readonly papeis = signal<readonly string[]>([]);

  readonly canWrite: Signal<boolean> = computed(() => canWriteStudents(this.papeis()));

  /** Recarrega os papéis; cada página chama ao abrir para não herdar sessão anterior. */
  refresh(): void {
    this.identity
      .me()
      .pipe(catchError(() => of(null)))
      .subscribe((me) => this.papeis.set(me?.papeis ?? []));
  }
}
