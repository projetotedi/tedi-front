import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { MeResponseDto } from "@api/generated/model";
import { AuthProvider, RequireRole } from "@modules/auth";
import { buildMeUser, meHandler } from "@modules/auth/__tests__/handlers";
import { server, setupAuthTestServer } from "@modules/auth/__tests__/test-utils";
import i18n from "@shared/i18n";
import type { RouteHandle } from "@shared/lib/route-handle";

import { AppLayout } from "../layouts/AppLayout";
import { NotFoundLayout } from "../layouts/NotFoundLayout";
import { PublicLayout } from "../layouts/PublicLayout";
import { NotFoundPage } from "../pages/NotFoundPage";

setupAuthTestServer();

const MISSING_ROUTE = "/pagina-que-nao-existe";
const TITLE = "Não encontramos esta página";

interface RenderNotFoundOptions {
  /** The answer of GET /auth/me; `null` is the 401 of someone who is not signed in. */
  user?: MeResponseDto | null;
  /** The API is down: GET /auth/me fails with this. */
  failure?: "network" | number;
  /** Holds the answer of GET /auth/me until the promise settles. */
  delay?: Promise<void>;
}

/**
 * Renders an address nobody declared under the same tree as `router.tsx`: the login and the
 * password change under the public layout, the app layout behind `RequireRole`, and the 404 in its
 * own branch, outside the guard.
 */
async function renderNotFound({
  user = buildMeUser(),
  failure,
  delay,
}: RenderNotFoundOptions = {}) {
  await i18n.changeLanguage("pt-BR");
  // The title of the tab outlives a test: start from a blank one so that a title is always the
  // one this test's screen wrote.
  document.title = "";
  server.use(meHandler({ user, failure, delay }));

  const router = createMemoryRouter(
    [
      {
        element: <AuthProvider />,
        children: [
          {
            element: <PublicLayout />,
            children: [
              { path: "login", element: <p>Tela de login</p> },
              { path: "change-password", element: <p>Tela de troca de senha</p> },
            ],
          },
          {
            element: <RequireRole />,
            children: [
              {
                element: <AppLayout />,
                children: [{ path: "profile", element: <p>Tela do perfil</p> }],
              },
            ],
          },
          {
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
    ],
    { initialEntries: [MISSING_ROUTE] },
  );

  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { router };
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("The 404 page", () => {
  it("shows the 404 inside the app layout to someone who is signed in, and keeps the address", async () => {
    const { router } = await renderNotFound();

    const title = await screen.findByRole("heading", { level: 2, name: TITLE });
    expect(screen.getByRole("navigation", { name: "Menu principal" })).toBeInTheDocument();
    // The topbar says where the person is; the title of the page is the <h2> below it.
    expect(
      screen.getByRole("heading", { level: 1, name: "Página não encontrada" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "O endereço que você abriu não existe. Confira se ele foi digitado corretamente.",
      ),
    ).toBeInTheDocument();
    expect(title).toHaveFocus();
    expect(document.title).toBe("Página não encontrada · TEDI");
    expect(router.state.location.pathname).toBe(MISSING_ROUTE);
  });

  it("hides the decorative 404 numeral from screen readers", async () => {
    await renderNotFound();

    await screen.findByRole("heading", { name: TITLE });
    expect(screen.getByText("404")).toHaveAttribute("aria-hidden", "true");
  });

  it("goes to My profile with Voltar para o início", async () => {
    const user = userEvent.setup();
    const { router } = await renderNotFound();

    await user.click(await screen.findByRole("button", { name: "Voltar para o início" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/profile"));
    expect(await screen.findByText("Tela do perfil")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
  });

  it("shows the 404 on the public layout to someone who is not signed in, without going to the login", async () => {
    const { router } = await renderNotFound({ user: null });

    const title = await screen.findByRole("heading", { level: 1, name: TITLE });
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByText("Tela de login")).not.toBeInTheDocument();
    expect(title).toHaveFocus();
    expect(document.title).toBe("Página não encontrada · TEDI");
    expect(router.state.location.pathname).toBe(MISSING_ROUTE);
    expect(router.state.location.search).toBe("");
  });

  it("sends someone who is not signed in to the login with Ir para o login", async () => {
    const user = userEvent.setup();
    const { router } = await renderNotFound({ user: null });

    expect(screen.queryByRole("button", { name: "Voltar para o início" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Ir para o login" }));

    // No `returnTo`: coming back to an address that does not exist would mean nothing.
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toBe("");
    expect(await screen.findByText("Tela de login")).toBeInTheDocument();
  });

  it.each(["network", 503] as const)(
    "shows the public 404 when GET /auth/me fails with %s, and Voltar para o início leads to the unavailable screen",
    async (failure) => {
      const user = userEvent.setup();
      const { router } = await renderNotFound({ failure });

      expect(await screen.findByRole("heading", { level: 1, name: TITLE })).toBeInTheDocument();
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Ir para o login" })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe(MISSING_ROUTE);

      await user.click(screen.getByRole("button", { name: "Voltar para o início" }));

      // `RequireRole` decides what to show at /profile when the session is unknown.
      await waitFor(() => expect(router.state.location.pathname).toBe("/profile"));
      expect(
        await screen.findByRole("heading", { level: 1, name: "Serviço indisponível" }),
      ).toBeInTheDocument();
    },
  );

  it("shows the public 404 to an account that must change its password, and the button ends at /change-password", async () => {
    const user = userEvent.setup();
    const { router } = await renderNotFound({ user: buildMeUser({ mustChangePassword: true }) });

    expect(await screen.findByRole("heading", { level: 1, name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(MISSING_ROUTE);

    await user.click(screen.getByRole("button", { name: "Voltar para o início" }));

    // /profile sits behind `RequireRole`, which sends the account to the password change.
    await waitFor(() => expect(router.state.location.pathname).toBe("/change-password"));
    expect(await screen.findByText("Tela de troca de senha")).toBeInTheDocument();
  });

  it("shows a loading status, and no heading, while the session loads", async () => {
    const deferred = createDeferred();
    const { router } = await renderNotFound({ delay: deferred.promise });

    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(MISSING_ROUTE);

    deferred.resolve();

    expect(await screen.findByRole("heading", { level: 2, name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the English texts in en-US", async () => {
    await renderNotFound();
    await screen.findByRole("heading", { level: 2, name: TITLE });

    await act(async () => {
      await i18n.changeLanguage("en-US");
    });
    try {
      expect(
        screen.getByRole("heading", { level: 2, name: "We couldn't find this page" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
      expect(
        screen.getByText(
          "The address you opened does not exist. Check that it was typed correctly.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Back to home" })).toBeInTheDocument();
      expect(document.title).toBe("Page not found · TEDI");
    } finally {
      await act(async () => {
        await i18n.changeLanguage("pt-BR");
      });
    }
  });

  it("shows Go to sign in in en-US to someone who is not signed in", async () => {
    await renderNotFound({ user: null });
    await screen.findByRole("heading", { level: 1, name: TITLE });

    await act(async () => {
      await i18n.changeLanguage("en-US");
    });
    try {
      expect(
        screen.getByRole("heading", { level: 1, name: "We couldn't find this page" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Go to sign in" })).toBeInTheDocument();
    } finally {
      await act(async () => {
        await i18n.changeLanguage("pt-BR");
      });
    }
  });
});
