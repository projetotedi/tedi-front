import { createContext } from "react";

import type { MeResponseDto } from "@api/generated/model";

/**
 * "loading" até o primeiro GET /auth/me responder. "unavailable" quando a API está fora (rede ou
 * 5xx) e não há sessão em cache: não se sabe se a pessoa está logada, então não é "anonymous".
 */
export type AuthStatus = "loading" | "authenticated" | "anonymous" | "unavailable";

export interface AuthContextValue {
  /** "loading" até o primeiro GET /auth/me responder. */
  status: AuthStatus;
  /** null sempre que status !== "authenticated". */
  user: MeResponseDto | null;
  /** POST /auth/logout, limpa a sessão e volta para /login. */
  signOut: () => Promise<void>;
  /**
   * Repete o GET /auth/me (o "Tentar de novo" de "unavailable"). Resolve quando a resposta chega,
   * com sucesso ou não.
   */
  retrySession: () => Promise<void>;
  /** true enquanto o GET /auth/me é repetido por `retrySession`. */
  isRetryingSession: boolean;
}

// Contexto separado do AuthProvider.tsx para não misturar componente e valor exportado
// (react-refresh/only-export-components).
export const AuthContext = createContext<AuthContextValue | null>(null);
