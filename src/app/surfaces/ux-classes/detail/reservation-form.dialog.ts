import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { BffClient } from '../../../shared/http';
import { AlertBanner, EditDialogLayout } from '../../../shared/ui';
import {
  Lesson,
  LessonUiError,
  displayLessonDate,
  lessonError,
} from '../../ux-class-lessons/data/lessons.models';
import { LessonsApiService } from '../../ux-class-lessons/data/lessons-api.service';
import { ResourceView, ResourcesApi } from '../../ux-resources/resources-api';
import { ClassItem } from '../data/classes.models';

export interface ReservationFormData {
  classItem: ClassItem;
}

@Component({
  selector: 'app-reservation-form-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    EditDialogLayout,
    AlertBanner,
  ],
  templateUrl: './reservation-form.dialog.html',
})
export class ReservationFormDialog {
  readonly data = inject<ReservationFormData>(MAT_DIALOG_DATA);
  private readonly lessonsApi = inject(LessonsApiService);
  private readonly resourcesApi = inject(ResourcesApi);
  private readonly bff = inject(BffClient);
  private readonly ref = inject(MatDialogRef<ReservationFormDialog, boolean>);
  private readonly fb = inject(FormBuilder);

  readonly lessons = signal<Lesson[]>([]);
  readonly resources = signal<ResourceView[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<LessonUiError | null>(null);
  readonly form = this.fb.nonNullable.group({
    lessonId: ['', Validators.required],
    resourceIds: [
      [] as string[],
      (control: AbstractControl<string[]>) => (control.value?.length ? null : { required: true }),
    ],
    purpose: [''],
  });

  constructor() {
    this.lessonsApi.list(this.data.classItem.id).subscribe({
      next: (lessons) => {
        this.lessons.set(lessons);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(lessonError(error));
      },
    });
    this.resourcesApi.list().subscribe({
      next: (resources) => this.resources.set(resources.filter((item) => item.active)),
      error: () => this.resources.set([]),
    });
  }

  lessonLabel(lesson: Lesson): string {
    return `${displayLessonDate(lesson.date)} · Faixa ${lesson.timeSlotId}`;
  }

  save(): void {
    if (this.saving()) {
      return;
    }
    this.error.set(null);
    this.form.markAllAsTouched();
    const lesson = this.lessons().find((item) => item.id === this.form.controls.lessonId.value);
    const resourceIds = this.form.controls.resourceIds.value;
    if (!lesson || resourceIds.length === 0) {
      this.form.controls.lessonId.markAsTouched();
      this.form.controls.resourceIds.markAsTouched();
      return;
    }
    const purpose = this.form.controls.purpose.value.trim();
    this.saving.set(true);
    this.ref.disableClose = true;
    this.bff
      .post('/v1/reservations', {
        lessonId: lesson.id,
        data: lesson.date,
        faixaId: lesson.timeSlotId,
        resourceIds,
        ...(purpose ? { purpose } : {}),
      })
      .subscribe({
        next: () => this.ref.close(true),
        error: (error: unknown) => {
          this.saving.set(false);
          this.ref.disableClose = false;
          this.error.set(lessonError(error));
        },
      });
  }
}
