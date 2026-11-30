/**
 * Rotas que ainda apontam para o `SurfacePlaceholder` em `app.routes` — só smoke de navegação.
 *
 * Quando uma superfície entra, a linha dela sai daqui e o próprio grupo passa a cobrir a tela.
 * Já saíram: `/salas` (UX-ROOMS, Grupo 08), `/turmas` (UX-CLASSES, Grupo 01)
 * e `/ocupacao` (UX-OCCUPANCY).
 */
export const NAV_PLACEHOLDERS = [
  { path: '/professores', label: 'Professores' },
  { path: '/recursos', label: 'Recursos' },
  { path: '/disciplinas', label: 'Disciplinas' },
  { path: '/plano-roster', label: 'Plano + roster' },
  { path: '/alunos', label: 'Alunos' },
  { path: '/recursos', label: 'Recursos' },
  { path: '/disciplinas', label: 'Disciplinas' },
  { path: '/minhas-aulas', label: 'Minhas aulas' },
] as const;
