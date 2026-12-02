import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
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
import { MatMenuModule } from '@angular/material/menu';
import { MatTableModule } from '@angular/material/table';
import { Router } from '@angular/router';
import { Observable, Subscription, map } from 'rxjs';
import {
  AlertBanner,
  EmptyState,
  SkeletonBlock,
  openConfirmDialog,
  openEditDialog,
} from '../../shared/ui';
import { AuthSession } from '../../shell/auth-session';
import { IdentityApi, type IdentityMe } from '../../shell/identity-api';
import { ClassesApiService } from '../ux-classes/data/classes-api.service';
import { toIsoDate, todayInSaoPaulo } from '../ux-occupancy/br-date';
import { ResourcesApi, type ResourceView } from '../ux-resources/resources-api';
import {
  type ReservationCreateData,
  ReservationCreateDialog,
  type ReservationCreateResult,
} from './reservation-create.dialog';
import {
  type ReservationEditData,
  ReservationEditDialog,
  type ReservationEditResult,
} from './reservation-edit.dialog';
import {
  type ReservationUiError,
  canReadReservations,
  canWrite,
  reservationError,
  resourceNames,
  resourcesLabel,
  statusLabel,
} from './reservation-labels';
import { type LessonRef, type Reservation, ReservationsApi } from './reservations-api';

/** Mesmos cortes do kit: <600px lista de 2 linhas; ≥1280 ações em linha; entre os dois, menu. */
const COMPACT_QUERY = '(max-width: 599.98px)';
const FULL_QUERY = '(min-width: 1280px)';

export interface ReservationRow {
  id: string;
  reservation: Reservation;
  resources: string;
  faixa: string;
  purpose: string;
  status: string;
  cancelled: boolean;
  canWrite: boolean;
}

type Status = 'loading' | 'done' | 'error';

/**
 * Reservas da Aula aberta (frame 21, Story 3.3): lista + Editar, Cancelar e Excluir.
 * Entra no detalhe da Aula do grupo 02 com `<app-lesson-reservations [lesson]="item" />`.
 */
@Component({
  selector: 'app-lesson-reservations',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTableModule,
    AlertBanner,
    EmptyState,
    SkeletonBlock,
  ],
  templateUrl: './lesson-reservations.html',
  styleUrl: './lesson-reservations.scss',
})
export class LessonReservations {
  readonly lesson = input.required<LessonRef>();

  private readonly api = inject(ReservationsApi);
  private readonly resourcesApi = inject(ResourcesApi);
  private readonly classesApi = inject(ClassesApiService);
  private readonly identityApi = inject(IdentityApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);
  private loadRequest?: Subscription;

  readonly compact = this.watch(COMPACT_QUERY);
  readonly full = this.watch(FULL_QUERY);

  readonly status = signal<Status>('loading');
  readonly reservations = signal<Reservation[]>([]);
  readonly catalog = signal<ResourceView[] | null>(null);
  readonly identity = signal<IdentityMe | null>(null);
  /** A lista só é pedida depois de saber quem é o usuário (o aluno não lê reservas). */
  readonly identityResolved = signal(false);
  readonly canRead = computed(
    () => !this.identityResolved() || canReadReservations(this.identity()),
  );
  readonly banner = signal<ReservationUiError | null>(null);
  readonly notice = signal('');
  readonly busy = signal(false);
  /** Professor da turma da aula (grupo 01); `null` enquanto não veio ou se falhou. */
  readonly classProfessorId = signal<string | null>(null);

  /** "Nova reserva" (3.2): professor da turma da aula, e só para aula de hoje em diante. */
  readonly canCreate = computed(() => {
    const identity = this.identity();
    const owner = this.classProfessorId();
    return (
      !!owner &&
      !!identity?.papeis?.includes('professor') &&
      identity.professorId === owner &&
      this.lesson().date >= toIsoDate(todayInSaoPaulo())
    );
  });

  readonly columns = ['resources', 'faixa', 'purpose', 'status'];

  readonly rows = computed<ReservationRow[]>(() => {
    const names = resourceNames(this.catalog());
    const identity = this.identity();
    return this.reservations().map((reservation) => ({
      id: reservation.id,
      reservation,
      resources: resourcesLabel(reservation.resourceIds, names),
      faixa: reservation.faixaId,
      purpose: reservation.purpose?.trim() || '—',
      status: statusLabel(reservation.status),
      cancelled: reservation.status === 'CANCELLED',
      canWrite: canWrite(identity, reservation),
    }));
  });

  /** Coluna de ações só aparece se o usuário pode mexer em alguma linha. */
  readonly hasActions = computed(() => this.rows().some((row) => row.canWrite));
  readonly displayedColumns = computed(() =>
    this.hasActions() ? [...this.columns, 'actions'] : this.columns,
  );

