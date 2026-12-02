import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { BehaviorSubject, Observable, map, of } from 'rxjs';
import { IdentityApi, type IdentityMe } from '../../../shell/identity-api';
import { ClassesApiService } from '../data/classes-api.service';
import {
  ClassItem,
  ClassPatchPayload,
  ClassReview,
  ClassReviewCreatePayload,
  ClassesLookups,
  StudentLookup,
} from '../data/classes.models';
import { ClassDetailPage } from './class-detail.page';

const SAMPLE_CLASS: ClassItem = {
  id: 'cls-1',
  enabled: true,
  courseId: 'crs-1',
  startDate: '2026-08-01',
  endDate: '2026-12-10',
  year: 2026,
  semester: 2,
  seats: 40,
  roomId: 'rm-1',
  professorId: 'prof-1',
  studentIds: ['stu-1'],
  code: 'SE-A',
  label: 'Eng. de Software',
  status: 'active',
  modality: 'presencial',
  averageRating: null,
};

const SAMPLE_STUDENTS: StudentLookup[] = [
  {
    id: 'stu-1',
    registration_number: '2024.1',
    name: 'Caio Mendes',
    email: 'caio@pucrs.br',
    enabled: true,
  },
  {
    id: 'stu-2',
    registration_number: '2024.2',
    name: 'Pedro Lima',
    email: 'pedro@pucrs.br',
    enabled: true,
  },
];

const SAMPLE_LOOKUPS: ClassesLookups = {
  courses: [{ id: 'crs-1', code: 'CS101', name: 'Eng. de Software' }],
  professors: [
    {
      _id: 'prof-1',
      employeeId: 'e-1',
      active: true,
      employeeName: 'Marina Silva',
    },
  ],
  rooms: [
    {
      id: 'rm-1',
      code: 'B201',
      name: 'Sala B201',
      building: '32',
      capacity: 40,
      active: true,
    },
  ],
};

const SAMPLE_REVIEWS: ClassReview[] = [
  {
    id: 'rev-1',
    enabled: true,
    classId: 'cls-1',
    ordinalRating: 'very_good',
    text: 'Excelente didática',
    createdAt: '2026-09-10T14:00:00Z',
  },
];

