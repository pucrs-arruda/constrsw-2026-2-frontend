import { expect, test, type Page } from '@playwright/test';

const professor = {
  _id: 'prof-1',
  employeeId: 'emp-1',
  employeeName: 'Mariana Souza',
  active: true,
  startDate: '2025-03-01',
  appointment: 'permanent',
  classes: [],
};
const degree = {
  _id: 'degree-1',
  level: 'Master',
  field: 'Computação Aplicada',
  institution: 'PUCRS',
  year: 2020,
};

async function session(page: Page) {
  await page.route('**/oauth/refresh', (route) =>
    route.fulfill({ json: { access_token: 'frontend-test-token' } }),
  );
  await page.route('**/api/v1/identidade/me', (route) =>
    route.fulfill({
      json: { sub: 'e2e', professorId: professor._id, papeis: ['professor', 'administrator'] },
    }),
  );
}

test.beforeEach(async ({ page }) => {
  await session(page);
});

for (const width of [360, 768, 1280]) {
  test(`detalhe e graus a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/professors/prof-1', (route) => route.fulfill({ json: professor }));
    await page.route('**/api/v1/professors/prof-1/academic-degrees', (route) =>
      route.fulfill({ json: [degree] }),
    );
    await page.goto('/professores/prof-1');
    await expect(
      page.getByRole('heading', { name: professor.employeeName, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(degree.field, { exact: false })).toBeVisible();
    if (width === 360) {
      await expect(page.getByRole('link', { name: /voltar/i })).toBeVisible();
    }
    const professorPanel = await page
      .getByRole('region', { name: 'Dados do professor' })
      .boundingBox();
    const degreesPanel = await page.getByRole('region', { name: 'Graus acadêmicos' }).boundingBox();
    expect(professorPanel).not.toBeNull();
    expect(degreesPanel).not.toBeNull();
    if (width >= 1280) {
      expect(degreesPanel!.x).toBeGreaterThan(professorPanel!.x);
      expect(degreesPanel!.y).toBeCloseTo(professorPanel!.y, 0);
    } else {
      expect(degreesPanel!.y).toBeGreaterThan(professorPanel!.y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('compõe o plano e o roster da turma do semestre em São Paulo', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-01T02:59:59Z'));
  const classRow = {
    id: 'class-1',
    code: 'T01',
    courseId: 'course-1',
    professorId: professor._id,
    year: 2026,
    semester: 1,
    studentIds: ['student-1'],
  };
  await page.route('**/api/v1/classes', (route) =>
    route.fulfill({
      json: [
        { ...classRow, id: 'other-term', code: 'FORA-SEMESTRE', semester: 2 },
        { ...classRow, id: 'other-professor', code: 'OUTRO-PROFESSOR', professorId: 'prof-2' },
        classRow,
      ],
    }),
  );
  await page.route('**/api/v1/courses/course-1', (route) =>
    route.fulfill({ json: { id: 'course-1', name: 'Construção de Software', code: 'CS' } }),
  );
  await page.route('**/api/v1/courses/course-1/syllabus-items', (route) =>
    route.fulfill({
      json: [{ id: 'item-1', order: 1, kind: 'CONTENT', statement: 'Microsserviços' }],
    }),
  );
  await page.route('**/api/v1/students/student-1', (route) =>
    route.fulfill({ json: { id: 'student-1', name: 'Paula Lima' } }),
  );

  await page.goto('/plano-roster');
  await expect(page.getByText('Microsserviços', { exact: true })).toBeVisible();
  await expect(page.getByText('Paula Lima', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Turma' }).click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option')).toContainText('T01');
  await page.keyboard.press('Escape');
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'Plano de ensino' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Alunos da turma' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.route('**/api/v1/students/student-1', (route) =>
    route.fulfill({ status: 503, json: { code: 'BFF-DEPENDENCY' } }),
  );
  await page.reload();
  await expect(page.getByRole('alert')).toContainText(/indisponível/i);
  await expect(page.getByText('Microsserviços', { exact: true })).toBeHidden();
  await expect(page.getByText('Paula Lima', { exact: true })).toBeHidden();
});

test('valida o ano, cadastra e exclui o grau pelo _id após confirmar o nome', async ({ page }) => {
  let degrees: (typeof degree)[] = [];
  await page.route('**/api/v1/professors/prof-1', (route) => route.fulfill({ json: professor }));
  await page.route('**/api/v1/professors/prof-1/academic-degrees', async (route) => {
    if (route.request().method() === 'POST') {
      degrees = [degree];
      await route.fulfill({ status: 201, json: degree });
      return;
    }
    await route.fulfill({ json: degrees });
  });
  await page.route('**/api/v1/professors/prof-1/academic-degrees/degree-1', async (route) => {
    expect(route.request().method()).toBe('DELETE');
    degrees = [];
    await route.fulfill({ status: 204 });
  });
  await page.goto('/professores/prof-1');
  await page.getByRole('button', { name: 'Adicionar grau' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nível').fill('Mestrado');
  await dialog.getByLabel('Área').fill(degree.field);
  await dialog.getByLabel('Instituição').fill(degree.institution);
  await dialog.getByLabel('Ano').fill('1899');
  await dialog.getByRole('button', { name: 'Salvar grau' }).click();
  await expect(dialog.getByText('Informe um ano inteiro a partir de 1900.')).toBeVisible();
  await dialog.getByLabel('Ano').fill('2020');
  const request = page.waitForRequest(
    (item) => item.method() === 'POST' && item.url().endsWith('/academic-degrees'),
  );
  await dialog.getByRole('button', { name: 'Salvar grau' }).click();
  expect((await request).postDataJSON()).toEqual({
    level: degree.level,
    field: degree.field,
    institution: degree.institution,
    year: degree.year,
  });
  await page.getByRole('button', { name: `Excluir grau: ${degree.field}` }).click();
  await expect(dialog.getByRole('heading')).toContainText(degree.field);
  await dialog.getByRole('button', { name: 'Excluir grau', exact: true }).click();
  await expect(page.getByText('Nenhum grau acadêmico cadastrado.')).toBeVisible();
});

test('abre o mesmo diálogo de edição a partir do detalhe', async ({ page }) => {
  await page.route('**/api/v1/professors/prof-1', (route) => route.fulfill({ json: professor }));
  await page.route('**/api/v1/professors/prof-1/academic-degrees', (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route('**/api/v1/employees', (route) =>
    route.fulfill({
      json: [{ id: professor.employeeId, name: professor.employeeName, status: 'Active' }],
    }),
  );
  await page.goto('/professores/prof-1');
  await page.getByRole('button', { name: 'Editar professor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar professor' });
  await expect(dialog.getByLabel('Data de início')).toHaveValue(professor.startDate);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/professores\/prof-1$/);
});
