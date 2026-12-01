import { useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { replaceCourseLessonPlansBodyLessonPlanIdsMax } from "@api/generated/zod/catalog/catalog";
import { useCan } from "@modules/auth";
import { formatHours } from "@shared/lib/format";
import { Button, Select } from "@shared/ui";

import { useLessonPlanOptions } from "../hooks/useLessonPlanOptions";
import { availableLessonPlans, pickerEmptyReason, type SequenceItem } from "../lib/course-sequence";
import { NEW_LESSON_PLAN_PATH } from "../lib/lesson-plan-new-param";
import { LINK_CLASSES } from "./link-classes";

export interface LessonPlanPickerProps {
  courseId: string;
  /** The saved sequence: a plan that was taken out of the draft is offered again from here. */
  saved: readonly SequenceItem[];
  draft: readonly SequenceItem[];
  /** The draft already has the most plans the API accepts. */
  isAtLimit: boolean;
  onAdd: (item: SequenceItem) => void;
  /** The draft cannot change now (the dialog is saving it): the select and Adicionar are off. */
  isDisabled?: boolean;
}

/**
 * "Adicionar plano de aula": a select with the lesson plans that are not in the draft yet and the
 * Adicionar button. The button is never disabled for lack of a choice: pressing it with nothing
 * chosen shows the error of the field, so the focus stays on the button after each add. It is
 * disabled at the limit of the sequence, and then the text says why, and while the dialog saves.
 *
 * With nothing to offer the select is off and its description, not an error, says why: the catalog
 * has no active plan (archived ones cannot enter a sequence, RN-27), with a link to create one for
 * who manages lesson plans, or every active plan is already in the sequence. Nobody did anything
 * wrong, so pressing Adicionar then shows no error. Adicionar stays on when every plan is in the
 * sequence, as the last add left the focus on it; with no active plan it is off, as nothing was
 * ever added.
 */
export function LessonPlanPicker({
  courseId,
  saved,
  draft,
  isAtLimit,
  onAdd,
  isDisabled = false,
}: LessonPlanPickerProps): ReactElement {
  const { t } = useTranslation("catalog");
  const canCreatePlan = useCan("lessonPlans.manage");
  const { options, isPending, isError } = useLessonPlanOptions(courseId);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [isChoiceMissing, setIsChoiceMissing] = useState(false);

  const available = useMemo(
    () => availableLessonPlans(options, saved, draft),
    [options, saved, draft],
  );
  const chosen = available.find((item) => item.lessonPlanId === chosenId) ?? null;
  const emptyReason = isPending || isError ? null : pickerEmptyReason(options, saved, draft);
  const isEmpty = emptyReason !== null;

  function add() {
    if (isAtLimit || isDisabled || isEmpty) return;
    if (chosen === null) {
      setIsChoiceMissing(true);
      return;
    }

    onAdd(chosen);
    setChosenId(null);
    setIsChoiceMissing(false);
  }

  function errorMessage(): string | undefined {
    if (isError) return t("course.sequence.optionsError");
    if (isChoiceMissing && !isEmpty) return t("course.sequence.pickRequired");
    return undefined;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <Select
            label={t("course.sequence.addLabel")}
            placeholder={t("course.sequence.addPlaceholder")}
            options={available.map((item) => ({
              id: item.lessonPlanId,
              label: t("course.sequence.optionLabel", {
                title: item.title,
                duration: formatHours(item.expectedDurationMinutes),
              }),
            }))}
            value={chosen?.lessonPlanId ?? null}
            onChange={(lessonPlanId) => {
              setChosenId(lessonPlanId);
              setIsChoiceMissing(false);
            }}
            isDisabled={isDisabled || isPending || isError || isEmpty}
            description={emptyReason === null ? undefined : t(`course.sequence.${emptyReason}`)}
            errorMessage={errorMessage()}
          />
        </div>
        {/* `sm:mt-8`: the height of the label (24px) and its gap (8px), so the button lines up with the select, not with its message. */}
        <Button
          variant="secondary"
          isDisabled={isAtLimit || isDisabled || emptyReason === "noActivePlans"}
          onPress={add}
          className="self-start sm:mt-8"
        >
          {t("course.sequence.add")}
        </Button>
      </div>
      {emptyReason === "noActivePlans" && canCreatePlan ? (
        <Link to={NEW_LESSON_PLAN_PATH} className={`${LINK_CLASSES} self-start`}>
          {t("course.sequence.createLessonPlan")}
        </Link>
      ) : null}
      {isAtLimit ? (
        <p className="text-sm text-muted">
          {t("course.sequence.limit", { max: replaceCourseLessonPlansBodyLessonPlanIdsMax })}
        </p>
      ) : null}
    </div>
  );
}
