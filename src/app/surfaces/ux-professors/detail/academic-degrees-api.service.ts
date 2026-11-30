import { Injectable, inject } from '@angular/core';
import { BffClient } from '../../../shared/http';

export interface AcademicDegreeFields {
  level: string;
  field: string;
  institution: string;
  year: number;
}

export interface AcademicDegree extends AcademicDegreeFields {
  _id: string;
}

const levelLabels: Readonly<Record<string, string>> = {
  Bachelor: 'Bacharelado',
  Master: 'Mestrado',
  PhD: 'Doutorado',
};

export function degreeLevelLabel(level: string): string {
  return Object.entries(levelLabels).find(([value]) => value === level)?.[1] ?? level;
}

export function degreeLevelValue(level: string): string {
  return (
    Object.entries(levelLabels).find(
      ([, label]) => label.toLocaleLowerCase('pt-BR') === level.toLocaleLowerCase('pt-BR'),
    )?.[0] ?? level
  );
}

@Injectable({ providedIn: 'root' })
export class AcademicDegreesApiService {
  private readonly bff = inject(BffClient);

  list(professorId: string) {
    return this.bff.get<AcademicDegree[]>(this.path(professorId));
  }

  create(professorId: string, body: AcademicDegreeFields) {
    return this.bff.post<AcademicDegree>(this.path(professorId), body, {
      refusalMessage: 'Não foi possível cadastrar o grau.',
    });
  }

  patch(professorId: string, degreeId: string, body: Partial<AcademicDegreeFields>) {
    return this.bff.patch<AcademicDegree>(this.path(professorId, degreeId), body, {
      refusalMessage: 'Não foi possível editar o grau.',
    });
  }

  remove(professorId: string, degreeId: string) {
    return this.bff.delete<void>(this.path(professorId, degreeId), {
      refusalMessage: 'Não foi possível excluir o grau.',
    });
  }

  private path(professorId: string, degreeId?: string): string {
    const collection = `/v1/professors/${encodeURIComponent(professorId)}/academic-degrees`;
    return degreeId ? `${collection}/${encodeURIComponent(degreeId)}` : collection;
  }
}
