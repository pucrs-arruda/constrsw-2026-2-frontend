import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import type { AlertBannerKind } from '../../../shared/http';
import { AlertBanner, EditDialogLayout } from '../../../shared/ui';
import { AuthSession } from '../../../shell/auth-session';
import { studentErrorView } from '../data/student-errors';
import { StudentsApi } from '../data/students-api';
import {
  HONORS_LABELS,
  HONORS_VALUES,
  type Honors,
  type Student,
  type StudentRequest,
} from '../data/students.models';

export interface StudentFormDialogData {
  mode: 'create' | 'edit';
  student?: Student;
}

export type StudentFormDialogResult = { id: string } | false;

const PHONE_PATTERN = /^\+?[0-9]{8,14}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requiredTrimmed(control: AbstractControl): ValidationErrors | null {
  return String(control.value ?? '').trim() ? null : { required: true };
}

function emailFormat(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return !value || EMAIL_PATTERN.test(value) ? null : { email: true };
}

/** Telefone opcional; aceita espaços, parênteses e hífens na digitação e valida só os dígitos. */
function optionalPhone(control: AbstractControl): ValidationErrors | null {
  const value = normalizePhone(String(control.value ?? ''));
  return !value || PHONE_PATTERN.test(value) ? null : { phone: true };
}

/** O contrato exige data no passado. */
function pastDate(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value ? { date: true } : null;
  }
  return value < todayIso() ? null : { future: true };
}

export function normalizePhone(value: string): string {
  return value.replace(/[\s().-]/g, '');
}

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

@Component({
  selector: 'app-student-form-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    AlertBanner,
    EditDialogLayout,
  ],
  templateUrl: './student-form.dialog.html',
  styleUrl: './student-form.dialog.scss',
})
export class StudentFormDialog {
  private readonly data = inject<StudentFormDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<StudentFormDialog, StudentFormDialogResult>);
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(StudentsApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly mode = this.data.mode;
  readonly dialogTitle = this.mode === 'create' ? 'Novo aluno' : 'Editar aluno';
  readonly honorsOptions = HONORS_VALUES.map((value) => ({
    value,
    label: HONORS_LABELS[value],
  }));
  readonly maxBirthDate = todayIso();

  readonly saving = signal(false);
  readonly bannerKind = signal<AlertBannerKind | null>(null);
  readonly bannerMessage = signal('');

  readonly form = this.fb.nonNullable.group({
    registrationNumber: [
      this.data.student?.registration_number ?? '',
      [requiredTrimmed, Validators.maxLength(20)],
    ],
    name: [this.data.student?.name ?? '', [requiredTrimmed, Validators.maxLength(150)]],
    email: [
      this.data.student?.email ?? '',
      [requiredTrimmed, emailFormat, Validators.maxLength(150)],
    ],
    birthDate: [this.data.student?.birth_date ?? '', [Validators.required, pastDate]],
    phone: [this.data.student?.phone ?? '', [optionalPhone]],
    honors: [(this.data.student?.honors ?? '') as Honors | ''],
  });

  cancel(): void {
    if (!this.saving()) {
      this.ref.close(false);
    }
  }

  save(): void {
    if (this.saving()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const studentId = this.data.student?.id;
    if (this.mode === 'edit' && !studentId) {
      this.showRefusal('Aluno inválido para edição.');
      return;
    }

    const value = this.form.getRawValue();
    const phone = normalizePhone(value.phone);
    const body: StudentRequest = {
      registration_number: value.registrationNumber.trim(),
      name: value.name.trim(),
      email: value.email.trim(),
      birth_date: value.birthDate,
      phone: phone || null,
      honors: value.honors || null,
    };

    this.saving.set(true);
    this.ref.disableClose = true;
    this.bannerKind.set(null);

    const request =
      this.mode === 'create' ? this.api.create(body) : this.api.replace(studentId!, body);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (student) => {
        this.saving.set(false);
        this.ref.disableClose = false;
        const id = String(studentId ?? student?.id ?? '').trim();
        if (!id) {
          this.showRefusal('Resposta sem identificador do aluno. Tente novamente.');
          return;
        }
        this.ref.close({ id });
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.ref.disableClose = false;
        const view = studentErrorView(err);
        if (view.bannerKind === null) {
          this.session.clear();
          this.ref.close(false);
          void this.router.navigateByUrl('/login');
          return;
        }
        // Formulário retido: só o banner muda.
        this.bannerKind.set(view.bannerKind);
        this.bannerMessage.set(view.message);
      },
    });
  }

  private showRefusal(message: string): void {
    this.bannerKind.set('refusal');
    this.bannerMessage.set(message);
  }
}
