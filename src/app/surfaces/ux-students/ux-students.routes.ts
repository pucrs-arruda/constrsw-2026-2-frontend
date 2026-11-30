import { Routes } from '@angular/router';

/** UX-STUDENTS (Grupo 04). Registrada no shell por um único `loadChildren` em `/alunos`. */
export const UX_STUDENTS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./list/students-list.page').then((m) => m.StudentsListPage),
    title: 'Alunos',
  },
  {
    path: 'novo',
    loadComponent: () =>
      import('./create/students-create.page').then((m) => m.StudentsCreatePage),
    title: 'Novo aluno',
  },
  {
    path: ':id',
    loadComponent: () =>
      import('./detail/student-detail.page').then((m) => m.StudentDetailPage),
    title: 'Aluno',
  },
];
