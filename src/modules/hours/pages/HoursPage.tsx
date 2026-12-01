import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useGetHoursOverview, useGetMemberHours } from "@api/generated/hours/hours";
import type { HourEntryCategory } from "@api/generated/model";
import { ListState } from "@shared/components/ListState";
import { Card } from "@shared/ui";

import { BankFilters } from "../components/BankFilters";
import { CategoryHoursTable } from "../components/CategoryHoursTable";
import { ExportHoursButton } from "../components/ExportHoursButton";
import { HoursTotals } from "../components/HoursTotals";
import { LogHoursForMemberButton } from "../components/LogHoursForMemberButton";
import { MemberHoursTable } from "../components/MemberHoursTable";
import { MemberStatementTable } from "../components/MemberStatementTable";
import { PendingEntriesTable } from "../components/PendingEntriesTable";
import { useBankParams } from "../hooks/useBankParams";
import { usePeriodOptions } from "../hooks/usePeriodOptions";
import { periodRange } from "../lib/bank-period";

const MEMBERS_PREVIEW_LIMIT = 4;
const MEMBERS_PAGE_SIZE = 20;

/**
 * "Banco de horas" (`/hours`, `hours.viewOthers`): the hours of the period of everyone the person
 * can see (the director, her department: the API cuts it), or of one member. The month, the member
 * and the category live in the URL (`?period=AAAA-MM&member=<personId>&category=<category>`).
 * "Buscar membro" lists the members as the person types and only picking one opens her view; typing
 * narrows nothing on the screen. The title (h1) comes from the route (`handle.title`).
 *
 * Categoria (GUS-183) narrows the totals, "Horas por membro", the view of the member and the queue to
 * the entries of that category (`category` of each read). With Todas no read sends it, so the read
 * of the member keeps sharing its cache with the sheet of the member. The options of the Período and
 * the export do not take it (C1 of GUS-177: the CSV has every category).
 *
 * The view of a member ends with the queue of her pending entries and, after it, "Lançamentos do
 * membro" (GUS-209, `MemberStatementTable`): every entry of hers in the period, of any status, with a
 * pencil ✏️ on each row for who reviews hours, which corrects the validated hours of the entry. Both
 * follow the period and the category of the page, and both are keyed by them and by the member, so
 * a dialog open on one never outlives a change of the view (the keys differ by a prefix: siblings
 * with the same key are duplicated or omitted by React).
 *
 * In the view of a member, "+ Lançar horas" (GUS-192, `LogHoursForMemberButton`) comes before the
 * export, on the right of the row of the filters, only while the last read of the member succeeded:
 * not while she loads, and not when the read fails (the 403 `FORBIDDEN_SCOPE` of a director for a
 * member of another department), even when a failed re-read keeps her numbers on the screen. It is
 * keyed by the member, so a dialog opened for one never stays open for another when the URL changes
 * to her (the back button, with the other one in the cache).
 */
export function HoursPage(): ReactElement {
  const { t } = useTranslation("hours");
  const { period, memberId, category, setPeriod, setCategory, openMember, closeMember } =
    useBankParams();
  const { from, to } = periodRange(period);
  const categoryParam = category === null ? {} : { category };
  const periodOptions = usePeriodOptions(period);
  const titleRef = useRef<HTMLSpanElement>(null);
  const focusTitleRef = useRef(false);
  const [showAll, setShowAll] = useState(false);
  const [membersPage, setMembersPage] = useState(1);

  const overview = useGetHoursOverview(
    {
      from,
      to,
      page: showAll ? membersPage : 1,
      limit: showAll ? MEMBERS_PAGE_SIZE : MEMBERS_PREVIEW_LIMIT,
      ...categoryParam,
    },
    { query: { enabled: memberId === null, placeholderData: keepPreviousData } },
  );
  // Only the summary is drawn: one entry is enough.
  const member = useGetMemberHours(
    memberId ?? "",
    { from, to, page: 1, limit: 1, ...categoryParam },
    { query: { enabled: memberId !== null } },
  );
  const loadedMember = memberId !== null && member.isSuccess ? member.data.member : undefined;

  // The button pressed to change the view leaves the screen with it: the focus goes to the title of
  // the first block of the new view.
  useEffect(() => {
    if (!focusTitleRef.current) return;
    focusTitleRef.current = false;
    titleRef.current?.focus();
  }, [memberId]);

  function onPeriodChange(next: string) {
    setPeriod(next);
    setMembersPage(1);
  }

  function onCategoryChange(next: HourEntryCategory | null) {
    setCategory(next);
    setMembersPage(1);
  }

  function showMember(personId: string) {
    focusTitleRef.current = true;
    openMember(personId);
  }

  function showEveryone() {
    focusTitleRef.current = true;
    closeMember();
  }

  function renderMemberView(personId: string): ReactElement {
    if (member.isError && member.data === undefined) {
      return (
        <Card className="rounded-3xl">
          <ListState
            variant="error"
            title={t("bank.states.memberError")}
            description={t("bank.states.errorDescription")}
            action={{ label: t("bank.states.backToAll"), onPress: showEveryone }}
          />
        </Card>
      );
    }

    return (
      <>
        <HoursTotals summary={member.data?.summary} isLoading={member.isPending} />
        <CategoryHoursTable
          summary={member.data?.summary}
          isLoading={member.isPending}
          titleRef={titleRef}
          memberId={personId}
          memberName={member.data?.member.name}
          category={category}
        />
        <PendingEntriesTable
          key={`${from}|${to}|${personId}|${category ?? ""}`}
          filter={{ from, to, personId, ...categoryParam }}
        />
        <MemberStatementTable
          key={`statement|${from}|${to}|${personId}|${category ?? ""}`}
          memberId={personId}
          from={from}
          to={to}
          category={category}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <BankFilters
          memberId={memberId}
          onSelectMember={openMember}
          onSearchClear={closeMember}
          period={period}
          periodOptions={periodOptions}
          onPeriodChange={onPeriodChange}
          category={category}
          onCategoryChange={onCategoryChange}
          isMemberView={memberId !== null}
          memberName={member.data?.member.name}
          onShowAll={showEveryone}
          onClearMember={showEveryone}
        />
        <div className="flex flex-wrap items-end gap-3 empty:hidden">
          {loadedMember === undefined ? null : (
            <LogHoursForMemberButton key={loadedMember.id} member={loadedMember} />
          )}
          {/* The export takes no member: in the view of one, the label says it is everyone. */}
          <ExportHoursButton period={period} scope={memberId === null ? "view" : "allMembers"} />
        </div>
      </div>

      {memberId === null ? (
        <>
          <HoursTotals summary={overview.data?.summary} isLoading={overview.isPending} />
          <MemberHoursTable
            query={overview}
            showAll={showAll}
            page={membersPage}
            onShowAll={() => setShowAll(true)}
            onPageChange={setMembersPage}
            onOpenMember={showMember}
            titleRef={titleRef}
            category={category}
          />
          <PendingEntriesTable
            key={`${from}|${to}|${category ?? ""}`}
            filter={{ from, to, ...categoryParam }}
          />
        </>
      ) : (
        renderMemberView(memberId)
      )}
    </div>
  );
}
