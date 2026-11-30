import { Injectable, inject } from '@angular/core';
import { BffClient } from '../../../shared/http';
import { Professor, ProfessorFields, ProfessorRecord } from './professors.models';

const path = '/v1/professors';

@Injectable({ providedIn: 'root' })
export class ProfessorsApiService {
  private readonly bff = inject(BffClient);

  list() {
    return this.bff.get<Professor[]>(path, {
      refusalMessage: 'Não foi possível carregar os professores.',
    });
  }

  get(id: string) {
    return this.bff.get<Professor>(this.itemPath(id));
  }

  create(fields: ProfessorFields) {
    return this.bff.post<ProfessorRecord>(path, fields);
  }

  replace(id: string, fields: ProfessorFields) {
    return this.bff.put<ProfessorRecord>(this.itemPath(id), fields);
  }

  patch(id: string, fields: Partial<ProfessorFields>) {
    return this.bff.patch<ProfessorRecord>(this.itemPath(id), fields);
  }

  private itemPath(id: string): string {
    return `${path}/${encodeURIComponent(id)}`;
  }
}
