import { Routes } from '@angular/router';

export const PROFESSORS_ROUTES: Routes = [
  {
    path: '',
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./list/professors-list.page').then((module) => module.ProfessorsListPage),
      },
      {
        path: ':id',
        loadComponent: () =>
          import('./detail/professor-detail.page').then((module) => module.ProfessorDetailPage),
      },
    ],
  },
];
