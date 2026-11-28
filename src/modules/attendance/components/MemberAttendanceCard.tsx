import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useGetMemberAttendanceHistory } from "@api/generated/attendance/attendance";
import { useCan } from "@modules/auth";
import { DetailsCard } from "@shared/components/DetailsCard";
import { formatCalendarDate } from "@shared/lib/format";
import { Alert, Button, Card, Skeleton } from "@shared/ui";

import { isOutOfScope, toAttendanceError } from "../lib/attendance-errors";
import { AttendanceStatusTag } from "./AttendanceStatusTag";

export interface MemberAttendanceCardProps {
  memberId: string;
}

/**
 * The card "Presença" of the sheet of a member (GUS-169, GUS-188): the pair of the Figma, Presenças,
 * and under it the lessons with the attendance of the member, the latest first, each with its tag
 * Presente or Ausente. The Figma also has Faltas justificadas and Conflitos de horário, which the API
 * does not have (GUS-200): they are not drawn, and the absences are not counted in their place.
 *
 * Only with `members.view`, the guard of the route: without it nothing is drawn and nothing is asked.
 * It asks the API by itself, so the failure is the card's, with "Tentar de novo". A 403 is told in
 * words, not shown as a failure: a director reads the attendance of the members of her own department
 * only (`FORBIDDEN_SCOPE`), and a profile that lost the permission (`FORBIDDEN`) is told so with no
 * word about a department.
 */
export function MemberAttendanceCard({ memberId }: MemberAttendanceCardProps): ReactElement | null {
  const { t, i18n } = useTranslation("attendance");
  const canView = useCan("members.view");
  const query = useGetMemberAttendanceHistory(memberId, { query: { enabled: canView } });
  const history = query.data;

  if (!canView) return null;

  const title = t("history.title");

  if (history === undefined) {
    if (query.isPending) {
      return (
        <Card title={title}>
          <div role="status">
            <p className="sr-only">{t("history.loading")}</p>
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        </Card>
      );
    }

    return (
      <Card title={title}>
        {toAttendanceError(query.error) === "forbidden" ? (
          <p className="text-base text-muted">
            {t(isOutOfScope(query.error) ? "history.forbiddenScope" : "history.forbidden")}
          </p>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="error">{t("history.loadError")}</Alert>
            <Button
              variant="secondary"
              isLoading={query.isFetching}
              onPress={() => void query.refetch()}
            >
              {t("retry")}
            </Button>
          </div>
        )}
      </Card>
    );
  }

  return (
    <DetailsCard
      title={title}
      columns={1}
      fields={[{ label: t("history.fields.present"), value: history.totals.present }]}
      footer={
        history.items.length === 0 ? (
          <p className="text-base text-muted">{t("history.empty")}</p>
        ) : (
          <ul aria-label={t("history.listLabel")}>
            {history.items.map((item) => (
              <li
                key={item.lesson.id}
                className="flex items-center justify-between gap-3 border-t border-tedi-divider py-2.5 first:border-t-0"
              >
                <span className="min-w-0 text-base break-words">
                  {item.lesson.title}
                  <span className="block text-sm text-muted">
                    {formatCalendarDate(item.lesson.date, i18n.language)} · {item.lesson.startTime}–
                    {item.lesson.endTime}
                  </span>
                </span>
                <AttendanceStatusTag status={item.status} />
              </li>
            ))}
          </ul>
        )
      }
    />
  );
}
