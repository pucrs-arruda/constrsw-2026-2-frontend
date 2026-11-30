import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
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
  classDisplayName,
  honorsLabel,
  type StudentView,
} from '../data/students.models';
import {
  StudentFormDialog,
  type StudentFormDialogData,
  type StudentFormDialogResult,
} from '../form/student-form.dialog';

const STUDENT_COLUMNS: readonly DataTableColumn[] = [
  { key: 'name', header: 'Nome', priority: 'high' },
  { key: 'registrationNumber', header: 'Matrícula', priority: 'high' },
  { key: 'classesLabel', header: 'Turmas do semestre', priority: 'high' },
  { key: 'email', header: 'E-mail', priority: 'low' },
  { key: 'honorsLabel', header: 'Láurea', priority: 'low' },
];

/** Turmas do semestre (T3) em texto: nomes quando cabem, senão a contagem. */
export function classesSummary(student: StudentView): string {
  const classes = student.classes ?? [];
  if (classes.length === 0) {
    return 'Nenhuma';
  }
  if (classes.length <= 2) {
    return classes.map(classDisplayName).join(', ');
  }
  return `${classes.length} turmas`;
}

function toRow(student: StudentView): DataTableRow {
  return {
    id: student.id,
    name: student.name,
    registrationNumber: student.registration_number,
    classesLabel: classesSummary(student),
    email: student.email,
    honorsLabel: honorsLabel(student.honors),
  };
}

function matchesSearch(student: StudentView, query: string): boolean {
  return [student.name, student.registration_number, student.email].some((value) =>
    (value ?? '').toLowerCase().includes(query),
  );
}

@Component({
  selector: 'app-students-list-page',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    AlertBanner,
    EmptyState,
    ResponsiveDataTable,
    SkeletonBlock,
  ],
  templateUrl: './students-list.page.html',
  styleUrl: './students-list.page.scss',
})
export class StudentsListPage implements OnInit {
  private readonly api = inject(StudentsApi);
  private readonly access = inject(StudentsAccess);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  readonly columns = STUDENT_COLUMNS;
  readonly canWrite = this.access.canWrite;

  readonly loading = signal(true);
  readonly students = signal<StudentView[]>([]);
  readonly searchQuery = signal('');
  readonly bannerKind = signal<AlertBannerKind | null>(null);
  readonly bannerMessage = signal('');
  /** Falha ao listar: sem lista parcial (EXPERIENCE F4). */
  readonly listUnavailable = signal(false);

  readonly filteredRows = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const list = this.students();
    return (query ? list.filter((s) => matchesSearch(s, query)) : list).map(toRow);
  });

  readonly showEmpty = computed(
    () => !this.loading() && !this.listUnavailable() && this.students().length === 0,
  );
  readonly showNoSearchResults = computed(
    () =>
      !this.loading() &&
      !this.listUnavailable() &&
      this.students().length > 0 &&
      this.filteredRows().length === 0,
  );
  readonly showTable = computed(
    () => !this.loading() && !this.listUnavailable() && this.filteredRows().length > 0,
  );

  ngOnInit(): void {
    this.access.refresh();
    this.load();
  }

  onSearchInput(value: string): void {
    this.searchQuery.set(value);
  }

  onCreate(): void {
    void this.router.navigateByUrl('/alunos/novo');
  }

  onOpenRow(row: DataTableRow): void {
    if (row.id) {
      void this.router.navigate(['/alunos', String(row.id)]);
    }
  }

  onEditRow(row: DataTableRow): void {
    const student = this.students().find((s) => s.id === row.id);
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
          this.load();
        }
      });
  }

  onDeleteRow(row: DataTableRow): void {
    const student = this.students().find((s) => s.id === row.id);
    if (!student || !this.canWrite()) {
      return;
    }
    openConfirmDialog(
      this.dialog,
      {
        title: `Excluir ${student.name}?`,
        message: `O aluno ${student.name} (matrícula ${student.registration_number}) e as afiliações acadêmicas dele deixam de aparecer no sistema. A exclusão é lógica: o registro fica guardado no serviço students.`,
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
        this.api
          .remove(student.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => this.load(),
            error: (err: unknown) => this.showWriteError(err),
          });
      });
  }

  reload(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.listUnavailable.set(false);
    this.bannerKind.set(null);
    this.bannerMessage.set('');

    this.api
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.students.set(Array.isArray(list) ? list : []);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.students.set([]);
          this.loading.set(false);
          const view = studentErrorView(err);
          if (view.bannerKind === null) {
            this.expireSession();
            return;
          }
          this.listUnavailable.set(true);
          this.bannerKind.set(view.bannerKind);
          this.bannerMessage.set(view.message);
        },
      });
  }

  /** Recusa de escrita: banner na página, lista atual preservada. */
  private showWriteError(err: unknown): void {
    const view = studentErrorView(err);
    if (view.bannerKind === null) {
      this.expireSession();
      return;
    }
    this.bannerKind.set(view.bannerKind);
    this.bannerMessage.set(view.message);
  }

  private expireSession(): void {
    this.session.clear();
    void this.router.navigateByUrl('/login');
  }
}
