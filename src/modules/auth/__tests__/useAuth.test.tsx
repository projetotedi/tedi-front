import type { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { getMeQueryKey } from "@api/generated";
import { Role } from "@shared/lib/role";
import { UNAUTHORIZED_EVENT } from "@shared/lib/session-events";

import { AuthProvider } from "../AuthProvider";
import { useAuth } from "../hooks/useAuth";
import { buildMeUser, meHandler } from "./handlers";
import { renderWithProviders, server, setupAuthTestServer } from "./test-utils";

setupAuthTestServer();

function AuthProbe() {
  const { status, user } = useAuth();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="user-name">{user?.name ?? ""}</p>
    </div>
  );
}

function RetryProbe() {
  const { status, user, retrySession, isRetryingSession } = useAuth();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="user-name">{user?.name ?? ""}</p>
      <p data-testid="retrying">{String(isRetryingSession)}</p>
      <button type="button" onClick={() => void retrySession()}>
        Retry
      </button>
    </div>
  );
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

describe("useAuth", () => {
  it("calls GET /auth/me once and exposes the user", async () => {
    let calls = 0;
    server.use(
      meHandler({
        user: buildMeUser({ name: "Ana Coordenadora", role: Role.coordinator }),
        onCall: () => {
          calls += 1;
        },
      }),
    );

    await renderWithProviders(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ana Coordenadora");
    expect(calls).toBe(1);
  });

  it("treats an initial 401 as anonymous without redirecting", async () => {
    server.use(meHandler({ user: null }));

    const { router } = await renderWithProviders(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
      { route: "/" },
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
    expect(router.state.location.pathname).toBe("/");
  });

  it("exposes unavailable when GET /auth/me fails with a network error, without redirecting", async () => {
    server.use(meHandler({ failure: "network" }));

    const { router } = await renderWithProviders(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
      { route: "/people" },
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unavailable"));
    expect(screen.getByTestId("user-name")).toBeEmptyDOMElement();
    expect(router.state.location.pathname).toBe("/people");
  });

  it.each([500, 502, 503, 504])(
    "exposes unavailable when GET /auth/me answers %i, without redirecting",
    async (failure) => {
      server.use(meHandler({ failure }));

      const { router } = await renderWithProviders(
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>,
        { route: "/people" },
      );

      await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unavailable"));
      expect(router.state.location.pathname).toBe("/people");
    },
  );

  it.each([403, 404, 429])(
    "keeps treating a %i from GET /auth/me as anonymous: only the network and 5xx are the API being down",
    async (failure) => {
      server.use(meHandler({ failure }));

      await renderWithProviders(
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>,
      );

      await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
    },
  );

  it("keeps the session when a refetch of /auth/me fails with data in cache", async () => {
    server.use(meHandler({ user: buildMeUser({ name: "Ana Coordenadora" }) }));
    const { queryClient } = await renderWithProviders(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));

    let calls = 0;
    server.use(
      meHandler({
        failure: 503,
        onCall: () => {
          calls += 1;
        },
      }),
    );
    await refetchSession(queryClient);

    expect(calls).toBe(1);
    expect(queryClient.getQueryState(getMeQueryKey())?.status).toBe("error");
    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ana Coordenadora");
  });

  it("retrySession repeats GET /auth/me: stays unavailable while it is in flight and then exposes the session", async () => {
    let calls = 0;
    const onCall = () => {
      calls += 1;
    };
    server.use(meHandler({ failure: 503, onCall }));
    await renderWithProviders(
      <AuthProvider>
        <RetryProbe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unavailable"));
    expect(screen.getByTestId("retrying")).toHaveTextContent("false");

    const apiAnswer = createDeferred();
    server.use(
      meHandler({
        user: buildMeUser({ name: "Ana Coordenadora" }),
        delay: apiAnswer.promise,
        onCall,
      }),
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(calls).toBe(2));
    expect(screen.getByTestId("retrying")).toHaveTextContent("true");
    expect(screen.getByTestId("status")).toHaveTextContent("unavailable");

    apiAnswer.resolve();

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ana Coordenadora");
    expect(screen.getByTestId("retrying")).toHaveTextContent("false");
    expect(calls).toBe(2);
  });

  it("clears the session and redirects to /login?returnTo=...&reason=expired on tedi:unauthorized", async () => {
    server.use(meHandler({ user: buildMeUser({ role: Role.director }) }));

    const { router } = await renderWithProviders(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
      { route: "/people" },
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));

    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
      expect(router.state.location.search).toBe("?returnTo=%2Fpeople&reason=expired");
    });
  });
});
