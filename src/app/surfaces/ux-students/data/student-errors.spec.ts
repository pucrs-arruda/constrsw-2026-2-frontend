import { HttpErrorResponse } from '@angular/common/http';
import { BffRequestError, mapBffHttpError } from '../../../shared/http';
import { studentErrorView } from './student-errors';

function bffError(status: number, error?: unknown): BffRequestError {
  const http = new HttpErrorResponse({ status, url: '/api/v1/students', error });
  return new BffRequestError(mapBffHttpError(http), http);
}

describe('studentErrorView', () => {
  it('401 asks the caller to expire the session (no banner)', () => {
    const view = studentErrorView(bffError(401));
    expect(view.bannerKind).toBeNull();
    expect(view.status).toBe(401);
  });

  it('503 from T3 composition shows the locked composition copy', () => {
    const view = studentErrorView(
      bffError(503, { code: 'BFF-DEPENDENCY', detail: 'classes indisponível' }),
    );
    expect(view.bannerKind).toBe('composition');
    expect(view.message).toBe('Serviço de composição indisponível.');
  });

  it('400 uses error_description from the students envelope', () => {
    const view = studentErrorView(
      bffError(400, {
        error_code: 'ST-400',
        error_description: 'birth_date deve estar no passado',
        error_source: 'StudentsAPI',
        error_stack: [],
      }),
    );
    expect(view.bannerKind).toBe('refusal');
    expect(view.message).toBe('birth_date deve estar no passado');
  });

  it('409 uses the fixed uniqueness copy', () => {
    const view = studentErrorView(
      bffError(409, { error_code: 'ST-409', error_description: 'duplicado 24100123' }),
    );
    expect(view.bannerKind).toBe('refusal');
    expect(view.message).toBe('Já existe um aluno com a matrícula informada.');
  });

  it('403 uses the fixed permission copy', () => {
    expect(studentErrorView(bffError(403)).message).toBe(
      'Seu perfil não tem permissão para esta operação.',
    );
  });

  it('unknown errors fall back to the composition banner', () => {
    expect(studentErrorView(new Error('boom')).bannerKind).toBe('composition');
  });
});
