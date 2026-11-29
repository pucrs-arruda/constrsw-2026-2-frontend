import {
  composeMyLessons,
  todayInSaoPaulo,
  type ReadClass,
  type ReadCourse,
  type ReadLesson,
  type ReadRoom,
} from './my-lessons.compose';

const CLASS_A: ReadClass = {
  id: 'class-a',
  courseId: 'course-1',
  code: 'SE-A',
  label: 'Soft Eng A',
  year: 2026,
  semester: 2,
};

const COURSE: ReadCourse = {
  id: 'course-1',
  code: '4646B',
  name: 'Construção de Software',
  syllabusItems: [
    { id: 'item-2', kind: 'CONTENT', statement: 'Contrato OpenAPI', order: 2 },
    { id: 'item-1', kind: 'CONTENT', statement: 'Arquitetura em malha', order: 1 },
    { id: 'item-x', kind: 'CONTENT', statement: 'Removido', order: 3, enabled: false },
  ],
};

function lesson(partial: Partial<ReadLesson>): ReadLesson {
  return {
    id: 'l',
    classId: 'class-a',
    date: '2026-11-24',
    timeSlotId: 'M',
    modality: 'IN_PERSON',
    hasAssessment: false,
    effectiveRoomId: 'room-b202',
    topics: [],
    ...partial,
  };
}

function compose(lessons: ReadLesson[], rooms: [string, ReadRoom | null][] = []) {
  return composeMyLessons({
    classes: [CLASS_A],
    lessonsByClass: new Map([['class-a', lessons]]),
    coursesById: new Map([['course-1', COURSE]]),
    roomsById: new Map(rooms),
    today: '2026-11-25',
  });
}

describe('composeMyLessons', () => {
  it('shows only the effective room code, never the class default room (FR-18)', () => {
    const view = compose(
      [lesson({ id: 'l1', effectiveRoomId: 'room-b202' })],
      [['room-b202', { id: 'room-b202', code: 'B202' }]],
    );
    expect(view.lessons[0]!.roomLabel).toBe('Sala efetiva B202');
  });

  it('labels remote lessons as Remoto', () => {
    const view = compose([lesson({ modality: 'REMOTE', effectiveRoomId: undefined })]);
    expect(view.lessons[0]!.roomLabel).toBe('Remoto');
    expect(view.lessons[0]!.remote).toBe(true);
  });

  it('builds the topic from own statement or the syllabus item, in topic order', () => {
    const view = compose([
      lesson({
        topics: [
          { id: 't2', order: 2, statement: 'Exercício guiado' },
          { id: 't1', order: 1, syllabusItemId: 'item-1' },
        ],
      }),
    ]);
    expect(view.lessons[0]!.title).toBe('Arquitetura em malha · Exercício guiado');
  });

  it('falls back to a placeholder title when the lesson has no topics', () => {
    expect(compose([lesson({ topics: [] })]).lessons[0]!.title).toBe('Tópico a definir');
  });

  it('sorts by date then canonical slot order and flags past lessons', () => {
    const view = compose([
      lesson({ id: 'late', date: '2026-11-26', timeSlotId: 'N' }),
      lesson({ id: 'early', date: '2026-11-26', timeSlotId: 'B' }),
      lesson({ id: 'past', date: '2026-11-20', timeSlotId: 'P' }),
    ]);
    expect(view.lessons.map((l) => l.id)).toEqual(['past', 'early', 'late']);
    expect(view.lessons[0]!.past).toBe(true);
    expect(view.lessons[1]!.past).toBe(false);
  });

  it('carries the assessment flag and skips disabled lessons', () => {
    const view = compose([
      lesson({ id: 'eval', hasAssessment: true }),
      lesson({ id: 'gone', enabled: false }),
    ]);
    expect(view.lessons.map((l) => l.id)).toEqual(['eval']);
    expect(view.lessons[0]!.hasAssessment).toBe(true);
  });

  it('exposes the course plan with enabled items in order', () => {
    const view = compose([]);
    expect(view.plans).toHaveLength(1);
    expect(view.plans[0]!.courseLabel).toBe('4646B · Construção de Software');
    expect(view.plans[0]!.items.map((i) => i.statement)).toEqual([
      'Arquitetura em malha',
      'Contrato OpenAPI',
    ]);
  });
});

describe('todayInSaoPaulo', () => {
  it('uses the America/Sao_Paulo calendar day', () => {
    // 02:00 UTC de 1º/12 ainda é 30/11 em São Paulo (UTC-3).
    expect(todayInSaoPaulo(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-30');
  });
});
