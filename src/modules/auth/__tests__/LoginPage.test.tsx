import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LoginDto } from "@api/generated/model";

import { AuthProvider } from "../AuthProvider";
import { SLOW_NOTICE_DELAY_MS } from "../hooks/useSlowRequestNotice";
import { LoginPage } from "../pages/LoginPage";
import { buildMeUser, loginHandler, meHandler } from "./handlers";
import { renderWithProviders, server, setupAuthTestServer } from "./test-utils";

setupAuthTestServer();

const RA = "202400001";
const PASSWORD = "senha-segura-1";
const SLOW_NOTICE = "Conectando ao servidor, isso pode levar até um minuto";
const SESSION_LOADING = "Carregando sua sessão...";

// O LoginPage só existe em /login, como no router real. O harness padrão monta o elemento numa
// rota "*", em que ele continuaria montado depois do redirecionamento e redirecionaria de novo.
async function renderLoginPage(route: string, { waitForSession = true } = {}) {
  const view = await renderWithProviders(
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<p>Destino do redirecionamento</p>} />
      </Routes>
    </AuthProvider>,
    { route },
  );
  if (waitForSession) {
    await waitFor(() => expect(screen.queryByText(SESSION_LOADING)).not.toBeInTheDocument());
  }
  return view;
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function raField() {
  return screen.getByLabelText("Matrícula (RA)");
}

function passwordField() {
  return screen.getByLabelText("Senha");
}

