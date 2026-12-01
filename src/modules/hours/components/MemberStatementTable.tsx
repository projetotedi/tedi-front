import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useGetMemberHours } from "@api/generated/hours/hours";
import {
  HourEntryStatus,
  type HourEntryCategory,
  type HourEntryResponseDto,
  type MemberHourEntryResponseDto,
} from "@api/generated/model";
import { DataTable } from "@shared/components/DataTable";
import { ListState } from "@shared/components/ListState";
import { formatHours } from "@shared/lib/format";
import { resolveListState } from "@shared/lib/list-state";
import { Card, Pagination, toast } from "@shared/ui";

import { useReviewPermission } from "../hooks/useReviewPermission";
import { CATEGORY_LABEL_KEYS, memberNameOf } from "../lib/bank-labels";
import { isForbidden, isOutOfScope } from "../lib/review-errors";
import { AdjustEntryDialog } from "./AdjustEntryDialog";
import { EditEntryHoursButton } from "./EditEntryHoursButton";
import { memberStatementColumns } from "./entry-columns";
import { EntryHistoryDialog } from "./EntryHistoryDialog";

const STATEMENT_PAGE_SIZE = 20;

/** The dialog open over the table, and the entry it is about (with the member, as the dialogs take it). */
type OpenDialog = { kind: "edit" | "history"; entry: MemberHourEntryResponseDto };

export interface MemberStatementTableProps {
  memberId: string;
  /** The first and the last day of the month of the view, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** The category of the filter of the bank, or `null` for Todas. */
  category: HourEntryCategory | null;
}

/**
 * "Lançamentos do membro (N)" (GUS-209): every entry of the member in the period, of any status
 * (pending, approved, adjusted and rejected), the newest day first, twenty by page, with the day, the
 * activity, the category, the origin, the declared and the validated hours and the status. It is the
 * read of `GET /members/:id/hours` with its own page, so the table owns it, as the queue does, and the
 * parent changes the `key` when the member, the period or the category changes. Under the filter of a
 * category (GUS-183) it lists only that category, like the rest of the view.
 *
 * Who reviews hours (`hours.review`) also has the column Ações, with the pencil ✏️
 * (`EditEntryHoursButton`) on each row: it opens `AdjustEntryDialog`, which adjusts a pending entry
 * and revises the validated hours of an approved, adjusted or rejected one. The person's own entry
 * has the pencil turned off (the coordination does not review her own hours). The director sees the
 * table with no column Ações.
 *
 * - **Saving.** The lists are read again inside the mutation (the hook awaits it), so the dialog
 *   stays open, busy, until the row says the new status, in both modes: the revision of a reviewed
 *   entry waits for the hours of the member (this table among them), and the adjustment of a
 *   pending one waits for them too, along with the queue. Then the dialog closes, a toast says
 *   whose entry and from which hours to which ("Ver histórico" opens its history), and the focus
 *   goes to the title, as in the queue (the toast stays until used or closed, so it is closed when
 *   the table leaves the screen: its action would open a dialog that is no longer there).
 * - **An entry that is no longer where the table thought** (somebody reviewed the pending one first,
 *   or the reviewed one was removed or reversed with its lesson) closes the dialog, with a toast
 *   that says so, once the lists were read again: the row is already the one of the API.
 * - **States.** Carregando, vazio, erro with "Tentar de novo" and 403, told in words as the sheet of
 *   the member does (`FORBIDDEN_SCOPE`: a director sees only her own department). A failed re-read
 *   with the list in the cache keeps the list. A page past the last one that exists goes back to it.
 */
