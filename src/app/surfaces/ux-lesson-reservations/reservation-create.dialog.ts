import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { Subscription, startWith } from 'rxjs';
import { AlertBanner, EditDialogLayout, SkeletonBlock } from '../../shared/ui';
import { AuthSession } from '../../shell/auth-session';
import { toIsoDate, todayInSaoPaulo } from '../ux-occupancy/br-date';
import { FAIXAS, type FaixaId } from '../ux-occupancy/faixas';
import { OccupancyApi } from '../ux-occupancy/occupancy-api';
import { ResourcesApi, type ResourceView } from '../ux-resources/resources-api';
import { PURPOSE_MAX } from './reservation-edit.dialog';
import {
  type ReservationUiError,
  createRefusal,
  reservationError,
  resourceNames,
} from './reservation-labels';
import { type LessonRef, type Reservation, ReservationsApi } from './reservations-api';
import { dayOf } from './week';

export interface ReservationCreateData {
  /** Aula já escolhida (detalhe da Aula): aparece fixa, sem select. */
  lesson?: LessonRef;
  /** Aulas da turma (aba Reservas): o diálogo oferece as de hoje em diante. */
  lessons?: readonly LessonRef[];
}

/** A reserva criada, ou `undefined` (fechou sem criar). */
export type ReservationCreateResult = Reservation | undefined;

export const NO_FUTURE_LESSONS = 'Nenhuma aula futura nesta turma.';
export const OCCUPIED_SUFFIX = '(reservado nesta faixa)';

export interface LessonOption {
  lesson: LessonRef;
  /** "Ter 08/12 · Faixa C". */
  label: string;
  /** "Terça 08/12 · Faixa C". */
  long: string;
}

function lessonOption(lesson: LessonRef): LessonOption {
  const day = dayOf(lesson.date);
  return {
    lesson,
    label: `${day.short} · Faixa ${lesson.timeSlotId}`,
    long: `${day.long} · Faixa ${lesson.timeSlotId}`,
  };
}

function faixaOrder(id: string): number {
  const i = (FAIXAS as readonly string[]).indexOf(id);
  return i < 0 ? FAIXAS.length : i;
}

/** Aulas de hoje em diante (America/Sao_Paulo), por data e faixa. */
export function futureLessons(lessons: readonly LessonRef[], today: string): LessonRef[] {
  return lessons
    .filter((l) => l.date >= today)
    .sort(
      (a, b) => a.date.localeCompare(b.date) || faixaOrder(a.timeSlotId) - faixaOrder(b.timeSlotId),
    );
}

/**
 * Nova reserva do Grupo 03 (Story 3.2). Data e faixa vêm da aula (RN-04); recursos ativos, com os já
 * reservados naquela data e faixa desabilitados (ocupação da 3.4); recusas em pt-BR no banner.
 */
