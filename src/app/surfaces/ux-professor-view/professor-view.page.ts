import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { EMPTY, Subject, catchError, startWith, switchMap, tap } from 'rxjs';
import { BffRequestError, type AlertBannerKind } from '../../shared/http';
import { AlertBanner, EmptyState, SkeletonBlock } from '../../shared/ui';
import { currentAcademicPeriod, type ClassItem } from '../ux-classes/data/classes.models';
import {
  ProfessorViewApiService,
  syllabusKindLabels,
  type ProfessorClassView,
} from './data/professor-view-api.service';

interface ViewError {
  kind: AlertBannerKind;
  message: string;
}

function viewError(error: unknown): ViewError {
  if (error instanceof BffRequestError) {
    return { kind: error.mapped.bannerKind ?? 'refusal', message: error.mapped.message };
  }

  return { kind: 'refusal', message: 'Não foi possível carregar o plano e a lista de alunos.' };
}

@Component({
  selector: 'app-professor-view',
  imports: [
    AlertBanner,
    EmptyState,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    SkeletonBlock,
  ],
  templateUrl: './professor-view.page.html',
  styleUrl: './professor-view.page.scss',
})
export class ProfessorViewPage implements OnInit {
  private readonly api = inject(ProfessorViewApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private readonly selection = new Subject<ClassItem>();

  protected readonly classes = signal<ClassItem[] | null>(null);
  protected readonly selected = signal<ClassItem | null>(null);
  protected readonly data = signal<ProfessorClassView | null>(null);
  protected readonly unassigned = signal(false);
  protected readonly classesError = signal<ViewError | null>(null);
  protected readonly dataError = signal<ViewError | null>(null);
  protected readonly period = signal(currentAcademicPeriod());
  protected readonly syllabusKindLabels = syllabusKindLabels;

  ngOnInit(): void {
    this.reload
      .pipe(
        startWith(undefined),
        switchMap(() => this.loadClasses()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected retryClasses(): void {
    this.reload.next();
  }

  protected selectClass(id: string): void {
    const item = this.classes()?.find((entry) => entry.id === id);
    if (item) this.selection.next(item);
  }

  protected retryClassView(): void {
    const item = this.selected();
    if (item) this.selection.next(item);
  }

  protected classLabel(item: ClassItem): string {
    return item.code || item.label || item.id;
  }

  private loadClasses() {
    this.classes.set(null);
    this.selected.set(null);
    this.data.set(null);
    this.unassigned.set(false);
    this.classesError.set(null);
    this.dataError.set(null);
    const period = currentAcademicPeriod();
    this.period.set(period);

    return this.api.classesForPeriod(period).pipe(
      catchError((error: unknown) => {
        this.classesError.set(viewError(error));
        return EMPTY;
      }),
      switchMap((classes) => {
        if (classes === null) {
          this.unassigned.set(true);
          return EMPTY;
        }

        this.classes.set(classes);
        const initial = classes[0];
        if (!initial) return EMPTY;

        return this.selection.pipe(
          startWith(initial),
          switchMap((item) => this.loadClassView(item)),
        );
      }),
    );
  }

  private loadClassView(item: ClassItem) {
    this.selected.set(item);
    this.data.set(null);
    this.dataError.set(null);

    return this.api.getClassView(item).pipe(
      tap((data) => this.data.set(data)),
      catchError((error: unknown) => {
        this.dataError.set(viewError(error));
        return EMPTY;
      }),
    );
  }
}
