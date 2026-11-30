import { E2E_BFF_URL, E2E_PREFIX } from './env';

export interface ClassWrite {
  courseId: string;
  startDate: string;
  endDate: string;
  year: number;
  semester: 1 | 2;
  seats: number;
  roomId: string;
  professorId: string;
  studentIds?: string[];
  code: string;
  label?: string;
  status?: 'active' | 'closed';
  modality?: string;
}

export interface ClassRead extends ClassWrite {
  id: string;
  enabled: boolean;
  studentIds: string[];
  status: 'active' | 'closed';
  averageRating: number | null;
}

export interface E2eStudentRead {
  id: string;
  registration_number: string;
  name: string;
  email: string;
}

const CLASSES = `${E2E_BFF_URL}/api/v1/classes`;
const COURSES = `${E2E_BFF_URL}/api/v1/courses`;
const STUDENTS = `${E2E_BFF_URL}/api/v1/students`;

function authHeaders(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

async function ok<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) {
    throw new Error(`${what} falhou: HTTP ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as T;
}

export function currentSemester(now = new Date()): {
  year: number;
  semester: 1 | 2;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  return { year, semester: month < 8 ? 1 : 2 };
}

export async function resolveCourseId(token: string): Promise<string> {
  try {
    const res = await fetch(COURSES, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const list = (await res.json()) as { id?: string }[];
      if (Array.isArray(list) && list.length > 0 && list[0]?.id) {
        return list[0].id;
      }
    }
  } catch {
    // Fallback para UUID válido se serviço courses estiver fora do ar.
  }
  return crypto.randomUUID();
}

export function seedClassBody(
  suffix: string,
  courseId: string,
  studentIds: string[] = [],
): ClassWrite {
  const { year, semester } = currentSemester();
  const [start, end] = semester === 1 ? ['03-01', '07-15'] : ['08-01', '12-15'];
  return {
    courseId,
    roomId: crypto.randomUUID(),
    professorId: crypto.randomUUID(),
    startDate: `${year}-${start}`,
    endDate: `${year}-${end}`,
    year,
    semester,
    seats: 35,
    studentIds,
    code: `${E2E_PREFIX}${suffix}`,
    label: `${E2E_PREFIX}Turma ${suffix}`,
    status: 'active',
    modality: 'presencial',
  };
}

export async function createClass(
  token: string,
  body: ClassWrite,
): Promise<ClassRead> {
  return ok<ClassRead>(
    await fetch(CLASSES, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),
    'criar turma via BFF',
  );
}

export async function purgeE2eClasses(token: string): Promise<void> {
  const res = await fetch(CLASSES, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    return;
  }
  const items = (await res.json()) as ClassRead[];
  if (!Array.isArray(items)) {
    return;
  }
  for (const item of items) {
    const code = item.code ?? '';
    const label = item.label ?? '';
    if (code.startsWith(E2E_PREFIX) || label.startsWith(E2E_PREFIX)) {
      await fetch(`${CLASSES}/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${token}` },
      });
    }
  }
}

export async function tryCreateE2eStudent(
  token: string,
  suffix: string,
): Promise<E2eStudentRead | null> {
  try {
    const reg = `${E2E_PREFIX}${suffix}`.slice(0, 20);
    const res = await fetch(STUDENTS, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({
        registration_number: reg,
        name: `${E2E_PREFIX}Aluno ${suffix}`,
        email: `e2e.${suffix.toLowerCase()}@edu.pucrs.br`,
        birth_date: '2004-05-15',
        phone: '+5551999990011',
      }),
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as E2eStudentRead;
  } catch {
    return null;
  }
}

export async function purgeE2eStudents(token: string): Promise<void> {
  try {
    const res = await fetch(STUDENTS, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return;
    }
    const items = (await res.json()) as E2eStudentRead[];
    if (!Array.isArray(items)) {
      return;
    }
    for (const stu of items) {
      if (
        stu.name?.startsWith(E2E_PREFIX) ||
        stu.registration_number?.startsWith(E2E_PREFIX)
      ) {
        await fetch(`${STUDENTS}/${encodeURIComponent(stu.id)}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${token}` },
        });
      }
    }
  } catch {
    // Serviço students opcional para o teardown.
  }
}
