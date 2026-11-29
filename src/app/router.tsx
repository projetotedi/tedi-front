import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";

import { assignmentsRoutes } from "@modules/assignments";
import { authRoutes, AuthProvider, createAuthProtectedRoutes, RequireRole } from "@modules/auth";
import { createCatalogRoutes } from "@modules/catalog";
import { createPeopleRoutes } from "@modules/people";
import { createClassesRoutes } from "@modules/classes";
import { hoursRoutes } from "@modules/hours";
import { createLessonsRoutes } from "@modules/lessons";
import type { RouteHandle } from "@shared/lib/route-handle";

import { authRouteSlots } from "./auth-slots";
import { catalogRouteSlots } from "./catalog-slots";
import { classesRouteSlots } from "./classes-slots";
import { lessonsRouteSlots } from "./lessons-slots";
import { peopleRouteSlots } from "./people-slots";
import { AppLayout } from "./layouts/AppLayout";
import { NotFoundLayout } from "./layouts/NotFoundLayout";
import { PublicLayout } from "./layouts/PublicLayout";
import { NotFoundPage } from "./pages/NotFoundPage";
import { prototypeRoutes } from "./prototype-routes";

/**
 * Única composição de rotas da aplicação.
 *
 * Cada módulo em src/modules/<modulo>/ exporta suas rotas em `routes.tsx`
 * (re-exportadas pelo index.ts do módulo). Aqui elas só são concatenadas, e o item de
 * menu de cada uma entra em `app/menu.ts`. O `catalog`, o `classes`, o `lessons`, o `people` e o `auth` são a exceção: cada
 * um exporta uma fábrica (`createCatalogRoutes`, `createClassesRoutes`, `createLessonsRoutes`, `createPeopleRoutes`,
 * `createAuthProtectedRoutes`) que recebe os slots com o que as telas dele pedem a outros módulos (`catalog-slots.tsx`,
 * hoje o card "Turmas deste curso" do `classes`; `classes-slots.tsx`, hoje o "+ Nova aula" do `lessons`;
 * `lessons-slots.tsx`, hoje a chamada e o registro do `attendance` e a cobertura e o professor(a) do
 * `assignments`;
 * `people-slots.tsx`, hoje as horas do Meu perfil, do `hours`, e os blocos da ficha do membro, do `hours`,
 * do `assignments` e do `attendance`; `auth-slots.tsx`, hoje Editar membro e
 * Inativar membro, do `people`, na lista de Membros).
 *
 * Rotas públicas (login, formulário de pré-inscrição) ficam sob PublicLayout;
 * o restante sob AppLayout, atrás de RequireRole (só exige sessão ativa; cada rota que
 * dependa de permissão usa `<RequirePermission permission="...">` por dentro, com a mesma
 * permissão do `MenuItem`).
 * Rotas autenticadas declaram `handle: { title }`, que vira o título da topbar.
 * `prototypeRoutes` são as áreas do protótipo ainda sem módulo ("Em breve").
 * Endereço que não casa com nenhuma rota cai na 404 (`NotFoundLayout`), fora do `RequireRole`:
 * logado aparece no `AppLayout`, sem sessão no `PublicLayout`.
 *
 * AuthProvider entra como rota-layout raiz (e não em app/providers.tsx) porque precisa de
 * useNavigate/useLocation, que só existem dentro do RouterProvider.
 */
export const appRoutes: RouteObject[] = [
  {
    element: <AuthProvider />,
    children: [
      {
        element: <PublicLayout />,
        children: [...authRoutes],
      },
      {
        element: <RequireRole />,
        children: [
          {
            element: <AppLayout />,
            children: [
              // Após o login, a tela padrão é "Meu perfil".
              { index: true, element: <Navigate to="/profile" replace /> },
              ...createPeopleRoutes(peopleRouteSlots),
              ...createCatalogRoutes(catalogRouteSlots),
              ...createClassesRoutes(classesRouteSlots),
              ...createLessonsRoutes(lessonsRouteSlots),
              ...assignmentsRoutes,
              ...hoursRoutes,
              ...prototypeRoutes,
              ...createAuthProtectedRoutes(authRouteSlots),
            ],
          },
        ],
      },
      {
        // Endereço inexistente (GUS-187): a 404 aparece com ou sem sessão e não troca a URL.
        element: <NotFoundLayout />,
        children: [
          {
            path: "*",
            handle: { title: "common:notFound.pageTitle" } satisfies RouteHandle,
            element: <NotFoundPage />,
          },
        ],
      },
    ],
  },
];

/** Roteador do navegador. Os testes montam `appRoutes` num `createMemoryRouter`. */
export const router = createBrowserRouter(appRoutes);
