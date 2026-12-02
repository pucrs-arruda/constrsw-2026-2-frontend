import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink, convertToParamMap } from '@angular/router';
import { Subscription, forkJoin, map, of } from 'rxjs';
import { AlertBanner, EmptyState, SkeletonBlock, openEditDialog } from '../../shared/ui';
import { AuthSession } from '../../shell/auth-session';
import { IdentityApi, type IdentityMe } from '../../shell/identity-api';
import type { Lesson } from '../ux-class-lessons/data/lessons.models';
import { LessonsApiService } from '../ux-class-lessons/data/lessons-api.service';
import type { ClassItem } from '../ux-classes/data/classes.models';
import { toIsoDate, todayInSaoPaulo } from '../ux-occupancy/br-date';
import { FAIXAS } from '../ux-occupancy/faixas';
import {
  type ReservationCreateData,
  ReservationCreateDialog,
  type ReservationCreateResult,
} from './reservation-create.dialog';
import {
  type ReservationUiError,
  canReadReservations,
  reservationError,
} from './reservation-labels';
import { type Reservation, ReservationsApi } from './reservations-api';
import {
  type WeekDay,
  addDays,
  initialWeek,
  parseWeekParam,
  weekDays,
  weekInPeriod,
  weekLabel,
} from './week';

const COMPACT_QUERY = '(max-width: 599.98px)';

export const CREATED_MESSAGE = 'Reserva criada.';

export const INVALID_WEEK_MESSAGE =
  'O endereço tem uma semana inválida ou fora do período da turma. Mostrando a semana atual.';

/** `none` = sem aula; `lesson` = há aula, mas o usuário não lê reservas (aluno). */
export type CellState = 'none' | 'lesson' | 'free' | 'reserved';

export interface GridCell {
  day: WeekDay;
  faixa: string;
  state: CellState;
  lessonId: string | null;
  /** Recursos distintos em reservas ACTIVE da aula. */
  resources: number;
  text: string;
  ariaLabel: string;
}

type Status = 'loading' | 'done' | 'error';

function resourcesText(n: number): string {
  return n === 1 ? '1 recurso' : `${n} recursos`;
}

function cellText(state: CellState, resources: number): string {
  switch (state) {
    case 'reserved':
      return `Reservada · ${resourcesText(resources)}`;
    case 'free':
      return 'Sem reserva';
    case 'lesson':
      return 'Com aula';
    default:
      return '';
  }
}

function cellAria(day: WeekDay, faixa: string, state: CellState, resources: number): string {
  const where = `${day.long}, faixa ${faixa}`;
  switch (state) {
    case 'reserved':
      return `${where}: aula com ${resourcesText(resources)} reservado${resources === 1 ? '' : 's'}`;
    case 'free':
      return `${where}: aula sem reserva`;
    case 'lesson':
      return `${where}: aula da turma`;
    default:
      return `${where}: sem aula`;
  }
}

/**
 * Aba Reservas da Turma (Story 3.1, R08C adaptado): grade faixa × dia da semana das aulas da turma,
 * com o estado das reservas de cada aula e o botão Nova reserva.
 * Entra no detalhe da Turma do grupo 01 com `<app-class-reservations-tab [classItem]="item" />`.
 */
@Component({
  selector: 'app-class-reservations-tab',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MatIconModule, AlertBanner, EmptyState, SkeletonBlock],
  templateUrl: './class-reservations-tab.html',
  styleUrl: './class-reservations-tab.scss',
})
export class ClassReservationsTab implements OnInit {
  readonly classItem = input.required<ClassItem>();