@Component({
  selector: 'app-reservation-create-dialog',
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
    SkeletonBlock,
  ],
  templateUrl: './reservation-create.dialog.html',
  styleUrl: './reservation-create.dialog.scss',
})
export class ReservationCreateDialog {
  readonly data = inject<ReservationCreateData>(MAT_DIALOG_DATA);
  private readonly api = inject(ReservationsApi);
  private readonly resourcesApi = inject(ResourcesApi);
  private readonly occupancyApi = inject(OccupancyApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly ref = inject(MatDialogRef<ReservationCreateDialog, ReservationCreateResult>);
  private readonly destroyRef = inject(DestroyRef);
  private occupancyRequest?: Subscription;

  readonly purposeMax = PURPOSE_MAX;
  readonly noFutureLessons = NO_FUTURE_LESSONS;
  readonly occupiedSuffix = OCCUPIED_SUFFIX;
  readonly fixed = !!this.data.lesson;

  readonly lessonOptions: LessonOption[] = (this.data.lesson
    ? [this.data.lesson]
    : futureLessons(this.data.lessons ?? [], toIsoDate(todayInSaoPaulo()))
  ).map(lessonOption);

  /** `null` enquanto carrega. */
  readonly resources = signal<ResourceView[] | null>(null);
  readonly loadError = signal<ReservationUiError | null>(null);
  readonly error = signal<ReservationUiError | null>(null);
  readonly occupied = signal<ReadonlySet<string>>(new Set());
  readonly saving = signal(false);
  /** Aviso quando a ocupação tira recursos da seleção (troca de aula ou corrida). */
  readonly dropped = signal('');

  readonly form = new FormGroup({
    lessonId: new FormControl(this.data.lesson?.id ?? '', {
      nonNullable: true,
      validators: Validators.required,
    }),
    resourceIds: new FormControl<string[]>([], {
      nonNullable: true,
      validators: (control: AbstractControl<string[]>) =>
        control.value?.length ? null : { required: true },
    }),
    purpose: new FormControl('', {
      nonNullable: true,
      validators: Validators.maxLength(PURPOSE_MAX),
    }),
  });

  private readonly lessonId = toSignal(
    this.form.controls.lessonId.valueChanges.pipe(startWith(this.form.controls.lessonId.value)),
    { requireSync: true },
  );

  readonly selected = computed(
    () => this.lessonOptions.find((o) => o.lesson.id === this.lessonId()) ?? null,
  );

  readonly loading = computed(() => this.resources() === null && !this.loadError());

  /** Só ativos, "CÓDIGO · Nome"; os reservados na data e faixa da aula ficam desabilitados. */
  readonly resourceOptions = computed(() => {
    const names = resourceNames(this.resources());
    const occupied = this.occupied();
    return (this.resources() ?? [])
      .filter((r) => r.active)
      .map((r) => ({ id: r.id, label: names.get(r.id) ?? r.name, occupied: occupied.has(r.id) }));
  });

  readonly canSave = computed(
    () => !this.saving() && !this.loading() && !this.loadError() && this.lessonOptions.length > 0,
  );

  constructor() {
    this.resourcesApi
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => this.resources.set(Array.isArray(items) ? items : []),
        error: (error: unknown) => {
          const ui = reservationError(error);
          if (!this.leaveIfUnauthorized(ui)) {
            this.loadError.set(ui);
          }
        },
      });
    this.form.controls.lessonId.valueChanges
      .pipe(startWith(this.form.controls.lessonId.value), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadOccupancy());
  }

  save(): void {
    if (!this.canSave()) {
      return;
    }
    this.error.set(null);
    this.form.markAllAsTouched();
    const lesson = this.selected()?.lesson;
    if (this.form.invalid || !lesson) {
      return;
    }
    const { resourceIds, purpose } = this.form.getRawValue();
    this.saving.set(true);
    this.ref.disableClose = true;
    this.api
      .create(lesson, resourceIds, purpose.trim())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => this.ref.close(created),
        error: (error: unknown) => {
          this.saving.set(false);
          this.ref.disableClose = false;
          const ui = createRefusal(error, resourceIds, resourceNames(this.resources()));
          if (this.leaveIfUnauthorized(ui)) {
            return;
          }
          // Formulário mantido; a ocupação é consultada de novo (FR-23 numa corrida).
          this.error.set(ui);
          this.loadOccupancy();
        },
      });
  }

  /** Ocupação da data e faixa da aula; falhou → todos habilitados (o backend decide no POST). */
  private loadOccupancy(): void {
    this.occupancyRequest?.unsubscribe();
    const id = this.form.controls.lessonId.value;
    const lesson = this.lessonOptions.find((o) => o.lesson.id === id)?.lesson;
    if (!lesson) {
      this.occupied.set(new Set());
      return;
    }
    this.occupancyRequest = this.occupancyApi
      .list({ data: lesson.date, faixaId: lesson.timeSlotId as FaixaId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          const taken = new Set((Array.isArray(items) ? items : []).map((i) => i.resourceId));
          this.occupied.set(taken);
          // Uma opção desabilitada não pode ser desmarcada: o recurso ocupado sai da seleção.
          const ids = this.form.controls.resourceIds.value;
          const free = ids.filter((id) => !taken.has(id));
          if (free.length !== ids.length) {
            this.form.controls.resourceIds.setValue(free);
            const names = resourceNames(this.resources());
            const out = ids.filter((id) => taken.has(id)).map((id) => names.get(id) ?? id);
            this.dropped.set(`Saiu da seleção (reservado nesta faixa): ${out.join(', ')}.`);
          } else {
            this.dropped.set('');
          }
        },
        error: () => this.occupied.set(new Set()),
      });
  }

  private leaveIfUnauthorized(ui: ReservationUiError): boolean {
    if (!ui.unauthorized) {
      return false;
    }
    this.session.clear();
    this.ref.close(undefined);
    void this.router.navigateByUrl('/login');
    return true;
  }
}
