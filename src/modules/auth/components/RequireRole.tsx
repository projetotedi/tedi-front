import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "../hooks/useAuth";
import { buildLoginPath } from "../lib/return-to";
import { SessionUnavailable } from "./SessionUnavailable";

export interface RequireRoleProps {
  /** Conteúdo protegido. Omitido = renderiza <Outlet /> (uso como rota-layout). */
  children?: ReactNode;
}

/**
 * Guarda de sessão: só exige um usuário logado. Permissão por rota é `RequirePermission`.
 * Ordem de decisão:
 * 1. sessão carregando → mensagem de carregamento, sem redirecionar nem renderizar o filho;
 * 2. API fora (rede ou 5xx, sem sessão em cache) → "Serviço indisponível" com "Tentar de novo", sem
 *    trocar a URL: não se sabe se há sessão, então não se manda a pessoa para o login (GUS-197);
 * 3. anônimo → /login?returnTo=<rota atual>;
 * 4. conta que ainda precisa trocar a senha (`mustChangePassword`, GUS-142) → /change-password,
 *    inclusive ao recarregar a página: o back recusa as outras rotas até a troca (GUS-93);
 * 5. do contrário, libera o conteúdo.
 */
export function RequireRole({ children }: RequireRoleProps): ReactElement {
  const { status, user } = useAuth();
  const { t } = useTranslation("auth");
  const location = useLocation();

  if (status === "loading") {
    return <p role="status">{t("session.loading")}</p>;
  }

  if (status === "unavailable") {
    // Este guarda fica acima do `AppLayout` e fora do `PublicLayout`: nenhum `<main>` envolve a
    // tela, então ele leva o seu.
    return (
      <main>
        <SessionUnavailable />
      </main>
    );
  }

  if (status === "anonymous") {
    return <Navigate to={buildLoginPath(location)} replace />;
  }

  if (user?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  return <>{children ?? <Outlet />}</>;
}
