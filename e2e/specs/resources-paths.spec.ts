import { expect, test, type Page, type Request, type Route } from '@playwright/test';
import { loginOauth } from '../helpers/auth-api';
import { E2E_READER_USERNAME } from '../helpers/env';
import {
  createOccurrence,
  createResource,
  purgeE2eResources,
  resolveOccurrence,
  type ResourceSeeded,
} from '../helpers/resources-api';
import { dialogRoot, loginViaUi, openNav, selectMatOption } from '../helpers/ui';

/** Codes accept only [A-Z0-9-]; keep the run id short and uppercase. */
function code(prefix: string, runId: string): string {
  return `E2E-${prefix}-${runId}`.toUpperCase().slice(0, 32);
}

const LIST_PATH = '/api/v1/resources';
/** Valid UUID v4 that no resource uses, so the BFF answers 404 instead of 422. */
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

/** Records the browser's write calls to the resources BFF, to prove nothing was sent. */
function trackWrites(page: Page): Request[] {
  const writes: Request[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'GET' && new URL(req.url()).pathname.startsWith(LIST_PATH)) {
      writes.push(req);
    }
  });
  return writes;
}

/** Answers like the BFF does on failure (RFC 9457 problem body). */
function problem(route: Route, status: number, title: string): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/problem+json',
    body: JSON.stringify({ type: 'about:blank', title, status }),
  });
}

