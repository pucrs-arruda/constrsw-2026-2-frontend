import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { Router } from '@angular/router';
import { BFF_BANNER_MESSAGES, BffRequestError, type AlertBannerKind } from '../../shared/http';
import { AlertBanner, EmptyState, SkeletonBlock } from '../../shared/ui';
import { AuthSession } from '../../shell/auth-session';
import type { MyLessonsView } from './my-lessons.compose';
import { MyLessonsService } from './my-lessons.service';

type LessonFilter = 'upcoming' | 'all';

@Component({
  selector: 'app-my-lessons-page',
  standalone: true,
  imports: [MatButtonModule, MatButtonToggleModule, AlertBanner, EmptyState, SkeletonBlock],
  templateUrl: './my-lessons.page.html',
  styleUrl: './my-lessons.page.scss',
})
export class MyLessonsPage implements OnInit {
  private readonly service = inject(MyLessonsService);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly bannerKind = signal<AlertBannerKind | null>(null);
  readonly bannerMessage = signal('');
  readonly noStudent = signal(false);
  readonly studentName = signal('');
  readonly classCount = signal(0);
  readonly view = signal<MyLessonsView | null>(null);
  readonly filter = signal<LessonFilter>('upcoming');

  readonly visibleLessons = computed(() => {
    const lessons = this.view()?.lessons ?? [];
    return this.filter() === 'all' ? lessons : lessons.filter((l) => !l.past);
  });

  readonly hasAnyLesson = computed(() => (this.view()?.lessons.length ?? 0) > 0);

  ngOnInit(): void {
    this.load();
  }

  onFilterChange(value: LessonFilter): void {
    this.filter.set(value);
  }

  load(): void {
    this.loading.set(true);
    this.bannerKind.set(null);
    this.noStudent.set(false);
    this.view.set(null);

    this.service
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.loading.set(false);
          if (result.kind === 'no-student') {
            this.noStudent.set(true);
            return;
          }
          this.studentName.set(result.studentName);
          this.classCount.set(result.classCount);
          this.view.set(result.view);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          if (
            err instanceof BffRequestError &&
            (err.mapped.kind === 'unauthorized' || err.mapped.status === 401)
          ) {
            this.session.clear();
            void this.router.navigateByUrl('/login');
            return;
          }
          // Qualquer outra falha da composição: banner institucional, sem lista parcial.
          this.bannerKind.set('composition');
          this.bannerMessage.set(BFF_BANNER_MESSAGES.composition);
        },
      });
  }
}
