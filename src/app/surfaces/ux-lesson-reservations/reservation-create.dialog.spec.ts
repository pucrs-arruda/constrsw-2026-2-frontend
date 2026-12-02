import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthSession } from '../../shell/auth-session';
import type { ResourceView } from '../ux-resources/resources-api';
import {
  NO_FUTURE_LESSONS,
  ReservationCreateDialog,
  type ReservationCreateData,
  futureLessons,
} from './reservation-create.dialog';
import { NOT_YOUR_LESSON, PROFESSOR_INACTIVE } from './reservation-labels';
import type { LessonRef, Reservation } from './reservations-api';

const BFF = environment.bffBaseUrl;
const RESOURCES_URL = `${BFF}/v1/resources`;
const POST_URL = `${BFF}/v1/reservations`;
const occupancyUrl = (l: LessonRef) =>
  `${BFF}/v1/reservations/ocupacao?data=${l.date}&faixaId=${l.timeSlotId}`;

const R1 = '0b111111-1111-4111-8111-111111111101';
const R2 = '0b111111-1111-4111-8111-111111111102';
const R3 = '0b111111-1111-4111-8111-111111111103';
const CATALOG = [
  { id: R1, code: 'PROJ-32-201', name: 'Projetor', active: true },
  { id: R2, code: 'NOTE-32-201', name: 'Notebook', active: true },
  { id: R3, code: 'MIC-32-301', name: 'Microfone', active: false },
] as ResourceView[];

/** "Hoje" = 02/12/2026 (quarta). */
const PAST: LessonRef = { id: 'past', date: '2026-11-30', timeSlotId: 'C' };
const TUE_D: LessonRef = { id: 'tue-d', date: '2026-12-08', timeSlotId: 'D' };
const TUE_C: LessonRef = { id: 'tue-c', date: '2026-12-08', timeSlotId: 'C' };
const TODAY_P: LessonRef = { id: 'today-p', date: '2026-12-02', timeSlotId: 'P' };

function created(over: Partial<Reservation> = {}): Reservation {
  return {
    id: 'new',
    professorId: 'p',
    lessonId: TUE_C.id,
    data: TUE_C.date,
    faixaId: TUE_C.timeSlotId,
    resourceIds: [R1],
    status: 'ACTIVE',
    enabled: true,
    createdAt: '',
    updatedAt: '',
    ...over,
  };
}

function problem(title: string, detail: string) {
  return { type: 'about:blank', title, status: 409, detail, code: 'FR-23' };
}

describe('futureLessons', () => {
  it('tira as aulas passadas e ordena por data e faixa (P por último)', () => {
    expect(futureLessons([TUE_D, PAST, TUE_C, TODAY_P], '2026-12-02').map((l) => l.id)).toEqual([
      'today-p',
      'tue-c',
      'tue-d',
    ]);
  });
});

