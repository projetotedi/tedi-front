import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useGetMemberHours } from "@api/generated/hours/hours";
import { useCan } from "@modules/auth";
import { formatHours } from "@shared/lib/format";
import { Badge } from "@shared/ui";

import { MEMBER_RECENT_HOURS_PARAMS } from "../lib/member-hours";
import { summaryTotals } from "../lib/my-hours-summary";

export interface MemberApprovedHoursTagProps {
  memberId: string;
}

/**
 * The tag "42h30 aprovadas" of the header of the sheet of a member (GUS-188): her validated hours
 * over the whole history, the Horas validadas of Banco de horas, from the read that card and
 * Lançamentos de horas share (no request of its own).
 *
 * It is an item of the list of tags of the header: it gives its own `<li>`, or nothing, so the list
 * never has an empty item for a screen reader to count. Nothing without `hours.viewOthers` (and
 * nothing is asked), while the hours are on their way, after an error or after a 403: the cards say
 * those. Zero is a value: "0h aprovadas".
 */
export function MemberApprovedHoursTag({
  memberId,
}: MemberApprovedHoursTagProps): ReactElement | null {
  const { t } = useTranslation("hours");
  const canView = useCan("hours.viewOthers");
  const query = useGetMemberHours(memberId, MEMBER_RECENT_HOURS_PARAMS, {
    query: { enabled: canView },
  });

  if (!canView || query.data === undefined) return null;

  return (
    <li>
      <Badge tone="success">
        {t("memberBank.approvedTag", {
          hours: formatHours(summaryTotals(query.data.summary).validated),
        })}
      </Badge>
    </li>
  );
}