  constructor() {
    this.identityApi
      .me()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (identity) => this.resolveIdentity(identity),
        // Sem identidade: só a lista, sem botões (o backend decide de qualquer forma).
        error: () => this.resolveIdentity(null),
      });
    effect(() => {
      const id = this.lesson().id;
      if (!this.identityResolved() || !this.canRead()) {
        return;
      }
      untracked(() => this.load(id));
    });
    effect(() => {
      const classId = this.lesson().classId;
      const identity = this.identity();
      if (!this.identityResolved()) {
        return;
      }
      untracked(() => this.loadClass(classId, identity));
    });
  }

  /** A turma só é pedida para quem pode ser o professor dela; falhou (403, 503) → sem botão, sem banner. */
  private loadClass(classId: string | undefined, identity: IdentityMe | null): void {
    this.classProfessorId.set(null);
    if (!classId || !identity?.professorId || !identity.papeis?.includes('professor')) {
      return;
    }
    this.classesApi
      .getClass(classId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (item) => this.classProfessorId.set(item?.professorId ?? null),
        error: () => this.classProfessorId.set(null),
      });
  }

  create(): void {
    if (!this.canCreate() || this.busy()) {
      return;
    }
    this.clearMessages();
    openEditDialog<ReservationCreateDialog, ReservationCreateData, ReservationCreateResult>(
      this.dialog,
      ReservationCreateDialog,
      this.breakpoints,
      { data: { lesson: this.lesson() } },
    )
      .afterClosed()
      .subscribe((created) => {
        if (created) {
          this.notice.set('Reserva criada.');
          this.load();
        }
      });
  }

  private resolveIdentity(identity: IdentityMe | null): void {
    this.identity.set(identity);
    this.identityResolved.set(true);
    if (!canReadReservations(identity)) {
      return;
    }
    this.resourcesApi
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resources) => this.catalog.set(resources),
        // Catálogo fora (ex.: 503 da BFF de resources): a lista mostra os ids.
        error: () => this.catalog.set(null),
      });
  }

  load(lessonId = this.lesson().id): void {
    this.loadRequest?.unsubscribe();
    if (this.reservations().length === 0) {
      this.status.set('loading');
    }
    this.loadRequest = this.api
      .listByLesson(lessonId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.reservations.set(Array.isArray(items) ? items : []);
          this.status.set('done');
        },
        error: (error: unknown) => {
          const ui = reservationError(error);
          if (this.leaveIfUnauthorized(ui)) {
            return;
          }
          // Sem lista parcial: a falha esconde a lista anterior.
          this.reservations.set([]);
          this.status.set('error');
          this.banner.set(ui);
        },
      });
  }

  retry(): void {
    this.banner.set(null);
    this.load();
  }

  edit(row: ReservationRow): void {
    if (!row.canWrite || row.cancelled || this.busy()) {
      return;
    }
    this.clearMessages();
    openEditDialog<ReservationEditDialog, ReservationEditData, ReservationEditResult>(
      this.dialog,
      ReservationEditDialog,
      this.breakpoints,
      { data: { reservation: row.reservation, resources: this.catalog() } },
    )
      .afterClosed()
      .subscribe((saved) => {
        if (saved) {
          this.notice.set('Reserva alterada.');
        }
        // Salvou ou desistiu depois de uma recusa: a lista volta ao estado do servidor.
        this.load();
      });
  }

  cancel(row: ReservationRow): void {
    if (!row.canWrite || row.cancelled || this.busy()) {
      return;
    }
    this.confirmThen(
      {
        title: 'Cancelar reserva?',
        message: `Cancelar a reserva de ${row.resources} na faixa ${row.faixa}? Ela continua na lista como Cancelada e os recursos ficam livres.`,
        confirmLabel: 'Cancelar reserva',
        cancelLabel: 'Voltar',
      },
      () => this.api.cancel(row.id).pipe(map(() => 'Reserva cancelada.')),
    );
  }

  remove(row: ReservationRow): void {
    if (!row.canWrite || this.busy()) {
      return;
    }
    this.confirmThen(
      {
        title: 'Excluir reserva?',
        message: `Excluir a reserva de ${row.resources} na faixa ${row.faixa}? Ela sai da lista e os recursos ficam livres.`,
        confirmLabel: 'Excluir reserva',
        cancelLabel: 'Voltar',
      },
      () => this.api.remove(row.id).pipe(map(() => 'Reserva excluída.')),
    );
  }

  private confirmThen(
    data: { title: string; message: string; confirmLabel: string; cancelLabel: string },
    action: () => Observable<string>,
  ): void {
    this.clearMessages();
    openConfirmDialog(this.dialog, data, this.breakpoints)
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed || this.busy()) {
          return;
        }
        this.busy.set(true);
        action()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (message) => {
              this.busy.set(false);
              this.notice.set(message);
              this.load();
            },
            error: (error: unknown) => {
              this.busy.set(false);
              const ui = reservationError(error);
              if (this.leaveIfUnauthorized(ui)) {
                return;
              }
              // FR-30, 403, 404…: banner na página e a lista volta ao estado do servidor.
              this.banner.set(ui);
              this.load();
            },
          });
      });
  }

  private leaveIfUnauthorized(ui: ReservationUiError): boolean {
    if (!ui.unauthorized) {
      return false;
    }
    this.session.clear();
    void this.router.navigateByUrl('/login');
    return true;
  }

  private clearMessages(): void {
    this.notice.set('');
    this.banner.set(null);
  }

  private watch(query: string) {
    return toSignal(this.breakpoints.observe(query).pipe(map((state) => state.matches)), {
      initialValue: this.breakpoints.isMatched(query),
    });
  }
}
