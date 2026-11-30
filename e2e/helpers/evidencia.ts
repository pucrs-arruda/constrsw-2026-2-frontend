import { test, type Page } from '@playwright/test';

/**
 * Prova visual de um passo do teste.
 *
 * O Playwright já guarda vídeo e trace, mas os dois provam *que o teste rodou*. O que o relatório
 * não mostra sozinho é **o que cada passo verificou** — e é isso que se quer ao apresentar: uma
 * imagem nomeada, no ponto exato em que a asserção passou.
 *
 * Cada chamada vira um passo rotulado no relatório HTML, com a captura anexada. Como roda depois
 * do `expect`, a imagem registra a tela **já no estado verificado**, não um instante qualquer.
 */
export async function evidencia(page: Page, titulo: string): Promise<void> {
  await test.step(`📸 ${titulo}`, async () => {
    const imagem = await page.screenshot({ fullPage: false });
    await test.info().attach(titulo, { body: imagem, contentType: 'image/png' });
  });
}
