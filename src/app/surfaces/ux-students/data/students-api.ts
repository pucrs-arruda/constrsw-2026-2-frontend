import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { BffClient } from '../../../shared/http';
import type {
  AcademicEnrollment,
  AcademicEnrollmentRequest,
  Student,
  StudentRequest,
  StudentView,
} from './students.models';

/**
 * Cliente da UX-STUDENTS sobre a BFF (`/api/v1/students`). Nada aqui fala com o serviço
 * students direto: GET da coleção e do item já chegam com `classes[]` (T3) montado pela BFF.
 */
@Injectable({ providedIn: 'root' })
export class StudentsApi {
  private readonly bff = inject(BffClient);

  /** GET `/api/v1/students` — cada item com `classes` do semestre em curso. */
  list(): Observable<StudentView[]> {
    return this.bff.get<StudentView[]>('/v1/students');
  }

  /** GET `/api/v1/students?email=` — busca exata por e-mail (usado por Minhas aulas). */
  findByEmail(email: string): Observable<StudentView[]> {
    return this.bff.get<StudentView[]>('/v1/students', { params: { email } });
  }

  /** GET `/api/v1/students/{id}` — estudante + `classes`. */
  getById(id: string): Observable<StudentView> {
    return this.bff.get<StudentView>(`/v1/students/${encodeURIComponent(id)}`);
  }

  /** POST `/api/v1/students` → 201 Student (sem `classes`). */
  create(body: StudentRequest): Observable<Student> {
    return this.bff.post<Student>('/v1/students', body);
  }

  /** PUT `/api/v1/students/{id}` — atualização total. */
  replace(id: string, body: StudentRequest): Observable<Student> {
    return this.bff.put<Student>(`/v1/students/${encodeURIComponent(id)}`, body);
  }

  /** DELETE `/api/v1/students/{id}` → 204 (exclusão lógica do estudante e dos vínculos). */
  remove(id: string): Observable<void> {
    return this.bff.delete<void>(`/v1/students/${encodeURIComponent(id)}`);
  }

  /** GET `/api/v1/students/{id}/enrollments`. */
  listEnrollments(studentId: string): Observable<AcademicEnrollment[]> {
    return this.bff.get<AcademicEnrollment[]>(
      `/v1/students/${encodeURIComponent(studentId)}/enrollments`,
    );
  }

  /** POST `/api/v1/students/{id}/enrollments`. */
  createEnrollment(
    studentId: string,
    body: AcademicEnrollmentRequest,
  ): Observable<AcademicEnrollment> {
    return this.bff.post<AcademicEnrollment>(
      `/v1/students/${encodeURIComponent(studentId)}/enrollments`,
      body,
    );
  }

  /** PUT `/api/v1/students/{id}/enrollments/{enrollmentId}`. */
  replaceEnrollment(
    studentId: string,
    enrollmentId: string,
    body: AcademicEnrollmentRequest,
  ): Observable<AcademicEnrollment> {
    return this.bff.put<AcademicEnrollment>(
      `/v1/students/${encodeURIComponent(studentId)}/enrollments/${encodeURIComponent(enrollmentId)}`,
      body,
    );
  }

  /** DELETE `/api/v1/students/{id}/enrollments/{enrollmentId}` → 204 (exclusão lógica). */
  deleteEnrollment(studentId: string, enrollmentId: string): Observable<void> {
    return this.bff.delete<void>(
      `/v1/students/${encodeURIComponent(studentId)}/enrollments/${encodeURIComponent(enrollmentId)}`,
    );
  }
}