async function fillAndSubmit(user: UserEvent, values: Partial<LoginDto> = {}) {
  await user.type(raField(), values.ra ?? RA);
  await user.type(passwordField(), values.password ?? PASSWORD);
  await user.click(screen.getByRole("button", { name: "Entrar" }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("LoginPage", () => {
  it("shows the expired session message when reason=expired", async () => {
    server.use(meHandler({ user: null }));
    await renderLoginPage("/login?reason=expired");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sua sessão expirou. Entre novamente.",
    );
  });

  it("does not show the expired session message without reason", async () => {
    server.use(meHandler({ user: null }));
    await renderLoginPage("/login");

    await screen.findByRole("heading", { name: "Entrar" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a loading skeleton instead of the form while the session loads", async () => {
    const session = createDeferred();
    server.use(
      http.get("*/auth/me", async () => {
        await session.promise;
        return HttpResponse.json({ statusCode: 401, message: "Unauthorized" }, { status: 401 });
      }),
    );
    await renderLoginPage("/login", { waitForSession: false });

    expect(await screen.findByRole("status")).toHaveTextContent(SESSION_LOADING);
    expect(screen.queryByLabelText("Matrícula (RA)")).not.toBeInTheDocument();

    session.resolve();
    expect(await screen.findByLabelText("Matrícula (RA)")).toBeInTheDocument();
    expect(screen.queryByText(SESSION_LOADING)).not.toBeInTheDocument();
  });

  it("shows the login form when /auth/me fails with 503", async () => {
    server.use(meHandler({ failure: 503 }));
    const { router } = await renderLoginPage("/login");

    expect(await screen.findByLabelText("Matrícula (RA)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeInTheDocument();
    expect(screen.queryByText("Serviço indisponível")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("signs in from the form when /auth/me failed but the API is back at the submit", async () => {
    const user = userEvent.setup();
    server.use(meHandler({ failure: 503 }), loginHandler());
    const { router } = await renderLoginPage("/login?returnTo=%2Fpeople");

    await fillAndSubmit(user);

    await waitFor(() => expect(router.state.location.pathname).toBe("/people"));
  });

  it("redirects to returnTo when the session becomes authenticated", async () => {
    server.use(meHandler({ user: buildMeUser() }));
    const { router } = await renderLoginPage("/login?returnTo=%2Fpeople");

    await waitFor(() => expect(router.state.location.pathname).toBe("/people"));
  });

  it("redirects to / when returnTo is an external target", async () => {
    server.use(meHandler({ user: buildMeUser() }));
    const { router } = await renderLoginPage(`/login?returnTo=${encodeURIComponent("//evil.com")}`);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});

describe("LoginPage form", () => {
  it("renders accessible labels, the heading and a 44px submit target", async () => {
    server.use(meHandler({ user: null }));
    await renderLoginPage("/login");

    expect(raField()).toBeInTheDocument();
    expect(passwordField()).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Entrar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar senha" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrar" })).toHaveClass("min-h-11");
    expect(raField()).toHaveClass("min-h-11", "text-base");
    expect(passwordField()).toHaveClass("min-h-11", "text-base");
  });

  it("shows the password hint", async () => {
    server.use(meHandler({ user: null }));
    await renderLoginPage("/login");

    expect(passwordField()).toHaveAccessibleDescription("Mínimo de 8 caracteres");
  });

  it("signs in and navigates to /", async () => {
    const user = userEvent.setup();
    const calls: LoginDto[] = [];
    server.use(meHandler({ user: null }), loginHandler({ onCall: (body) => calls.push(body) }));
    const { router } = await renderLoginPage("/login");

    await fillAndSubmit(user);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(screen.getByText("Destino do redirecionamento")).toBeInTheDocument();
    expect(calls).toEqual([{ ra: RA, password: PASSWORD }]);
  });

  it("signs in and navigates to returnTo", async () => {
    const user = userEvent.setup();
    server.use(meHandler({ user: null }), loginHandler());
    const { router } = await renderLoginPage("/login?returnTo=%2Fpeople");

    await fillAndSubmit(user);

    await waitFor(() => expect(router.state.location.pathname).toBe("/people"));
    expect(router.state.location.search).toBe("");
  });

  it("does not keep /login in the history after signing in", async () => {
    const user = userEvent.setup();
    server.use(meHandler({ user: null }), loginHandler());
    const { router } = await renderLoginPage("/login");

    await fillAndSubmit(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));

    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("shows a generic message on invalid credentials without pointing at a field", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "INVALID_CREDENTIALS" } }),
    );
    const { router } = await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Matrícula ou senha incorretos");
    expect(raField()).not.toHaveAttribute("aria-invalid", "true");
    expect(passwordField()).not.toHaveAttribute("aria-invalid", "true");
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.search).toBe("");
  });

  it("shows the disabled-access message", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "ACCESS_DISABLED" } }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Seu acesso está inativo, fale com a coordenação",
    );
  });

  it("shows the pending-registration message without pointing at a field", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "REGISTRATION_PENDING" } }),
    );
    const { router } = await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Seu cadastro está aguardando a validação da coordenação. Assim que for aprovado, você poderá entrar.",
    );
    expect(raField()).not.toHaveAttribute("aria-invalid", "true");
    expect(passwordField()).not.toHaveAttribute("aria-invalid", "true");
    expect(router.state.location.pathname).toBe("/login");
  });

  it("shows the rejected-registration message without pointing at a field", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "REGISTRATION_REJECTED" } }),
    );
    const { router } = await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Seu cadastro não foi aprovado. Fale com a coordenação.",
    );
    expect(raField()).not.toHaveAttribute("aria-invalid", "true");
    expect(passwordField()).not.toHaveAttribute("aria-invalid", "true");
    expect(router.state.location.pathname).toBe("/login");
  });

  it("shows the rate-limit message", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 429, error: "TOO_MANY_ATTEMPTS" } }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Muitas tentativas, aguarde alguns minutos",
    );
  });

  it("shows the network message when the server cannot be reached", async () => {
    const user = userEvent.setup();
    server.use(meHandler({ user: null }), loginHandler({ networkError: true }));
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível conectar");
  });

  it("shows the network message when the gateway answers 503", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 503, error: "SERVICE_UNAVAILABLE" } }),
    );
    const { router } = await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível conectar");
    await waitFor(() => expect(raField()).toHaveFocus());
    expect(raField()).not.toHaveAttribute("aria-invalid", "true");
    expect(passwordField()).not.toHaveAttribute("aria-invalid", "true");
    expect(router.state.location.pathname).toBe("/login");
  });

  it("shows the network message when the proxy answers 502 with an HTML page", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      http.post(
        "*/auth/login",
        () =>
          new HttpResponse("<html><body>502 Bad Gateway</body></html>", {
            status: 502,
            headers: { "Content-Type": "text/html" },
          }),
      ),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível conectar");
    await waitFor(() => expect(raField()).toHaveFocus());
  });

  it("shows a fallback message on an unexpected server error", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 500, error: "INTERNAL_SERVER_ERROR" } }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível entrar. Tente novamente.",
    );
  });

  it("moves focus back to the RA field after an error", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "INVALID_CREDENTIALS" } }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    await screen.findByRole("alert");
    await waitFor(() => expect(raField()).toHaveFocus());
  });

  it("moves focus back to the RA field when the error arrives after the fields were locked", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred();
    server.use(
      meHandler({ user: null }),
      loginHandler({
        delay: deferred.promise,
        error: { statusCode: 401, error: "INVALID_CREDENTIALS" },
      }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);
    await screen.findByRole("button", { name: "Entrando…" });
    expect(raField()).toBeDisabled();
    expect(raField()).not.toHaveFocus();

    deferred.resolve();

    await screen.findByRole("alert");
    await waitFor(() => expect(raField()).toHaveFocus());
  });

  it("links the error message to the RA field so it is read together with the focus", async () => {
    const user = userEvent.setup();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "INVALID_CREDENTIALS" } }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    await screen.findByRole("alert");
    expect(raField()).toHaveAccessibleDescription("Matrícula ou senha incorretos");
  });

  it("disables the form while submitting", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred();
    server.use(meHandler({ user: null }), loginHandler({ delay: deferred.promise }));
    await renderLoginPage("/login");

    await fillAndSubmit(user);

    const button = await screen.findByRole("button", { name: "Entrando…" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button.querySelector("[data-slot='spinner']")).toBeInTheDocument();
    expect(raField()).toBeDisabled();
    expect(passwordField()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Mostrar senha" })).toBeDisabled();

    deferred.resolve();
    await waitFor(() => expect(screen.getByText("Destino do redirecionamento")).toBeVisible());
  });

  it("does not send a second POST /auth/login on a double click", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred();
    let calls = 0;
    server.use(
      meHandler({ user: null }),
      loginHandler({
        delay: deferred.promise,
        onCall: () => {
          calls += 1;
        },
      }),
    );
    await renderLoginPage("/login");

    await user.type(raField(), RA);
    await user.type(passwordField(), PASSWORD);
    const button = screen.getByRole("button", { name: "Entrar" });
    await user.dblClick(button);
    await user.click(button);
    await user.click(button);

    await waitFor(() => expect(calls).toBeGreaterThan(0));
    expect(calls).toBe(1);

    deferred.resolve();
    await waitFor(() => expect(screen.getByText("Destino do redirecionamento")).toBeVisible());
    expect(calls).toBe(1);
  });

  it("clears the previous error when the next attempt starts", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred();
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "INVALID_CREDENTIALS" } }),
    );
    await renderLoginPage("/login");
    await fillAndSubmit(user);
    await screen.findByRole("alert");

    server.use(loginHandler({ delay: deferred.promise }));
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await screen.findByRole("button", { name: "Entrando…" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    deferred.resolve();
    await waitFor(() => expect(screen.getByText("Destino do redirecionamento")).toBeVisible());
  });

  it("shows the slow-connection notice after 3s and hides it on response", async () => {
    // shouldAdvanceTime: o relógio falso anda junto com o real, senão os timers do React Query e
    // do waitFor nunca disparariam; o salto de 3 s é dado à mão com advanceTimersByTime.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const deferred = createDeferred();
    server.use(meHandler({ user: null }), loginHandler({ delay: deferred.promise }));
    await renderLoginPage("/login");

    await fillAndSubmit(user);
    await screen.findByRole("button", { name: "Entrando…" });
    const region = screen.getByRole("status");
    expect(region).not.toHaveTextContent(SLOW_NOTICE);

    act(() => {
      vi.advanceTimersByTime(SLOW_NOTICE_DELAY_MS);
    });
    await waitFor(() => expect(region).toHaveTextContent(SLOW_NOTICE));
    expect(screen.getByRole("status")).toBe(region);

    deferred.resolve();
    await waitFor(() => expect(screen.queryByText(SLOW_NOTICE)).not.toBeInTheDocument());
  });

  it("has the polite status region in the DOM, empty, before the 3s notice", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const deferred = createDeferred();
    server.use(meHandler({ user: null }), loginHandler({ delay: deferred.promise }));
    await renderLoginPage("/login");

    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    expect(region).toHaveAttribute("aria-live", "polite");

    await fillAndSubmit(user);
    await screen.findByRole("button", { name: "Entrando…" });
    act(() => {
      vi.advanceTimersByTime(SLOW_NOTICE_DELAY_MS / 3);
    });
    expect(screen.getByRole("status")).toBe(region);
    expect(region).toBeEmptyDOMElement();

    deferred.resolve();
    await waitFor(() => expect(screen.getByText("Destino do redirecionamento")).toBeVisible());
  });

  it("hides the slow-connection notice when the response is an error", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const deferred = createDeferred();
    server.use(
      meHandler({ user: null }),
      loginHandler({
        delay: deferred.promise,
        error: { statusCode: 401, error: "INVALID_CREDENTIALS" },
      }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);
    await screen.findByRole("button", { name: "Entrando…" });
    act(() => {
      vi.advanceTimersByTime(SLOW_NOTICE_DELAY_MS);
    });
    const region = screen.getByRole("status");
    await waitFor(() => expect(region).toHaveTextContent(SLOW_NOTICE));

    deferred.resolve();

    expect(await screen.findByRole("alert")).toHaveTextContent("Matrícula ou senha incorretos");
    expect(screen.getByRole("status")).toBe(region);
    await waitFor(() => expect(region).toBeEmptyDOMElement());
    expect(screen.queryByText(SLOW_NOTICE)).not.toBeInTheDocument();
  });

  it("does not show the slow-connection notice when the response is fast", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    server.use(
      meHandler({ user: null }),
      loginHandler({ error: { statusCode: 401, error: "INVALID_CREDENTIALS" } }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Matrícula ou senha incorretos");
    act(() => {
      vi.advanceTimersByTime(SLOW_NOTICE_DELAY_MS * 2);
    });

    expect(screen.getByRole("status")).not.toHaveTextContent(SLOW_NOTICE);
    expect(screen.queryByText(SLOW_NOTICE)).not.toBeInTheDocument();
  });

  it("toggles password visibility", async () => {
    const user = userEvent.setup();
    server.use(meHandler({ user: null }));
    await renderLoginPage("/login");
    expect(passwordField()).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Mostrar senha" }));

    expect(passwordField()).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Ocultar senha" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ocultar senha" }));

    expect(passwordField()).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Mostrar senha" })).toBeInTheDocument();
  });

  it("submits with Enter from the password field", async () => {
    const user = userEvent.setup();
    const calls: LoginDto[] = [];
    server.use(meHandler({ user: null }), loginHandler({ onCall: (body) => calls.push(body) }));
    const { router } = await renderLoginPage("/login");

    await user.type(raField(), RA);
    await user.type(passwordField(), `${PASSWORD}{Enter}`);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(calls).toEqual([{ ra: RA, password: PASSWORD }]);
  });

  it("is operable by keyboard only", async () => {
    const user = userEvent.setup();
    const calls: LoginDto[] = [];
    server.use(meHandler({ user: null }), loginHandler({ onCall: (body) => calls.push(body) }));
    await renderLoginPage("/login");

    await user.tab();
    expect(raField()).toHaveFocus();
    await user.keyboard(RA);
    await user.tab();
    expect(passwordField()).toHaveFocus();
    await user.keyboard(PASSWORD);
    await user.tab();
    expect(screen.getByRole("button", { name: "Mostrar senha" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Esqueceu a senha?" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Entrar" })).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(calls).toEqual([{ ra: RA, password: PASSWORD }]));
  });
});

