import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';
import { BffRequestError, type AlertBannerKind } from '../../../shared/http';
import { AlertBanner } from '../../../shared/ui';
import {
  AcademicDegreesApiService,
  degreeLevelLabel,
  degreeLevelValue,
  type AcademicDegree,
  type AcademicDegreeFields,
} from './academic-degrees-api.service';

interface DegreeFormData {
  professorId: string;
  degree?: AcademicDegree;
}

@Component({
  selector: 'app-academic-degree-form',
  imports: [
    AlertBanner,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  templateUrl: './academic-degree-form.dialog.html',
  styleUrl: './academic-degree-form.dialog.scss',
})
export class AcademicDegreeFormDialog {
  protected readonly data = inject<DegreeFormData>(MAT_DIALOG_DATA);
  private readonly api = inject(AcademicDegreesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ref = inject(MatDialogRef<AcademicDegreeFormDialog, AcademicDegree>);

  protected readonly saving = signal(false);
  protected readonly error = signal<{ kind: AlertBannerKind; message: string } | null>(null);
  protected readonly form = inject(FormBuilder).group({
    level: [
      this.data.degree ? degreeLevelLabel(this.data.degree.level) : '',
      [Validators.required, Validators.pattern(/\S/)],
    ],
    field: [this.data.degree?.field ?? '', [Validators.required, Validators.pattern(/\S/)]],
    institution: [
      this.data.degree?.institution ?? '',
      [Validators.required, Validators.pattern(/\S/)],
    ],
    year: [
      this.data.degree?.year ?? null,
      [Validators.required, Validators.min(1900), Validators.pattern(/^\d+$/)],
    ],
  });

  static open(dialogs: MatDialog, breakpoints: BreakpointObserver, data: DegreeFormData) {
    const compact = breakpoints.isMatched('(max-width: 599.98px)');
    return dialogs.open<AcademicDegreeFormDialog, DegreeFormData, AcademicDegree>(
      AcademicDegreeFormDialog,
      {
        data,
        width: compact ? '100vw' : '520px',
        maxWidth: compact ? '100vw' : 'calc(100vw - 2rem)',
        height: compact ? '100dvh' : undefined,
        maxHeight: compact ? '100dvh' : undefined,
      },
    );
  }

  protected save(): void {
    this.form.markAllAsTouched();
    const { level, field, institution, year } = this.form.getRawValue();
    if (this.form.invalid || this.saving() || !Number.isInteger(year)) return;

    const { professorId, degree } = this.data;
    const values: AcademicDegreeFields = {
      level: degreeLevelValue(level!.trim()),
      field: field!.trim(),
      institution: institution!.trim(),
      year: year!,
    };
    const patch: Partial<AcademicDegreeFields> = {};
    if (degree) {
      if (this.form.controls.level.dirty && values.level !== degree.level)
        patch.level = values.level;
      if (this.form.controls.field.dirty && values.field !== degree.field)
        patch.field = values.field;
      if (this.form.controls.institution.dirty && values.institution !== degree.institution) {
        patch.institution = values.institution;
      }
      if (values.year !== degree.year) patch.year = values.year;
      if (!Object.keys(patch).length) {
        this.ref.close();
        return;
      }
    }

    this.saving.set(true);
    this.ref.disableClose = true;
    this.error.set(null);
    this.form.disable();
    const request = degree
      ? this.api.patch(professorId, degree._id, patch)
      : this.api.create(professorId, values);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.ref.disableClose = false;
          this.form.enable();
        }),
      )
      .subscribe({
        next: (saved) => this.ref.close(saved),
        error: (error: unknown) =>
          this.error.set({
            kind:
              error instanceof BffRequestError ? (error.mapped.bannerKind ?? 'refusal') : 'refusal',
            message: 'Não foi possível salvar o grau acadêmico.',
          }),
      });
  }
}
