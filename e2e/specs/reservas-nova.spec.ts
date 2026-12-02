import { expect, test, type Page } from '@playwright/test';
import { loginOauth } from '../helpers/auth-api';
import { E2E_BFF_URL, E2E_PASSWORD, E2E_PREFIX } from '../helpers/env';
import { loginViaUi } from '../helpers/ui';

/**
 * UX-LESSON-RESERVATIONS (Grupo 03, Story 3.2): Nova reserva pela aba Reservas da Turma e pelo detalhe da Aula.
 *
 * POST, ocupação, identidade e login vão de verdade pela BFF ao nosso `reservations` (stub da imagem, massa de
 * dezembro). Só o que vem de outros grupos e não está na pilha do Grupo 03 é fixture: a turma, as aulas stub
 * (`…0001` 08/12 C, `…0003` 08/12 D, `…0004` 12/12 C, do professor@) e o catálogo de recursos (grupo 06), com os
 * mesmos ids do stub do reservations. Cada teste cria as próprias reservas em 12/12 C e apaga no fim.
 */
const PROFESSOR = 'professor@pucrs.br';
const PROFESSOR_ID = 'b2d1c002-0000-4000-b000-000000000003';
const CLASS_ID = '0d000000-0000-4000-8000-0000000000e4';
const R1 = '50000000-0000-4000-8000-000000000001';
const R2 = '50000000-0000-4000-8000-000000000002';
const R3 = '50000000-0000-4000-8000-000000000003';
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
  code: 'E2E-NOVA',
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

function resource(id: string, code: string, name: string, active: boolean) {
  return {
    id,
    code,
    name,
    type: 'PROJECTOR',
    active,
    tags: [],
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    openOccurrenceCount: 0,
    reservations: [],
  };
}
const CATALOG = [
  resource(R1, 'PROJ-E2E-1', 'Projetor E2E', true),
  resource(R2, 'NOTE-E2E-2', 'Notebook E2E', true),
  resource(R3, 'MIC-E2E-3', 'Microfone E2E', false),
];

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

/** Turma, aulas e catálogo de recursos são fixture; reservas, ocupação e identidade passam para a BFF real. */
async function fixtures(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const get = route.request().method() === 'GET';
    if (get && path === `/api/v1/classes/${CLASS_ID}`) return route.fulfill({ json: CLASS });
    if (get && path === '/api/v1/lessons' && url.searchParams.get('classId') === CLASS_ID) {
      return route.fulfill({ json: LESSONS });
    }
    const one = LESSONS.find((l) => path === `/api/v1/lessons/${l.id}`);
    if (get && one) return route.fulfill({ json: one });
    if (get && path === '/api/v1/resources') return route.fulfill({ json: CATALOG });
    if (
      get &&
      ['/api/v1/courses', '/api/v1/rooms', '/api/v1/professors', '/api/v1/students'].includes(path)
    ) {
      return route.fulfill({ json: [] });
    }
    return route.fallback();
  });
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function pickResource(page: Page, label: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Recursos' }).click();
  await page.getByRole('option', { name: label }).click();
  await page.keyboard.press('Escape');
}

