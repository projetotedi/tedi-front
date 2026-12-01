import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useGetMemberHours } from "@api/generated/hours/hours";
import { HourEntryCategory } from "@api/generated/model";
import { useCan } from "@modules/auth";
import { DetailsCard } from "@shared/components/DetailsCard";
import { formatHours } from "@shared/lib/format";
import { Alert, Button, Card, Skeleton } from "@shared/ui";

import { MEMBER_RECENT_HOURS_PARAMS, memberMonthHoursParams } from "../lib/member-hours";
import { categoryCountedMinutes, summaryTotals } from "../lib/my-hours-summary";
import { isForbidden, isOutOfScope } from "../lib/review-errors";

export interface MemberBankCardProps {
  memberId: string;
}

/**
 * "Banco de horas" of the sheet of a member (GUS-188, Figma "Membro · detalhe"): three pairs of label
 * and value, with the numbers the member sees on her own "Meu perfil".
 *
 * - **Horas validadas** and **Pendentes**: the tiles of "Meu perfil" over the whole history
 *   (`summaryTotals`), from the read the entries and the tag of the header share (no period);
 * - **Planejamento no mês**: the Horas of the row Planejamento of "Horas por categoria", validated plus
 *   pending of the current month of the machine, from a second read of the month, followed by the cap
 *   of that same read, "4h30 de 20h" (`planningCapMinutes`, GUS-200). The cap is an alert only: over
 *   it the value is the same text ("22h de 20h"), with no color; with no cap (`null`) only the value
 *   shows. While the month is on its way it is a small skeleton. When only that read fails the value
 *   is the dash, with no cap, and under the pairs an alert says the planning of the month could not be
 *   loaded, with its own "Tentar de novo", as the tiles of "Meu perfil" do.
 *
 * Only with `hours.viewOthers`, the guard of the route: without it nothing is drawn and nothing is
 * asked. While the history loads the card is a skeleton; a failed read with nothing in the cache says
 * so with "Tentar de novo" (a failed re-read keeps the numbers). That button also reads the month
 * again when the month has no data either: the failure that took the history down almost always took
 * the month too (same route, same connection), and reading only the history would bring the card back
 * with a second alert, the one of the month, asking for a second press. A 403 is told in words, not
 * shown as a failure: a director reads the hours of her own department only (`FORBIDDEN_SCOPE`), and
 * a profile that lost the permission (`FORBIDDEN`) is told so with no word about a department. Zero
 * is a value: "0h".
 */
export function MemberBankCard({ memberId }: MemberBankCardProps): ReactElement | null {
  const { t } = useTranslation("hours");
  const canView = useCan("hours.viewOthers");
  const all = useGetMemberHours(memberId, MEMBER_RECENT_HOURS_PARAMS, {
    query: { enabled: canView },
  });
  const month = useGetMemberHours(memberId, memberMonthHoursParams(), {
    query: { enabled: canView },
  });

  if (!canView) return null;

  const title = t("memberBank.title");
  const summary = all.data?.summary;

  if (all.isPending) return <BankLoading title={title} />;

  // A failed re-read with the numbers in the cache keeps them: the error is for when there is
  // nothing to show.
  if (summary === undefined) {
    return (
      <Card title={title}>
        {isForbidden(all.error) ? (
          <p className="text-base text-muted">
            {t(isOutOfScope(all.error) ? "memberBank.forbiddenScope" : "memberBank.forbidden")}
          </p>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="error">{t("memberBank.loadError")}</Alert>
            <Button
              variant="secondary"
              isLoading={all.isFetching}
              onPress={() => {
                void all.refetch();
                if (month.data === undefined) void month.refetch();
              }}
            >
              {t("entries.retry")}
            </Button>
          </div>
        )}
      </Card>
    );
  }

  // Only the month failed (a failed re-read with the month in the cache keeps it): the value is the
  // dash of the `DetailsCard`, the other two stay, and the alert says what failed.
  const isMonthFailed = month.data === undefined && !month.isPending;

  function planningValue(): ReactNode {
    if (month.isPending) return <PendingPlanning />;
    if (month.data === undefined) return null;
    const planning = formatHours(
      categoryCountedMinutes(month.data.summary, HourEntryCategory.planning),
    );
    const cap = month.data.planningCapMinutes;
    if (cap === null) return planning;
    return t("memberBank.planningOfCap", { value: planning, cap: formatHours(cap) });
  }

  const totals = summaryTotals(summary);

  return (
    <DetailsCard
      title={title}
      fields={[
        { label: t("memberBank.validated"), value: formatHours(totals.validated) },
        { label: t("memberBank.pending"), value: formatHours(totals.pending) },
        { label: t("memberBank.planningMonth"), value: planningValue() },
      ]}
      footer={
        isMonthFailed ? (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="error">{t("memberBank.planningLoadError")}</Alert>
            <Button
              variant="secondary"
              isLoading={month.isFetching}
              onPress={() => void month.refetch()}
            >
              {t("entries.retry")}
            </Button>
          </div>
        ) : undefined
      }
    />
  );
}

/** The value of Planejamento no mês while the month is on its way: a small skeleton, and the label for who does not see it. */
function PendingPlanning(): ReactElement {
  const { t } = useTranslation("hours");

  return (
    <div role="status">
      <p className="sr-only">{t("memberBank.planningLoading")}</p>
      <Skeleton className="h-5 w-12 rounded-md" />
    </div>
  );
}

/** The card while the history loads: rows of skeleton for who sees, and the label for who does not, as a status. */
function BankLoading({ title }: { title: string }): ReactElement {
  const { t } = useTranslation("hours");

  return (
    <Card title={title}>
      <div role="status" className="flex flex-col gap-3">
        <p className="sr-only">{t("memberBank.loading")}</p>
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>
    </Card>
  );
}
