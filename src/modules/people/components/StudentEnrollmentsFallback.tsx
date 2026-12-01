import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { Alert, Button, Skeleton } from "@shared/ui";

export interface StudentEnrollmentsFallbackProps {
  isPending: boolean;
  /** Puts "Tentar de novo" in its busy state while the enrollments are asked again. */
  isFetching: boolean;
  onRetry: () => void;
  /** Read by screen readers while the enrollments are on their way. */
  loadingLabel: string;
  errorMessage: string;
  /** How many skeleton lines stand for the content while it loads. */
  skeletonRows?: number;
}

/**
 * What a card that reads the enrollments of the student shows while it has nothing to show: a
 * loading state (`role="status"`) while the read is pending, and otherwise the error of the card with
 * "Tentar de novo", which asks for the enrollments again and nothing else. Matrículas, Resumo and
 * Histórico de cursos each draw it inside their own card, so a failure of the enrollments never takes
 * the rest of the page down.
 */
export function StudentEnrollmentsFallback({
  isPending,
  isFetching,
  onRetry,
  loadingLabel,
  errorMessage,
  skeletonRows = 3,
}: StudentEnrollmentsFallbackProps): ReactElement {
  const { t } = useTranslation("people");

  if (isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <p className="sr-only">{loadingLabel}</p>
        {Array.from({ length: skeletonRows }, (_, index) => (
          <Skeleton key={index} className="h-10 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <Alert variant="error">{errorMessage}</Alert>
      <Button variant="secondary" isLoading={isFetching} onPress={onRetry}>
        {t("student.retry")}
      </Button>
    </div>
  );
}
