import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthSession } from '../../shell/auth-session';
import type { IdentityMe } from '../../shell/identity-api';
import type { Lesson } from '../ux-class-lessons/data/lessons.models';
import type { ClassItem } from '../ux-classes/data/classes.models';
import {
  CREATED_MESSAGE,
  ClassReservationsTab,
  INVALID_WEEK_MESSAGE,
} from './class-reservations-tab';
import { ReservationCreateDialog } from './reservation-create.dialog';
import type { Reservation } from './reservations-api';

const BFF = environment.bffBaseUrl;
const CLASS_ID = '0d111111-1111-4111-8111-111111111103';
const OWNER = 'b2d1c002-0000-4000-b000-000000000003';
const LESSONS_URL = `${BFF}/v1/lessons?classId=${CLASS_ID}`;
const ME_URL = `${BFF}/v1/identidade/me`;
const listUrl = (lessonId: string) => `${BFF}/v1/reservations?lessonId=${lessonId}`;

const CLASS = {
  id: CLASS_ID,
  professorId: OWNER,
  startDate: '2026-08-03',
  endDate: '2026-12-12',
} as ClassItem;

function lesson(id: string, date: string, timeSlotId: string): Lesson {
  return {
    id,
    classId: CLASS_ID,
    date,
    timeSlotId,
    modality: 'IN_PERSON',
    hasAssessment: false,
    enabled: true,
    topics: [],
  } as Lesson;
}

/** Semana de 30/11 (a de "hoje" = 02/12/2026). */
const L1 = lesson('l1', '2026-11-30', 'C');
const L2 = lesson('l2', '2026-12-02', 'H');
const L3 = lesson('l3', '2026-12-09', 'C');

function reservation(
  id: string,
  resourceIds: string[],
  status: 'ACTIVE' | 'CANCELLED' = 'ACTIVE',
): Reservation {
  return {
    id,
    professorId: OWNER,
    lessonId: 'x',
    data: '',
    faixaId: 'C',
    resourceIds,
    status,
    enabled: true,
    createdAt: '',
    updatedAt: '',
  };
}

const PROFESSOR: IdentityMe = { sub: OWNER, papeis: ['professor'], professorId: OWNER };
const COORDINATOR: IdentityMe = { sub: 'c', papeis: ['coordinator'] };
const STUDENT: IdentityMe = { sub: 's', papeis: ['student'], studentId: 's' };

