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
  ENROLLMENT_STATUS_LABELS,
  ENROLLMENT_STATUS_VALUES,
  type AcademicEnrollment,
  type AcademicEnrollmentRequest,
  type EnrollmentStatus,
} from '../data/students.models';

export interface EnrollmentFormDialogData {
  mode: 'create' | 'edit';
  studentId: string;
  enrollment?: AcademicEnrollment;
}

function requiredTrimmed(control: AbstractControl): ValidationErrors | null {
  return String(control.value ?? '').trim() ? null : { required: true };
}

/** `end_date`, quando informado, não pode ser anterior a `start_date`. */
function endAfterStart(group: AbstractControl): ValidationErrors | null {
  const start = String(group.get('startDate')?.value ?? '');
  const end = String(group.get('endDate')?.value ?? '');
  return start && end && end < start ? { endBeforeStart: true } : null;
}

@Component({
  selector: 'app-enrollment-form-dialog',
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
  templateUrl: './enrollment-form.dialog.html',
  styleUrl: './student-form.dialog.scss',
})
export class EnrollmentFormDialog {
  private readonly data = inject<EnrollmentFormDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<EnrollmentFormDialog, boolean>);
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(StudentsApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly mode = this.data.mode;
  readonly dialogTitle =
    this.mode === 'create' ? 'Nova afiliação acadêmica' : 'Editar afiliação acadêmica';
  readonly statusOptions = ENROLLMENT_STATUS_VALUES.map((value) => ({
    value,
    label: ENROLLMENT_STATUS_LABELS[value],
  }));

  readonly saving = signal(false);
  readonly bannerKind = signal<AlertBannerKind | null>(null);
  readonly bannerMessage = signal('');

  readonly form = this.fb.nonNullable.group(
    {
      courseCode: [
        this.data.enrollment?.course_code ?? '',
        [requiredTrimmed, Validators.maxLength(20)],
      ],
      courseName: [
        this.data.enrollment?.course_name ?? '',
        [requiredTrimmed, Validators.maxLength(200)],
      ],
      admissionTerm: [
        this.data.enrollment?.admission_term ?? '',
        [Validators.required, Validators.pattern(/^\d{4}\/[12]$/)],
      ],
      status: [
        this.data.enrollment?.status ?? ('active' as EnrollmentStatus),
        [Validators.required],
      ],
      startDate: [this.data.enrollment?.start_date ?? '', [Validators.required]],
      endDate: [this.data.enrollment?.end_date ?? ''],
    },
    { validators: [endAfterStart] },
  );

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
    const enrollmentId = this.data.enrollment?.id;
    if (!this.data.studentId || (this.mode === 'edit' && !enrollmentId)) {
      this.bannerKind.set('refusal');
      this.bannerMessage.set('Afiliação inválida para a operação.');
      return;
    }

    const value = this.form.getRawValue();
    const body: AcademicEnrollmentRequest = {
      course_code: value.courseCode.trim(),
      course_name: value.courseName.trim(),
      admission_term: value.admissionTerm.trim(),
      status: value.status,
      start_date: value.startDate,
      end_date: value.endDate || null,
    };

    this.saving.set(true);
    this.ref.disableClose = true;
    this.bannerKind.set(null);

    const request =
      this.mode === 'create'
        ? this.api.createEnrollment(this.data.studentId, body)
        : this.api.replaceEnrollment(this.data.studentId, enrollmentId!, body);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.ref.disableClose = false;
        this.ref.close(true);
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
        this.bannerKind.set(view.bannerKind);
        this.bannerMessage.set(view.message);
      },
    });
  }
}
