/**
 * Tipos da UX-STUDENTS (Grupo 04), espelhando `docs/open-api/grupo04-students-api.yaml`
 * e o `StudentView` de `docs/open-api/bff.yaml`.
 *
 * O serviço students fala snake_case; a BFF repassa o corpo sem renomear campos.
 */

export const HONORS_VALUES = ['cum laude', 'magna cum laude', 'summa cum laude'] as const;
export type Honors = (typeof HONORS_VALUES)[number];

export const ENROLLMENT_STATUS_VALUES = [
  'active',
  'suspended',
  'graduated',
  'cancelled',
  'transferred',
] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUS_VALUES)[number];

/** Turma do semestre em curso devolvida pela composição T3 da BFF (`classes[]`). */
export interface StudentClass {
  id: string;
  enabled?: boolean;
  courseId: string;
  startDate: string;
  endDate: string;
  year: number;
  semester: number;
  seats: number;
  roomId: string;
  professorId: string;
  studentIds: string[];
  code?: string | null;
  label?: string | null;
  status: string;
  modality?: string | null;
}

/** `Student` do serviço students. */
export interface Student {
  id: string;
  enabled: boolean;
  registration_number: string;
  name: string;
  email: string;
  birth_date: string;
  phone: string | null;
  honors: Honors | null;
}

/** `StudentView` da BFF: Student + `classes` do semestre em curso. */
export interface StudentView extends Student {
  classes: StudentClass[];
}

/** Corpo de POST /students e PUT /students/{id}. */
export interface StudentRequest {
  registration_number: string;
  name: string;
  email: string;
  birth_date: string;
  phone: string | null;
  honors: Honors | null;
}

/** Vínculo acadêmico (AcademicAffiliation), secundária 1–N do Student. */
export interface AcademicEnrollment {
  id: string;
  enabled: boolean;
  student_id: string;
  course_code: string;
  course_name: string;
  admission_term: string;
  status: EnrollmentStatus;
  start_date: string;
  end_date: string | null;
}

/** Corpo de POST /enrollments e PUT /enrollments/{enrollmentId}. */
export interface AcademicEnrollmentRequest {
  course_code: string;
  course_name: string;
  admission_term: string;
  status: EnrollmentStatus;
  start_date: string;
  end_date: string | null;
}

export const ENROLLMENT_STATUS_LABELS: Readonly<Record<EnrollmentStatus, string>> = {
  active: 'Ativo',
  suspended: 'Trancado',
  graduated: 'Formado',
  cancelled: 'Cancelado',
  transferred: 'Transferido',
};

export const HONORS_LABELS: Readonly<Record<Honors, string>> = {
  'cum laude': 'Com láurea',
  'magna cum laude': 'Com grande láurea',
  'summa cum laude': 'Com máxima láurea',
};

/** `ClassStatus` do serviço classes (`active` | `closed`). */
const CLASS_STATUS_LABELS: Readonly<Record<string, string>> = {
  active: 'Ativa',
  closed: 'Encerrada',
};

export function enrollmentStatusLabel(status: string): string {
  return ENROLLMENT_STATUS_LABELS[status as EnrollmentStatus] ?? status;
}

export function honorsLabel(honors: string | null | undefined): string {
  if (!honors) {
    return 'Sem láurea';
  }
  return HONORS_LABELS[honors as Honors] ?? honors;
}

export function classStatusLabel(status: string): string {
  return CLASS_STATUS_LABELS[status] ?? status;
}

/** Nome curto de uma turma: código e rótulo quando houver, senão o período. */
export function classDisplayName(item: StudentClass): string {
  const code = item.code?.trim();
  const label = item.label?.trim();
  if (code && label) {
    return `${code} · ${label}`;
  }
  return code || label || `Turma ${item.year}/${item.semester}`;
}

/** AAAA-MM-DD → DD/MM/AAAA; devolve o texto original se não casar. */
export function formatIsoDate(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}
