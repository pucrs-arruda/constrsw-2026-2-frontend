import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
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
  ClassReview,
  ORDINAL_RATING_OPTIONS,
  OrdinalRating,
  UiErrorState,
  extractProblemUiError,
  formatOrdinalRating,
} from '../data/classes.models';

const COMPACT_QUERY = '(max-width: 599.98px)';

@Component({
  selector: 'app-class-reviews-tab',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatTableModule,
    AlertBanner,
    EmptyState,
    SkeletonBlock,
  ],
  templateUrl: './class-reviews-tab.html',
  styleUrl: './class-reviews-tab.scss',
})
export class ClassReviewsTab implements OnInit {
  private readonly api = inject(ClassesApiService);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);

  readonly classItem = input.required<ClassItem>();
  readonly canSubmit = input(false);
  readonly actorKey = input<string | null>(null);

  readonly isCompact = toSignal(
    this.breakpoints.observe(COMPACT_QUERY).pipe(map((r) => r.matches)),
    { initialValue: this.breakpoints.isMatched(COMPACT_QUERY) },
  );

  readonly ratingOptions = ORDINAL_RATING_OPTIONS;

  readonly loading = signal(true);
  readonly error = signal<UiErrorState | null>(null);
  readonly mutationError = signal<UiErrorState | null>(null);
  readonly saving = signal(false);
  readonly formOpen = signal(false);
  readonly editingReviewId = signal<string | null>(null);
  readonly reviews = signal<ClassReview[]>([]);
  readonly ownReviewId = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    ordinalRating: ['very_good' as OrdinalRating, [Validators.required]],
    text: ['', [Validators.maxLength(1000)]],
  });

  readonly isClosed = computed(() => this.classItem().status === 'closed');

  readonly hasOwnReview = computed(() => {
    const id = this.ownReviewId();
    return !!id && this.reviews().some((r) => r.id === id);
  });

  readonly displayedColumns = computed(() =>
    this.hasOwnReview()
      ? ['rating', 'text', 'createdAt', 'actions']
      : ['rating', 'text', 'createdAt'],
  );

  readonly averageRating = computed<number | null>(() => {
    const list = this.reviews();
    if (list.length === 0) {
      return this.classItem().averageRating ?? null;
    }
    const weights = new Map(
      ORDINAL_RATING_OPTIONS.map((opt) => [opt.value, opt.weight]),
    );
    const total = list.reduce(
      (sum, item) => sum + (weights.get(item.ordinalRating) ?? 0),
      0,
    );
    return Math.round((total / list.length) * 10) / 10;
  });

  ngOnInit(): void {
    this.ownReviewId.set(this.readStoredOwnReviewId());
    this.loadReviews();
  }

  loadReviews(): void {
    this.loading.set(true);
    this.error.set(null);

    this.api.listReviews(this.classItem().id).subscribe({
      next: (items) => {
        const list = Array.isArray(items) ? items : [];
        this.reviews.set(list);
        const storedId = this.readStoredOwnReviewId();
        this.ownReviewId.set(
          storedId && list.some((r) => r.id === storedId) ? storedId : null,
        );
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          extractProblemUiError(
            err,
            'Não foi possível carregar as avaliações da turma.',
          ),
        );
      },
    });
  }

  toggleNewForm(): void {
    if (!this.canSubmit() || this.isClosed() || this.hasOwnReview()) {
      return;
    }
    this.mutationError.set(null);
    this.editingReviewId.set(null);
    this.form.reset({ ordinalRating: 'very_good', text: '' });
    this.formOpen.update((open) => !open);
  }

  startEdit(review: ClassReview): void {
    if (review.id !== this.ownReviewId() || this.saving()) {
      return;
    }
    this.mutationError.set(null);
    this.editingReviewId.set(review.id);
    this.form.reset({
      ordinalRating: review.ordinalRating,
      text: review.text ?? '',
    });
    this.formOpen.set(true);
  }

  cancelForm(): void {
    this.formOpen.set(false);
    this.editingReviewId.set(null);
    this.mutationError.set(null);
  }

  submitForm(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const editingId = this.editingReviewId();
    if (!editingId && (!this.canSubmit() || this.isClosed())) {
      return;
    }
    if (editingId && editingId !== this.ownReviewId()) {
      return;
    }

    const raw = this.form.getRawValue();
    const trimmedText = raw.text.trim();
    const payload = {
      ordinalRating: raw.ordinalRating,
      text: trimmedText ? trimmedText : null,
    };

    this.saving.set(true);
    this.mutationError.set(null);

    if (editingId) {
      this.api.patchReview(this.classItem().id, editingId, payload).subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.reviews.update((list) =>
            list.map((r) => (r.id === updated.id ? updated : r)),
          );
          this.formOpen.set(false);
          this.editingReviewId.set(null);
        },
        error: (err) => {
          this.saving.set(false);
          this.mutationError.set(
            extractProblemUiError(
              err,
              'Não foi possível atualizar sua avaliação.',
            ),
          );
        },
      });
      return;
    }

    this.api.createReview(this.classItem().id, payload).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.reviews.update((list) => [created, ...list]);
        this.ownReviewId.set(created.id);
        this.writeStoredOwnReviewId(created.id);
        this.formOpen.set(false);
      },
      error: (err) => {
        this.saving.set(false);
        this.mutationError.set(
          extractProblemUiError(err, 'Não foi possível enviar a avaliação.'),
        );
      },
    });
  }

  onDelete(review: ClassReview): void {
    if (review.id !== this.ownReviewId() || this.saving()) {
      return;
    }
    this.mutationError.set(null);

    const ref = openConfirmDialog(
      this.dialog,
      {
        title: 'Excluir sua avaliação?',
        message:
          'Sua avaliação será removida desta turma. Você poderá enviar uma nova avaliação enquanto a turma estiver ativa.',
        confirmLabel: 'Excluir avaliação',
        cancelLabel: 'Cancelar',
      },
      this.breakpoints,
    );

    ref.afterClosed().subscribe((confirmed) => {
      if (!confirmed) {
        return;
      }
      this.saving.set(true);
      this.api.deleteReview(this.classItem().id, review.id).subscribe({
        next: () => {
          this.saving.set(false);
          this.reviews.update((list) => list.filter((r) => r.id !== review.id));
          this.ownReviewId.set(null);
          this.writeStoredOwnReviewId(null);
          if (this.editingReviewId() === review.id) {
            this.formOpen.set(false);
            this.editingReviewId.set(null);
          }
        },
        error: (err) => {
          this.saving.set(false);
          this.mutationError.set(
            extractProblemUiError(
              err,
              'Não foi possível excluir sua avaliação.',
            ),
          );
        },
      });
    });
  }

  ratingLabel(rating: string): string {
    return formatOrdinalRating(rating);
  }

  formatDate(iso: string): string {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  private storageKey(): string | null {
    const actor = this.actorKey()?.trim();
    if (!actor) {
      return null;
    }
    return `ux-classes:own-review:${this.classItem().id}:${actor}`;
  }

  private readStoredOwnReviewId(): string | null {
    const key = this.storageKey();
    if (!key) {
      return null;
    }
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStoredOwnReviewId(id: string | null): void {
    const key = this.storageKey();
    if (!key) {
      return;
    }
    try {
      if (id) {
        sessionStorage.setItem(key, id);
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors in restricted contexts
    }
  }
}