export function MemberStatementTable({
  memberId,
  from,
  to,
  category,
}: MemberStatementTableProps): ReactElement {
  const { t, i18n } = useTranslation("hours");
  const titleId = useId();
  const titleRef = useRef<HTMLSpanElement>(null);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  // Set when a dialog closes because its work is done: the focus goes to the title once the dialog
  // is gone (while it is open, it keeps the focus inside).
  const focusTitleRef = useRef(false);
  // The toast of a save, with "Ver histórico": it stays until used or closed.
  const actionToastRef = useRef<string | null>(null);
  const { canReview, canReviewEntry } = useReviewPermission();

  useEffect(() => {
    if (dialog !== null || !focusTitleRef.current) return;
    focusTitleRef.current = false;
    titleRef.current?.focus();
  }, [dialog]);

  useEffect(() => closeActionToast, []);

  const query = useGetMemberHours(
    memberId,
    { from, to, page, limit: STATEMENT_PAGE_SIZE, ...(category === null ? {} : { category }) },
    { query: { placeholderData: keepPreviousData } },
  );
  const entries = query.data?.entries;
  const member = query.data?.member;
  const rows = entries?.data ?? [];
  const total = entries?.total;
  const totalPages =
    entries === undefined ? 1 : Math.max(1, Math.ceil(entries.total / entries.limit));

  // A read that leaves the page past the end (the entries of the last page were reversed) would keep
  // asking for an empty page with no pagination to leave it: it goes back to the last page that
  // exists, during the render (React renders again at once, before the empty page reaches the screen).
  if (query.data !== undefined && !query.isPlaceholderData && page > totalPages) {
    setPage(totalPages);
  }

  // The refetch of a read that failed with nothing to show goes back to "pending": keeping the error
  // (and the button, loading) keeps the button, and the focus, on the screen.
  const isRetrying = query.isPending && query.isFetching && query.errorUpdateCount > 0;
  const listState = resolveListState({
    isPending: (query.isPending && !isRetrying) || (query.isPlaceholderData && total === 0),
    isError: query.isError || isRetrying,
    total,
    // The filter is the select of the page, next to the table: no action to clear it here.
    hasActiveFilters: false,
  });
  // A 403 is told in words, not shown as a failure: the person lost the permission, or a director
  // opened a member of another department.
  const isRefused = entries === undefined && isForbidden(query.error);

  function closeActionToast() {
    if (actionToastRef.current === null) return;
    toast.close(actionToastRef.current);
    actionToastRef.current = null;
  }

  function closeDialogAndFocusTitle() {
    focusTitleRef.current = true;
    setDialog(null);
  }

  function openEdit(entry: HourEntryResponseDto) {
    // The rows come from the read that carries the member: there is always one when there is a row.
    if (member === undefined) return;
    setDialog({ kind: "edit", entry: { ...entry, member } });
  }

  /** The entry was saved; `before` is the row the dialog opened with, `updated` the API's answer. */
  function onSaved(
    before: MemberHourEntryResponseDto,
    updated: MemberHourEntryResponseDto,
    validatedMinutes: number,
  ) {
    closeDialogAndFocusTitle();
    closeActionToast();
    const name = memberNameOf(updated, t);
    const isRevision = before.status !== HourEntryStatus.pending;

    actionToastRef.current = toast.success(t(isRevision ? "revise.success" : "adjust.success"), {
      description: isRevision
        ? t("revise.successDescription", {
            name,
            from: formatHours(before.validatedMinutes ?? 0),
            to: formatHours(validatedMinutes),
          })
        : t("adjust.successDescription", {
            name,
            declared: formatHours(updated.declaredMinutes),
            validated: formatHours(validatedMinutes),
          }),
      action: {
        label: t(isRevision ? "revise.viewHistory" : "adjust.viewHistory"),
        onPress: () => {
          actionToastRef.current = null;
          // The button of the toast leaves with it: when the history closes, the focus goes to the
          // title, not to the body.
          focusTitleRef.current = true;
          setDialog({ kind: "history", entry: updated });
        },
      },
    });
  }

  function onStale(entry: MemberHourEntryResponseDto) {
    closeDialogAndFocusTitle();
    closeActionToast();
    toast.error(
      t(
        entry.status === HourEntryStatus.pending
          ? "review.errors.entryGone"
          : "revise.errors.entryGone",
      ),
    );
  }

  const columns = memberStatementColumns(
    t,
    i18n.language,
    canReview
      ? (entry) => (
          <EditEntryHoursButton
            entry={entry}
            isOwn={!canReviewEntry(entry)}
            onPress={() => openEdit(entry)}
          />
        )
      : null,
  );

  function renderListState(): ReactElement | null {
    switch (listState) {
      case "loading":
        return <ListState variant="loading" title={t("bank.statement.loading")} />;
      case "empty":
      case "noResults":
        return (
          <ListState
            variant="empty"
            title={
              category === null
                ? t("bank.statement.empty")
                : t("bank.categories.emptyCategory", { category: t(CATEGORY_LABEL_KEYS[category]) })
            }
          />
        );
      case "error":
        return (
          <ListState
            variant="error"
            title={t("bank.statement.error")}
            description={t("bank.states.errorDescription")}
            action={{
              label: t("bank.states.retry"),
              onPress: () => void query.refetch(),
              isLoading: query.isFetching,
            }}
          />
        );
      default:
        return null;
    }
  }

  const title =
    total === undefined
      ? t("bank.statement.titlePending")
      : t("bank.statement.title", { count: total });

  return (
    // <Card> has no aria-labelledby of its own: the region is here, pointing at the title it draws.
    <section aria-labelledby={titleId}>
      <Card
        className="rounded-3xl"
        title={
          <span id={titleId} ref={titleRef} tabIndex={-1} className="outline-none">
            {title}
          </span>
        }
      >
        {isRefused ? (
          <p className="text-base text-muted">
            {t(
              isOutOfScope(query.error)
                ? "bank.statement.forbiddenScope"
                : "bank.statement.forbidden",
            )}
          </p>
        ) : (
          <>
            <div
              aria-busy={query.isPlaceholderData || undefined}
              className={query.isPlaceholderData ? "opacity-75" : undefined}
            >
              <DataTable
                columns={columns}
                rows={rows}
                rowKey={(row) => row.id}
                caption={t("bank.statement.caption")}
                tableClassName="table-fixed min-w-240"
              />
              {renderListState()}
            </div>

            {listState === null && entries !== undefined && totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p aria-live="polite" className="text-base text-muted">
                  {t("bank.statement.summary", { shown: rows.length, total: entries.total })}
                </p>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  onPageChange={setPage}
                  label={t("bank.statement.pagination.nav")}
                  previousLabel={t("bank.statement.pagination.previous")}
                  nextLabel={t("bank.statement.pagination.next")}
                  pageLabel={(number) => t("bank.statement.pagination.page", { page: number })}
                />
              </div>
            ) : null}
          </>
        )}
      </Card>

      {dialog?.kind === "edit" ? (
        <AdjustEntryDialog
          entry={dialog.entry}
          onClose={() => setDialog(null)}
          onSaved={(updated, validatedMinutes) => onSaved(dialog.entry, updated, validatedMinutes)}
          onStale={() => onStale(dialog.entry)}
        />
      ) : null}
      {dialog?.kind === "history" ? (
        <EntryHistoryDialog
          entry={dialog.entry}
          memberName={memberNameOf(dialog.entry, t)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </section>
  );
}
