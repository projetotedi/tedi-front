import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useDocumentTitle } from "@shared/hooks/useDocumentTitle";
import { Button, StatusCard } from "@shared/ui";

import { useAuth } from "../hooks/useAuth";
import { PublicScreen } from "./PublicScreen";

const CARD_WIDTH = "max-w-120";

/**
 * Tela cheia de "Serviço indisponível": a API está fora (rede ou 5xx) e a sessão não carregou. No
 * lugar do login, porque não se sabe se a pessoa está logada. Quem a usa decide a rota; ela não
 * troca a URL. O foco vai ao título ao aparecer e o `role="alert"` anuncia o aviso. Não há retry
 * automático: quem repete o `GET /auth/me` é o "Tentar de novo".
 *
 * Fica de pé durante a tentativa (o botão mostra o carregamento). Se a API voltou, a tela some e
 * entra a página pedida. Se falhou de novo, o cartão é remontado: o título volta a receber o foco
 * e o alerta é inserido outra vez, e o leitor de tela repete o aviso (uma região viva com o mesmo
 * texto ficaria muda).
 *
 * Não monta um `useMe` próprio: um segundo observer da query em erro dispararia outro fetch.
 */
export function SessionUnavailable(): ReactElement {
  const { t } = useTranslation("auth");
  const { retrySession, isRetryingSession } = useAuth();
  const [attempt, setAttempt] = useState(0);

  useDocumentTitle(t("session.unavailable.title"));

  function retry() {
    void retrySession().then(() => setAttempt((count) => count + 1));
  }

  return (
    <PublicScreen cardWidthClassName={CARD_WIDTH}>
      <StatusCard
        key={attempt}
        variant="warning"
        headingLevel={1}
        isAlert
        autoFocus
        title={t("session.unavailable.title")}
        description={t("session.unavailable.description")}
      >
        <Button fullWidth isLoading={isRetryingSession} onPress={retry}>
          {t("session.unavailable.retry")}
        </Button>
      </StatusCard>
    </PublicScreen>
  );
}
