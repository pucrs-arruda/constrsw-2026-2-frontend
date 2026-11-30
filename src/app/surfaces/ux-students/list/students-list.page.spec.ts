import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { StudentView } from '../data/students.models';
import { StudentsListPage, classesSummary } from './students-list.page';

const ME_URL = `${environment.bffBaseUrl}/v1/identidade/me`;
const LIST_URL = `${environment.bffBaseUrl}/v1/students`;

const SAMPLE: StudentView[] = [
  {
    id: 'st-1',
    enabled: true,
    registration_number: '24100123',
    name: 'Caio Mendes',
    email: 'caio@edu.pucrs.br',
    birth_date: '2004-03-15',
    phone: null,
    honors: null,
    classes: [
      {
        id: 'c-1',
        courseId: 'co-1',
        startDate: '2026-08-03',
        endDate: '2026-12-12',
        year: 2026,
        semester: 2,
        seats: 40,
        roomId: 'r-1',
        professorId: 'p-1',
        studentIds: ['st-1'],
        code: 'SE-A',
        label: 'Soft Eng A',
        status: 'active',
      },
    ],
  },
  {
    id: 'st-2',
    enabled: true,
    registration_number: '23200456',
    name: 'Ana Souza',
    email: 'ana@edu.pucrs.br',
    birth_date: '2003-07-01',
    phone: '+5551999998888',
    honors: 'magna cum laude',
    classes: [],
  },
];

describe('StudentsListPage', () => {
  let http: HttpTestingController;
  let compact$: BehaviorSubject<boolean>;

  beforeEach(async () => {
    compact$ = new BehaviorSubject(false);
    const bpObserver = {
      isMatched: (query: string) => (query.includes('599') ? compact$.value : true),
      observe: (value: string | readonly string[]) => {
        const query = Array.isArray(value) ? String(value[0]) : String(value);
        const source = query.includes('599') ? compact$ : new BehaviorSubject(true);
        return source.pipe(
          map((matches) => ({ matches, breakpoints: {} })),
        ) as Observable<BreakpointState>;
      },
      ngOnDestroy: () => undefined,
    } as unknown as BreakpointObserver;

    await TestBed.configureTestingModule({
      imports: [StudentsListPage],
      providers: [
        provideAnimationsAsync(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BreakpointObserver, useValue: bpObserver },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(options: { papeis?: string[]; list?: StudentView[] | 'error503' } = {}) {
    const fixture = TestBed.createComponent(StudentsListPage);
    fixture.detectChanges();
    http.expectOne(ME_URL).flush({ sub: 'u', email: 'u@pucrs.br', papeis: options.papeis ?? [] });
    const list = http.expectOne(LIST_URL);
    if (options.list === 'error503') {
      list.flush(
        { type: 'about:blank', title: 'x', status: 503, detail: 'x', code: 'BFF-DEPENDENCY' },
        { status: 503, statusText: 'Service Unavailable' },
      );
    } else {
      list.flush(options.list ?? SAMPLE);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('lists students with the semester classes from the BFF composition', async () => {
    const el = (await render()).nativeElement as HTMLElement;
    expect(el.textContent).toContain('Caio Mendes');
    expect(el.textContent).toContain('24100123');
    expect(el.textContent).toContain('SE-A · Soft Eng A');
    expect(el.textContent).toContain('Nenhuma');
  });

  it('hides write actions for read-only roles', async () => {
    const el = (await render({ papeis: ['student'] })).nativeElement as HTMLElement;
    expect(el.querySelector('.students-list__fab')).toBeNull();
    expect(el.textContent).not.toContain('Editar');
  });

  it('offers Novo aluno and row edit for administrator/coordinator', async () => {
    const el = (await render({ papeis: ['coordinator'] })).nativeElement as HTMLElement;
    expect(el.querySelector('.students-list__fab')?.textContent).toContain('Novo aluno');
    expect(el.textContent).toContain('Editar');
  });

  it('shows the composition banner and no partial list on 503', async () => {
    const el = (await render({ list: 'error503' })).nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Serviço de composição indisponível.',
    );
    expect(el.textContent).toContain('Lista indisponível.');
    expect(el.textContent).not.toContain('Caio Mendes');
  });

  it('shows the pt-BR empty state', async () => {
    const el = (await render({ list: [] })).nativeElement as HTMLElement;
    expect(el.textContent).toContain('Nenhum aluno cadastrado ainda.');
  });

  it('filters by name, matrícula or e-mail on the client', async () => {
    const fixture = await render();
    fixture.componentInstance.onSearchInput('ana@');
    expect(fixture.componentInstance.filteredRows().map((r) => r.id)).toEqual(['st-2']);
  });

  it('turns into a 2-line list with Mais ações in compact', async () => {
    compact$.next(true);
    const el = (await render({ papeis: ['administrator'] })).nativeElement as HTMLElement;
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelectorAll('.rdt-list__item').length).toBe(2);
    expect(el.textContent).toContain('Mais ações');
  });
});

describe('classesSummary', () => {
  it('names up to two classes and counts beyond that', () => {
    const many = { ...SAMPLE[0]!, classes: [1, 2, 3].map(() => SAMPLE[0]!.classes[0]!) };
    expect(classesSummary(many)).toBe('3 turmas');
    expect(classesSummary(SAMPLE[1]!)).toBe('Nenhuma');
  });
});
