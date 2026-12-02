import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { BffClient } from '../../shared/http';

/** Situação da Reservation (grupo 03). Cancelada continua visível; excluída some dos GET. */
export type ReservationStatus = 'ACTIVE' | 'CANCELLED';

/** Reservation do contrato do grupo 03 (`GET /api/v1/reservations`). */
export interface Reservation {
  id: string;
  professorId: string;
  lessonId: string;
  /** `YYYY-MM-DD`, sem hora. */
  data: string;
  /** Faixa canônica A–N e P. */
  faixaId: string;
  purpose?: string | null;
  resourceIds: string[];
  status: ReservationStatus;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Corpo do PUT (ReservationUpdate): substituição total; `purpose` ausente é apagado. */
export interface ReservationReplace {
  lessonId: string;
  data: string;
  faixaId: string;
  resourceIds: string[];
  purpose?: string;
}

/** Corpo do POST (ReservationCreate): data e faixa são as da aula (RN-04). */
export type ReservationCreate = ReservationReplace;

/** Os campos da Aula que o componente usa. O `Lesson` do grupo 02 já tem todos. */
export interface LessonRef {
  id: string;
  /** `YYYY-MM-DD`. */
  date: string;
  timeSlotId: string;
  /** Turma da aula: no detalhe da Aula, decide quem vê "Nova reserva" (3.2). */
  classId?: string;
}

const BASE = '/v1/reservations';

@Injectable({ providedIn: 'root' })
export class ReservationsApi {
  private readonly bff = inject(BffClient);

  /** GET `/api/v1/reservations?lessonId=` → reservas da aula (ativas e canceladas). */
  listByLesson(lessonId: string): Observable<Reservation[]> {
    return this.bff.get<Reservation[]>(BASE, { params: { lessonId } });
  }

  /** POST `/api/v1/reservations` → 201 com a reserva criada (Story 3.2). */
  create(lesson: LessonRef, resourceIds: string[], purpose: string): Observable<Reservation> {
    const body: ReservationCreate = {
      lessonId: lesson.id,
      data: lesson.date,
      faixaId: lesson.timeSlotId,
      resourceIds,
      ...(purpose ? { purpose } : {}),
    };
    return this.bff.post<Reservation>(BASE, body);
  }

  /** PUT `/api/v1/reservations/{id}`: data, faixa e aula vêm da própria reserva (RN-04). */
  replace(
    reservation: Reservation,
    resourceIds: string[],
    purpose: string,
  ): Observable<Reservation> {
    const body: ReservationReplace = {
      lessonId: reservation.lessonId,
      data: reservation.data,
      faixaId: reservation.faixaId,
      resourceIds,
      ...(purpose ? { purpose } : {}),
    };
    return this.bff.put<Reservation>(`${BASE}/${encodeURIComponent(reservation.id)}`, body);
  }

  /** PATCH `{"status":"CANCELLED"}` sozinho no corpo (RN-07). Cancelar de novo → 409 FR-30. */
  cancel(id: string): Observable<Reservation> {
    return this.bff.patch<Reservation>(`${BASE}/${encodeURIComponent(id)}`, {
      status: 'CANCELLED',
    });
  }

  /** DELETE → 204 (exclusão lógica, RN-11). Vale também para reserva cancelada. */
  remove(id: string): Observable<void> {
    return this.bff.delete<void>(`${BASE}/${encodeURIComponent(id)}`);
  }
}
