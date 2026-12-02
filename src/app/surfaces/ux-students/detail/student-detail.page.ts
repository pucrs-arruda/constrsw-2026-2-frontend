import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, map, switchMap } from 'rxjs';
import type { AlertBannerKind } from '../../../shared/http';
import {
  AlertBanner,
  EmptyState,
  ResponsiveDataTable,
  SkeletonBlock,
  openConfirmDialog,
  openEditDialog,
  type DataTableColumn,
  type DataTableRow,
} from '../../../shared/ui';
import { AuthSession } from '../../../shell/auth-session';
import { studentErrorView } from '../data/student-errors';
import { StudentsAccess } from '../data/students-access';
import { StudentsApi } from '../data/students-api';
import {
  enrollmentStatusLabel,
  formatIsoDate,
  honorsLabel,
  type AcademicEnrollment,
  type StudentView,
} from '../data/students.models';
import {
  EnrollmentFormDialog,
  type EnrollmentFormDialogData,
} from '../form/enrollment-form.dialog';
import {
  StudentFormDialog,
  type StudentFormDialogData,
  type StudentFormDialogResult,
} from '../form/student-form.dialog';
import { StudentClassesComponent } from './student-classes.component';

const COMPACT_QUERY = '(max-width: 599.98px)';

const ENROLLMENT_COLUMNS: readonly DataTableColumn[] = [
  { key: 'course', header: 'Curso', priority: 'high' },
  { key: 'statusLabel', header: 'Situação', priority: 'high' },
  { key: 'admissionTerm', header: 'Ingresso', priority: 'high' },
  { key: 'period', header: 'Período', priority: 'low' },
];

function toEnrollmentRow(enrollment: AcademicEnrollment): DataTableRow {
  const end = enrollment.end_date ? formatIsoDate(enrollment.end_date) : 'em aberto';
  return {
    id: enrollment.id,
    course: `${enrollment.course_code} · ${enrollment.course_name}`,
    statusLabel: enrollmentStatusLabel(enrollment.status),
    admissionTerm: enrollment.admission_term,
    period: `${formatIsoDate(enrollment.start_date)} a ${end}`,
  };
}

@Component({
  selector: 'app-student-detail-page',
  standalone: true,
  imports: [
    MatButtonModule,
    MatIconModule,
    RouterLink,
    AlertBanner,
    EmptyState,
    ResponsiveDataTable,
    SkeletonBlock,
    StudentClassesComponent,
  ],
  templateUrl: './student-detail.page.html',
  styleUrl: './student-detail.page.scss',
})
export class StudentDetailPage implements OnInit {
  private readonly api = inject(StudentsApi);
  private readonly access = inject(StudentsAccess);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  readonly columns = ENROLLMENT_COLUMNS;
  readonly canWrite = this.access.canWrite;

  readonly isCompact = toSignal(
    this.breakpoints.observe(COMPACT_QUERY).pipe(map((r) => r.matches)),
    { initialValue: this.breakpoints.isMatched(COMPACT_QUERY) },
  );

  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly student = signal<StudentView | null>(null);
  readonly bannerKind = signal<AlertBannerKind | null>(null);
  readonly bannerMessage = signal('');

  readonly enrollmentsLoading = signal(false);
  readonly enrollments = signal<AcademicEnrollment[]>([]);
  readonly enrollmentsBannerKind = signal<AlertBannerKind | null>(null);
  readonly enrollmentsBannerMessage = signal('');
  readonly busy = signal(false);

  readonly enrollmentRows = computed(() =>
    this.enrollments()
      .filter((e) => e.enabled !== false)
      .map(toEnrollmentRow),
  );

  readonly showMaster = computed(
    () => !this.loading() && !this.notFound() && this.student() != null,
  );

  readonly birthDateDisplay = computed(() => formatIsoDate(this.student()?.birth_date));
  readonly honorsDisplay = computed(() => honorsLabel(this.student()?.honors));

