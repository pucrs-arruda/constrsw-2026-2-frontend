import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthSession } from '../../shell/auth-session';
import type { IdentityMe } from '../../shell/identity-api';
import type { ResourceView } from '../ux-resources/resources-api';
import { LessonReservations } from './lesson-reservations';
import { ReservationCreateDialog } from './reservation-create.dialog';
import { ReservationEditDialog } from './reservation-edit.dialog';
import { GONE_MESSAGE } from './reservation-labels';
import type { LessonRef, Reservation } from './reservations-api';

const BFF = environment.bffBaseUrl;
const LIST_URL = `${BFF}/v1/reservations?lessonId=0f111111-1111-4111-8111-111111111108`;
const ME_URL = `${BFF}/v1/identidade/me`;
const RESOURCES_URL = `${BFF}/v1/resources`;
const CLASS_ID = '0d111111-1111-4111-8111-111111111103';
const CLASS_URL = `${BFF}/v1/classes/${CLASS_ID}`;

const LESSON: LessonRef = {
  id: '0f111111-1111-4111-8111-111111111108',
  date: '2026-12-03',
  timeSlotId: 'H',
};
const OWNER = 'b2d1c002-0000-4000-b000-000000000003';
const OTHER = '02111111-1111-4111-8111-111111111101';
const R1 = '0b111111-1111-4111-8111-111111111101';
const R2 = '0b111111-1111-4111-8111-111111111102';

function reservation(over: Partial<Reservation> = {}): Reservation {
  return {
    id: '11111111-1111-4111-8111-111111111150',
    professorId: OWNER,
    lessonId: LESSON.id,
    data: '2026-12-03',
    faixaId: 'H',
    purpose: 'Aula prática',
    resourceIds: [R1],
    status: 'ACTIVE',
    enabled: true,
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    ...over,
  };
}

const PROFESSOR: IdentityMe = { sub: OWNER, papeis: ['professor'], professorId: OWNER };
const COORDINATOR: IdentityMe = { sub: 'c', papeis: ['coordinator'], professorId: null };

const CATALOG = [
  { id: R1, code: 'PROJ-32-201', name: 'Projetor', active: true },
  { id: R2, code: 'NOTE-32-201', name: 'Notebook', active: true },
] as ResourceView[];

