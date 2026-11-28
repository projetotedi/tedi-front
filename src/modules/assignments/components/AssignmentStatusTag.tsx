import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import type { AssignmentStatus, AssignmentStatusReason } from "@api/generated/model";
import { Badge } from "@shared/ui";

import { assignmentStatusTone, statusReasonLabelKey } from "../lib/assignment-labels";

interface AssignmentStatusTagProps {
  status: AssignmentStatus;
  /** The key of the text of the tag: each screen says its status in its own words (`labelKey`). */
  labelKey: string;
  /** Why the system ended the assignment, or `null` when a person decided it or it came from the date. */
  statusReason: AssignmentStatusReason | null;
}

/**
 * The tag of the status of an assignment, with the reason under it when the system gave one: a
 * lesson that was cancelled turns the assignment into "Cancelada" and the pending application into
 * "Expirada", both with "Motivo: aula cancelada". The reason is a line of text in the same cell,
 * not a tooltip, so the person reads it without hovering and a screen reader reads it with the tag.
 * A status with no reason (a refusal, an application that expired by the date) is the tag alone.
 *
 * It is internal to the module: the card of the member and "Minhas próximas aulas" draw it, each with
 * the label it says its status in.
 */
export function AssignmentStatusTag({
  status,
  labelKey,
  statusReason,
}: AssignmentStatusTagProps): ReactElement {
  const { t } = useTranslation("assignments");
  const reasonKey = statusReasonLabelKey(statusReason);

  return (
    <span className="flex flex-col items-start gap-1">
      <Badge tone={assignmentStatusTone(status)}>{t(labelKey)}</Badge>
      {reasonKey === null ? null : (
        <span className="text-base text-muted">
          {t("statusReasonLine", { reason: t(reasonKey) })}
        </span>
      )}
    </span>
  );
}
