import { expect, test, type Page } from '@playwright/test';
import { loginOauth } from '../helpers/auth-api';
import { E2E_BFF_URL, E2E_PASSWORD, E2E_PREFIX } from '../helpers/env';
import { loginViaUi } from '../helpers/ui';

/**
 * UX-LESSON-RESERVATIONS (Grupo 03, Story 3.3) dentro do detalhe da Aula (grupo 02).
 *
 * Reservas, identidade e recursos vão de verdade pela BFF ao nosso `reservations` (stub da imagem).
 * Só o que vem de outros grupos e não está na pilha do Grupo 03 é fixture: a aula stub `…0004`
 * (12/12/2026, faixa C, do professor@) e a turma dela. Com a massa do professor e o A19 resolvido,
 * as fixtures saem e a aula vem do lessons real.
 *
 * Cada teste cria a própria reserva pela API e apaga no fim (idempotente).
 */
const PROFESSOR = 'professor@pucrs.br';
const PROFESSOR_ID = 'b2d1c002-0000-4000-b000-000000000003';
const LESSON_ID = '30000000-0000-4000-8000-000000000004';
const CLASS_ID = '0d000000-0000-4000-8000-0000000000e2';
const RESOURCE = '50000000-0000-4000-8000-000000000002';

const LESSON = {
  id: LESSON_ID,
  classId: CLASS_ID,
  date: '2026-12-12',
  timeSlotId: 'C',
  modality: 'IN_PERSON',
  hasAssessment: false,
  enabled: true,
  topics: [],
};
const CLASS = {
  id: CLASS_ID,
  code: 'E2E-RES',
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

/** Libera a faixa: apaga reservas ativas que sobraram de execuções anteriores deste teste. */
async function cleanUp(): Promise<void> {
  const res = await api('GET', `/reservations?lessonId=${LESSON_ID}`);
  const items = (await res.json()) as { id: string; purpose?: string }[];
  for (const item of items.filter((r) => r.purpose?.startsWith(E2E_PREFIX))) {
    await api('DELETE', `/reservations/${item.id}`);
  }
}

async function createReservation(purpose: string): Promise<string> {
  const res = await api('POST', '/reservations', {
    lessonId: LESSON_ID,
    data: LESSON.date,
    faixaId: LESSON.timeSlotId,
    resourceIds: [RESOURCE],
    purpose,
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** Só a aula e a turma (de outros grupos) são fixture; o resto passa para a BFF real. */
async function lessonFixtures(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === `/api/v1/lessons/${LESSON_ID}`) return route.fulfill({ json: LESSON });
    if (path === `/api/v1/classes/${CLASS_ID}`) return route.fulfill({ json: CLASS });
    if (['/api/v1/courses', '/api/v1/rooms', '/api/v1/professors'].includes(path)) {
      return route.fulfill({ json: [] });
    }
    return route.fallback();
  });
}

async function openLesson(page: Page): Promise<void> {
  await page.goto(`/turmas/${CLASS_ID}/aulas/${LESSON_ID}`);
  await expect(page.getByRole('heading', { name: 'Reservas da aula' })).toBeVisible();
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('UX-LESSON-RESERVATIONS', () => {
  test.beforeAll(async () => {
    token = (await loginOauth(PROFESSOR, E2E_PASSWORD)).access_token;
    await cleanUp();
  });

  test.afterEach(async () => {
    await cleanUp();
  });

  test.beforeEach(async ({ page }) => {
    await lessonFixtures(page);
    await loginViaUi(page, PROFESSOR);
  });

  test('o dono edita a finalidade, cancela e exclui a reserva', async ({ page }) => {
    const purpose = `${E2E_PREFIX}3.3 ${Date.now()}`;
    await createReservation(purpose);
    await openLesson(page);

    const row = page.getByRole('row', { name: new RegExp(purpose) });
    await expect(row).toContainText('Ativa');

    // Editar: data e faixa travadas, só recursos e finalidade
    await row.getByRole('button', { name: 'Editar' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('12/12/2026')).toBeVisible();
    const edited = `${purpose} editada`;
    await dialog.getByLabel('Finalidade').fill(edited);
    await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Reserva alterada.' })).toBeVisible();
    const editedRow = page.getByRole('row', { name: new RegExp(edited) });
    await expect(editedRow).toBeVisible();

    // Cancelar: confirm nomeando o objeto; a linha fica como Cancelada
    await editedRow.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('dialog')).toContainText('na faixa C');
    await page.getByRole('button', { name: 'Cancelar reserva' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Reserva cancelada.' })).toBeVisible();
    await expect(editedRow).toContainText('Cancelada');
    await expect(editedRow.getByRole('button', { name: 'Editar' })).toBeDisabled();
    await expect(editedRow.getByRole('button', { name: 'Cancelar' })).toBeDisabled();

    // Excluir: vale para a cancelada (RN-11); a linha some
    await editedRow.getByRole('button', { name: 'Excluir' }).click();
    await page.getByRole('button', { name: 'Excluir reserva' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Reserva excluída.' })).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(edited) })).toHaveCount(0);
  });

  for (const vp of VIEWPORTS) {
    test(`lista em ${vp.width}px (${vp.name}) sem scroll horizontal`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const purpose = `${E2E_PREFIX}viewport ${vp.width}`;
      await createReservation(purpose);
      await openLesson(page);

      await expect(page.getByText(purpose).first()).toBeVisible();
      if (vp.width < 1280) {
        await expect(
          page.getByRole('button', { name: /^Mais ações da reserva/ }).first(),
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole('button', { name: 'Editar', exact: true }).first(),
        ).toBeVisible();
      }
      await expectNoHorizontalScroll(page);
    });
  }
});
