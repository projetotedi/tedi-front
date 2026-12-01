import type { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getMeQueryKey } from "@api/generated";
import { Role } from "@shared/lib/role";

import { AuthProvider } from "../AuthProvider";
import { useAuth } from "../hooks/useAuth";
import { buildMeUser, meHandler } from "./handlers";
import { RequireRole } from "../components/RequireRole";
import { renderRoutes, renderWithProviders, server, setupAuthTestServer } from "./test-utils";

setupAuthTestServer();

function Protected() {
  return <p>Conteúdo protegido</p>;
}

function StatusProbe() {
  const { status } = useAuth();
  return <p data-testid="status">{status}</p>;
}

/**
 * Repete o GET /auth/me da sessão em cache e espera os observers da query serem avisados do
 * resultado: sem a espera, o React ainda não renderizou a resposta e um teste que confere que a
 * sessão continua passaria mesmo se ela tivesse caído.
 */
async function refetchSession(queryClient: QueryClient) {
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: getMeQueryKey() });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Como no app: `/login` é uma rota à parte, fora do guarda. No `renderProtected` o guarda continua
// montado em `/login` e redireciona outra vez, o que apaga o `returnTo` logo depois do redirecionamento.
function renderGuardedRoutes(route: string) {
  return renderRoutes(
    [
      { path: "/login", element: <p>Tela de login</p> },
      { element: <RequireRole />, children: [{ path: "*", element: <Protected /> }] },
    ],
    { route },
  );
}

function renderProtected(route: string) {
  return renderWithProviders(
    <AuthProvider>
      <RequireRole>
        <Protected />
      </RequireRole>
      <StatusProbe />
    </AuthProvider>,
    { route },
  );
}

describe("anonymous", () => {
  it("redirects an anonymous user to /login?returnTo=%2Fpeople", async () => {
    server.use(meHandler({ user: null }));
    const { router } = await renderProtected("/people");

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
      expect(router.state.location.search).toBe("?returnTo=%2Fpeople");
    });
  });
});

it("requires only an active session", async () => {
  server.use(meHandler({ user: buildMeUser({ role: Role.member }) }));
  await renderProtected("/");
  expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
});

it("does not redirect nor render children while loading", async () => {
  server.use(
    http.get("*/auth/me", async () => {
      await delay("infinite");
      return HttpResponse.json(buildMeUser());
    }),
  );

  const { router } = await renderProtected("/people");

  expect(screen.getByRole("status")).toHaveTextContent("Carregando sua sessão...");
  expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/people");
});

it("sends an account that must change its password to /change-password, from any route", async () => {
  server.use(meHandler({ user: buildMeUser({ mustChangePassword: true }) }));
  const { router } = await renderProtected("/classes");

  await waitFor(() => expect(router.state.location.pathname).toBe("/change-password"));
  expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
});

describe("API down", () => {
  it.each(["network", 500, 503] as const)(
    "keeps /people and shows Serviço indisponível when /auth/me fails with %s",
    async (failure) => {
      server.use(meHandler({ failure }));
      const { router } = await renderProtected("/people");

      const title = await screen.findByRole("heading", { level: 1, name: "Serviço indisponível" });

      expect(title).toHaveFocus();
      expect(screen.getByRole("main")).toContainElement(title);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não conseguimos falar com o servidor agora.",
      );
      expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
      expect(screen.getByTestId("status")).toHaveTextContent("unavailable");
      expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/people");
      expect(document.title).toBe("Serviço indisponível");
    },
  );

  it("Tentar de novo loads the requested page when the API is back", async () => {
    let calls = 0;
    const onCall = () => {
      calls += 1;
    };
    server.use(meHandler({ failure: 503, onCall }));
    const { router } = await renderProtected("/people");
    const button = await screen.findByRole("button", { name: "Tentar de novo" });

    server.use(meHandler({ user: buildMeUser(), onCall }));
    await userEvent.setup().click(button);

    expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Serviço indisponível" })).not.toBeInTheDocument();
    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    expect(router.state.location.pathname).toBe("/people");
    expect(calls).toBe(2);
  });

  it("keeps the screen while the retry is in flight, with the button busy and no loading text", async () => {
    let calls = 0;
    const onCall = () => {
      calls += 1;
    };
    server.use(meHandler({ failure: 503, onCall }));
    await renderProtected("/people");
    const button = await screen.findByRole("button", { name: "Tentar de novo" });

    const apiAnswer = createDeferred();
    server.use(meHandler({ user: buildMeUser(), delay: apiAnswer.promise, onCall }));
    await userEvent.setup().click(button);

    await waitFor(() => expect(calls).toBe(2));
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
    expect(
      screen.getByRole("heading", { level: 1, name: "Serviço indisponível" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Carregando sua sessão...")).not.toBeInTheDocument();

    apiAnswer.resolve();

    expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("a retry that fails again keeps the screen, focuses the title and does not call the API again by itself", async () => {
    let calls = 0;
    server.use(
      meHandler({
        failure: 503,
        onCall: () => {
          calls += 1;
        },
      }),
    );
    const { router } = await renderProtected("/people");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Serviço indisponível" })).toHaveFocus(),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Serviço indisponível");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(router.state.location.pathname).toBe("/people");

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(calls).toBe(2);
  });

  it("a retry answered with 401 goes to /login?returnTo=%2Fpeople, without reason=expired", async () => {
    server.use(meHandler({ failure: 503 }));
    const { router } = await renderGuardedRoutes("/people");
    const button = await screen.findByRole("button", { name: "Tentar de novo" });

    server.use(meHandler({ user: null }));
    await userEvent.setup().click(button);

    expect(await screen.findByText("Tela de login")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.search).toBe("?returnTo=%2Fpeople");
    expect(screen.queryByRole("heading", { name: "Serviço indisponível" })).not.toBeInTheDocument();
  });

  it("does not replace a screen that is already open when a refetch of /auth/me fails", async () => {
    server.use(meHandler({ user: buildMeUser() }));
    const { queryClient, router } = await renderProtected("/people");
    expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();

    server.use(meHandler({ failure: 503 }));
    await refetchSession(queryClient);

    expect(queryClient.getQueryState(getMeQueryKey())?.status).toBe("error");
    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Serviço indisponível" })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/people");
  });
});
