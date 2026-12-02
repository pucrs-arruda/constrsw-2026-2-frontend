import { Component, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AlertBanner, EditDialogLayout } from '../../shared/ui';
import type { ResourceView } from '../ux-resources/resources-api';
import { displayLessonDate } from '../ux-class-lessons/data/lessons.models';
import {
  type ReservationUiError,
  reservationError,
  resourceLabel,
  resourceNames,
} from './reservation-labels';
import { type Reservation, ReservationsApi } from './reservations-api';

export interface ReservationEditData {
  reservation: Reservation;
  /** Catálogo da BFF de resources; `null` quando falhou (o diálogo oferece só os recursos atuais). */
  resources: readonly ResourceView[] | null;
}

export const PURPOSE_MAX = 255;

/** Resultado do fechamento: a reserva salva, ou `undefined` (fechou sem salvar). */
export type ReservationEditResult = Reservation | undefined;

@Component({
  selector: 'app-reservation-edit-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    EditDialogLayout,
    AlertBanner,
  ],
  templateUrl: './reservation-edit.dialog.html',
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .locked {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 2rem;
      margin: 0;
    }
    .locked dt {
      font: var(--mat-sys-label-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    .locked dd {
      margin: 0;
      font: var(--mat-sys-body-large);
    }
    .hint {
      margin: 0 0 0.5rem;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class ReservationEditDialog {
  readonly data = inject<ReservationEditData>(MAT_DIALOG_DATA);
  private readonly api = inject(ReservationsApi);
  private readonly ref = inject(MatDialogRef<ReservationEditDialog, ReservationEditResult>);

  readonly purposeMax = PURPOSE_MAX;
  readonly saving = signal(false);
  readonly error = signal<ReservationUiError | null>(null);
  readonly dateLabel = displayLessonDate(this.data.reservation.data);

  /** Recursos ativos do catálogo + os que a reserva já tem (mesmo inativos, para não sumirem da seleção). */
  readonly options = computed(() => {
    const names = resourceNames(this.data.resources);
    const current = this.data.reservation.resourceIds;
    const active = (this.data.resources ?? []).filter((r) => r.active).map((r) => r.id);
    const ids = [...current, ...active.filter((id) => !current.includes(id))];
    return ids.map((id) => ({ id, label: resourceLabel(id, names) }));
  });

  readonly form = new FormGroup({
    resourceIds: new FormControl<string[]>([...this.data.reservation.resourceIds], {
      nonNullable: true,
      validators: (control: AbstractControl<string[]>) =>
        control.value?.length ? null : { required: true },
    }),
    purpose: new FormControl(this.data.reservation.purpose ?? '', {
      nonNullable: true,
      validators: Validators.maxLength(PURPOSE_MAX),
    }),
  });

  save(): void {
    if (this.saving()) {
      return;
    }
    this.error.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }
    const { resourceIds, purpose } = this.form.getRawValue();
    this.saving.set(true);
    this.ref.disableClose = true;
    this.api.replace(this.data.reservation, resourceIds, purpose.trim()).subscribe({
      next: (saved) => this.ref.close(saved),
      error: (error: unknown) => {
        // Recusa (FR-23, 422, 403, 404…): o formulário fica como está para o professor corrigir.
        this.saving.set(false);
        this.ref.disableClose = false;
        this.error.set(reservationError(error));
      },
    });
  }
}
