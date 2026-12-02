import { Routes } from '@angular/router';
import { AppShell } from './shell/app-shell';
import { authGuard } from './shell/auth.guard';
import { guestGuard } from './shell/guest.guard';
import { HomeLanding } from './shell/home-landing';
import { LoginPage } from './shell/login-page';
import { SurfacePlaceholder } from './shell/surface-placeholder';
import { EmployeesCreatePage } from './surfaces/ux-employees/employees-create-page';
import { EmployeesDetailPage } from './surfaces/ux-employees/employees-detail-page';
import { EmployeesListPage } from './surfaces/ux-employees/employees-list-page';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginPage,
    canActivate: [guestGuard],
  },
  {
    path: 'home',
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: '',
    component: AppShell,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        component: HomeLanding,
      },
      {
        path: 'funcionarios',
        children: [
          {
            path: '',
            pathMatch: 'full',
            component: EmployeesListPage,
          },
          {
            path: 'novo',
            component: EmployeesCreatePage,
          },
          {
            path: ':id',
            component: EmployeesDetailPage,
          },
        ],
      },
      {
        path: 'professores',
        loadChildren: () =>
          import('./surfaces/ux-professors/ux-professors.routes').then((m) => m.PROFESSORS_ROUTES),
      },
      {
        // UX-STUDENTS (Grupo 04).
        path: 'alunos',
        loadChildren: () =>
          import('./surfaces/ux-students/ux-students.routes').then((m) => m.UX_STUDENTS_ROUTES),
      },
      {
        // UX-ROOMS (Grupo 08). Único ponto de contato da tela com o shell: um
        // `loadChildren`, para a rota do dono não precisar conhecer as telas de dentro.
        path: 'salas',
        loadChildren: () =>
          import('./surfaces/ux-rooms/ux-rooms.routes').then((m) => m.ROOMS_ROUTES),
      },
      {
        path: 'recursos',
        loadChildren: () =>
          import('./surfaces/ux-resources/ux-resources.routes').then(
            (m) => m.UX_RESOURCES_ROUTES,
          ),
      },
      {
        path: 'disciplinas',
        loadComponent: () => import('./features/courses/courses.page').then(m => m.CoursesPage),
      },
      {
        path: 'disciplinas/:id',
        loadComponent: () => import('./features/courses/courses.page').then(m => m.CoursesPage),
      },
      {
        path: 'turmas',
        loadChildren: () =>
          import('./surfaces/ux-classes/ux-classes.routes').then((m) => m.UX_CLASSES_ROUTES),
      },
      {
        path: 'ocupacao',
        loadComponent: () =>
          import('./surfaces/ux-occupancy/occupancy-page').then((m) => m.OccupancyPage),
      },
      {
        path: 'plano-roster',
        loadComponent: () =>
          import('./surfaces/ux-professor-view/professor-view.page').then(
            (m) => m.ProfessorViewPage,
          ),
      },
      {
        path: 'status',
        loadComponent: () => import('./shell/status-page').then((m) => m.StatusPage),
      },
      {
        // UX-STUDENT-READ (Grupo 04).
        path: 'minhas-aulas',
        loadComponent: () =>
          import('./surfaces/ux-student-read/my-lessons.page').then((m) => m.MyLessonsPage),
      },
    ],
  },
  {
    path: '**',
    redirectTo: '',
  },
];