describe("LoginPage validation", () => {
  it("shows a message under each field and does not call the API when the form is empty", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      meHandler({ user: null }),
      loginHandler({
        onCall: () => {
          calls += 1;
        },
      }),
    );
    await renderLoginPage("/login");

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByText("Informe sua matrícula")).toBeInTheDocument();
    expect(screen.getByText("A senha deve ter no mínimo 8 caracteres")).toBeInTheDocument();
    expect(raField()).toHaveAttribute("aria-invalid", "true");
    expect(raField()).toHaveAccessibleDescription("Informe sua matrícula");
    expect(passwordField()).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(raField()).toHaveFocus());
    expect(calls).toBe(0);
  });

  it("rejects a password shorter than 8 characters and clears the message once fixed", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      meHandler({ user: null }),
      loginHandler({
        onCall: () => {
          calls += 1;
        },
      }),
    );
    await renderLoginPage("/login");

    await fillAndSubmit(user, { password: "1234567" });

    expect(await screen.findByText("A senha deve ter no mínimo 8 caracteres")).toBeInTheDocument();
    expect(raField()).not.toHaveAttribute("aria-invalid", "true");
    expect(calls).toBe(0);

    await user.type(passwordField(), "8");

    await waitFor(() =>
      expect(screen.queryByText("A senha deve ter no mínimo 8 caracteres")).not.toBeInTheDocument(),
    );
    expect(passwordField()).not.toHaveAttribute("aria-invalid", "true");
    expect(passwordField()).toHaveAccessibleDescription("Mínimo de 8 caracteres");
  });
});

