import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { AppLayout } from "./AppLayout";
import { PublicLayout } from "./PublicLayout";
import { useNotFoundShell } from "./useNotFoundShell";

/**
 * Rota-layout da 404 (GUS-187), irmã do `PublicLayout` e do `RequireRole` sob o `AuthProvider`.
 * Fica fora do `RequireRole` de propósito: um endereço que não existe é igual para todos, então a
 * 404 aparece sem mandar a pessoa ao login e sem trocar a URL.
 *
 * A casca vem da sessão (`useNotFoundShell`): logada, a 404 entra no `AppLayout`, com o menu; nos
 * outros casos, no `PublicLayout`. Enquanto a sessão carrega não se sabe qual das duas vale, então
 * aparece só o aviso de carregamento, e nenhuma casca pisca para depois trocar. As duas cascas já
 * renderizam `<Outlet />`, e é por ele que a `NotFoundPage` entra.
 */
export function NotFoundLayout(): ReactElement {
  const { t } = useTranslation();
  const shell = useNotFoundShell();

  if (shell === "loading") {
    return (
      <main>
        <p role="status">{t("notFound.loading")}</p>
      </main>
    );
  }

  return shell === "app" ? <AppLayout /> : <PublicLayout />;
}