  ngOnInit(): void {
    this.access.refresh();
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        switchMap((id) => {
          this.dialog.closeAll();
          this.resetFor(id);
          if (!id) {
            this.loading.set(false);
            this.notFound.set(true);
            return EMPTY;
          }
          this.loadEnrollments(id);
          return this.api.getById(id).pipe(
            catchError((err: unknown) => {
              this.loading.set(false);
              this.showLoadError(err);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((student) => {
        this.student.set({ ...student, classes: student.classes ?? [] });
        this.loading.set(false);
      });
  }

  onEditStudent(): void {
    const student = this.student();
    if (!student || !this.canWrite()) {
      return;
    }
    openEditDialog<StudentFormDialog, StudentFormDialogData, StudentFormDialogResult>(
      this.dialog,
      StudentFormDialog,
      this.breakpoints,
      { data: { mode: 'edit', student } },
    )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result) {
          this.refreshStudent(student.id);
        }
      });
  }

  onDeleteStudent(): void {
    const student = this.student();
    if (!student || !this.canWrite() || this.busy()) {
      return;
    }
    openConfirmDialog(
      this.dialog,
      {
        title: `Excluir ${student.name}?`,
        message: `O aluno ${student.name} e as afiliações acadêmicas dele deixam de aparecer no sistema. A exclusão é lógica: o registro fica guardado no serviço students.`,
        confirmLabel: 'Excluir',
        cancelLabel: 'Cancelar',
      },
      this.breakpoints,
    )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (!confirmed) {
          return;
        }
        this.busy.set(true);
        this.api
          .remove(student.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.busy.set(false);
              void this.router.navigateByUrl('/alunos');
            },
            error: (err: unknown) => {
              this.busy.set(false);
              this.showPageError(err);
            },
          });
      });
  }

  onCreateEnrollment(): void {
    const student = this.student();
    if (student && this.canWrite()) {
      this.openEnrollmentDialog({ mode: 'create', studentId: student.id });
    }
  }

  onEditEnrollment(row: DataTableRow): void {
    const student = this.student();
    const enrollment = this.enrollments().find((e) => e.id === row.id);
    if (student && enrollment && this.canWrite()) {
      this.openEnrollmentDialog({ mode: 'edit', studentId: student.id, enrollment });
    }
  }

  onDeleteEnrollment(row: DataTableRow): void {
    const student = this.student();
    const enrollment = this.enrollments().find((e) => e.id === row.id);
    if (!student || !enrollment || !this.canWrite() || this.busy()) {
      return;
    }
    const label = `${enrollment.course_code} · ${enrollment.course_name}`;
    openConfirmDialog(
      this.dialog,
      {
        title: `Excluir a afiliação ${label}?`,
        message: `A afiliação ao curso ${label} deixa de aparecer para ${student.name}. A exclusão é lógica.`,
        confirmLabel: 'Excluir',
        cancelLabel: 'Cancelar',
      },
      this.breakpoints,
    )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (!confirmed) {
          return;
        }
        this.busy.set(true);
        this.api
          .deleteEnrollment(student.id, enrollment.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.busy.set(false);
              this.loadEnrollments(student.id);
            },
            error: (err: unknown) => {
              this.busy.set(false);
              this.showEnrollmentsError(err);
            },
          });
      });
  }

  reloadEnrollments(): void {
    const student = this.student();
    if (student) {
      this.loadEnrollments(student.id);
    }
  }

  private openEnrollmentDialog(data: EnrollmentFormDialogData): void {
    openEditDialog(this.dialog, EnrollmentFormDialog, this.breakpoints, { data })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) {
          this.loadEnrollments(data.studentId);
        }
      });
  }

  private resetFor(id: string): void {
    this.loading.set(Boolean(id));
    this.notFound.set(false);
    this.student.set(null);
    this.bannerKind.set(null);
    this.bannerMessage.set('');
    this.enrollments.set([]);
    this.enrollmentsBannerKind.set(null);
    this.busy.set(false);
  }

  private refreshStudent(id: string): void {
    this.api
      .getById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (student) => {
          this.student.set({ ...student, classes: student.classes ?? [] });
          this.bannerKind.set(null);
        },
        error: (err: unknown) => this.showPageError(err),
      });
  }

  private loadEnrollments(studentId: string): void {
    this.enrollmentsLoading.set(true);
    this.enrollmentsBannerKind.set(null);
    this.api
      .listEnrollments(studentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.enrollments.set(Array.isArray(list) ? list : []);
          this.enrollmentsLoading.set(false);
        },
        error: (err: unknown) => {
          this.enrollmentsLoading.set(false);
          this.showEnrollmentsError(err);
        },
      });
  }

  /** Falha do GET do aluno: 404 → não encontrado; 503 T3 → banner, sem ficha pela metade. */
  private showLoadError(err: unknown): void {
    const view = studentErrorView(err);
    if (view.bannerKind === null) {
      this.expireSession();
      return;
    }
    if (view.status === 404) {
      this.notFound.set(true);
      return;
    }
    this.bannerKind.set(view.bannerKind);
    this.bannerMessage.set(view.message);
  }

  private showPageError(err: unknown): void {
    const view = studentErrorView(err);
    if (view.bannerKind === null) {
      this.expireSession();
      return;
    }
    this.bannerKind.set(view.bannerKind);
    this.bannerMessage.set(view.message);
  }

  private showEnrollmentsError(err: unknown): void {
    const view = studentErrorView(err);
    if (view.bannerKind === null) {
      this.expireSession();
      return;
    }
    this.enrollmentsBannerKind.set(view.bannerKind);
    this.enrollmentsBannerMessage.set(view.message);
  }

  private expireSession(): void {
    this.session.clear();
    void this.router.navigateByUrl('/login');
  }
}
