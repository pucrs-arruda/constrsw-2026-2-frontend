import { defineConfig } from '@playwright/test';

import base from './playwright.config';

/**
 * Execução de **evidência**: a mesma suíte, gravando tudo mesmo quando passa.
 *
 * A configuração padrão captura só em falha, que é o certo no dia a dia — vídeo e trace de
 * centenas de execuções verdes custam tempo e disco sem acrescentar nada.
 *
 * Esta existe para o caso oposto: provar que a suíte passou. Cada teste sai com vídeo, trace
 * navegável e as capturas rotuladas que o próprio spec anexa, num relatório HTML separado.
 *
 * ```bash
 * npm run e2e:evidencia      # roda e grava
 * npm run e2e:evidencia:ver  # abre o relatório
 * ```
 */
export default defineConfig({
  ...base,
  outputDir: './e2e-evidencia/artefatos',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'e2e-evidencia/relatorio' }],
    // Resultado legível por máquina, para conferir a execução sem abrir o relatório.
    ['json', { outputFile: 'e2e-evidencia/resultado.json' }],
  ],
  use: {
    ...base.use,
    trace: 'on',
    video: 'on',
    screenshot: 'on',
  },
});
