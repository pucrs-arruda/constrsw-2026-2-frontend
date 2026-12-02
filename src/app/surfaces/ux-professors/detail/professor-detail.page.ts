import { BreakpointObserver } from '@angular/cdk/layout';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, finalize, map, startWith, switchMap, tap } from 'rxjs';
import { BffRequestError, type AlertBannerKind } from '../../../shared/http';
import { AlertBanner, EmptyState, SkeletonBlock, openConfirmDialog } from '../../../shared/ui';
import { ProfessorsAccess } from '../data/professors-access.service';
import { ProfessorsApiService } from '../data/professors-api.service';
import { appointmentLabels, type Professor } from '../data/professors.models';
import { ProfessorFormDialog } from '../list/professor-form.dialog';
import { AcademicDegreeFormDialog } from './academic-degree-form.dialog';
import {
  AcademicDegreesApiService,
  degreeLevelLabel,
  type AcademicDegree,
} from './academic-degrees-api.service';

interface DetailError {
  kind: AlertBannerKind;
  message: string;
}

function detailError(error: unknown, message: string): DetailError {
  return {
    kind: error instanceof BffRequestError ? (error.mapped.bannerKind ?? 'refusal') : 'refusal',
    message,
  };
}

@Component({
  selector: 'app-professor-detail',
  imports: [AlertBanner, DatePipe, EmptyState, MatButtonModule, MatIconModule, RouterLink, SkeletonBlock],
  providers: [ProfessorsAccess],
  templateUrl: './professor-detail.page.html',
  styleUrl: './professor-detail.page.scss',
})
export class ProfessorDetailPage implements OnInit {
  protected readonly access = inject(ProfessorsAccess);
  private readonly api = inject(ProfessorsApiService);
  private readonly degreeApi = inject(AcademicDegreesApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly dialogs = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  private readonly reload = new Subject<void>();
  private readonly reloadDegrees = new Subject<void>();

  protected readonly professor = signal<Professor | null>(null);
  protected readonly degrees = signal<AcademicDegree[] | null>(null);
  protected readonly professorError = signal<DetailError | null>(null);
  protected readonly degreeError = signal<DetailError | null>(null);
  protected readonly actionError = signal<DetailError | null>(null);
  protected readonly deleting = signal(false);

  protected readonly appointmentLabels = appointmentLabels;
  protected readonly degreeLevelLabel = degreeLevelLabel;

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        switchMap((id) =>
          this.reload.pipe(
            startWith(undefined),
            switchMap(() => this.loadProfessor(id)),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected retryProfessor(): void {
    this.reload.next();
  }

  protected retryDegrees(): void {
    this.reloadDegrees.next();
  }

  protected editProfessor(professor: Professor): void {
    if (!this.access.canWrite()) return;
    ProfessorFormDialog.open(this.dialogs, { mode: 'edit', professor })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved && this.professor()?._id === professor._id) this.reload.next();
      });
  }

  protected editDegree(professorId: string, degree?: AcademicDegree): void {
    if (!this.access.canWrite()) return;
    this.actionError.set(null);
    AcademicDegreeFormDialog.open(this.dialogs, this.breakpoints, { professorId, degree })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved && this.professor()?._id === professorId) this.reloadDegrees.next();
      });
  }

  protected removeDegree(professorId: string, degree: AcademicDegree): void {
    if (!this.access.canWrite()) return;
    const name = `${degreeLevelLabel(degree.level)} em ${degree.field}`;
    this.actionError.set(null);

    openConfirmDialog(
      this.dialogs,
      {
        title: `Excluir ${name}?`,
        message: `O grau ${name} será removido do cadastro do professor.`,
        confirmLabel: 'Excluir grau',
      },
      this.breakpoints,
    )
      .afterClosed()
      .pipe(
        switchMap((confirmed) => {
          if (
            !confirmed ||
            !this.access.canWrite() ||
            this.deleting() ||
            this.professor()?._id !== professorId
          ) {
            return EMPTY;
          }

          this.deleting.set(true);
          return this.degreeApi
            .remove(professorId, degree._id)
            .pipe(finalize(() => this.deleting.set(false)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          if (this.professor()?._id === professorId) this.reloadDegrees.next();
        },
        error: (error: unknown) => {
          if (this.professor()?._id === professorId) {
            this.actionError.set(detailError(error, 'Não foi possível excluir o grau acadêmico.'));
          }
        },
      });
  }

  private loadProfessor(id: string) {
    this.professor.set(null);
    this.professorError.set(null);
    this.actionError.set(null);

    return this.api.get(id).pipe(
      catchError((error: unknown) => {
        const status = error instanceof BffRequestError ? error.mapped.status : 0;
        this.professorError.set(
          detailError(
            error,
            status === 404 ? 'Professor não encontrado.' : 'Não foi possível carregar o professor.',
          ),
        );
        return EMPTY;
      }),
      switchMap((professor) => {
        this.degrees.set(null);
        this.degreeError.set(null);
        this.professor.set(professor);
        return this.reloadDegrees.pipe(
          startWith(undefined),
          switchMap(() => this.loadDegrees(professor._id)),
        );
      }),
    );
  }

  private loadDegrees(id: string) {
    this.degrees.set(null);
    this.degreeError.set(null);
    return this.degreeApi.list(id).pipe(
      tap((degrees) => this.degrees.set(degrees)),
      catchError((error: unknown) => {
        this.degreeError.set(detailError(error, 'Não foi possível carregar os graus acadêmicos.'));
        return EMPTY;
      }),
    );
  }
}