describe('ReservationCreateDialog', () => {
  let http: HttpTestingController;
  let closed: unknown;
  let fixture: ComponentFixture<ReservationCreateDialog>;
  let dialog: ReservationCreateDialog;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  function open(data: ReservationCreateData, catalog: ResourceView[] | 'error503' = CATALOG) {
    closed = 'aberto';
    TestBed.configureTestingModule({
      providers: [
        provideAnimationsAsync(),
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        {
          provide: MatDialogRef,
          useValue: { close: (v: unknown) => (closed = v), disableClose: false },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReservationCreateDialog);
    dialog = fixture.componentInstance;
    fixture.detectChanges();
    const res = http.expectOne(RESOURCES_URL);
    if (catalog === 'error503') res.flush({}, { status: 503, statusText: 'x' });
    else res.flush(catalog);
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const saveButton = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Salvar reserva'),
    ) as HTMLButtonElement;

  function occupancy(lesson: LessonRef, resourceIds: string[]): void {
    http.expectOne(occupancyUrl(lesson)).flush(
      resourceIds.map((resourceId) => ({
        reservationId: 'x',
        professorId: 'y',
        lessonId: 'z',
        resourceId,
      })),
    );
    fixture.detectChanges();
  }

  function submit(): void {
    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('aula fixa (detalhe da Aula): sem select, data e faixa por extenso, ocupados desabilitados', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, [R2]);
    expect(
      fixture.nativeElement.querySelector('mat-select[formcontrolname="lessonId"]'),
    ).toBeNull();
    expect(text()).toContain('Terça 08/12 · Faixa C');
    expect(dialog.resourceOptions()).toEqual([
      { id: R1, label: 'PROJ-32-201 · Projetor', occupied: false },
      { id: R2, label: 'NOTE-32-201 · Notebook', occupied: true },
    ]);
    expect(text()).not.toMatch(/Sala/);
  });

  it('aba: select só com aulas de hoje em diante; a ocupação vem ao escolher a aula', () => {
    open({ lessons: [PAST, TUE_D, TUE_C] });
    expect(dialog.lessonOptions.map((o) => o.label)).toEqual([
      'Ter 08/12 · Faixa C',
      'Ter 08/12 · Faixa D',
    ]);
    http.expectNone((r) => r.url.includes('ocupacao'));
    dialog.form.controls.lessonId.setValue(TUE_D.id);
    occupancy(TUE_D, []);
    expect(text()).toContain('Terça 08/12 · Faixa D');
  });

  it('sem aulas futuras: aviso e Salvar desabilitado', () => {
    open({ lessons: [PAST] });
    expect(text()).toContain(NO_FUTURE_LESSONS);
    expect(saveButton().disabled).toBe(true);
  });

  it('aba: trocar para uma aula em que o recurso escolhido está ocupado tira o recurso e avisa', () => {
    open({ lessons: [TUE_C, TUE_D] });
    dialog.form.controls.lessonId.setValue(TUE_C.id);
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R1, R2]);
    dialog.form.controls.lessonId.setValue(TUE_D.id);
    occupancy(TUE_D, [R1]);
    expect(dialog.form.controls.resourceIds.value).toEqual([R2]);
    expect(text()).toContain('Saiu da seleção (reservado nesta faixa): PROJ-32-201 · Projetor.');
    dialog.form.controls.lessonId.setValue(TUE_C.id);
    occupancy(TUE_C, []);
    expect(text()).not.toContain('Saiu da seleção');
  });

  it('caminho feliz: POST com data e faixa da aula, finalidade sem espaços; 201 fecha com a reserva', () => {
    open({ lessons: [TUE_C] });
    dialog.form.controls.lessonId.setValue(TUE_C.id);
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R1, R2]);
    dialog.form.controls.purpose.setValue('  Aula prática  ');
    submit();
    const req = http.expectOne(POST_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      lessonId: TUE_C.id,
      data: '2026-12-08',
      faixaId: 'C',
      resourceIds: [R1, R2],
      purpose: 'Aula prática',
    });
    req.flush(created({ resourceIds: [R1, R2] }), { status: 201, statusText: 'Created' });
    expect(closed).toMatchObject({ id: 'new' });
  });

  it('finalidade vazia não é enviada', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R1]);
    dialog.form.controls.purpose.setValue('   ');
    submit();
    const req = http.expectOne(POST_URL);
    expect(req.request.body).not.toHaveProperty('purpose');
    req.flush(created(), { status: 201, statusText: 'Created' });
  });

  it('validação: sem recurso ou finalidade > 255 não envia', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    submit();
    expect(text()).toContain('Escolha ao menos um recurso.');
    dialog.form.controls.resourceIds.setValue([R1]);
    dialog.form.controls.purpose.setValue('x'.repeat(256));
    submit();
    expect(text()).toContain('Use até 255 caracteres.');
    http.expectNone(POST_URL);
  });

  it('corrida FR-23: banner com o nome do recurso, formulário mantido, recurso ocupado desabilitado e fora da seleção', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R1, R2]);
    dialog.form.controls.purpose.setValue('Aula prática');
    submit();
    http
      .expectOne(POST_URL)
      .flush(
        problem(
          'Resource ocupado',
          `Resource(s) ${R1} já reservado(s) em 2026-12-08 faixa C (RN-05).`,
        ),
        {
          status: 409,
          statusText: 'Conflict',
        },
      );
    fixture.detectChanges();
    expect(text()).toContain('Recurso já reservado nesta data e faixa: PROJ-32-201 · Projetor.');
    expect(text()).not.toContain(R1);
    expect(closed).toBe('aberto');
    occupancy(TUE_C, [R1]);
    expect(dialog.form.controls.resourceIds.value).toEqual([R2]);
    expect(dialog.form.controls.purpose.value).toBe('Aula prática');
    expect(dialog.resourceOptions().find((o) => o.id === R1)?.occupied).toBe(true);
  });

  it('corrida: recurso inativo ao salvar → "Recurso indisponível"', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R2]);
    submit();
    http
      .expectOne(POST_URL)
      .flush(problem('Resource inativo', `O Resource ${R2} está inativo (RN-06).`), {
        status: 409,
        statusText: 'Conflict',
      });
    fixture.detectChanges();
    expect(text()).toContain('Recurso indisponível: NOTE-32-201 · Notebook. Escolha outro.');
    occupancy(TUE_C, []);
  });

  it.each([
    ['Professor fora da Lesson', NOT_YOUR_LESSON],
    ['Lesson incoerente', NOT_YOUR_LESSON],
    ['Professor inativo', PROFESSOR_INACTIVE],
  ])('recusa "%s" → texto da tela, sem UUID', (title, message) => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R1]);
    submit();
    http.expectOne(POST_URL).flush(problem(title, `O professor ${R3} ... (RN-04).`), {
      status: 409,
      statusText: 'Conflict',
    });
    fixture.detectChanges();
    expect(text()).toContain(message);
    expect(text()).not.toContain(R3);
    occupancy(TUE_C, []);
  });

  it('403 sem title conhecido: mensagem do BffClient', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    dialog.form.controls.resourceIds.setValue([R1]);
    submit();
    http
      .expectOne(POST_URL)
      .flush(
        { title: 'Forbidden', status: 403, detail: 'Só o professor pode criar reservas.' },
        { status: 403, statusText: 'Forbidden' },
      );
    fixture.detectChanges();
    expect(text()).toContain('Só o professor pode criar reservas.');
    occupancy(TUE_C, []);
  });

  it('ocupação fora (503): todos os ativos habilitados', () => {
    open({ lesson: TUE_C });
    http.expectOne(occupancyUrl(TUE_C)).flush({}, { status: 503, statusText: 'x' });
    fixture.detectChanges();
    expect(dialog.resourceOptions().every((o) => !o.occupied)).toBe(true);
    expect(saveButton().disabled).toBe(false);
  });

  it('recursos fora (503): banner de composição e Salvar desabilitado', () => {
    open({ lesson: TUE_C }, 'error503');
    occupancy(TUE_C, []);
    expect(text()).toContain('Serviço de composição indisponível.');
    expect(saveButton().disabled).toBe(true);
  });

  it('401 no POST: limpa a sessão, fecha e vai para o login', () => {
    open({ lesson: TUE_C });
    occupancy(TUE_C, []);
    const clear = vi.spyOn(TestBed.inject(AuthSession), 'clear');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    dialog.form.controls.resourceIds.setValue([R1]);
    submit();
    http.expectOne(POST_URL).flush({}, { status: 401, statusText: 'x' });
    expect(clear).toHaveBeenCalled();
    expect(closed).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
