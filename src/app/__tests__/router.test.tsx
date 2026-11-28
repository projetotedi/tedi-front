import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { MeResponseDto } from "@api/generated/model";
import { buildMeUser, meHandler } from "@modules/auth/__tests__/handlers";
import { server, setupAuthTestServer } from "@modules/auth/__tests__/test-utils";
import i18n from "@shared/i18n";

import { appRoutes } from "../router";

setupAuthTestServer();

const MISSING_ROUTE = "/pagina-que-nao-existe";
const NOT_FOUND_TITLE = "Não encontramos esta página";

/**
 * Mounts the real routes of the app (`appRoutes`, not a copy of them) at `route`. None of the
 * screens these tests land on asks the API for anything but GET /auth/me, so they do not depend on
 * what the other modules read.
 */
async function renderApp(route: string, user: MeResponseDto | null) {
  await i18n.changeLanguage("pt-BR");
  server.use(meHandler({ user }));

  const router = createMemoryRouter(appRoutes, { initialEntries: [route] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { router };
}

describe("The routes of the app", () => {
  it("shows the not found page for an unknown address instead of redirecting", async () => {
    const { router } = await renderApp(MISSING_ROUTE, buildMeUser());

    expect(
      await screen.findByRole("heading", { level: 2, name: NOT_FOUND_TITLE }),
    ).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Menu principal" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(MISSING_ROUTE);
  });

  it("shows the not found page to someone who is not signed in, without sending them to the login", async () => {
    const { router } = await renderApp(MISSING_ROUTE, null);

    expect(
      await screen.findByRole("heading", { level: 1, name: NOT_FOUND_TITLE }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Matrícula (RA)")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(MISSING_ROUTE);
    expect(router.state.location.search).toBe("");
  });

  it("still shows the login at /login, which the 404 does not take", async () => {
    const { router } = await renderApp("/login", null);

    expect(await screen.findByLabelText("Matrícula (RA)")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: NOT_FOUND_TITLE })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("still sends someone who is not signed in from a real protected route to the login", async () => {
    const { router } = await renderApp("/members", null);

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toBe("?returnTo=%2Fmembers");
    expect(await screen.findByLabelText("Matrícula (RA)")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: NOT_FOUND_TITLE })).not.toBeInTheDocument();
  });
});