describe("LoginPage forgot-password dialog", () => {
  const COORDINATION_TEXT =
    "Fale com a coordenação do projeto. Ela gera um link para você criar uma senha nova.";
  const NOTICE_TEXT =
    "O link vale por 48 horas e só pode ser usado uma vez. A senha nunca é enviada por e-mail.";

  const forgotButton = () => screen.getByRole("button", { name: "Esqueceu a senha?" });

  async function renderLoginPageAnonymous() {
    server.use(meHandler({ user: null }));
    return renderLoginPage("/login");
  }

  it("renders the forgot-password as a 44px button, not as plain text", async () => {
    await renderLoginPageAnonymous();

    expect(forgotButton()).toHaveAttribute("type", "button");
    expect(forgotButton()).toHaveClass("min-h-11", "text-base");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the guidance dialog on click with the coordination text and the 48h notice", async () => {
    const user = userEvent.setup();
    await renderLoginPageAnonymous();

    await user.click(forgotButton());

    const dialog = await screen.findByRole("dialog", { name: "Esqueceu a senha?" });
    expect(dialog).toHaveAccessibleDescription(COORDINATION_TEXT);
    expect(within(dialog).getByText(NOTICE_TEXT)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Entendi" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Fechar" })).toBeInTheDocument();
  });

  // Chega ao gatilho só por Tab, a partir do campo de senha (Senha → Mostrar senha → Esqueceu a senha?).
  async function tabToForgotButtonFromPassword(user: UserEvent) {
    await user.click(passwordField());
    await user.tab();
    await user.tab();
    expect(forgotButton()).toHaveFocus();
  }

  it("opens the guidance dialog from the keyboard with Enter", async () => {
    const user = userEvent.setup();
    const calls: LoginDto[] = [];
    server.use(meHandler({ user: null }), loginHandler({ onCall: (body) => calls.push(body) }));
    await renderLoginPage("/login");

    await tabToForgotButtonFromPassword(user);
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("dialog", { name: "Esqueceu a senha?" })).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("opens the guidance dialog from the keyboard with Space", async () => {
    const user = userEvent.setup();
    const calls: LoginDto[] = [];
    server.use(meHandler({ user: null }), loginHandler({ onCall: (body) => calls.push(body) }));
    await renderLoginPage("/login");

    await tabToForgotButtonFromPassword(user);
    await user.keyboard(" ");

    expect(await screen.findByRole("dialog", { name: "Esqueceu a senha?" })).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("keeps focus inside the dialog while tabbing", async () => {
    const user = userEvent.setup();
    await renderLoginPageAnonymous();
    await user.click(forgotButton());
    const dialog = await screen.findByRole("dialog", { name: "Esqueceu a senha?" });

    for (let presses = 0; presses < 6; presses += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    for (let presses = 0; presses < 3; presses += 1) {
      await user.tab({ shift: true });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("closes on Entendi and returns focus to the forgot-password button", async () => {
    const user = userEvent.setup();
    await renderLoginPageAnonymous();
    await user.click(forgotButton());
    const dialog = await screen.findByRole("dialog", { name: "Esqueceu a senha?" });

    await user.click(within(dialog).getByRole("button", { name: "Entendi" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(forgotButton()).toHaveFocus());
  });

  it("closes on the close button and returns focus to the forgot-password button", async () => {
    const user = userEvent.setup();
    await renderLoginPageAnonymous();
    await user.click(forgotButton());
    const dialog = await screen.findByRole("dialog", { name: "Esqueceu a senha?" });

    await user.click(within(dialog).getByRole("button", { name: "Fechar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(forgotButton()).toHaveFocus());
  });

  it("closes on Escape and returns focus to the forgot-password button", async () => {
    const user = userEvent.setup();
    await renderLoginPageAnonymous();
    await user.click(forgotButton());
    await screen.findByRole("dialog", { name: "Esqueceu a senha?" });

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(forgotButton()).toHaveFocus());
  });

  it("offers no automatic recovery: the dialog has no field and no link", async () => {
    const user = userEvent.setup();
    await renderLoginPageAnonymous();

    await user.click(forgotButton());

    const dialog = await screen.findByRole("dialog", { name: "Esqueceu a senha?" });
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
  });

  it("does not send POST /auth/login when the forgot-password button is pressed", async () => {
    const user = userEvent.setup();
    const calls: LoginDto[] = [];
    server.use(meHandler({ user: null }), loginHandler({ onCall: (body) => calls.push(body) }));
    await renderLoginPage("/login");

    await user.click(forgotButton());
    await screen.findByRole("dialog", { name: "Esqueceu a senha?" });

    expect(calls).toHaveLength(0);
    expect(screen.queryByText("Informe sua matrícula")).not.toBeInTheDocument();
  });
});
