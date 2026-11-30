/**
 * UX-STUDENT-READ (FR-19): composição **no cliente** sobre proxies da BFF, sem endpoint
 * dedicado. Esta função é pura: recebe o que a BFF devolveu e monta a vista.
 *
 * - turmas do aluno: `classes[]` do `GET /api/v1/students/{id}` (T3 da BFF);
 * - aulas: `GET /api/v1/lessons?classId=` de cada turma;
 * - plano e nome da disciplina: `GET /api/v1/courses/{courseId}`;
 * - sala: `effectiveRoomId` da aula (o servidor já resolve a sala efetiva) e o código via
 *   `GET /api/v1/rooms/{id}`. A sala padrão da turma nunca é exibida (FR-18).
 */

export type TimeSlotId =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M' | 'N' | 'P';

export interface ReadClass {
  id: string;
  courseId: string;
  code?: string | null;
  label?: string | null;
  year: number;
  semester: number;
}

export interface ReadLessonTopic {
  id: string;
  order: number;
  syllabusItemId?: string;
  statement?: string;
  enabled?: boolean;
}

export interface ReadLesson {
  id: string;
  classId: string;
  date: string;
  timeSlotId: TimeSlotId | string;
  modality: 'IN_PERSON' | 'REMOTE' | string;
  hasAssessment: boolean;
  enabled?: boolean;
  effectiveRoomId?: string;
  topics?: ReadLessonTopic[];
}

export interface ReadSyllabusItem {
  id: string;
  kind: 'CONTENT' | 'BIBLIOGRAPHY' | 'CRITERION' | string;
  statement: string;
  order: number;
  enabled?: boolean;
}

export interface ReadCourse {
  id: string;
  code: string;
  name: string;
  syllabusItems?: ReadSyllabusItem[];
}

export interface ReadRoom {
  id: string;
  code?: string | null;
  name?: string | null;
}

export interface MyLessonCard {
  id: string;
  date: string;
  dateLabel: string;
  timeSlotId: string;
  title: string;
  roomLabel: string;
  remote: boolean;
  hasAssessment: boolean;
  classLabel: string;
  past: boolean;
}

export interface MyPlan {
  classId: string;
  classLabel: string;
  courseLabel: string;
  items: { id: string; order: number; kindLabel: string; statement: string }[];
}

export interface MyLessonsView {
  lessons: MyLessonCard[];
  plans: MyPlan[];
}

export interface ComposeInput {
  classes: readonly ReadClass[];
  lessonsByClass: ReadonlyMap<string, readonly ReadLesson[]>;
  coursesById: ReadonlyMap<string, ReadCourse>;
  roomsById: ReadonlyMap<string, ReadRoom | null>;
  /** Hoje (AAAA-MM-DD) no fuso America/Sao_Paulo. */
  today: string;
}

const KIND_LABELS: Readonly<Record<string, string>> = {
  CONTENT: 'Conteúdo',
  BIBLIOGRAPHY: 'Bibliografia',
  CRITERION: 'Critério',
};

/** Ordem canônica das faixas (A–E manhã, F–N tarde/noite, P). */
const SLOT_ORDER = 'ABCDEFGHIJKLMNP';

export function todayInSaoPaulo(now: Date = new Date()): string {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function classLabel(item: ReadClass): string {
  const code = item.code?.trim();
  const label = item.label?.trim();
  if (code && label) {
    return `${code} · ${label}`;
  }
  return code || label || `Turma ${item.year}/${item.semester}`;
}

function dateLabel(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}/${match[2]}` : iso;
}

/** Enunciado de cada tópico (texto próprio ou item do plano), na ordem da aula. */
function lessonTitle(lesson: ReadLesson, course: ReadCourse | undefined): string {
  const items = new Map((course?.syllabusItems ?? []).map((item) => [item.id, item]));
  const parts = [...(lesson.topics ?? [])]
    .filter((topic) => topic.enabled !== false)
    .sort((a, b) => a.order - b.order)
    .map((topic) => {
      const own = topic.statement?.trim();
      if (own) {
        return own;
      }
      return topic.syllabusItemId ? items.get(topic.syllabusItemId)?.statement?.trim() : undefined;
    })
    .filter((text): text is string => Boolean(text));
  return parts.length ? parts.join(' · ') : 'Tópico a definir';
}

function roomLabel(lesson: ReadLesson, rooms: ReadonlyMap<string, ReadRoom | null>): string {
  if (lesson.modality === 'REMOTE') {
    return 'Remoto';
  }
  const room = lesson.effectiveRoomId ? rooms.get(lesson.effectiveRoomId) : undefined;
  const code = room?.code?.trim() || room?.name?.trim();
  return code ? `Sala efetiva ${code}` : 'Sala efetiva não informada';
}

export function composeMyLessons(input: ComposeInput): MyLessonsView {
  const lessons: MyLessonCard[] = [];
  const plans: MyPlan[] = [];

  for (const item of input.classes) {
    const course = input.coursesById.get(item.courseId);
    const label = classLabel(item);

    for (const lesson of input.lessonsByClass.get(item.id) ?? []) {
      if (lesson.enabled === false) {
        continue;
      }
      lessons.push({
        id: lesson.id,
        date: lesson.date,
        dateLabel: dateLabel(lesson.date),
        timeSlotId: lesson.timeSlotId,
        title: lessonTitle(lesson, course),
        roomLabel: roomLabel(lesson, input.roomsById),
        remote: lesson.modality === 'REMOTE',
        hasAssessment: Boolean(lesson.hasAssessment),
        classLabel: course ? `${course.name} — ${label}` : label,
        past: lesson.date < input.today,
      });
    }

    if (course) {
      plans.push({
        classId: item.id,
        classLabel: label,
        courseLabel: `${course.code} · ${course.name}`,
        items: [...(course.syllabusItems ?? [])]
          .filter((s) => s.enabled !== false)
          .sort((a, b) => a.order - b.order)
          .map((s) => ({
            id: s.id,
            order: s.order,
            kindLabel: KIND_LABELS[s.kind] ?? s.kind,
            statement: s.statement,
          })),
      });
    }
  }

  lessons.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      SLOT_ORDER.indexOf(a.timeSlotId) - SLOT_ORDER.indexOf(b.timeSlotId),
  );
  plans.sort((a, b) => a.courseLabel.localeCompare(b.courseLabel));
  return { lessons, plans };
}
