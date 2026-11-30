import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { openEditDialog } from '../../../shared/ui';
import { AuthSession } from '../../../shell/auth-session';
import { IdentityApi } from '../../../shell/identity-api';
import { canWriteStudents } from '../data/students-access';
import {
  StudentFormDialog,
  type StudentFormDialogData,
  type StudentFormDialogResult,
} from '../form/student-form.dialog';

/**
 * Rota `/alunos/novo`: abre o diálogo "Novo aluno" sobre a página, como em `/funcionarios/novo`.
 * Salvar leva ao detalhe do aluno criado; cancelar volta para a lista.
 */
@Component({
  selector: 'app-students-create-page',
  standalone: true,
  template: `
    <section class="students-create" aria-labelledby="students-create-title">
      <h1 id="students-create-title" class="students-create__title">Novo aluno</h1>
      <p class="students-create__caption">Preencha o formulário para cadastrar o aluno.</p>
    </section>
  `,
  styles: `
    .students-create {
      max-width: 40rem;
      padding-block: 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .students-create__title {
      margin: 0;
      font: var(--mat-sys-headline-small);
      color: var(--mat-sys-on-surface);
    }
    .students-create__caption {
      margin: 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class StudentsCreatePage implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly identityApi = inject(IdentityApi);
  private readonly session = inject(AuthSession);

  ngOnInit(): void {
    this.identityApi
      .me()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (me) => {
          if (!canWriteStudents(me.papeis)) {
            void this.router.navigateByUrl('/alunos');
            return;
          }
          this.openCreateDialog();
        },
        error: () => void this.router.navigateByUrl('/alunos'),
      });
  }

  private openCreateDialog(): void {
    openEditDialog<StudentFormDialog, StudentFormDialogData, StudentFormDialogResult>(
      this.dialog,
      StudentFormDialog,
      this.breakpoints,
      { data: { mode: 'create' } },
    )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result && result.id) {
          void this.router.navigate(['/alunos', result.id]);
          return;
        }
        // 401 já limpou a sessão e foi ao login.
        if (this.session.isAuthenticated) {
          void this.router.navigateByUrl('/alunos');
        }
      });
  }
}