describe('LessonReservations', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<LessonReservations>;
  let compact$: BehaviorSubject<boolean>;
  let full$: BehaviorSubject<boolean>;
  let dialogResult: unknown;
  let opened: unknown[];

  beforeEach(() => {
    compact$ = new BehaviorSubject(false);
    full$ = new BehaviorSubject(true);
    dialogResult = true;
    opened = [];
    const bp = {
      isMatched: (q: string) => (q.includes('599') ? compact$.value : full$.value),
      observe: (value: string | readonly string[]) => {
        const q = Array.isArray(value) ? String(value[0]) : String(value);
        return (q.includes('599') ? compact$ : full$).pipe(
          map((matches) => ({ matches, breakpoints: {} })),
        ) as Observable<BreakpointState>;
      },
    } as unknown as BreakpointObserver;
    const dialog = {
      open: (component: unknown, config: { data?: unknown }) => {
        opened.push({ component, data: config.data });
        return { afterClosed: () => of(dialogResult) };
      },
    };

    TestBed.configureTestingModule({
      providers: [
        provideAnimationsAsync(),
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BreakpointObserver, useValue: bp },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function create(
    identity: IdentityMe | null = PROFESSOR,
    catalog: ResourceView[] | null = CATALOG,
  ): void {
    fixture = TestBed.createComponent(LessonReservations);
    fixture.componentRef.setInput('lesson', LESSON);
    fixture.detectChanges();
    const me = http.expectOne(ME_URL);
    if (identity) me.flush(identity);
    else me.flush({}, { status: 503, statusText: 'x' });
    const res = http.expectOne(RESOURCES_URL);
    if (catalog) res.flush(catalog);
    else res.flush({}, { status: 503, statusText: 'x' });
    // A lista só é pedida depois da identidade (o efeito roda na próxima detecção).
    fixture.detectChanges();
  }

  function flushList(items: Reservation[]): void {
    http.expectOne(LIST_URL).flush(items);
    fixture.detectChanges();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function button(label: string): HTMLButtonElement | undefined {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === label,
    );
  }

  it('carregando: skeleton e nada de vazio', () => {
    create();
    fixture.detectChanges();
    const req = http.expectOne(LIST_URL);
    expect(
      fixture.nativeElement.querySelector('[aria-label="Carregando reservas…"]'),
    ).not.toBeNull();
    expect(text()).not.toContain('Nenhuma reserva');
    req.flush([]);
  });

  it('lista ok: Recursos · Faixa · Finalidade · Situação, com o nome do catálogo', () => {
    create();
    flushList([reservation({ resourceIds: [R1, R2] })]);
    expect(text()).toContain('Recursos');
    expect(text()).toContain('PROJ-32-201 · Projetor, NOTE-32-201 · Notebook');
    expect(text()).toContain('Aula prática');
    expect(text()).toContain('Ativa');
    expect(text()).not.toContain('Sala');
  });

  it('catálogo fora: mostra os ids dos recursos', () => {
    create(PROFESSOR, null);
    flushList([reservation()]);
    expect(text()).toContain(R1);
  });

  it('sem reservas: estado vazio em pt-BR', () => {
    create();
    flushList([]);
    expect(text()).toContain('Nenhuma reserva para esta aula.');
  });

  it('dono vê Editar/Cancelar/Excluir; quem não é dono vê só a lista', () => {
    create();
    flushList([reservation(), reservation({ id: 'outra', professorId: OTHER })]);
    expect(fixture.nativeElement.querySelectorAll('.lr-actions').length).toBe(1);
  });

  it('coordenador (sem professorId): nenhuma ação', () => {
    create(COORDINATOR);
    flushList([reservation()]);
    expect(button('Editar')).toBeUndefined();
    expect(text()).not.toContain('Ações');
  });

  it('identidade indisponível: só a lista', () => {
    create(null);
    flushList([reservation()]);
    expect(button('Editar')).toBeUndefined();
  });

  it('cancelada: Editar e Cancelar desabilitados, Excluir continua', () => {
    create();
    flushList([reservation({ status: 'CANCELLED' })]);
    expect(text()).toContain('Cancelada');
    expect(button('Editar')?.disabled).toBe(true);
    expect(button('Cancelar')?.disabled).toBe(true);
    expect(button('Excluir')?.disabled).toBe(false);
  });

  it('editar: abre o diálogo com a reserva e o catálogo; salvo → aviso e recarga', () => {
    create();
    flushList([reservation()]);
    const saved = reservation({ purpose: 'Nova' });
    dialogResult = saved;
    button('Editar')!.click();
    expect(opened[0]).toMatchObject({ component: ReservationEditDialog });
    expect((opened[0] as { data: { resources: unknown } }).data.resources).toEqual(CATALOG);
    flushList([saved]);
    expect(text()).toContain('Reserva alterada.');
    expect(text()).toContain('Nova');
  });

  it('editar e desistir: recarrega sem aviso', () => {
    create();
    flushList([reservation()]);
    dialogResult = undefined;
    button('Editar')!.click();
    flushList([reservation()]);
    expect(text()).not.toContain('Reserva alterada.');
  });

  it('cancelar: confirma nomeando o objeto, PATCH só com status e a linha vira Cancelada', () => {
    create();
    flushList([reservation()]);
    button('Cancelar')!.click();
    const confirm = opened[0] as { data: { message: string } };
    expect(confirm.data.message).toContain('PROJ-32-201 · Projetor');
    expect(confirm.data.message).toContain('faixa H');
    const req = http.expectOne(`${BFF}/v1/reservations/${reservation().id}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'CANCELLED' });
    req.flush(reservation({ status: 'CANCELLED' }));
    flushList([reservation({ status: 'CANCELLED' })]);
    expect(text()).toContain('Reserva cancelada.');
    expect(button('Cancelar')?.disabled).toBe(true);
  });

  it('cancelar não confirmado: nada é enviado', () => {
    create();
    flushList([reservation()]);
    dialogResult = false;
    button('Cancelar')!.click();
    http.expectNone(`${BFF}/v1/reservations/${reservation().id}`);
  });

  it('já cancelada em outra aba: 409 FR-30 no banner e a lista recarrega', () => {
    create();
    flushList([reservation()]);
    button('Cancelar')!.click();
    http
      .expectOne(`${BFF}/v1/reservations/${reservation().id}`)
      .flush(
        { status: 409, code: 'FR-30', detail: 'A reserva já está cancelada.' },
        { status: 409, statusText: 'Conflict' },
      );
    flushList([reservation({ status: 'CANCELLED' })]);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'A reserva já está cancelada.',
    );
  });

  it('excluir: DELETE 204, aviso e a linha some', () => {
    create();
    flushList([reservation()]);
    button('Excluir')!.click();
    const req = http.expectOne(`${BFF}/v1/reservations/${reservation().id}`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    flushList([]);
    expect(text()).toContain('Reserva excluída.');
    expect(text()).toContain('Nenhuma reserva para esta aula.');
  });

  it('excluir: 404 → "A reserva não existe mais." e recarrega', () => {
    create();
    flushList([reservation()]);
    button('Excluir')!.click();
    http
      .expectOne(`${BFF}/v1/reservations/${reservation().id}`)
      .flush({ status: 404 }, { status: 404, statusText: 'Not Found' });
    flushList([]);
    expect(text()).toContain(GONE_MESSAGE);
  });

  it('403 do backend vira banner de recusa', () => {
    create();
    flushList([reservation()]);
    button('Excluir')!.click();
    http
      .expectOne(`${BFF}/v1/reservations/${reservation().id}`)
      .flush(
        { status: 403, detail: 'Só o professor dono pode alterar.' },
        { status: 403, statusText: 'Forbidden' },
      );
    flushList([reservation()]);
    expect(text()).toContain('Só o professor dono pode alterar.');
  });

  it('aluno: a seção não aparece e nem lista nem catálogo são pedidos', () => {
    fixture = TestBed.createComponent(LessonReservations);
    fixture.componentRef.setInput('lesson', LESSON);
    fixture.detectChanges();
    http.expectOne(ME_URL).flush({ sub: 's', papeis: ['student'], studentId: 's' });
    fixture.detectChanges();
    http.expectNone(LIST_URL);
    http.expectNone(RESOURCES_URL);
    expect(text()).not.toContain('Reservas da aula');
  });

  it('coordenador lê a lista (sem ações)', () => {
    create(COORDINATOR);
    flushList([reservation()]);
    expect(text()).toContain('Ativa');
  });

  it('401: limpa a sessão e vai para o login', () => {
    create();
    const session = TestBed.inject(AuthSession);
    const clear = vi.spyOn(session, 'clear');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    http.expectOne(LIST_URL).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(clear).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('503: banner de composição, nenhuma lista parcial e "Tentar novamente"', () => {
    create();
    http.expectOne(LIST_URL).flush({}, { status: 503, statusText: 'x' });
    fixture.detectChanges();
    expect(text()).toContain('Serviço de composição indisponível.');
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    button('Tentar novamente')!.click();
    flushList([reservation()]);
    expect(text()).not.toContain('Serviço de composição indisponível.');
    expect(text()).toContain('Ativa');
  });

  it('compact: lista de 2 linhas com "Mais ações" para o dono', () => {
    compact$.next(true);
    full$.next(false);
    create();
    flushList([reservation(), reservation({ id: 'outra', professorId: OTHER })]);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.lr-list__item').length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.lr-more').length).toBe(1);
    expect(text()).toContain('Faixa H · Ativa · Aula prática');
  });

  it('medium (<1280): ações atrás de "Mais ações"', () => {
    full$.next(false);
    create();
    flushList([reservation()]);
    expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
    expect(button('Editar')).toBeUndefined();
    expect(fixture.nativeElement.querySelectorAll('.lr-more').length).toBe(1);
  });

  describe('Nova reserva (3.2)', () => {
    const FUTURE: LessonRef = { ...LESSON, classId: CLASS_ID };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
    });

    afterEach(() => vi.useRealTimers());

    function openFor(lesson: LessonRef, identity: IdentityMe = PROFESSOR): void {
      fixture = TestBed.createComponent(LessonReservations);
      fixture.componentRef.setInput('lesson', lesson);
      fixture.detectChanges();
      http.expectOne(ME_URL).flush(identity);
      http.expectOne(RESOURCES_URL).flush(CATALOG);
      fixture.detectChanges();
    }

    it('professor da turma, aula futura: abre o diálogo com a aula fixa; criada → aviso e recarga', () => {
      dialogResult = reservation({ id: 'nova' });
      openFor(FUTURE);
      http.expectOne(CLASS_URL).flush({ id: CLASS_ID, professorId: OWNER });
      flushList([]);
      button('add Nova reserva')!.click();
      expect(opened[0]).toMatchObject({
        component: ReservationCreateDialog,
        data: { lesson: FUTURE },
      });
      flushList([reservation({ id: 'nova' })]);
      expect(text()).toContain('Reserva criada.');
    });

    it('fechou sem criar: sem aviso e sem recarga', () => {
      dialogResult = undefined;
      openFor(FUTURE);
      http.expectOne(CLASS_URL).flush({ id: CLASS_ID, professorId: OWNER });
      flushList([]);
      button('add Nova reserva')!.click();
      fixture.detectChanges();
      http.expectNone(LIST_URL);
      expect(text()).not.toContain('Reserva criada.');
    });

    it('professor de outra turma: sem botão', () => {
      openFor(FUTURE);
      http.expectOne(CLASS_URL).flush({ id: CLASS_ID, professorId: OTHER });
      flushList([]);
      expect(button('add Nova reserva')).toBeUndefined();
    });

    it('aula que já passou: sem botão', () => {
      openFor({ ...FUTURE, date: '2026-11-30' });
      http.expectOne(CLASS_URL).flush({ id: CLASS_ID, professorId: OWNER });
      http.expectOne((r) => r.url.endsWith('/v1/reservations')).flush([]);
      fixture.detectChanges();
      expect(button('add Nova reserva')).toBeUndefined();
    });

    it('turma não veio (403): sem botão e sem banner', () => {
      openFor(FUTURE);
      http.expectOne(CLASS_URL).flush({}, { status: 403, statusText: 'x' });
      flushList([]);
      expect(button('add Nova reserva')).toBeUndefined();
      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    });

    it('coordenador: não busca a turma e não vê o botão', () => {
      openFor(FUTURE, COORDINATOR);
      http.expectNone(CLASS_URL);
      flushList([]);
      expect(button('add Nova reserva')).toBeUndefined();
    });
  });
});
