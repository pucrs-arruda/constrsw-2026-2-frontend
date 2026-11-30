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

async function session(page: Page) {
  await page.route('**/oauth/refresh', (route) =>
    route.fulfill({ json: { access_token: 'frontend-test-token' } }),
  );
  await page.route('**/api/v1/identidade/me', (route) =>
    route.fulfill({ json: { sub: 'e2e', papeis: ['administrator'] } }),
  );
}

test.describe('UX-PROFESSORS', () => {
  test.beforeEach(async ({ page }) => {
    await session(page);
  });

  for (const width of [360, 768, 1280]) {
    test(`lista e filtra professores a ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/api/v1/professors', (route) => route.fulfill({ json: [professor] }));
      await page.goto('/professores');
      await expect(page.getByText(professor.employeeName, { exact: true })).toBeVisible();
      if (width === 360) {
        await expect(page.getByRole('table')).toBeHidden();
        await expect(page.getByRole('button', { name: /mais ações/i })).toBeVisible();
      } else {
        await expect(page.getByRole('table')).toBeVisible();
      }
      const search = page.getByRole('searchbox', { name: 'Buscar por nome' });
      await search.fill('outro nome');
      await expect(page.getByText(professor.employeeName, { exact: true })).toBeHidden();
      await search.fill('souza');
      await expect(page.getByText(professor.employeeName, { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }

  test('mostra indisponibilidade de composição sem renderizar a tabela', async ({ page }) => {
    await page.route('**/api/v1/professors', (route) =>
      route.fulfill({ status: 503, json: { code: 'BFF-DEPENDENCY' } }),
    );
    await page.goto('/professores');
    await expect(page.getByRole('alert')).toContainText(/indisponível/i);
    await expect(page.getByRole('table')).toHaveCount(0);
  });
  for (const status of [404, 409]) {
    test(`preserva o cadastro na recusa ${status} do funcionário`, async ({ page }) => {
      await page.route('**/api/v1/employees', (route) => route.fulfill({ json: [
        { id: 'emp-1', name: 'Mariana Souza', status: 'Active', enabled: true },
        { id: 'emp-2', name: 'Carlos Dias', status: 'Inactive', enabled: true },
      ] }));
      await page.route('**/api/v1/professors', async (route) => {
        if (route.request().method() === 'GET') {
          await route.fulfill({ json: [] });
          return;
        }
        await route.fulfill({
          status,
          json: { code: status === 409 ? 'BFF-EMPLOYEE-INACTIVE' : 'EMPLOYEE-NOT-FOUND' },
        });
      });
      await page.goto('/professores');
      await page.getByRole('button', { name: 'Novo professor' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox', { name: 'Funcionário' }).click();
      await expect(page.getByRole('option', { name: 'Carlos Dias' })).toHaveCount(0);
      await page.getByRole('option', { name: 'Mariana Souza' }).click();
      await dialog.getByLabel('Data de início').fill('2025-03-01');
      await dialog.getByRole('combobox', { name: 'Vínculo' }).click();
      await page.getByRole('option', { name: 'Efetivo' }).click();

      const request = page.waitForRequest((item) =>
        item.method() === 'POST' && new URL(item.url()).pathname === '/api/v1/professors',
      );
      await dialog.getByRole('button', { name: 'Criar professor' }).click();
      expect((await request).postDataJSON()).toEqual({
        employeeId: 'emp-1', active: true, startDate: '2025-03-01', appointment: 'permanent',
      });
      await expect(dialog.getByRole('alert')).toBeVisible();
      await expect(dialog.getByLabel('Data de início')).toHaveValue('2025-03-01');
      await expect(dialog.getByRole('combobox', { name: 'Funcionário' })).toContainText('Mariana Souza');
    });
  }
  for (const method of ['PATCH', 'PUT']) {
    test(`edita o professor com ${method} e o corpo previsto pelo contrato`, async ({ page }) => {
      await page.route('**/api/v1/employees', (route) => route.fulfill({ json: [
        { id: 'emp-1', name: 'Mariana Souza', status: 'Active', enabled: true },
      ] }));
      await page.route('**/api/v1/professors', (route) => route.fulfill({ json: [professor] }));
      await page.route('**/api/v1/professors/prof-1', (route) =>
        route.fulfill({ json: { ...professor, active: false } }),
      );
      await page.goto('/professores');
      await page.getByRole('button', { name: 'Editar', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Editar professor' });
      await dialog.getByRole('checkbox', { name: 'Professor ativo' }).uncheck();
      const request = page.waitForRequest((item) =>
        item.method() === method && new URL(item.url()).pathname === '/api/v1/professors/prof-1',
      );
      await dialog.getByRole('button', {
        name: method === 'PATCH' ? 'Salvar alterações' : 'Salvar cadastro completo',
      }).click();
      expect((await request).postDataJSON()).toEqual(method === 'PATCH' ? { active: false } : {
        employeeId: 'emp-1', startDate: '2025-03-01', appointment: 'permanent', active: false,
      });
      await expect(dialog).toBeHidden();
    });
  }
});
