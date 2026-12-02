import { expect, test, type Page } from '@playwright/test';
import { loginOauth } from '../helpers/auth-api';
import { E2E_BFF_URL, E2E_PASSWORD, E2E_PREFIX } from '../helpers/env';
import { loginViaUi } from '../helpers/ui';

/**
 * UX-LESSON-RESERVATIONS (Grupo 03, Story 3.1): aba Reservas da Turma (grupo 01).
 *
 * Reservas e identidade vão de verdade pela BFF ao nosso `reservations` (stub da imagem, com a massa de dezembro).
 * Só o que vem de outros grupos e não está na pilha do Grupo 03 é fixture: a turma e as aulas stub
 * `…0001` (08/12 C), `…0003` (08/12 D) e `…0004` (12/12 C), todas do professor@.
 * A massa tem reservas ACTIVE em 08/12 C e D. O teste cria e apaga a própria reserva em 12/12 C.
 */
const PROFESSOR = 'professor@pucrs.br';
const PROFESSOR_ID = 'b2d1c002-0000-4000-b000-000000000003';
const CLASS_ID = '0d000000-0000-4000-8000-0000000000e3';
const RESOURCE = '50000000-0000-4000-8000-000000000002';
const WEEK = '2026-12-07';

function lesson(n: number, date: string, timeSlotId: string) {
  return {
    id: `30000000-0000-4000-8000-00000000000${n}`,
    classId: CLASS_ID,
    date,
    timeSlotId,
    modality: 'IN_PERSON',
    hasAssessment: false,
    enabled: true,
    topics: [],
  };
}
const LESSONS = [
  lesson(1, '2026-12-08', 'C'),
  lesson(3, '2026-12-08', 'D'),
  lesson(4, '2026-12-12', 'C'),
];
const SATURDAY = LESSONS[2];
const CLASS = {
  id: CLASS_ID,
  code: 'E2E-TUR',
  courseId: 'course',
  professorId: PROFESSOR_ID,
  roomId: 'room',
  studentIds: [],
  startDate: '2026-08-03',
  endDate: '2026-12-12',
  seats: 40,
  year: 2026,
  semester: 2,
  status: 'active',
  enabled: true,
};

const VIEWPORTS = [
  { name: 'compact', width: 360, height: 800 },
  { name: 'medium', width: 768, height: 1024 },
  { name: 'expanded', width: 1280, height: 800 },
] as const;

let token = '';

async function api(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${E2E_BFF_URL}/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function cleanUp(): Promise<void> {
  const res = await api('GET', `/reservations?lessonId=${SATURDAY.id}`);
  const items = (await res.json()) as { id: string; purpose?: string }[];
  for (const item of items.filter((r) => r.purpose?.startsWith(E2E_PREFIX))) {
    await api('DELETE', `/reservations/${item.id}`);
  }
}

/** Turma e aulas (grupos 01 e 02) são fixture; reservas e identidade passam para a BFF real. */
async function classFixtures(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === `/api/v1/classes/${CLASS_ID}`) return route.fulfill({ json: CLASS });
    if (path === '/api/v1/lessons' && url.searchParams.get('classId') === CLASS_ID) {
      return route.fulfill({ json: LESSONS });
    }
    const one = LESSONS.find((l) => path === `/api/v1/lessons/${l.id}`);
    if (one) return route.fulfill({ json: one });
    if (
      ['/api/v1/courses', '/api/v1/rooms', '/api/v1/professors', '/api/v1/students'].includes(path)
    ) {
      return route.fulfill({ json: [] });
    }
    return route.fallback();
  });
}

async function openTab(page: Page): Promise<void> {
  await page.goto(`/turmas/${CLASS_ID}?aba=reservas&semana=${WEEK}`);
  await expect(page.getByRole('heading', { name: 'Reservas do período' })).toBeVisible();
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('UX-LESSON-RESERVATIONS — aba Reservas da Turma', () => {
  test.beforeAll(async () => {
    token = (await loginOauth(PROFESSOR, E2E_PASSWORD)).access_token;
    await cleanUp();
  });

  test.afterEach(async () => {
    await cleanUp();
  });

  test.beforeEach(async ({ page }) => {
    await classFixtures(page);
    await loginViaUi(page, PROFESSOR);
  });

  test('grade da semana: Reservada / Sem reserva; reserva nova aparece e a célula leva à aula', async ({
    page,
  }) => {
    await openTab(page);
    await expect(page.getByText('Semana 07/12 – 12/12')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nova reserva' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Terça 08/12, faixa C: aula com 1 recurso reservado' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Terça 08/12, faixa D: aula com 1 recurso reservado' }),
    ).toBeVisible();
    const saturday = page.getByRole('link', { name: 'Sábado 12/12, faixa C: aula sem reserva' });
    await expect(saturday).toBeVisible();

    const created = await api('POST', '/reservations', {
      lessonId: SATURDAY.id,
      data: SATURDAY.date,
      faixaId: SATURDAY.timeSlotId,
      resourceIds: [RESOURCE],
      purpose: `${E2E_PREFIX}3.1 ${Date.now()}`,
    });
    expect(created.status, await created.clone().text()).toBe(201);

    await page.reload();
    const reserved = page.getByRole('link', {
      name: 'Sábado 12/12, faixa C: aula com 1 recurso reservado',
    });
    await expect(reserved).toContainText('Reservada · 1 recurso');
    await reserved.click();
    await expect(page).toHaveURL(new RegExp(`/turmas/${CLASS_ID}/aulas/${SATURDAY.id}$`));
    await expect(page.getByRole('heading', { name: 'Reservas da aula' })).toBeVisible();
    await expect(page.getByText(`${E2E_PREFIX}3.1`)).toBeVisible();
  });

  test('navegação: na última semana do período o Próxima semana fica desabilitado', async ({
    page,
  }) => {
    await openTab(page);
    await expect(page.getByRole('button', { name: 'Próxima semana' })).toBeDisabled();
    await page.getByRole('button', { name: 'Semana anterior' }).click();
    await expect(page).toHaveURL(/semana=2026-11-30/);
    await expect(page).toHaveURL(/aba=reservas/);
    await expect(page.getByText('Nenhuma aula da turma nesta semana.')).toBeVisible();
  });

  for (const vp of VIEWPORTS) {
    test(`grade em ${vp.width}px (${vp.name}) sem scroll horizontal`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await openTab(page);
      await expect(
        page.getByRole('link', { name: /faixa C: aula com 1 recurso reservado/ }).first(),
      ).toBeVisible();
      if (vp.width < 600) {
        await expect(page.getByRole('heading', { name: 'Terça 08/12' })).toBeVisible();
      } else {
        await expect(page.getByRole('columnheader', { name: 'Terça 08/12' })).toBeVisible();
      }
      await expectNoHorizontalScroll(page);
    });
  }
});
