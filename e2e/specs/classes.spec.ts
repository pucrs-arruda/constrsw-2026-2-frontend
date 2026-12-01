import { expect, test } from '@playwright/test';

import { loginOauth } from '../helpers/auth-api';
import {
  createClass,
  currentSemester,
  purgeE2eClasses,
  purgeE2eStudents,
  resolveCourseId,
  seedClassBody,
  tryCreateE2eStudent,
  type ClassRead,
  type E2eStudentRead,
} from '../helpers/classes-api';
import { E2E_PREFIX } from '../helpers/env';
import { dialogRoot, loginViaUi, logoutViaUi, openNav } from '../helpers/ui';

/**
 * Jornada E2E da UX-CLASSES + UX-CLASS-ENROLLMENTS (Grupo 01 — Épico 1)
 * na SPA real contra a stack do Compose (Frontend → BFF → classes).
 *
 * Idempotente: massa com prefixo `E2E-` criada via BFF e limpa no beforeAll/afterAll.
 */
test.describe('UX-CLASSES (Grupo 01)', () => {
  const runId = Date.now().toString(36).slice(-5).toUpperCase();
  let token: string;
  let courseId: string;
  let seeded: ClassRead;
  let enrolledStudent: E2eStudentRead | null = null;
  let extraStudent: E2eStudentRead | null = null;

  test.beforeAll(async () => {
    token = (await loginOauth()).access_token;
    const studentToken = (await loginOauth('student@pucrs.br', 'a12345678'))
      .access_token;
    const studentPayload = JSON.parse(
      Buffer.from(studentToken.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { sub?: string; studentId?: string };
    const studentSub = studentPayload.studentId ?? studentPayload.sub;

    await purgeE2eClasses(token);
    await purgeE2eStudents(token);

    courseId = await resolveCourseId(token);
    enrolledStudent = await tryCreateE2eStudent(token, `M1${runId}`);
    extraStudent = await tryCreateE2eStudent(token, `M2${runId}`);

    const initialRoster = [
      ...(enrolledStudent ? [enrolledStudent.id] : []),
      ...(studentSub ? [studentSub] : []),
    ];

    seeded = await createClass(
      token,
      seedClassBody(`CLS-${runId}`, courseId, initialRoster),
    );
  });

  test.afterAll(async () => {
    const freshToken = (await loginOauth()).access_token;
    await purgeE2eClasses(freshToken);
    await purgeE2eStudents(freshToken);
  });

  test.beforeEach(async ({ page }) => {
    await loginViaUi(page);
  });

  test('Story 1.1: navega pelo menu até Turmas, lista a turma semeada e filtra pela busca', async ({
    page,
  }) => {
    await openNav(page, 'Turmas');
    await expect(page).toHaveURL(/\/turmas$/);
    await expect(page.getByRole('heading', { name: 'Turmas' })).toBeVisible();
    await expect(page.getByText('Contexto · Turmas')).toBeVisible();

    await expect(
      page.getByRole('cell', { name: seeded.code, exact: true }),
    ).toBeVisible();

    const search = page.getByLabel('Buscar turmas');
    await search.fill('NAO-EXISTE-E2E-999');
    await expect(page.getByText('Nenhuma turma encontrada.')).toBeVisible();

    await search.fill(seeded.code);
    await expect(
      page.getByRole('cell', { name: seeded.code, exact: true }),
    ).toBeVisible();
  });

  test('Story 1.2: edita turma existente mantendo campos imutáveis bloqueados e salva via BFF', async ({
    page,
  }) => {
    await page.goto('/turmas');
    const row = page.getByRole('row').filter({ hasText: seeded.code });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Editar' }).click();

    const dialog = dialogRoot(page);
    await expect(
      dialog.getByRole('heading', { name: 'Editar turma' }),
    ).toBeVisible();
    await expect(dialog.getByLabel('Ano')).toBeDisabled();

    const seatsInput = dialog.getByLabel('Vagas');
    await seatsInput.fill('45');
    await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

    await expect(dialog).toBeHidden();
    await page.goto(`/turmas/${seeded.id}`);
    await expect(page.getByText('Vagas 45')).toBeVisible();
  });

  test('Story 1.3: detalhe exibe chips de resumo, 3 abas (Alunos | Aulas | Reservas) e link voltar no compacto', async ({
    page,
  }) => {
    await page.goto('/turmas');
    const row = page.getByRole('row').filter({ hasText: seeded.code });
    await row.getByRole('button', { name: 'Abrir' }).click();

    await expect(page).toHaveURL(new RegExp(`/turmas/${seeded.id}$`));
    await expect(
      page.getByRole('heading', { name: new RegExp(`Turma ${seeded.code}`) }),
    ).toBeVisible();

    const { year, semester } = currentSemester();
    await expect(page.getByText(`Período ${year}/${semester}`)).toBeVisible();

    await expect(
      page.getByRole('tab', { name: 'Alunos matriculados' }),
    ).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Aulas' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Reservas' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Avaliações' })).toBeVisible();

    await page.getByRole('tab', { name: 'Avaliações' }).click();
    await expect(page).toHaveURL(/[?&]aba=avaliacoes/);
    await expect(
      page.getByRole('button', { name: 'Nova avaliação' }),
    ).toHaveCount(0);

    await page.getByRole('tab', { name: 'Aulas' }).click();
    await expect(page).toHaveURL(/[?&]aba=aulas/);

    await page.setViewportSize({ width: 360, height: 740 });
    await expect(
      page.getByRole('link', { name: /Voltar para Turmas/ }),
    ).toBeVisible();
  });

  test('Story 1.4: associa aluno existente sem CTA de criar aluno e desassocia com confirmação', async ({
    page,
  }) => {
    test.skip(!extraStudent, 'Serviço students indisponível neste ambiente.');

    await page.goto(`/turmas/${seeded.id}`);
    await page
      .getByRole('button', { name: 'Associar aluno existente' })
      .click();

    await expect(
      page.getByRole('heading', { name: 'Escolher aluno já cadastrado' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Novo aluno/i }),
    ).toHaveCount(0);

    const pickerItem = page
      .getByRole('listitem')
      .filter({ hasText: extraStudent!.name });
    await expect(pickerItem).toBeVisible();
    await pickerItem.getByRole('button', { name: 'Associar' }).click();

    const enrolledRow = page
      .getByRole('row')
      .filter({ hasText: extraStudent!.name });
    await expect(enrolledRow).toBeVisible();

    await enrolledRow.getByRole('button', { name: 'Desassociar' }).click();
    const confirm = dialogRoot(page);
    await expect(
      confirm.getByRole('heading', { name: new RegExp(`Desassociar ${extraStudent!.name}`) }),
    ).toBeVisible();
    await confirm.getByRole('button', { name: 'Desassociar' }).click();

    await expect(enrolledRow).toBeHidden();
  });

  test('Story 1.1 (exclusão lógica): excluir pede confirmação e remove a turma da listagem', async ({
    page,
  }) => {
    const toDelete = await createClass(
      token,
      seedClassBody(`DEL-${runId}`, courseId),
    );

    await page.goto('/turmas');
    const row = page.getByRole('row').filter({ hasText: toDelete.code });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Excluir' }).click();

    const confirm = dialogRoot(page);
    await expect(
      confirm.getByRole('heading', {
        name: new RegExp(`Excluir turma ${toDelete.code}`),
      }),
    ).toBeVisible();
    await confirm.getByRole('button', { name: 'Excluir turma' }).click();

    await expect(
      page.getByRole('cell', { name: `${E2E_PREFIX}DEL-${runId}`, exact: true }),
    ).toBeHidden();
  });

  test('RBAC: perfil student vê turmas em modo somente leitura (sem Nova turma, Editar, Excluir ou Desassociar)', async ({
    page,
  }) => {
    await logoutViaUi(page);
    await loginViaUi(page, 'student@pucrs.br', 'a12345678');

    await openNav(page, 'Turmas');
    await expect(
      page.getByRole('cell', { name: seeded.code, exact: true }),
    ).toBeVisible();

    await expect(
      page.getByRole('button', { name: 'Nova turma' }),
    ).toHaveCount(0);
    const row = page.getByRole('row').filter({ hasText: seeded.code });
    await expect(row.getByRole('button', { name: 'Abrir' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Editar' })).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Excluir' })).toHaveCount(0);

    await row.getByRole('button', { name: 'Abrir' }).click();
    await expect(
      page.getByRole('heading', { name: new RegExp(`Turma ${seeded.code}`) }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Associar aluno existente' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Desassociar' }),
    ).toHaveCount(0);
    await expect(
      page.getByText('Lista de colegas protegida pela LGPD.'),
    ).toBeVisible();
    if (enrolledStudent) {
      await expect(page.getByText(enrolledStudent.name)).toHaveCount(0);
    }

    await page.getByRole('tab', { name: 'Avaliações' }).click();
    await expect(
      page.getByRole('button', { name: 'Nova avaliação' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Nova avaliação' }).click();
    await page
      .getByPlaceholder('Compartilhe seu feedback sobre a turma...')
      .fill('Avaliação anônima E2E do aluno');
    await page.getByRole('button', { name: 'Enviar avaliação' }).click();
    await expect(
      page.getByText('Avaliação anônima E2E do aluno'),
    ).toBeVisible();
  });
});