test.describe('UX-LESSON-RESERVATIONS — Nova reserva', () => {
  test.beforeAll(async () => {
    token = (await loginOauth(PROFESSOR, E2E_PASSWORD)).access_token;
    await cleanUp();
  });

  test.afterEach(async () => {
    await cleanUp();
  });

  test.beforeEach(async ({ page }) => {
    // "Hoje" fixo no navegador: o diálogo só oferece aulas de hoje em diante, e as aulas stub são de 08 e 12/12.
    await page.clock.setFixedTime(new Date('2026-12-02T15:00:00Z'));
    await fixtures(page);
    await loginViaUi(page, PROFESSOR);
  });

  test('pela aba: escolhe a aula, só recursos ativos, cria e a célula vira Reservada', async ({
    page,
  }) => {
    await page.goto(`/turmas/${CLASS_ID}?aba=reservas&semana=${WEEK}`);
    await expect(
      page.getByRole('link', { name: 'Sábado 12/12, faixa C: aula sem reserva' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Nova reserva' }).click();

    const dialog = page.getByRole('dialog', { name: 'Nova reserva' });
    await dialog.getByRole('combobox', { name: 'Aula' }).click();
    await page.getByRole('option', { name: 'Sáb 12/12 · Faixa C' }).click();
    await expect(dialog.getByText('Sábado 12/12 · Faixa C')).toBeVisible();

    await dialog.getByRole('combobox', { name: 'Recursos' }).click();
    await expect(page.getByRole('option', { name: /Microfone/ })).toHaveCount(0);
    await page.getByRole('option', { name: 'PROJ-E2E-1 · Projetor E2E' }).click();
    await page.keyboard.press('Escape');
    await dialog.getByLabel('Finalidade').fill(`${E2E_PREFIX}3.2 aba`);
    await dialog.getByRole('button', { name: 'Salvar reserva' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('Reserva criada.')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Sábado 12/12, faixa C: aula com 1 recurso reservado' }),
    ).toBeVisible();
  });

  test('pelo detalhe da Aula: aula fixa; ocupado fica desabilitado; FR-23 real vira banner com o nome', async ({
    page,
  }) => {
    // Já existe uma reserva com o Projetor em 12/12 C: ele aparece desabilitado.
    const first = await api('POST', '/reservations', {
      lessonId: SATURDAY.id,
      data: SATURDAY.date,
      faixaId: SATURDAY.timeSlotId,
      resourceIds: [R1],
      purpose: `${E2E_PREFIX}3.2 ocupado`,
    });
    expect(first.status, await first.clone().text()).toBe(201);

    await page.goto(`/turmas/${CLASS_ID}/aulas/${SATURDAY.id}`);
    await expect(page.getByRole('heading', { name: 'Reservas da aula' })).toBeVisible();
    await page.getByRole('button', { name: 'Nova reserva' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nova reserva' });
    await expect(dialog.getByRole('combobox', { name: 'Aula' })).toHaveCount(0);
    await expect(dialog.getByText('Sábado 12/12 · Faixa C')).toBeVisible();

    await dialog.getByRole('combobox', { name: 'Recursos' }).click();
    await expect(
      page.getByRole('option', { name: 'PROJ-E2E-1 · Projetor E2E (reservado nesta faixa)' }),
    ).toBeDisabled();
    await page.getByRole('option', { name: 'NOTE-E2E-2 · Notebook E2E' }).click();
    await page.keyboard.press('Escape');
    await dialog.getByLabel('Finalidade').fill(`${E2E_PREFIX}3.2 corrida`);

    // Corrida: outra reserva toma o Notebook com o diálogo aberto.
    const race = await api('POST', '/reservations', {
      lessonId: SATURDAY.id,
      data: SATURDAY.date,
      faixaId: SATURDAY.timeSlotId,
      resourceIds: [R2],
      purpose: `${E2E_PREFIX}3.2 corrida api`,
    });
    expect(race.status, await race.clone().text()).toBe(201);

    await dialog.getByRole('button', { name: 'Salvar reserva' }).click();
    await expect(
      dialog.getByText('Recurso já reservado nesta data e faixa: NOTE-E2E-2 · Notebook E2E.'),
    ).toBeVisible();
    await expect(dialog.getByText(R2)).toHaveCount(0);
    await expect(dialog.getByLabel('Finalidade')).toHaveValue(`${E2E_PREFIX}3.2 corrida`);
    await dialog.getByRole('combobox', { name: 'Recursos' }).click();
    await expect(
      page.getByRole('option', { name: 'NOTE-E2E-2 · Notebook E2E (reservado nesta faixa)' }),
    ).toBeDisabled();
    await page.keyboard.press('Escape');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
  });

  test('pelo detalhe da Aula: cria e a lista mostra a reserva', async ({ page }) => {
    await page.goto(`/turmas/${CLASS_ID}/aulas/${SATURDAY.id}`);
    await page.getByRole('button', { name: 'Nova reserva' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nova reserva' });
    await pickResource(page, 'NOTE-E2E-2 · Notebook E2E');
    await dialog.getByLabel('Finalidade').fill(`${E2E_PREFIX}3.2 detalhe`);
    await dialog.getByRole('button', { name: 'Salvar reserva' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Reserva criada.')).toBeVisible();
    await expect(page.getByText(`${E2E_PREFIX}3.2 detalhe`)).toBeVisible();
  });

  for (const vp of VIEWPORTS) {
    test(`diálogo em ${vp.width}px (${vp.name}) sem scroll horizontal`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`/turmas/${CLASS_ID}/aulas/${SATURDAY.id}`);
      await page.getByRole('button', { name: 'Nova reserva' }).click();
      const dialog = page.getByRole('dialog', { name: 'Nova reserva' });
      await expect(dialog.getByRole('combobox', { name: 'Recursos' })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Salvar reserva' })).toBeVisible();
      await expectNoHorizontalScroll(page);
    });
  }
});
