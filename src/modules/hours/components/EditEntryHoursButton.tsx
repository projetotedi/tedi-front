import { useId, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import type { HourEntryResponseDto } from "@api/generated/model";
import { Button } from "@shared/ui";

import { formatEntryDay } from "../lib/bank-format";

export interface EditEntryHoursButtonProps {
  entry: Pick<HourEntryResponseDto, "date" | "activity">;
  /**
   * The entry is the person's own: the coordination does not review her own hours (the API answers
   * 409 `SELF_REVIEW_NOT_ALLOWED`), so the button is turned off and says why.
   */
  isOwn: boolean;
  /** Opens the dialog that changes the validated hours of the entry. */
  onPress: () => void;
}

/**
 * The pencil of a row of "Lançamentos do membro" (GUS-209), for who reviews hours: it opens the dialog
 * that changes the validated hours of the entry, whatever its status. The emoji ✏️ is only the look
 * (`aria-hidden`); the name is the one in the `aria-label`, "Editar horas do lançamento de 14/03:
 * …", with the day and the activity, so each button of the column says which row it is. It is a
 * ghost icon button of 44×44px (`isIconOnly`) with the visible focus of the shared `Button`.
 *
 * On the person's own entry it is turned off and the hint `review.selfReviewHint`, the one of the
 * actions of the queue, is its description, read after its name (it is not on the screen: the cell
 * is only a button).
 */
export function EditEntryHoursButton({
  entry,
  isOwn,
  onPress,
}: EditEntryHoursButtonProps): ReactElement {
  const { t, i18n } = useTranslation("hours");
  const hintId = useId();

  return (
    <>
      <Button
        variant="ghost"
        isIconOnly
        // The 44px of the button would make the row taller than the others: the cell has 10px above
        // and below.
        className="-my-2.5"
        aria-label={t("bank.statement.editLabel", {
          date: formatEntryDay(entry.date, i18n.language),
          activity: entry.activity,
        })}
        aria-describedby={isOwn ? hintId : undefined}
        isDisabled={isOwn}
        onPress={onPress}
      >
        <span aria-hidden="true">✏️</span>
      </Button>
      {isOwn ? (
        <span id={hintId} className="sr-only">
          {t("review.selfReviewHint")}
        </span>
      ) : null}
    </>
  );
}
