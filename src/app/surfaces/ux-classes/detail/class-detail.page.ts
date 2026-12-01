import { BreakpointObserver } from '@angular/cdk/layout';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, map } from 'rxjs';
import { AlertBanner, SkeletonBlock } from '../../../shared/ui';
import { IdentityApi, type IdentityMe } from '../../../shell/identity-api';
import { ClassesApiService } from '../data/classes-api.service';
import {
  ClassItem,
  ClassesLookups,
  UiErrorState,
  canManageClassesRoles,
  canSubmitClassReview,
  canViewClassRosterRoles,
  extractProblemUiError,
  formatClassStatus,
  formatCourseLabel,
  formatPeriod,
  formatProfessorLabel,
  formatRoomLabel,
} from '../data/classes.models';
import { ClassEnrollmentsTab } from './class-enrollments-tab';
import { ClassLessonsTab } from '../../ux-class-lessons/class-lessons-tab';
import { ClassReviewsTab } from './class-reviews-tab';

const TAB_KEYS = ['alunos', 'aulas', 'reservas', 'avaliacoes'] as const;
type TabKey = (typeof TAB_KEYS)[number];
const COMPACT_QUERY = '(max-width: 599.98px)';

@Component({
  selector: 'app-class-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    MatButtonModule,
    MatTabsModule,
    AlertBanner,
    SkeletonBlock,
    ClassEnrollmentsTab,
    ClassLessonsTab,
    ClassReviewsTab,
  ],
  templateUrl: './class-detail.page.html',
  styleUrl: './class-detail.page.scss',
})
export class ClassDetailPage implements OnInit, AfterViewInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ClassesApiService);
  private readonly identityApi = inject(IdentityApi);
  private readonly breakpoints = inject(BreakpointObserver);

  readonly headingEl =
    viewChild<ElementRef<HTMLHeadingElement>>('detailHeading');

  readonly isCompact = toSignal(
    this.breakpoints.observe(COMPACT_QUERY).pipe(map((r) => r.matches)),
    { initialValue: this.breakpoints.isMatched(COMPACT_QUERY) },
  );

  readonly loading = signal(true);
  readonly currentIdentity = signal<IdentityMe | null>(null);
  readonly canManage = signal(false);
  readonly canViewRoster = signal(false);
  readonly identityLoaded = signal(false);
  readonly error = signal<UiErrorState | null>(null);
  readonly classItem = signal<ClassItem | null>(null);
  readonly canSubmitReview = computed(() =>
    canSubmitClassReview(this.currentIdentity(), this.classItem()),
  );
  readonly actorKey = computed(
    () =>
      this.currentIdentity()?.studentId ||
      this.currentIdentity()?.professorId ||
      this.currentIdentity()?.sub ||
      null,
  );
  readonly lookups = signal<ClassesLookups>({
    courses: [],
    professors: [],
    rooms: [],
  });
  readonly selectedTabIndex = signal(0);

  readonly classCode = computed(() => {
    const item = this.classItem();
    if (!item) {
      return '';
    }
    return item.code?.trim() || item.label?.trim() || item.id.slice(0, 8);
  });

  readonly courseTitle = computed(() => {
    const item = this.classItem();
    if (!item) {
      return '';
    }
    return formatCourseLabel(item.courseId, this.lookups().courses);
  });

  readonly periodLabel = computed(() => {
    const item = this.classItem();
    return item ? formatPeriod(item.year, item.semester) : '';
  });

  readonly roomLabel = computed(() => {
    const item = this.classItem();
    return item ? formatRoomLabel(item.roomId, this.lookups().rooms) : '';
  });

  readonly professorLabel = computed(() => {
    const item = this.classItem();
    return item
      ? formatProfessorLabel(item.professorId, this.lookups().professors)
      : '';
  });

  readonly statusLabel = computed(() => {
    const item = this.classItem();
    return item ? formatClassStatus(item.status) : '';
  });

  ngOnInit(): void {
    const initialTab = this.route.snapshot.queryParamMap.get(
      'aba',
    ) as TabKey | null;
    const idx = initialTab ? TAB_KEYS.indexOf(initialTab) : 0;
    this.selectedTabIndex.set(idx >= 0 ? idx : 0);

    this.identityApi.me().subscribe({
      next: (me) => {
        this.currentIdentity.set(me);
        this.canManage.set(canManageClassesRoles(me.papeis));
        this.canViewRoster.set(canViewClassRosterRoles(me.papeis));
        this.identityLoaded.set(true);
      },
      error: () => {
        this.currentIdentity.set(null);
        this.canManage.set(false);
        this.canViewRoster.set(false);
        this.identityLoaded.set(true);
      },
    });

    this.load();
  }

  ngAfterViewInit(): void {
    this.headingEl()?.nativeElement.focus();
  }

  load(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.loading.set(false);
      this.error.set({ kind: 'refusal', message: 'Turma não informada.' });
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      classItem: this.api.getClass(id),
      lookups: this.api.loadLookups(),
    }).subscribe({
      next: ({ classItem, lookups }) => {
        this.classItem.set(classItem);
        this.lookups.set(lookups);
        this.loading.set(false);
        queueMicrotask(() => this.headingEl()?.nativeElement.focus());
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          extractProblemUiError(
            err,
            'Não foi possível carregar os dados da turma.',
          ),
        );
      },
    });
  }

  onTabIndexChange(index: number): void {
    this.selectedTabIndex.set(index);
    const key = TAB_KEYS[index] ?? 'alunos';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba: key },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onClassUpdated(updated: ClassItem): void {
    this.classItem.set(updated);
  }
}
