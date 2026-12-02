import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTableModule } from '@angular/material/table';
import { Router } from '@angular/router';
import { map } from 'rxjs';
import {
  AlertBanner,
  EmptyState,
  SkeletonBlock,
  openConfirmDialog,
} from '../../../shared/ui';
import { ClassesApiService } from '../data/classes-api.service';
import {
  ClassItem,
  StudentLookup,
  UiErrorState,
  extractProblemUiError,
} from '../data/classes.models';

interface EnrolledRow {
  id: string;
  name: string;
  registration: string;
  situation: string;
}

const COMPACT_QUERY = '(max-width: 599.98px)';

@Component({
  selector: 'app-class-enrollments-tab',
  standalone: true,
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTableModule,
    AlertBanner,
    EmptyState,
    SkeletonBlock,
  ],
  templateUrl: './class-enrollments-tab.html',
  styleUrl: './class-enrollments-tab.scss',
})
export class ClassEnrollmentsTab {
  private readonly api = inject(ClassesApiService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly breakpoints = inject(BreakpointObserver);

  readonly classItem = input.required<ClassItem>();
  readonly canManage = input(false);
  readonly canViewRoster = input(true);
  readonly identityReady = input(true);
  readonly classUpdated = output<ClassItem>();

  private studentsLoaded = false;

  readonly isCompact = toSignal(
    this.breakpoints.observe(COMPACT_QUERY).pipe(map((r) => r.matches)),
    { initialValue: this.breakpoints.isMatched(COMPACT_QUERY) },
  );

  readonly loadingStudents = signal(false);
  readonly studentsError = signal<UiErrorState | null>(null);
  readonly mutationError = signal<UiErrorState | null>(null);
  readonly saving = signal(false);
  readonly pickerOpen = signal(false);

  readonly allStudents = signal<StudentLookup[]>([]);

  readonly displayedColumns = ['name', 'registration', 'situation', 'actions'];

  readonly isClosed = computed(() => this.classItem().status === 'closed');

  readonly enrolledSet = computed(
    () => new Set(this.classItem().studentIds ?? []),
  );

  readonly enrolledRows = computed<EnrolledRow[]>(() => {
    if (!this.canViewRoster()) {
      return [];
    }
    const ids = this.classItem().studentIds ?? [];
    const catalog = new Map(this.allStudents().map((s) => [s.id, s]));

    return ids.map((id) => {
      const student = catalog.get(id);
      return {
        id,
        name: student?.name ?? `Aluno ${id.slice(0, 8)}`,
        registration: student?.registration_number ?? id,
        situation: 'Matriculado',
      };
    });
  });

  readonly availableStudents = computed<StudentLookup[]>(() => {
    const enrolled = this.enrolledSet();
    return this.allStudents().filter(
      (s) => !enrolled.has(s.id) && s.enabled !== false,
    );
  });

  constructor() {
    effect(() => {
      if (this.identityReady() && this.canViewRoster() && !this.studentsLoaded) {
        this.studentsLoaded = true;
        this.loadStudents();
      }
    });
  }

  loadStudents(): void {
    this.loadingStudents.set(true);
    this.studentsError.set(null);

    this.api.listStudents().subscribe({
      next: (students) => {
        this.allStudents.set(Array.isArray(students) ? students : []);
        this.loadingStudents.set(false);
      },
      error: (err) => {
        this.loadingStudents.set(false);
        this.studentsError.set(
          extractProblemUiError(
            err,
            'Não foi possível carregar o catálogo de alunos.',
          ),
        );
      },
    });
  }

  togglePicker(): void {
    if (!this.canManage()) {
      return;
    }
    this.mutationError.set(null);
    this.pickerOpen.update((open) => !open);
  }

  onOpenStudent(_enrolled: EnrolledRow): void {
    void this.router.navigate(['/alunos']);
  }

  associateStudent(student: StudentLookup): void {
    if (!this.canManage() || this.saving() || this.isClosed()) {
      return;
    }
    this.mutationError.set(null);
    const current = this.classItem();
    const nextIds = Array.from(
      new Set([...(current.studentIds ?? []), student.id]),
    );

    this.saving.set(true);
    this.api.patchClass(current.id, { studentIds: nextIds }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.classUpdated.emit(updated);
      },
      error: (err) => {
        this.saving.set(false);
        this.mutationError.set(
          extractProblemUiError(
            err,
            'Não foi possível associar o aluno à turma.',
          ),
        );
      },
    });
  }

  onRemoveStudent(enrolled: EnrolledRow): void {
    if (!this.canManage() || this.saving() || this.isClosed()) {
      return;
    }
    this.mutationError.set(null);
    const current = this.classItem();
    const classCode =
      current.code?.trim() || current.label?.trim() || 'esta turma';

    const ref = openConfirmDialog(
      this.dialog,
      {
        title: `Desassociar ${enrolled.name}?`,
        message: `O aluno ${enrolled.name} (${enrolled.registration}) será removido da lista de matriculados da turma ${classCode}. O cadastro do aluno não é excluído.`,
        confirmLabel: 'Desassociar',
        cancelLabel: 'Cancelar',
      },
      this.breakpoints,
    );

    ref.afterClosed().subscribe((confirmed) => {
      if (!confirmed) {
        return;
      }
      const nextIds = (current.studentIds ?? []).filter(
        (id) => id !== enrolled.id,
      );
      this.saving.set(true);
      this.api.patchClass(current.id, { studentIds: nextIds }).subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.classUpdated.emit(updated);
        },
        error: (err) => {
          this.saving.set(false);
          this.mutationError.set(
            extractProblemUiError(
              err,
              'Não foi possível desassociar o aluno da turma.',
            ),
          );
        },
      });
    });
  }
}
