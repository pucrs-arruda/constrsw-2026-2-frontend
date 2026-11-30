import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { BffMappedError, BffRequestError } from '../../../shared/http';
import {
  AlertBanner,
  DataTableColumn,
  DataTableRow,
  EmptyState,
  ResponsiveDataTable,
  SkeletonBlock,
} from '../../../shared/ui';
import { ProfessorsAccess } from '../data/professors-access.service';
import { ProfessorsApiService } from '../data/professors-api.service';
import { Professor, appointmentLabels } from '../data/professors.models';
import { ProfessorFormDialog } from './professor-form.dialog';

function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

@Component({
  selector: 'app-professors-list',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    RouterLink,
    AlertBanner,
    EmptyState,
    ResponsiveDataTable,
    SkeletonBlock,
  ],
  providers: [ProfessorsAccess],
  templateUrl: './professors-list.page.html',
  styleUrl: './professors-list.page.scss',
})
export class ProfessorsListPage {
  private readonly api = inject(ProfessorsApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly professors = signal<Professor[]>([]);

  protected readonly access = inject(ProfessorsAccess);
  protected readonly hasDetail =
    inject(ActivatedRoute).parent?.routeConfig?.children?.some(({ path }) => path === ':id') ??
    false;
  private readonly breakpoints = inject(BreakpointObserver);
  protected readonly compact = toSignal(
    this.breakpoints.observe('(max-width: 599.98px)').pipe(map(({ matches }) => matches)),
    { initialValue: this.breakpoints.isMatched('(max-width: 599.98px)') },
  );

  protected readonly loading = signal(false);
  protected readonly error = signal<BffMappedError | null>(null);
  protected readonly search = new FormControl('', { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: '' });

  protected readonly columns: DataTableColumn[] = [
    { key: 'employeeName', header: 'Nome', priority: 'high' },
    { key: 'appointmentLabel', header: 'Vínculo', priority: 'high' },
    { key: 'status', header: 'Situação', priority: 'low' },
    { key: 'classCount', header: 'Turmas do semestre', priority: 'high' },
  ];

  protected readonly rows = computed(() => {
    const query = normalizeName(this.query().trim());
    return this.professors()
      .filter((professor) => normalizeName(professor.employeeName).includes(query))
      .map((professor) => ({
        id: professor._id,
        employeeName: professor.employeeName,
        appointmentLabel: appointmentLabels[professor.appointment],
        status: professor.active ? 'Ativo' : 'Inativo',
        classCount: professor.classes.length,
      }));
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    if (this.loading()) return;

    this.loading.set(true);
    this.error.set(null);
    this.api
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (professors) => this.professors.set(professors),
        error: (error: BffRequestError) => {
          this.professors.set([]);
          this.error.set(error.mapped);
        },
      });
  }

  protected openDetail(row: DataTableRow): void {
    if (!this.hasDetail) return;
    void this.router.navigate(['/professores', row.id]);
  }

  protected openEdit(row: DataTableRow): void {
    const professor = this.professors().find(({ _id }) => _id === row.id);
    if (professor) this.openForm(professor);
  }

  protected openForm(professor?: Professor): void {
    if (!this.access.canWrite()) return;
    ProfessorFormDialog.open(
      this.dialog,
      professor ? { mode: 'edit', professor } : { mode: 'create' },
    )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) this.load();
      });
  }
}
