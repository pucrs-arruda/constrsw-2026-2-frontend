import { BffRequestError, formatBffProblemMessage } from '../../../shared/http';

export type ClassStatus = 'active' | 'closed';

export interface ClassItem {
  id: string;
  enabled: boolean;
  courseId: string;
  startDate: string;
  endDate: string;
  year: number;
  semester: 1 | 2;
  seats: number;
  roomId: string;
  professorId: string;
  studentIds: string[];
  code?: string | null;
  label?: string | null;
  status: ClassStatus;
  modality?: string | null;
  averageRating?: number | null;
}

export interface ClassCreatePayload {
  courseId: string;
  startDate: string;
  endDate: string;
  year: number;
  semester: 1 | 2;
  seats: number;
  roomId: string;
  professorId: string;
  studentIds?: string[];
  code?: string;
  label?: string;
  status?: ClassStatus;
  modality?: string;
}

export interface ClassPatchPayload {
  seats?: number;
  roomId?: string;
  professorId?: string;
  studentIds?: string[];
  code?: string | null;
  label?: string | null;
  status?: ClassStatus;
  modality?: string | null;
}

export type OrdinalRating = 'very_bad' | 'bad' | 'fair' | 'good' | 'very_good';

export interface ClassReview {
  id: string;
  enabled: boolean;
  classId: string;
  ordinalRating: OrdinalRating;
  text?: string | null;
  createdAt: string;
}

export interface ClassReviewCreatePayload {
  ordinalRating: OrdinalRating;
  text?: string | null;
}

export interface ClassReviewPatchPayload {
  ordinalRating?: OrdinalRating;
  text?: string | null;
}

export const ORDINAL_RATING_OPTIONS: ReadonlyArray<{
  value: OrdinalRating;
  label: string;
  weight: number;
}> = [
  { value: 'very_good', label: 'Muito bom (5)', weight: 5 },
  { value: 'good', label: 'Bom (4)', weight: 4 },
  { value: 'fair', label: 'Regular (3)', weight: 3 },
  { value: 'bad', label: 'Ruim (2)', weight: 2 },
  { value: 'very_bad', label: 'Muito ruim (1)', weight: 1 },
];

export function formatOrdinalRating(rating: string | null | undefined): string {
  const found = ORDINAL_RATING_OPTIONS.find((opt) => opt.value === rating);
  return found ? found.label : (rating ?? '—');
}

export interface CourseLookup {
  id: string;
  code: string;
  name: string;
  enabled?: boolean;
}

export interface ProfessorLookup {
  _id?: string;
  id?: string;
  employeeId: string;
  active: boolean;
  appointment?: string;
  employeeName?: string | null;
  employeeEmail?: string | null;
  enabled?: boolean;
}

export interface RoomLookup {
  id: string;
  code: string;
  name: string;
  building: string;
  capacity: number;
  active: boolean;
  enabled?: boolean;
}

export interface StudentLookup {
  id: string;
  registration_number: string;
  name: string;
  email: string;
  enabled?: boolean;
}

export type LookupDomain = 'courses' | 'professors' | 'rooms';

export interface ClassesLookups {
  courses: CourseLookup[];
  professors: ProfessorLookup[];
  rooms: RoomLookup[];
  unavailable?: readonly LookupDomain[];
}

const CLASS_MANAGER_ROLES = new Set([
  'coordenador',
  'coordinator',
  'administrator',
  'admin',
]);

const CLASS_ROSTER_READER_ROLES = new Set([
  'coordenador',
  'coordinator',
  'administrator',
  'admin',
  'professor',
]);

export function canManageClassesRoles(
  roles: readonly string[] | null | undefined,
): boolean {
  return (roles ?? []).some((role) =>
    CLASS_MANAGER_ROLES.has(role.trim().toLowerCase()),
  );
}

export function canViewClassRosterRoles(
  roles: readonly string[] | null | undefined,
): boolean {
  return (roles ?? []).some((role) =>
    CLASS_ROSTER_READER_ROLES.has(role.trim().toLowerCase()),
  );
}

export interface ClassReviewActor {
  sub?: string | null;
  papeis?: readonly string[] | null;
  professorId?: string | null;
  studentId?: string | null;
}