describe('ClassDetailPage & ClassEnrollmentsTab (Stories 1.3 & 1.4)', () => {
  let compact$: BehaviorSubject<boolean>;
  let identityMe$: BehaviorSubject<IdentityMe>;
  let patchedPayload: ClassPatchPayload | null;
  let createdReviewPayload: ClassReviewCreatePayload | null;

  beforeEach(async () => {
    sessionStorage.clear();
    compact$ = new BehaviorSubject(false);
    identityMe$ = new BehaviorSubject<IdentityMe>({
      sub: 'u-1',
      email: 'admin@pucrs.br',
      papeis: ['administrator'],
    });
    patchedPayload = null;
    createdReviewPayload = null;

    const bpObserver = {
      isMatched: (q: string) => (q.includes('599') ? compact$.value : true),
      observe: (value: string | readonly string[]) => {
        const q = Array.isArray(value) ? String(value[0]) : String(value);
        const src = q.includes('599') ? compact$ : new BehaviorSubject(true);
        return src.pipe(
          map((matches) => ({ matches, breakpoints: {} })),
        ) as Observable<BreakpointState>;
      },
      ngOnDestroy: () => undefined,
    } as BreakpointObserver;

    const apiStub = {
      getClass: () => of(SAMPLE_CLASS),
      loadLookups: () => of(SAMPLE_LOOKUPS),
      listStudents: () => of(SAMPLE_STUDENTS),
      patchClass: (_id: string, payload: ClassPatchPayload) => {
        patchedPayload = payload;
        return of({
          ...SAMPLE_CLASS,
          studentIds: payload.studentIds ?? SAMPLE_CLASS.studentIds,
        });
      },
      deleteClass: () => of(undefined),
      listReviews: () => of(SAMPLE_REVIEWS),
      createReview: (_classId: string, payload: ClassReviewCreatePayload) => {
        createdReviewPayload = payload;
        return of({
          id: 'rev-new',
          enabled: true,
          classId: 'cls-1',
          ordinalRating: payload.ordinalRating,
          text: payload.text ?? null,
          createdAt: '2026-09-12T10:00:00Z',
        });
      },
      patchReview: () => of(SAMPLE_REVIEWS[0]),
      deleteReview: () => of(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [ClassDetailPage],
      providers: [
        provideAnimationsAsync(),
        provideRouter([]),
        { provide: BreakpointObserver, useValue: bpObserver },
        { provide: ClassesApiService, useValue: apiStub },
        { provide: IdentityApi, useValue: { me: () => identityMe$.asObservable() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'cls-1' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('shows Figma turma summary chips, all 3 R07/R08 tabs, and compact back link', () => {
    const fixture = TestBed.createComponent(ClassDetailPage);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Turma SE-A — Eng. de Software');
    expect(el.textContent).toContain('Período 2026/2');
    expect(el.textContent).toContain('Sala padrão B201');
    expect(el.textContent).toContain('Vagas 40');
    expect(el.textContent).toContain('Prof. Marina Silva');
    expect(el.textContent).not.toContain('Avaliações da turma');

    const tabLabels = Array.from(el.querySelectorAll('[role="tab"]')).map((t) =>
      t.textContent?.trim(),
    );
    expect(tabLabels).toEqual([
      'Alunos matriculados',
      'Aulas',
      'Reservas',
      'Avaliações',
    ]);

    compact$.next(true);
    fixture.detectChanges();
    expect(el.textContent).toContain('Voltar para Turmas');
  });

  it('associates an existing Student via picker without any "Novo aluno" CTA and preserves tab state across viewport change', () => {
    const fixture = TestBed.createComponent(ClassDetailPage);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Caio Mendes');

    const openPickerBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Associar aluno existente'),
    );
    expect(openPickerBtn).toBeDefined();
    openPickerBtn!.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Escolher aluno já cadastrado');
    expect(el.textContent).toContain('Pedro Lima');

    const associateBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Associar',
    );
    expect(associateBtn).toBeDefined();
    associateBtn!.click();
    fixture.detectChanges();

    expect(patchedPayload).toEqual({ studentIds: ['stu-1', 'stu-2'] });
    expect(fixture.componentInstance.classItem()?.studentIds).toEqual([
      'stu-1',
      'stu-2',
    ]);

    fixture.componentInstance.onTabIndexChange(2);
    compact$.next(true);
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedTabIndex()).toBe(2);
  });

  it('asks confirmation before disassociating an enrolled student', () => {
    const dialog = TestBed.inject(MatDialog);
    let confirmOpened = false;
    dialog.open = (() => {
      confirmOpened = true;
      return { afterClosed: () => of(true) } as MatDialogRef<unknown>;
    }) as typeof dialog.open;

    const fixture = TestBed.createComponent(ClassDetailPage);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const unlinkBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Desassociar',
    );
    expect(unlinkBtn).toBeDefined();
    unlinkBtn!.click();
    fixture.detectChanges();

    expect(confirmOpened).toBe(true);
    expect(patchedPayload).toEqual({ studentIds: [] });
  });

  it('hides Associar aluno existente, Desassociar, and classmates roster (LGPD) for student role', () => {
    identityMe$.next({
      sub: 'u-stu',
      email: 'student@pucrs.br',
      papeis: ['student'],
    });

    const fixture = TestBed.createComponent(ClassDetailPage);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(buttons).not.toContain('Associar aluno existente');
    expect(buttons).not.toContain('Desassociar');
    expect(el.textContent).toContain('Lista de colegas protegida pela LGPD.');
    expect(el.textContent).not.toContain('Caio Mendes');
  });

  it('allows professor role to read roster without management actions', () => {
    identityMe$.next({
      sub: 'u-prof',
      email: 'prof@pucrs.br',
      papeis: ['professor'],
    });

    const fixture = TestBed.createComponent(ClassDetailPage);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(buttons).not.toContain('Associar aluno existente');
    expect(buttons).not.toContain('Desassociar');
    expect(el.textContent).toContain('Caio Mendes');
  });

  it('shows anonymous reviews in Avaliações tab, hiding Nova avaliação for coordinator and allowing enrolled student to submit', () => {
    identityMe$.next({
      sub: 'u-coord',
      email: 'coordinator@pucrs.br',
      papeis: ['coordinator'],
    });

    const coordFixture = TestBed.createComponent(ClassDetailPage);
    coordFixture.detectChanges();
    coordFixture.componentInstance.onTabIndexChange(3);
    coordFixture.detectChanges();

    const coordEl = coordFixture.nativeElement as HTMLElement;
    expect(coordEl.textContent).toContain('Excelente didática');
    expect(
      Array.from(coordEl.querySelectorAll('button')).map((b) =>
        b.textContent?.trim(),
      ),
    ).not.toContain('Nova avaliação');

    identityMe$.next({
      sub: 'stu-1',
      email: 'student@pucrs.br',
      papeis: ['student'],
    });

    const stuFixture = TestBed.createComponent(ClassDetailPage);
    stuFixture.detectChanges();
    stuFixture.componentInstance.onTabIndexChange(3);
    stuFixture.detectChanges();

    const stuEl = stuFixture.nativeElement as HTMLElement;
    const newReviewBtn = Array.from(stuEl.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Nova avaliação',
    );
    expect(newReviewBtn).toBeDefined();
    newReviewBtn!.click();
    stuFixture.detectChanges();

    const submitBtn = Array.from(stuEl.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Enviar avaliação',
    );
    expect(submitBtn).toBeDefined();
    submitBtn!.click();
    stuFixture.detectChanges();

    expect(createdReviewPayload).toEqual({
      ordinalRating: 'very_good',
      text: null,
    });
  });
});
