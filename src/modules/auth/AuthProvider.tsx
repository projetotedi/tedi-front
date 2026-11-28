import { type ReactNode, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useLocation, useNavigate } from "react-router-dom";

import { getMeQueryKey, useLogout, useMe } from "@api/generated";
import { UNAUTHORIZED_EVENT } from "@shared/lib/session-events";

import { AuthContext, type AuthContextValue } from "./auth-context";
import { buildLoginPath, LOGIN_PATH } from "./lib/return-to";
import { resolveAuthStatus } from "./lib/session-status";

interface AuthProviderProps {
  children?: ReactNode;
}

function noop() {
  // POST /auth/logout é @Public() no back e não devolve 401; qualquer falha de rede
  // não deve impedir a limpeza da sessão local.
}

/**
 * Carrega a sessão via GET /auth/me e a expõe a `useAuth()`.
 * Sem `children`, renderiza <Outlet /> — serve como rota-layout raiz em app/router.tsx.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const query = useMe({
    query: {
      retry: false,
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: false,
    },
  });
  const logout = useLogout();
  const [isRetryingSession, setIsRetryingSession] = useState(false);

  // API fora (rede ou 5xx) é "unavailable": não se sabe se há sessão, então não se manda a pessoa
  // para o login. O 401 e os demais 4xx são anonimato. Com a sessão em cache, um refetch que
  // falha não a derruba: a tela aberta não muda.
  const status = resolveAuthStatus({
    isPending: query.isPending,
    hasData: query.data !== undefined,
    error: query.error,
    isRetrying: isRetryingSession,
  });
  const user = status === "authenticated" ? (query.data ?? null) : null;

  // Refs para o listener de UNAUTHORIZED_EVENT ler o estado mais recente sem precisar
  // recriá-lo (e reassinar o listener) a cada render. Atualizadas em efeito (não durante
  // o render) para não mutar um ref enquanto React ainda está renderizando.
  const statusRef = useRef(status);
  const locationRef = useRef(location);
  const signingOutRef = useRef(false);

  useEffect(() => {
    statusRef.current = status;
  });

  useEffect(() => {
    locationRef.current = location;
  });

  useEffect(() => {
    function handleUnauthorized() {
      // Ignora o 401 inicial do /auth/me (é anonimato, não expiração) e o 401 que o
      // próprio POST /auth/logout eventualmente dispararia durante o signOut().
      if (signingOutRef.current) return;
      if (statusRef.current !== "authenticated") return;

      queryClient.removeQueries({ queryKey: getMeQueryKey() });
      navigate(buildLoginPath(locationRef.current, "expired"), { replace: true });
    }

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [queryClient, navigate]);

  async function signOut(): Promise<void> {
    signingOutRef.current = true;
    try {
      await logout.mutateAsync().catch(noop);
      queryClient.removeQueries({ queryKey: getMeQueryKey() });
      navigate(LOGIN_PATH, { replace: true });
    } finally {
      signingOutRef.current = false;
    }
  }

  function retrySession(): Promise<void> {
    setIsRetryingSession(true);
    // O `refetch` não lança: o erro vira o estado da query e é o `status` que o mostra.
    return query
      .refetch()
      .then(() => undefined)
      .finally(() => setIsRetryingSession(false));
  }

  const value: AuthContextValue = { status, user, signOut, retrySession, isRetryingSession };

  return <AuthContext.Provider value={value}>{children ?? <Outlet />}</AuthContext.Provider>;
}
