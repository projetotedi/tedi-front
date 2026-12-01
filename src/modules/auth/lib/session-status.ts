import type { AuthStatus } from "../auth-context";
import { readApiErrorShape } from "./api-error";

/**
 * A API está fora: o `fetch` rejeitou (TypeError: rede, DNS, CORS) ou a resposta foi 5xx
 * (502/503/504 do rewrite do Vercel enquanto o Render acorda; 500 do proxy do Vite com a API
 * desligada e do próprio back). Qualquer 4xx, o 401 inclusive, é a API respondendo: não é "fora".
 */
export function isServiceUnavailableError(error: unknown): boolean {
  if (error instanceof TypeError) return true;

  const { statusCode } = readApiErrorShape(error);
  return typeof statusCode === "number" && statusCode >= 500;
}

export interface SessionQueryState {
  /** A query ainda não tem nem resposta nem erro. */
  isPending: boolean;
  /** Há uma sessão em cache (`query.data !== undefined`). */
  hasData: boolean;
  /** O erro do `GET /auth/me`, se houve. */
  error: unknown;
  /**
   * Um "Tentar de novo" em andamento. Repetir uma query que falhou sem dados a devolve a `pending`
   * e zera o erro, o que derrubaria a tela de indisponível para o "Carregando sua sessão..." no
   * meio da tentativa; com isto, a tela fica até a resposta chegar.
   */
  isRetrying?: boolean;
}

/**
 * Deriva o `AuthStatus` do estado do `GET /auth/me`:
 * - pending → "loading" (ou "unavailable", se for um "Tentar de novo" em andamento);
 * - com dados → "authenticated", inclusive quando um refetch falhou: a tela aberta não muda;
 * - erro de API fora → "unavailable";
 * - qualquer outro erro (401 e demais 4xx) → "anonymous".
 */
export function resolveAuthStatus({
  isPending,
  hasData,
  error,
  isRetrying = false,
}: SessionQueryState): AuthStatus {
  if (hasData) return "authenticated";
  if (isPending) return isRetrying ? "unavailable" : "loading";
  return isServiceUnavailableError(error) ? "unavailable" : "anonymous";
}
