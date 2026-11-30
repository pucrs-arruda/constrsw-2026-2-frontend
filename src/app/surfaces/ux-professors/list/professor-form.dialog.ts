import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { finalize } from 'rxjs';
import { BffMappedError, BffRequestError } from '../../../shared/http';
import { AlertBanner, EditDialogLayout } from '../../../shared/ui';
import { EmployeeRead, EmployeesApi } from '../../ux-employees/employees-api';
import { ProfessorsApiService } from '../data/professors-api.service';
import {
  Appointment,
  Professor,
  ProfessorFields,
  ProfessorRecord,
  appointmentLabels,
} from '../data/professors.models';

export type ProfessorFormDialogData = { mode: 'create' } | { mode: 'edit'; professor: Professor };

@Component({
  selector: 'app-professor-form-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    AlertBanner,
    EditDialogLayout,
  ],
  templateUrl: './professor-form.dialog.html',
  styleUrl: './professor-form.dialog.scss',
})
export class ProfessorFormDialog {
  static open(dialog: MatDialog, data: ProfessorFormDialogData) {
    return dialog.open<ProfessorFormDialog, ProfessorFormDialogData, ProfessorRecord>(
      ProfessorFormDialog,
      {
        data,
        width: '560px',
        maxWidth: '100vw',
        maxHeight: '100dvh',
        autoFocus: 'dialog',
        ariaLabel: data.mode === 'edit' ? 'Editar professor' : 'Novo professor',
      },
    );
  }

  private readonly ref = inject<MatDialogRef<ProfessorFormDialog, ProfessorRecord>>(MatDialogRef);
  private readonly data = inject<ProfessorFormDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(ProfessorsApiService);
  private readonly employeesApi = inject(EmployeesApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly builder = inject(FormBuilder).nonNullable;
  private readonly professor = this.data.mode === 'edit' ? this.data.professor : null;

  protected readonly editing = this.data.mode === 'edit';
  protected readonly loadingEmployees = signal(false);
  protected readonly employeeError = signal<BffMappedError | null>(null);
  protected readonly saveError = signal<BffMappedError | null>(null);
  protected readonly saving = signal(false);
  protected readonly employees = signal<Pick<EmployeeRead, 'id' | 'name'>[]>([]);
  protected readonly appointments = Object.entries(appointmentLabels);
  protected readonly form = this.builder.group({
    employeeId: [this.professor?.employeeId ?? '', Validators.required],
    active: [this.professor?.active ?? true],
    startDate: [this.professor?.startDate ?? '', Validators.required],
    appointment: this.builder.control<Appointment>(this.professor?.appointment ?? 'permanent'),
  });
  private readonly initial = this.form.getRawValue();

  constructor() {
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(takeUntilDestroyed())
      .subscribe(({ matches }) => {
        this.ref.updateSize(matches ? '100vw' : '560px', matches ? '100dvh' : '');
        if (matches) {
          this.ref.addPanelClass('app-edit-dialog--fullscreen');
        } else {
          this.ref.removePanelClass('app-edit-dialog--fullscreen');
        }
      });
    this.loadEmployees();
  }

  protected loadEmployees(): void {
    this.loadingEmployees.set(true);
    this.employeeError.set(null);
    const current = this.professor;
    this.employeesApi
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingEmployees.set(false)),
      )
      .subscribe({
        next: (employees) => {
          const active = employees.filter((employee) => employee.status === 'Active');
          const eligible = active.map(({ id, name }) => ({ id, name }));
          // Keep the existing association editable even if this employee has since left.
          if (current && !eligible.some(({ id }) => id === current.employeeId)) {
            eligible.unshift({ id: current.employeeId, name: current.employeeName });
          }
          this.employees.set(eligible);
        },
        error: (error: BffRequestError) => this.employeeError.set(error.mapped),
      });
  }

  protected save(replace = false): void {
    if (this.saving() || this.loadingEmployees() || this.employeeError()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const professor = this.professor;
    const changes = this.changes(values);
    if (professor && !replace && !Object.keys(changes).length) return;

    const request = !professor
      ? this.api.create(values)
      : replace
        ? this.api.replace(professor._id, values)
        : this.api.patch(professor._id, changes);
    this.saving.set(true);
    this.saveError.set(null);
    this.ref.disableClose = true;
    this.form.disable();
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
        error: (error: BffRequestError) => this.saveError.set(this.saveFailure(error)),
      });
  }

  private changes(values: ProfessorFields): Partial<ProfessorFields> {
    return {
      ...(values.employeeId !== this.initial.employeeId && { employeeId: values.employeeId }),
      ...(values.active !== this.initial.active && { active: values.active }),
      ...(values.startDate !== this.initial.startDate && { startDate: values.startDate }),
      ...(values.appointment !== this.initial.appointment && { appointment: values.appointment }),
    };
  }

  private saveFailure(error: BffRequestError): BffMappedError {
    const { status, error: body } = error.http;
    const inactive = status === 409 && body?.code === 'BFF-EMPLOYEE-INACTIVE';
    const missingEmployee = status === 404 && !this.editing;
    let message = 'Não foi possível salvar o professor. Tente novamente.';
    if (inactive)
      message = 'O funcionário selecionado está inativo. Selecione um funcionário ativo.';
    if (missingEmployee) message = 'O funcionário selecionado não foi encontrado.';
    if (status === 403) message = 'Você não tem permissão para salvar o professor.';
    if (status === 404 && this.editing)
      message = 'Não foi possível localizar o professor ou o funcionário selecionado.';
    return { ...error.mapped, message };
  }
}
