import { useEffect, useId, useRef, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useAuth } from "@modules/auth";
import { useDocumentTitle } from "@shared/hooks/useDocumentTitle";
import { Button } from "@shared/ui";

import { useNotFoundShell } from "../layouts/useNotFoundShell";

/**
 * Conteúdo da 404 (GUS-187): o endereço aberto não casa com nenhuma rota. Entra pelo `<Outlet />`
 * do `NotFoundLayout`, em uma de duas cascas (`useNotFoundShell`):
 * - no `AppLayout` (logado), a topbar já tem o `<h1>` "Página não encontrada", vindo do `handle` da
 *   rota, então o título daqui é um `<h2>`, como o da 403;
 * - no `PublicLayout` ninguém desenha um `<h1>`, então o título daqui é o `<h1>`.
 *
 * Esta página chama `useDocumentTitle`, ao contrário das telas autenticadas, porque também é
 * pública: o `PublicLayout` não cuida da aba. No `AppLayout` o efeito dele grava a mesma string,
 * então os dois não conflitam.
 *
 * O foco vai ao título ao abrir, para o leitor de tela anunciar a troca de tela. O botão volta ao
 * início: `/profile` para quem está logado e também com a API fora ou a senha por trocar, em que o
 * `RequireRole` decide o que aparece ("Serviço indisponível" ou a troca de senha); sem sessão,
 * `/login`, sem `returnTo`, porque voltar a um endereço que não existe não faz sentido. O caminho
 * do login fica escrito aqui porque o módulo `auth` não o exporta.
 */
export function NotFoundPage(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status } = useAuth();
  const shell = useNotFoundShell();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useDocumentTitle(`${t("notFound.pageTitle")} · ${t("app.name")}`);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const isInsideApp = shell === "app";
  const Heading = isInsideApp ? "h2" : "h1";
  const isAnonymous = status === "anonymous";

  return (
    <section aria-labelledby={headingId} className="flex flex-1 items-center justify-center">
      <div
        className={`flex w-full ${isInsideApp ? "max-w-360" : "max-w-160"} flex-col items-center rounded-3xl bg-white px-6 py-16 text-center shadow-tedi-card lg:py-24`}
      >
        <p
          aria-hidden="true"
          className="text-[80px] leading-none font-bold tracking-[-2px] text-tedi-texture-light lg:text-[120px]"
        >
          404
        </p>
        <Heading
          ref={headingRef}
          id={headingId}
          tabIndex={-1}
          className="mt-3 rounded-md text-[28px] font-semibold text-foreground outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t("notFound.title")}
        </Heading>
        <p className="mt-2 max-w-140 text-base leading-6 text-muted">{t("notFound.description")}</p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Button
            className="rounded-3xl px-4"
            onPress={() => navigate(isAnonymous ? "/login" : "/profile")}
          >
            {isAnonymous ? t("notFound.login") : t("notFound.home")}
          </Button>
        </div>
      </div>
    </section>
  );
}
