import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useGetMemberHours } from "@api/generated/hours/hours";
import type { HourEntryResponseDto } from "@api/generated/model";
import { useCan } from "@modules/auth";
import { DataTable, type Column } from "@shared/components/DataTable";
import { Alert, Button, Card, Skeleton } from "@shared/ui";

import { hasReviewHistory } from "../lib/entry-rules";
import { MEMBER_RECENT_HOURS_PARAMS, memberBankPath } from "../lib/member-hours";
import { isForbidden, isOutOfScope } from "../lib/review-errors";
import { memberEntryColumns } from "./entry-columns";
import { EntryHistoryButton } from "./EntryHistoryButton";
import { EntryHistoryDialog } from "./EntryHistoryDialog";

/**
 * The blue of the links of the hours with no background on hover, which would leave it under 4,5:1
 * (the look of "Ver extrato completo ›" of "Meu perfil"), a target of 44px and a visible focus.
 */
const STATEMENT_LINK_CLASSES =
  "-my-2.5 inline-flex min-h-11 items-center rounded-sm font-medium text-tedi-text-link underline-offset-2 outline-hidden hover:underline focus-visible:underline focus-visible:ring-3 focus-visible:ring-focus";

export interface MemberEntriesCardProps {
  memberId: string;
}

/**
 * "Lançamentos de horas" of the sheet of a member (GUS-188): her five most recent entries, the newest
 * day first, with the day, the category, the origin, the declared and the validated hours and the
 * status. It is the read of "Meus lançamentos" for another person (`GET /members/:id/hours` with
 * `limit=5` and no period), so the list is the one the member sees on her own profile; Banco de horas
 * and the tag of the header read the same key, with one request. "Ver extrato ›", next to the title,
 * leads to the view of the member in Banco de horas and is there only when there are entries. Under
 * the table, and under the empty state, goes the note of the Figma.
 *
 * The column Ações has "Histórico" on the adjusted and the rejected entries (GUS-183), named by the
 * day and the activity: it opens `EntryHistoryDialog` with the name of the member, and closing it
 * gives the focus back to that Histórico.
 *
 * Only with `hours.viewOthers`, the guard of the route: without it nothing is drawn and nothing is
 * asked. While it loads the card shows skeletons; a failed read with nothing in the cache says so with
 * "Tentar de novo" (a failed re-read keeps the list). A 403 is told in words, not shown as a failure:
 * a director reads the hours of her own department only (`FORBIDDEN_SCOPE`), and a profile that lost
 * the permission (`FORBIDDEN`) is told so with no word about a department.
 */
export function MemberEntriesCard({ memberId }: MemberEntriesCardProps): ReactElement | null {
  const { t, i18n } = useTranslation("hours");
  const canView = useCan("hours.viewOthers");
  const [historyOf, setHistoryOf] = useState<HourEntryResponseDto | null>(null);
  const query = useGetMemberHours(memberId, MEMBER_RECENT_HOURS_PARAMS, {
    query: { enabled: canView },
  });

  if (!canView) return null;

  const title = t("memberEntries.title");
  const entries = query.data?.entries;
  const footnote = <p className="mt-3 text-sm text-muted">{t("memberEntries.footnote")}</p>;
  const columns: Column<HourEntryResponseDto>[] = [
    ...memberEntryColumns(t, i18n.language),
    {
      header: t("entries.columns.actions"),
      headerClassName: "w-[13%] uppercase",
      render: (entry) =>
        hasReviewHistory(entry) ? (
          <EntryHistoryButton entry={entry} onPress={() => setHistoryOf(entry)} />
        ) : null,
    },
  ];

  const statementLink =
    entries !== undefined && entries.total > 0 ? (
      <Link to={memberBankPath(memberId)} className={STATEMENT_LINK_CLASSES}>
        {t("memberEntries.viewStatement")}
        <span aria-hidden="true" className="ms-1">
          ›
        </span>
      </Link>
    ) : null;

  function renderContent(): ReactElement {
    if (query.isPending) {
      return (
        <div role="status" className="flex flex-col gap-3">
          <p className="sr-only">{t("memberEntries.loading")}</p>
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      );
    }

    // A failed re-read with the list in the cache keeps the list: the error is for when there is
    // nothing to show.
    if (entries === undefined) {
      if (isForbidden(query.error)) {
        return (
          <p className="text-base text-muted">
            {t(
              isOutOfScope(query.error)
                ? "memberEntries.forbiddenScope"
                : "memberEntries.forbidden",
            )}
          </p>
        );
      }

      return (
        <div className="flex flex-col items-start gap-3">
          <Alert variant="error">{t("memberEntries.loadError")}</Alert>
          <Button
            variant="secondary"
            isLoading={query.isFetching}
            onPress={() => void query.refetch()}
          >
            {t("entries.retry")}
          </Button>
        </div>
      );
    }

    if (entries.data.length === 0) {
      return (
        <>
          <p className="text-base text-muted">{t("memberEntries.empty")}</p>
          {footnote}
        </>
      );
    }

    return (
      <>
        <DataTable
          caption={title}
          rows={entries.data}
          rowKey={(entry) => entry.id}
          columns={columns}
        />
        {footnote}
      </>
    );
  }

  return (
    <Card title={title} aside={statementLink}>
      {renderContent()}
      {historyOf === null || query.data === undefined ? null : (
        <EntryHistoryDialog
          entry={historyOf}
          memberName={query.data.member.name}
          onClose={() => setHistoryOf(null)}
        />
      )}
    </Card>
  );
}
