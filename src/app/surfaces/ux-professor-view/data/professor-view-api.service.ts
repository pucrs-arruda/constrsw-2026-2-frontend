import { Injectable, inject } from '@angular/core';
import { forkJoin, map, of, switchMap } from 'rxjs';
import { BffClient } from '../../../shared/http';
import type { IdentityMe } from '../../../shell/identity-api';
import { type ClassItem } from '../../ux-classes/data/classes.models';

const syllabusKindLabels = {
  CONTENT: 'Conteúdo',
  BIBLIOGRAPHY: 'Bibliografia',
  CRITERION: 'Critério',
} as const;

interface Course {
  id: string;
  name: string;
  code: string;
  syllabus?: string;
}

interface SyllabusItem {
  id: string;
  order: number;
  kind: keyof typeof syllabusKindLabels;
  statement: string;
}

interface StudentName {
  id: string;
  name: string;
}

export interface ProfessorClassView {
  course: Course;
  syllabus: SyllabusItem[];
  students: StudentName[];
}

export { syllabusKindLabels };

@Injectable({ providedIn: 'root' })
export class ProfessorViewApiService {
  private readonly bff = inject(BffClient);

  classesForPeriod({ year, semester }: { year: number; semester: 1 | 2 }) {
    return this.bff
      .get<IdentityMe>('/v1/identidade/me', {
        service: 'identity',
        refusalMessage: 'Não foi possível consultar a identidade.',
      })
      .pipe(
        switchMap(({ professorId }) => {
          if (!professorId) return of(null);

          return this.bff
            .get<ClassItem[]>('/v1/classes', {
              refusalMessage: 'Não foi possível carregar as turmas.',
            })
            .pipe(
              map((classes) =>
                classes.filter(
                  (item) =>
                    item.professorId === professorId &&
                    item.year === year &&
                    item.semester === semester,
                ),
              ),
            );
        }),
      );
  }

  getClassView(item: ClassItem) {
    const coursePath = `/v1/courses/${encodeURIComponent(item.courseId)}`;
    const studentIds = [...new Set(item.studentIds)];
    const students = studentIds.length
      ? forkJoin(
          studentIds.map((id) =>
            this.bff
              .get<Pick<StudentName, 'name'>>(`/v1/students/${encodeURIComponent(id)}`, {
                refusalMessage: 'Não foi possível carregar a lista de alunos.',
              })
              .pipe(map(({ name }) => ({ id, name }))),
          ),
        )
      : of([]);

    return forkJoin({
      course: this.bff.get<Course>(coursePath, {
        refusalMessage: 'Não foi possível carregar a disciplina.',
      }),
      syllabus: this.bff
        .get<SyllabusItem[]>(`${coursePath}/syllabus-items`, {
          refusalMessage: 'Não foi possível carregar o plano de ensino.',
        })
        .pipe(map((items) => [...items].sort((a, b) => a.order - b.order))),
      students,
    });
  }
}
