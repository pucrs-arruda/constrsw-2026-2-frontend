import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ClassItem } from '../data/classes.models';

export interface ClassChoiceData {
  title: string;
  classes: readonly ClassItem[];
}

@Component({
  selector: 'app-class-choice-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Turma</mat-label>
        <mat-select [formControl]="classId" required>
          @for (item of data.classes; track item.id) {
            <mat-option [value]="item.id">{{ label(item) }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancelar</button>
      <button mat-flat-button type="button" (click)="confirm()">Continuar</button>
    </mat-dialog-actions>
  `,
})
export class ClassChoiceDialog {
  readonly data = inject<ClassChoiceData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ClassChoiceDialog, ClassItem>);
  readonly classId = inject(FormBuilder).nonNullable.control(
    this.data.classes[0]?.id ?? '',
    Validators.required,
  );

  label(item: ClassItem): string {
    return item.code || item.label || item.id;
  }

  confirm(): void {
    const chosen = this.data.classes.find((item) => item.id === this.classId.value);
    if (chosen) {
      this.ref.close(chosen);
    }
  }
}