describe('ClassReservationsTab', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ClassReservationsTab>;
  let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let compact$: BehaviorSubject<boolean>;
  let dialogResult: unknown;
  let opened: unknown[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
    params$ = new BehaviorSubject(convertToParamMap({ aba: 'reservas' }));
    compact$ = new BehaviorSubject(false);
    dialogResult = undefined;
    opened = [];
    const bp = {
      isMatched: () => compact$.value,
      observe: () =>
        compact$.pipe(
          map((matches) => ({ matches, breakpoints: {} })),
        ) as Observable<BreakpointState>,
    } as unknown as BreakpointObserver;
    TestBed.configureTestingModule({
      providers: [
        provideAnimationsAsync(),
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BreakpointObserver, useValue: bp },
        { provide: ActivatedRoute, useValue: { queryParamMap: params$, snapshot: {} } },
        {
          provide: MatDialog,
          useValue: {
            open: (component: unknown, config: { data?: unknown }) => {
              opened.push({ component, data: config.data });
              return { afterClosed: () => of(dialogResult) };
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  function create(identity: IdentityMe | null, lessons: Lesson[] | 'error503'): void {
    fixture = TestBed.createComponent(ClassReservationsTab);
    fixture.componentRef.setInput('classItem', CLASS);
    fixture.detectChanges();
    const me = http.expectOne(ME_URL);
    if (identity) me.flush(identity);
    else me.flush({}, { status: 503, statusText: 'x' });
    const req = http.expectOne(LESSONS_URL);
    if (lessons === 'error503') req.flush({}, { status: 503, statusText: 'x' });
    else req.flush(lessons);
    fixture.detectChanges();
  }

  function flushWeek(map: Record<string, Reservation[]>): void {
    for (const [id, items] of Object.entries(map)) {
      http.expectOne(listUrl(id)).flush(items);
    }
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find(
      (b) => b.textContent?.trim().endsWith(label) || b.getAttribute('aria-label') === label,
    );

  it('carregando: skeleton enquanto as aulas não chegam', () => {
    fixture = TestBed.createComponent(ClassReservationsTab);
    fixture.componentRef.setInput('classItem', CLASS);
    fixture.detectChanges();
    expect(el().querySelector('[aria-label="Carregando reservas do período…"]')).not.toBeNull();
    http.expectOne(ME_URL).flush(PROFESSOR);
    http.expectOne(LESSONS_URL).flush([]);
  });

  it('semana de hoje: grade com Sem aula / Sem reserva / Reservada e só as aulas da semana consultadas', () => {
    create(PROFESSOR, [L1, L2, L3]);
    flushWeek({
      l1: [
        reservation('r1', ['a', 'b']),
        reservation('r2', ['b', 'c']),
        reservation('r3', ['d'], 'CANCELLED'),
      ],
      l2: [reservation('r4', ['a'], 'CANCELLED')],
    });
    http.expectNone(listUrl('l3'));
    expect(text()).toContain('Semana 30/11 – 05/12');
    expect(text()).toContain('Seg 30/11');
    expect(text()).not.toContain('Dom');
    const reserved = el().querySelector(
      'a[aria-label="Segunda 30/11, faixa C: aula com 3 recursos reservados"]',
    );
    expect(reserved?.textContent).toContain('Reservada · 3 recursos');
    expect(reserved?.getAttribute('href')).toBe(`/turmas/${CLASS_ID}/aulas/l1`);
    const free = el().querySelector('a[aria-label="Quarta 02/12, faixa H: aula sem reserva"]');
    expect(free?.textContent).toContain('Sem reserva');
    expect(el().querySelectorAll('tbody tr').length).toBe(15);
    expect(el().querySelectorAll('tbody a').length).toBe(2);
    expect(text()).not.toMatch(/Sala/);
  });

  it('semana sem aulas: vazio, navegação ativa e nenhuma chamada a reservations', () => {
    create(PROFESSOR, [L3]);
    expect(text()).toContain('Nenhuma aula da turma nesta semana.');
    expect(button('Próxima semana')?.disabled).toBe(false);
  });

  it('link direto com semana válida', () => {
    params$.next(convertToParamMap({ aba: 'reservas', semana: '2026-12-07' }));
    create(PROFESSOR, [L1, L3]);
    flushWeek({ l3: [] });
    expect(text()).toContain('Semana 07/12 – 12/12');
    expect(button('Próxima semana')?.disabled).toBe(true);
  });

  it('semana inválida ou fora do período: avisa e mostra a semana de hoje', () => {
    params$.next(convertToParamMap({ aba: 'reservas', semana: '2027-03-01' }));
    create(PROFESSOR, [L1]);
    flushWeek({ l1: [] });
    expect(text()).toContain(INVALID_WEEK_MESSAGE);
    expect(text()).toContain('Semana 30/11 – 05/12');
  });

  it('navegar: Próxima semana põe a segunda-feira seguinte na URL (merge com aba)', () => {
    create(PROFESSOR, [L1]);
    flushWeek({ l1: [] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    button('Próxima semana')!.click();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { semana: '2026-12-07' },
        queryParamsHandling: 'merge',
      }),
    );
  });

  it('Nova reserva: professor da turma abre o nosso diálogo com as aulas da turma; criada → aviso e recarga', () => {
    dialogResult = reservation('r1', ['a']);
    create(PROFESSOR, [L1, L3]);
    flushWeek({ l1: [] });
    button('Nova reserva')!.click();
    fixture.detectChanges();
    expect(opened[0]).toMatchObject({
      component: ReservationCreateDialog,
      data: { lessons: [L1, L3] },
    });
    flushWeek({ l1: [reservation('r1', ['a'])] });
    expect(text()).toContain(CREATED_MESSAGE);
    expect(text()).toContain('Reservada · 1 recurso');
  });

  it('coordenador: grade com reservas, sem Nova reserva', () => {
    create(COORDINATOR, [L1]);
    flushWeek({ l1: [reservation('r1', ['a'])] });
    expect(button('Nova reserva')).toBeUndefined();
    expect(text()).toContain('Reservada · 1 recurso');
  });

  it('aluno: só Com aula / Sem aula, sem chamar reservations e sem erro', () => {
    create(STUDENT, [L1, L2]);
    http.expectNone(listUrl('l1'));
    expect(text()).toContain('Com aula');
    expect(text()).not.toContain('Sem reserva');
    expect(el().querySelector('[role="alert"]')).toBeNull();
  });

  it('503: banner de composição, sem grade, e Tentar novamente recarrega', () => {
    create(PROFESSOR, 'error503');
    expect(text()).toContain('Serviço de composição indisponível.');
    expect(el().querySelector('table')).toBeNull();
    button('Tentar novamente')!.click();
    http.expectOne(LESSONS_URL).flush([L1]);
    fixture.detectChanges();
    flushWeek({ l1: [] });
    expect(text()).toContain('Sem reserva');
  });

  it('401 nas reservas: limpa a sessão e vai para o login', () => {
    const clear = vi.spyOn(TestBed.inject(AuthSession), 'clear');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    create(PROFESSOR, [L1]);
    http.expectOne(listUrl('l1')).flush({}, { status: 401, statusText: 'x' });
    expect(clear).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('compact: lista por dia só com as faixas que têm aula', () => {
    compact$.next(true);
    create(PROFESSOR, [L1, L2]);
    flushWeek({ l1: [reservation('r1', ['a'])], l2: [] });
    expect(el().querySelector('table')).toBeNull();
    const days = Array.from(el().querySelectorAll('.cr-agenda__day h3')).map((h) => h.textContent);
    expect(days).toEqual(['Segunda 30/11', 'Quarta 02/12']);
    expect(text()).toContain('Faixa C');
    expect(text()).toContain('Reservada · 1 recurso');
  });
});