test.describe('UX-RESOURCES — caminhos felizes e infelizes', () => {
  const runId = Date.now().toString(36);
  let seeded: ResourceSeeded;

  test.beforeAll(async () => {
    const { access_token } = await loginOauth();
    await purgeE2eResources(access_token);
    seeded = await createResource(access_token, {
      code: code('PATH', runId),
      name: `E2E Caminhos ${runId}`,
      type: 'NOTEBOOK',
    });
  });

  test.afterAll(async () => {
    const { access_token } = await loginOauth();
    await purgeE2eResources(access_token);
  });

  async function openList(page: Page): Promise<void> {
    await openNav(page, 'Recursos');
    await expect(page.getByRole('heading', { name: 'Recursos', level: 1 })).toBeVisible();
    await expect(page.getByText(seeded.name, { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });
  }

  test.describe('felizes', () => {
    test.beforeEach(async ({ page }) => {
      await loginViaUi(page);
    });

    test('ciclo completo: criar com etiquetas, buscar, editar e excluir pelo detalhe', async ({
      page,
    }) => {
      await openList(page);
      const resourceCode = code('MIC', runId);
      const name = `E2E Microfone ${runId}`;
      const renamed = `E2E Microfone sem fio ${runId}`;

      await page.getByRole('button', { name: 'Novo recurso' }).click();
      const dialog = dialogRoot(page);
      await dialog.getByLabel('Código').fill(resourceCode.toLowerCase());
      await dialog.getByLabel('Nome').fill(name);
      await selectMatOption(page, 'Tipo', 'Microfone');
      // Tags are lowercased and deduplicated before they are sent.
      await dialog.getByLabel('Etiquetas').fill('av, Sala-2, av');
      await dialog.getByRole('button', { name: 'Salvar' }).click();

      const row = page.getByRole('row').filter({ hasText: name });
      await expect(row).toContainText('Microfone');
      await expect(row).toContainText('Ativo');

      // Search also matches tags.
      await page.getByLabel('Buscar').fill('sala-2');
      await expect(row).toBeVisible();
      await expect(page.getByRole('row').filter({ hasText: seeded.name })).toHaveCount(0);

      await row.getByRole('button', { name: 'Abrir' }).click();
      await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
      const fields = page.locator('.resource-detail__fields');
      await expect(fields).toContainText(resourceCode);
      await expect(fields).toContainText('Microfone');
      await expect(fields).toContainText('av, sala-2');

      await page.getByRole('button', { name: 'Editar recurso' }).click();
      await expect(dialog.getByRole('heading', { name: 'Editar recurso' })).toBeVisible();
      await dialog.getByLabel('Nome').fill(renamed);
      await dialog.getByRole('button', { name: 'Salvar' }).click();
      await expect(page.getByRole('heading', { name: renamed, level: 1 })).toBeVisible();

      await page.getByRole('button', { name: 'Excluir recurso' }).click();
      await expect(
        dialogRoot(page).getByRole('heading', { name: `Excluir ${renamed}?` }),
      ).toBeVisible();
      await dialogRoot(page).getByRole('button', { name: 'Excluir', exact: true }).click();

      await expect(page).toHaveURL(/\/recursos$/);
      await expect(page.getByText(seeded.name, { exact: true }).first()).toBeVisible();
      await expect(page.getByText(renamed, { exact: true })).toHaveCount(0);
    });

    test('ocorrência com prioridade alta aparece aberta e entra na contagem', async ({
      page,
    }) => {
      await page.goto(`/recursos/${seeded.id}`);
      await expect(page.getByRole('heading', { name: seeded.name, level: 1 })).toBeVisible();
      const occurrences = page.locator('.resource-detail__occurrences');
      const count = occurrences.locator('.resource-detail__count');
      const before = Number(await count.textContent());

      await page.getByRole('button', { name: 'Registrar ocorrência' }).click();
      const dialog = dialogRoot(page);
      await expect(dialog).toContainText(`Recurso: ${seeded.name}`);
      await dialog.getByLabel('Descrição').fill('Tela trincada');
      await selectMatOption(page, 'Tipo', 'Dano');
      await selectMatOption(page, 'Prioridade', 'Alta');
      await dialog.getByRole('button', { name: 'Registrar', exact: true }).click();

      await expect(occurrences).toContainText('Tela trincada — Aberta');
      await expect(occurrences).toContainText('Dano · Prioridade alta');
      await expect(count).toHaveText(String(before + 1));
    });
  });

  test.describe('felizes — perfil somente leitura', () => {
    test.beforeEach(async ({ page }) => {
      await loginViaUi(page, E2E_READER_USERNAME);
    });

    test('consulta lista e detalhe sem ações de escrita', async ({ page }) => {
      // canWrite starts false and flips only after /identidade/me, so wait for it
      // before asserting that the write CTAs are absent.
      const me = page.waitForResponse((res) => res.url().includes('/identidade/me'));
      await page.goto('/recursos');
      await me;
      await expect(page.getByText(seeded.name, { exact: true }).first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByRole('button', { name: 'Novo recurso' })).toHaveCount(0);
      const row = page.getByRole('row').filter({ hasText: seeded.name });
      await expect(row.getByRole('button', { name: 'Editar' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Excluir' })).toHaveCount(0);

      await row.getByRole('button', { name: 'Abrir' }).click();
      await expect(page.getByRole('heading', { name: seeded.name, level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Reservas futuras' })).toBeVisible();
      for (const cta of ['Editar recurso', 'Excluir recurso', 'Registrar ocorrência']) {
        await expect(page.getByRole('button', { name: cta })).toHaveCount(0);
      }
    });
  });

  test.describe('infelizes', () => {
    test.beforeEach(async ({ page }) => {
      await loginViaUi(page);
    });

    test('formulário de recurso inválido não envia nada', async ({ page }) => {
      await openList(page);
      const writes = trackWrites(page);
      await page.getByRole('button', { name: 'Novo recurso' }).click();
      const dialog = dialogRoot(page);

      await dialog.getByRole('button', { name: 'Salvar' }).click();
      await expect(
        dialog.getByText('Use de 3 a 32 letras ou números, separados por hífen (ex.: PROJ-01).'),
      ).toBeVisible();
      await expect(dialog.getByText('Informe o nome do recurso.')).toBeVisible();
      await expect(dialog.getByText('Selecione o tipo.')).toBeVisible();

      // Wrong format, whitespace-only name and malformed tags are still refused.
      await dialog.getByLabel('Código').fill('PROJ_01');
      await dialog.getByLabel('Nome').fill('   ');
      await selectMatOption(page, 'Tipo', 'Projetor');
      await dialog.getByLabel('Etiquetas').fill('sala multimídia');
      await dialog.getByRole('button', { name: 'Salvar' }).click();
      await expect(
        dialog.getByText('Use de 3 a 32 letras ou números, separados por hífen (ex.: PROJ-01).'),
      ).toBeVisible();
      await expect(dialog.getByText('Informe o nome do recurso.')).toBeVisible();
      await expect(dialog.getByText(/Até 10 etiquetas de letras minúsculas/)).toBeVisible();
      await expect(dialog.getByText('Selecione o tipo.')).toHaveCount(0);

      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(page.locator('mat-dialog-container')).toHaveCount(0);
      expect(writes).toHaveLength(0);
    });

    test('formulários de ocorrência vazios não enviam nada', async ({ page }) => {
      const { access_token } = await loginOauth();
      await createOccurrence(access_token, seeded.id, {
        description: 'Bateria viciada',
        type: 'MALFUNCTION',
      });
      await page.goto(`/recursos/${seeded.id}`);
      await expect(page.getByRole('heading', { name: seeded.name, level: 1 })).toBeVisible();
      const writes = trackWrites(page);
      const dialog = dialogRoot(page);

      await page.getByRole('button', { name: 'Registrar ocorrência' }).click();
      await dialog.getByLabel('Descrição').fill('   ');
      await dialog.getByRole('button', { name: 'Registrar', exact: true }).click();
      await expect(dialog.getByText('Descreva a ocorrência.')).toBeVisible();
      await expect(dialog.getByText('Selecione o tipo.')).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancelar' }).click();

      await page
        .locator('.resource-detail__occurrences')
        .getByRole('button', { name: 'Resolver ocorrência Bateria viciada' })
        .click();
      await dialog.getByRole('button', { name: 'Resolver', exact: true }).click();
      await expect(dialog.getByText('Informe a resolução.')).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancelar' }).click();

      await expect(page.locator('mat-dialog-container')).toHaveCount(0);
      expect(writes).toHaveLength(0);
    });

    test('resolver ocorrência já resolvida em outra sessão mostra a recusa 409', async ({
      page,
    }) => {
      const { access_token } = await loginOauth();
      const occurrence = await createOccurrence(access_token, seeded.id, {
        description: 'Cabo de força solto',
        type: 'OTHER',
      });
      await page.goto(`/recursos/${seeded.id}`);
      const occurrences = page.locator('.resource-detail__occurrences');
      await expect(occurrences).toContainText('Cabo de força solto — Aberta');

      await occurrences
        .getByRole('button', { name: 'Resolver ocorrência Cabo de força solto' })
        .click();
      const dialog = dialogRoot(page);
      await dialog.getByLabel('Resolução').fill('Cabo reconectado');
      // Someone else resolves it while the dialog is open.
      await resolveOccurrence(access_token, seeded.id, occurrence.id, 'Resolvido por outra pessoa');
      await dialog.getByRole('button', { name: 'Resolver', exact: true }).click();

      await expect(dialog.getByRole('alert')).toContainText('Esta ocorrência já foi resolvida.');
      await expect(dialog.getByLabel('Resolução')).toHaveValue('Cabo reconectado');
      await dialog.getByRole('button', { name: 'Cancelar' }).click();

      await page.reload();
      await expect(occurrences).toContainText('Cabo de força solto — Resolvida');
      await expect(occurrences).toContainText('Resolução: Resolvido por outra pessoa');
    });

    test('recurso inexistente mostra "não encontrado" e volta para a lista', async ({
      page,
    }) => {
      await page.goto(`/recursos/${MISSING_ID}`);
      await expect(page.getByText('Recurso não encontrado.')).toBeVisible();
      await expect(
        page.getByText('O recurso solicitado não existe ou não está mais disponível.'),
      ).toBeVisible();
      await page.locator('app-empty-state').getByRole('link', { name: 'Voltar para Recursos' }).click();
      await expect(page.getByRole('heading', { name: 'Recursos', level: 1 })).toBeVisible();
    });

    test('BFF indisponível (503) na lista: banner, sem tabela nem lista vazia', async ({
      page,
    }) => {
      await page.route(
        (url) => url.pathname === LIST_PATH,
        (route) => problem(route, 503, 'Resources context unavailable'),
      );
      await page.goto('/recursos');

      await expect(page.getByRole('alert')).toHaveText('Serviço de composição indisponível.');
      await expect(page.getByRole('table')).toHaveCount(0);
      await expect(page.getByText('Nenhum recurso cadastrado ainda.')).toHaveCount(0);
    });

    test('BFF indisponível (503) no detalhe: banner, sem ficha parcial', async ({ page }) => {
      await page.route(
        (url) => url.pathname === `${LIST_PATH}/${seeded.id}`,
        (route) => problem(route, 503, 'Resources context unavailable'),
      );
      await page.goto(`/recursos/${seeded.id}`);

      await expect(page.getByRole('alert')).toHaveText('Serviço de composição indisponível.');
      await expect(page.getByRole('heading', { name: seeded.name, level: 1 })).toHaveCount(0);
      await expect(page.getByText('Recurso não encontrado.')).toHaveCount(0);
    });

    test('sessão expirada (401) leva de volta ao login', async ({ page }) => {
      // An expired session also has a dead refresh token; otherwise the login guard
      // restores the session from the cookie and redirects back home.
      await page.route('**/oauth/refresh', (route) => problem(route, 401, 'Unauthorized'));
      await page.route(
        (url) => url.pathname === LIST_PATH,
        (route) => problem(route, 401, 'Unauthorized'),
      );
      await page.goto('/recursos');

      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    });

    test('recusa 403 ao salvar mantém o formulário preenchido', async ({ page }) => {
      await openList(page);
      await page.route(
        (url) => url.pathname === LIST_PATH,
        (route) =>
          route.request().method() === 'POST'
            ? problem(route, 403, 'Forbidden')
            : route.fallback(),
      );
      const name = `E2E Proibido ${runId}`;

      await page.getByRole('button', { name: 'Novo recurso' }).click();
      const dialog = dialogRoot(page);
      await dialog.getByLabel('Código').fill(code('NOPE', runId));
      await dialog.getByLabel('Nome').fill(name);
      await selectMatOption(page, 'Tipo', 'Cabo');
      await dialog.getByRole('button', { name: 'Salvar' }).click();

      await expect(dialog.getByRole('alert')).toContainText(
        'Você não tem permissão para alterar recursos.',
      );
      await expect(dialog.getByLabel('Nome')).toHaveValue(name);
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(0);
    });
  });
});
