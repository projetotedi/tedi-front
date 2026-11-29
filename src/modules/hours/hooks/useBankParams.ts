import { useSearchParams } from "react-router-dom";

import type { HourEntryCategory } from "@api/generated/model";

import { resolvePeriod } from "../lib/bank-period";
import { toCategory } from "../lib/entry-labels";

/**
 * What the Banco de horas keeps in the URL: the month (`?period=AAAA-MM`), the member of the view
 * (`?member=<personId>`, absent in the view of everyone) and the category of the filter
 * (`?category=<category>`, absent for Todas; a value that is not one of the contract reads as Todas,
 * GUS-183). A new month or a new category replaces the entry of the history; opening or closing a
 * member pushes one, so the Back of the browser returns to Todos. The other parameters stay, so the
 * category goes along when a member opens or closes and when the month changes.
 */
export function useBankParams() {
  const [params, setParams] = useSearchParams();
  const period = resolvePeriod(params.get("period"));
  const memberParam = params.get("member");
  const memberId = memberParam === null || memberParam === "" ? null : memberParam;
  const category = toCategory(params.get("category"));

  function update(change: (next: URLSearchParams) => void, replace: boolean) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace },
    );
  }

  return {
    period,
    memberId,
    category,
    setPeriod: (next: string) => update((current) => current.set("period", next), true),
    setCategory: (next: HourEntryCategory | null) =>
      update((current) => {
        if (next === null) current.delete("category");
        else current.set("category", next);
      }, true),
    openMember: (personId: string) => update((current) => current.set("member", personId), false),
    closeMember: () => update((current) => current.delete("member"), false),
  };
}
