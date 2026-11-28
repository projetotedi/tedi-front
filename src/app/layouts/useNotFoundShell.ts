import { useAuth } from "@modules/auth";

/**
 * A casca que envolve a 404: `"loading"` enquanto a sessão carrega, `"app"` para o `AppLayout`
 * (menu, topbar e skip link) e `"public"` para o `PublicLayout`.
 */
export type NotFoundShell = "loading" | "app" | "public";

/**
 * Escolhe a casca da 404 pela sessão. O `NotFoundLayout` (que monta a casca) e a `NotFoundPage`
 * (que ajusta o nível do título à casca) leem a mesma decisão por aqui, para nunca divergirem.
 *
 * Só quem está logado e sem troca de senha pendente vê a área autenticada, como no `RequireRole`.
 * Sem sessão, com a API fora (não se sabe se há sessão) ou com a senha por trocar, a 404 aparece
 * na casca pública.
 */
export function useNotFoundShell(): NotFoundShell {
  const { status, user } = useAuth();

  if (status === "loading") return "loading";
  if (status === "authenticated" && !user?.mustChangePassword) return "app";
  return "public";
}
