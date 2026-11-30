import { Component, computed, input } from '@angular/core';
import {
  classDisplayName,
  classStatusLabel,
  formatIsoDate,
  type StudentClass,
} from '../data/students.models';

/**
 * Turmas do semestre em curso (`classes[]` da composição T3 da BFF). Só leitura: matricular
 * em turma nova é na tela de Turmas (UX-CLASS-ENROLLMENTS, Grupo 01), e estas turmas não
 * são as afiliações acadêmicas do aluno.
 */
@Component({
  selector: 'app-student-classes',
  standalone: true,
  template: `
    <section class="student-classes" aria-labelledby="student-classes-title">
      <header class="student-classes__header">
        <h2 id="student-classes-title" class="student-classes__title">
          Turmas do semestre em curso
        </h2>
        <span class="student-classes__count" [attr.aria-label]="countLabel()">{{
          classes().length
        }}</span>
      </header>

      @if (classes().length) {
        <ul class="student-classes__list" aria-label="Turmas do semestre em curso">
          @for (item of sorted(); track item.id) {
            <li class="student-classes__item">
              <span class="student-classes__name">{{ name(item) }} — {{ item.year }}/{{ item.semester }}</span>
              <span class="student-classes__meta">
                {{ status(item.status) }} · {{ date(item.startDate) }} a {{ date(item.endDate) }}
              </span>
            </li>
          }
        </ul>
      } @else {
        <p class="student-classes__empty">Nenhuma turma matriculada no semestre em curso.</p>
      }
      <p class="student-classes__note">
        A matrícula em turma é feita na tela de Turmas. Estas turmas não se confundem com as
        afiliações acadêmicas do aluno.
      </p>
    </section>
  `,
  styles: `
    .student-classes {
      min-width: 0;
      border-radius: 12px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface-container-lowest, #fff);
      overflow: hidden;
    }
    .student-classes__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.85rem 1rem;
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }
    .student-classes__title {
      margin: 0;
      font: var(--mat-sys-title-small);
    }
    .student-classes__count {
      min-width: 2.5rem;
      padding: 0.25rem 0.75rem;
      border-radius: 8px;
      text-align: center;
      font: var(--mat-sys-label-large);
      background: var(--mat-sys-surface-container-lowest, #fff);
      color: var(--mat-sys-on-surface);
    }
    .student-classes__list {
      list-style: none;
      margin: 0;
      padding: 0.75rem 1rem 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .student-classes__item {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      padding: 0.6rem 0.85rem;
      border-radius: 8px;
      border-inline-start: 3px solid var(--mat-sys-tertiary, #6dcdf6);
      background: var(--mat-sys-surface-container-low);
      overflow-wrap: anywhere;
    }
    .student-classes__name {
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface);
    }
    .student-classes__meta {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .student-classes__empty {
      margin: 0;
      padding: 0.85rem 1rem 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    .student-classes__note {
      margin: 0;
      padding: 0.75rem 1rem 0.9rem;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class StudentClassesComponent {
  readonly classes = input.required<readonly StudentClass[]>();

  readonly sorted = computed(() =>
    [...this.classes()].sort((a, b) => classDisplayName(a).localeCompare(classDisplayName(b))),
  );

  readonly countLabel = computed(() => {
    const n = this.classes().length;
    return n === 1 ? '1 turma' : `${n} turmas`;
  });

  name(item: StudentClass): string {
    return classDisplayName(item);
  }

  status(value: string): string {
    return classStatusLabel(value);
  }

  date(value: string): string {
    return formatIsoDate(value);
  }
}