  private readonly lessonsApi = inject(LessonsApiService);
  private readonly api = inject(ReservationsApi);
  private readonly identityApi = inject(IdentityApi);
  private readonly session = inject(AuthSession);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);
  private weekRequest?: Subscription;

  readonly faixas = FAIXAS;
  readonly compact = toSignal(
    this.breakpoints.observe(COMPACT_QUERY).pipe(map((state) => state.matches)),
    { initialValue: this.breakpoints.isMatched(COMPACT_QUERY) },
  );

  readonly identity = signal<IdentityMe | null>(null);
  readonly identityResolved = signal(false);
  readonly lessons = signal<Lesson[] | null>(null);
  readonly reservations = signal<ReadonlyMap<string, Reservation[]>>(new Map());
  readonly monday = signal<string | null>(null);
  readonly status = signal<Status>('loading');
  readonly banner = signal<ReservationUiError | null>(null);
  readonly notice = signal('');
  readonly weekNotice = signal('');
  private readonly reloadTick = signal(0);

  readonly canRead = computed(() => canReadReservations(this.identity()));
  /** Nova reserva: só o professor da turma (RN-02/RN-04); o backend decide de qualquer forma. */
  readonly isClassProfessor = computed(() => {
    const identity = this.identity();
    return (
      !!identity?.papeis?.includes('professor') &&
      !!identity.professorId &&
      identity.professorId === this.classItem().professorId
    );
  });

  readonly days = computed(() => {
    const monday = this.monday();
    return monday ? weekDays(monday) : [];
  });
  readonly weekText = computed(() => {
    const monday = this.monday();
    return monday ? `Semana ${weekLabel(monday)}` : '';
  });
  readonly hasPrevious = computed(() => this.canMove(-7));
  readonly hasNext = computed(() => this.canMove(7));

  readonly weekLessons = computed(() => {
    const days = new Set(this.days().map((d) => d.iso));
    return (this.lessons() ?? []).filter((lesson) => days.has(lesson.date));
  });

  /** Linhas = faixas; colunas = Seg–Sáb. */
  readonly grid = computed<GridCell[][]>(() => {
    const byKey = new Map(this.weekLessons().map((l) => [`${l.date}|${l.timeSlotId}`, l]));
    const reservations = this.reservations();
    const canRead = this.canRead();
    return this.faixas.map((faixa) =>
      this.days().map((day) => {
        const lesson = byKey.get(`${day.iso}|${faixa}`);
        let state: CellState = 'none';
        let resources = 0;
        if (lesson) {
          const active = (reservations.get(lesson.id) ?? []).filter((r) => r.status === 'ACTIVE');
          resources = new Set(active.flatMap((r) => r.resourceIds)).size;
          state = !canRead ? 'lesson' : active.length ? 'reserved' : 'free';
        }
        return {
          day,
          faixa,
          state,
          lessonId: lesson?.id ?? null,
          resources,
          text: cellText(state, resources),
          ariaLabel: cellAria(day, faixa, state, resources),
        };
      }),
    );
  });

  /** Compact: lista por dia, só com as faixas que têm aula. */
  readonly agenda = computed(() =>
    this.days()
      .map((day, column) => ({
        day,
        cells: this.grid()
          .map((row) => row[column])
          .filter((cell) => cell.state !== 'none'),
      }))
      .filter((entry) => entry.cells.length > 0),
  );

  constructor() {
    this.identityApi
      .me()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (identity) => this.resolveIdentity(identity),
        error: () => this.resolveIdentity(null),
      });
    effect(() => {
      const classId = this.classItem().id;
      untracked(() => this.loadLessons(classId));
    });
    effect(() => {
      const lessons = this.lessons();
      const monday = this.monday();
      this.reloadTick();
      if (!lessons || !monday || !this.identityResolved()) {
        return;
      }
      untracked(() => this.loadWeek());
    });
  }

  /** A semana depende do período da turma: só lê a URL depois que o `classItem` chegou. */
  ngOnInit(): void {
    // Rotas simuladas (ex.: testes do detalhe da Turma) podem ter só o `snapshot`.
    const params$ =
      this.route.queryParamMap ?? of(this.route.snapshot?.queryParamMap ?? convertToParamMap({}));
    params$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.applyWeek(params.get('semana')));
  }

  retry(): void {
    this.banner.set(null);
    if (this.lessons() === null) {
      this.loadLessons(this.classItem().id);
    } else {
      this.reloadTick.update((n) => n + 1);
    }
  }

  previousWeek(): void {
    this.moveWeek(-7);
  }

  nextWeek(): void {
    this.moveWeek(7);
  }

  createReservation(): void {
    if (!this.isClassProfessor()) {
      return;
    }
    this.notice.set('');
    openEditDialog<ReservationCreateDialog, ReservationCreateData, ReservationCreateResult>(
      this.dialog,
      ReservationCreateDialog,
      this.breakpoints,
      { data: { lessons: this.lessons() ?? [] } },
    )
      .afterClosed()
      .subscribe((created) => {
        if (created) {
          this.notice.set(CREATED_MESSAGE);
          this.reloadTick.update((n) => n + 1);
        }
      });
  }

  private resolveIdentity(identity: IdentityMe | null): void {
    this.identity.set(identity);
    this.identityResolved.set(true);
  }

  private applyWeek(raw: string | null): void {
    const { startDate, endDate } = this.classItem();
    const parsed = parseWeekParam(raw, startDate, endDate);
    this.weekNotice.set(raw !== null && parsed === null ? INVALID_WEEK_MESSAGE : '');
    this.monday.set(parsed ?? initialWeek(toIsoDate(todayInSaoPaulo()), startDate, endDate));
  }

  private canMove(days: number): boolean {
    const monday = this.monday();
    const { startDate, endDate } = this.classItem();
    return !!monday && weekInPeriod(addDays(monday, days), startDate, endDate);
  }

  private moveWeek(days: number): void {
    const monday = this.monday();
    if (!monday || !this.canMove(days)) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { semana: addDays(monday, days) },
      queryParamsHandling: 'merge',
    });
  }

  private loadLessons(classId: string): void {
    this.status.set('loading');
    this.lessonsApi
      .list(classId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lessons) => this.lessons.set(Array.isArray(lessons) ? lessons : []),
        error: (error: unknown) => this.fail(error),
      });
  }

  /** Uma chamada por aula da semana (o filtro do contrato não tem intervalo nem `{in}`, A24). */
  private loadWeek(): void {
    this.weekRequest?.unsubscribe();
    const lessons = this.weekLessons();
    if (!this.canRead() || lessons.length === 0) {
      this.reservations.set(new Map());
      this.status.set('done');
      return;
    }
    if (this.status() !== 'done') {
      this.status.set('loading');
    }
    this.weekRequest = forkJoin(
      lessons.map((lesson) =>
        this.api.listByLesson(lesson.id).pipe(map((items) => [lesson.id, items] as const)),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (pairs) => {
          this.reservations.set(
            new Map(pairs.map(([id, items]) => [id, Array.isArray(items) ? items : []])),
          );
          this.status.set('done');
        },
        error: (error: unknown) => this.fail(error),
      });
  }

  private fail(error: unknown): void {
    // Os erros do lessons (grupo 02) e do reservations chegam pelo mesmo BffClient.
    // O 401 do lessons o serviço do grupo 02 já trata (refresh); aqui sobra o do reservations.
    const ui = reservationError(error);
    if (ui.unauthorized) {
      this.session.clear();
      void this.router.navigateByUrl('/login');
      return;
    }
    this.reservations.set(new Map());
    this.status.set('error');
    this.banner.set(ui);
  }
}
