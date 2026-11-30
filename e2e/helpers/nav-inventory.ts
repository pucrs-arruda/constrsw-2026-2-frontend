/**
 * Rotas que ainda apontam para o `SurfacePlaceholder` em `app.routes` — só smoke de navegação.
 *
 * **Está vazio de propósito:** todas as superfícies do menu já foram entregues. A lista some à
 * medida que cada grupo entrega a sua, e quem voltar a precisar de um placeholder acrescenta a
 * linha de volta aqui.
 *
 * A verdade é o `app.routes.ts`: uma rota só entra nesta lista enquanto estiver ligada a
 * `SurfacePlaceholder`. Listar aqui uma rota que já tem tela faz o cenário cobrar "Superfície em
 * construção" numa página real, e o teste falha sem haver defeito.
 */
export const NAV_PLACEHOLDERS: readonly { path: string; label: string }[] = [];
