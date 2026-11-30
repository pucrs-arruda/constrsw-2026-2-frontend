import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { BffClient, BffRequestError } from '../../shared/http';
import { IdentityApi, type IdentityMe } from '../../shell/identity-api';
import { StudentsApi } from '../ux-students/data/students-api';
import type { StudentView } from '../ux-students/data/students.models';
import {
  composeMyLessons,
  todayInSaoPaulo,
  type MyLessonsView,
  type ReadCourse,
  type ReadLesson,
  type ReadRoom,
} from './my-lessons.compose';

export type MyLessonsResult =
  | { kind: 'no-student' }
  | { kind: 'ok'; studentName: string; view: MyLessonsView; classCount: number };

function isNotFound(err: unknown): boolean {
  return err instanceof BffRequestError && err.mapped.status === 404;
}

/**
 * Busca e compõe "Minhas aulas". Qualquer falha de composição sobe como erro: a página mostra
 * o banner e não monta lista parcial (FR-19 / FE-CAP-4).
 */
@Injectable({ providedIn: 'root' })
export class MyLessonsService {
  private readonly bff = inject(BffClient);
  private readonly identity = inject(IdentityApi);
  private readonly students = inject(StudentsApi);

  load(): Observable<MyLessonsResult> {
    return this.identity.me().pipe(
      switchMap((me) => this.resolveStudent(me)),
      switchMap((student) => (student ? this.compose(student) : of({ kind: 'no-student' as const }))),
    );
  }

  /**
   * O JWT pode trazer `studentId` (claim, ou o `sub` para quem tem o papel student). Quando esse
   * id não existe no serviço students, cai para a busca exata pelo e-mail da identidade.
   */
  private resolveStudent(me: IdentityMe): Observable<StudentView | null> {
    const byEmail = (): Observable<StudentView | null> => {
      const email = me.email?.trim();
      if (!email) {
        return of(null);
      }
      return this.students
        .findByEmail(email)
        .pipe(map((list) => (Array.isArray(list) && list.length ? list[0]! : null)));
    };

    const id = me.studentId?.trim();
    if (!id) {
      return byEmail();
    }
    return this.students
      .getById(id)
      .pipe(catchError((err: unknown) => (isNotFound(err) ? byEmail() : throwError(() => err))));
  }

  private compose(student: StudentView): Observable<MyLessonsResult> {
    const classes = student.classes ?? [];
    if (classes.length === 0) {
      return of({
        kind: 'ok',
        studentName: student.name,
        classCount: 0,
        view: { lessons: [], plans: [] },
      });
    }

    const courseIds = [...new Set(classes.map((c) => c.courseId))];
    const lessons$ = forkJoin(
      classes.map((c) =>
        this.bff
          .get<ReadLesson[]>('/v1/lessons', { params: { classId: c.id } })
          .pipe(map((list) => [c.id, Array.isArray(list) ? list : []] as const)),
      ),
    );
    const courses$ = forkJoin(
      courseIds.map((id) => this.bff.get<ReadCourse>(`/v1/courses/${encodeURIComponent(id)}`)),
    );

    return forkJoin([lessons$, courses$]).pipe(
      switchMap(([lessonPairs, courses]) => {
        const lessonsByClass = new Map(lessonPairs);
        const roomIds = [
          ...new Set(
            lessonPairs
              .flatMap(([, list]) => list)
              .filter((l) => l.modality !== 'REMOTE' && l.effectiveRoomId)
              .map((l) => l.effectiveRoomId!),
          ),
        ];
        const rooms$ = roomIds.length
          ? forkJoin(roomIds.map((id) => this.room(id)))
          : of([] as (readonly [string, ReadRoom | null])[]);

        return rooms$.pipe(
          map((roomPairs) => ({
            kind: 'ok' as const,
            studentName: student.name,
            classCount: classes.length,
            view: composeMyLessons({
              classes,
              lessonsByClass,
              coursesById: new Map(courses.map((c) => [c.id, c])),
              roomsById: new Map(roomPairs),
              today: todayInSaoPaulo(),
            }),
          })),
        );
      }),
    );
  }

  /** Sala excluída (404) não derruba a vista: aparece como "não informada". */
  private room(id: string): Observable<readonly [string, ReadRoom | null]> {
    return this.bff.get<ReadRoom>(`/v1/rooms/${encodeURIComponent(id)}`).pipe(
      map((room) => [id, room] as const),
      catchError((err: unknown) =>
        isNotFound(err) ? of([id, null] as const) : throwError(() => err),
      ),
    );
  }
}
