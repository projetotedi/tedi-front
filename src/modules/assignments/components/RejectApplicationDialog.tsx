import { useId, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import type {
  AssignmentLessonResponseDto,
  LessonAssignmentResponseDto,
} from "@api/generated/model";
import { Alert, Button, Dialog } from "@shared/ui";

import { lessonLabel, ROLE_INLINE_KEYS } from "../lib/assignment-labels";
import { formatLessonDay } from "../lib/format";

export interface RejectApplicationDialogProps {
  /** The application that Recusar of its row is about to decline. */
  application: LessonAssignmentResponseDto;
  /** Its lesson, as the queue shows it. */
  lesson: AssignmentLessonResponseDto;
  /** While true, Recusar loads and Voltar, the X and Esc are off (the request cannot be called back). */
  isRejecting: boolean;
  onConfirm: () => void;
  /** Voltar, the X and Esc call this. The dialog does not close by itself: whoever opened it unmounts it. */
  onBack: () => void;
}

/**
 * "Recusar candidatura" (GUS-186): the confirmation that Recusar of a row of "Candidaturas
 * pendentes" asks before declining, since a decline cannot be undone (the API refuses to approve a
 * declined application). The Figma has no such dialog, so it follows the one of "Arquivar turma":
 * the warning of what the action does, Voltar (`secondary`) and Recusar (`danger-soft`, the tone of
 * the button of the row). Voltar has the focus when it opens: it is the safe answer, and there is no
 * field to focus, as there is in "Arquivar turma". The focus skips the body, so the description of the
 * dialog, read when it opens, carries it all: the sentence with who, the role, the lesson, the day
 * and the class, then the warning (`aria-describedby`, as in `RemoveEntryDialog` of `hours`).
 *
 * It only shows: the queue sends the request and handles its answer, and unmounts this dialog when
 * the answer arrives.
 */
export function RejectApplicationDialog({
  application,
  lesson,
  isRejecting,
  onConfirm,
  onBack,
}: RejectApplicationDialogProps): ReactElement {
  const { t, i18n } = useTranslation("assignments");
  const warningId = useId();

  return (
    <Dialog
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onBack();
      }}
      title={t("pendingApplications.rejectDialog.title")}
      description={t("pendingApplications.rejectDialog.description", {
        name: application.person?.name ?? t("pendingApplications.removedPerson"),
        role: t(ROLE_INLINE_KEYS[application.role]),
        lesson: lessonLabel(lesson, t),
        day: formatLessonDay(lesson.date, i18n.language),
        className: lesson.class.name,
      })}
      aria-describedby={warningId}
      closeLabel={t("close")}
      isDismissable={!isRejecting}
      footer={
        <>
          <Button variant="secondary" autoFocus isDisabled={isRejecting} onPress={onBack}>
            {t("pendingApplications.rejectDialog.back")}
          </Button>
          <Button variant="danger-soft" isLoading={isRejecting} onPress={onConfirm}>
            {isRejecting
              ? t("pendingApplications.rejectDialog.confirming")
              : t("pendingApplications.rejectDialog.confirm")}
          </Button>
        </>
      }
    >
      <Alert
        variant="warning"
        id={warningId}
        description={t("pendingApplications.rejectDialog.warningDescription")}
      >
        {t("pendingApplications.rejectDialog.warningTitle")}
      </Alert>
    </Dialog>
  );
}