/**
 * AUTH-6 / FR-6: somente professor atribuído ou student matriculado no roster
 * de uma turma ativa pode criar avaliação. Coordenador/admin/funcionário fora
 * do roster não podem avaliar.
 */
export function canSubmitClassReview(
  actor: ClassReviewActor | null | undefined,
  classItem: Pick<ClassItem, 'professorId' | 'studentIds' | 'status'> | null | undefined,
): boolean {
  if (!actor || !classItem || classItem.status === 'closed') {
    return false;
  }
  const roles = (actor.papeis ?? []).map((role) => role.trim().toLowerCase());
  const isProfessor = roles.includes('professor');
  const isStudent = roles.includes('student') || roles.includes('aluno');
  if (!isProfessor && !isStudent) {
    return false;
  }
  if (isProfessor) {
    const profId = actor.professorId?.trim() || actor.sub?.trim() || '';
    if (profId && classItem.professorId === profId) {
      return true;
    }
  }
  if (isStudent) {
    const studentId = actor.studentId?.trim() || actor.sub?.trim() || '';
    if (studentId && (classItem.studentIds ?? []).includes(studentId)) {
      return true;
    }
  }
  return false;
}

export function professorIdOf(prof: ProfessorLookup): string {
  return prof._id ?? prof.id ?? prof.employeeId;
}

export function formatCourseLabel(
  courseId: string,
  courses: readonly CourseLookup[],
): string {
  const found = courses.find((c) => c.id === courseId);
  if (!found) {
    return courseId;
  }
  return found.name ? `${found.name}` : found.code;
}

export function formatRoomLabel(
  roomId: string,
  rooms: readonly RoomLookup[],
): string {
  const found = rooms.find((r) => r.id === roomId);
  if (!found) {
    return roomId;
  }
  return found.code || found.name;
}

export function formatProfessorLabel(
  professorId: string,
  professors: readonly ProfessorLookup[],
): string {
  const found = professors.find((p) => professorIdOf(p) === professorId);
  if (!found) {
    return professorId;
  }
  const base =
    found.employeeName?.trim() ||
    found.employeeEmail?.trim() ||
    `Docente ${professorId.slice(0, 8)}`;
  return found.active ? base : `${base} (Inativo)`;
}

export function formatPeriod(year: number, semester: number): string {
  return `${year}/${semester}`;
}

export function formatClassStatus(status: ClassStatus): string {
  return status === 'closed' ? 'Encerrada' : 'Ativa';
}

export function currentAcademicPeriod(now: Date = new Date()): {
  year: number;
  semester: 1 | 2;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(now);
    const year = Number(
      parts.find((p) => p.type === 'year')?.value ?? now.getFullYear(),
    );
    const month = Number(
      parts.find((p) => p.type === 'month')?.value ?? now.getMonth() + 1,
    );
    return { year, semester: month < 8 ? 1 : 2 };
  } catch {
    return {
      year: now.getFullYear(),
      semester: now.getMonth() + 1 < 8 ? 1 : 2,
    };
  }
}

export interface UiErrorState {
  kind: 'refusal' | 'composition' | 'identity';
  message: string;
}

export function extractProblemUiError(
  err: unknown,
  fallback = 'Não foi possível concluir a operação. Tente novamente.',
): UiErrorState {
  if (err instanceof BffRequestError) {
    if (err.mapped.bannerKind === 'composition') {
      return { kind: 'composition', message: err.mapped.message };
    }
    if (err.mapped.bannerKind === 'identity') {
      return { kind: 'identity', message: err.mapped.message };
    }

    const body = err.http.error as Record<string, unknown> | null | undefined;
    if (body && typeof body === 'object') {
      const code = typeof body['code'] === 'string' ? body['code'].trim() : '';
      const detail =
        typeof body['detail'] === 'string' ? body['detail'].trim() : '';
      const title =
        typeof body['title'] === 'string' ? body['title'].trim() : '';
      if (code.startsWith('FR-') && (detail || title)) {
        return { kind: 'refusal', message: `${code}: ${detail || title}` };
      }
    }

    const formatted = formatBffProblemMessage(err);
    if (formatted) {
      return { kind: 'refusal', message: formatted };
    }

    return {
      kind: 'refusal',
      message: err.mapped.message || fallback,
    };
  }

  return { kind: 'refusal', message: fallback };
}
