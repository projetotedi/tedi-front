import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import {
  useApproveApplication,
  useListPendingApplications,
  useRejectApplication,
} from "@api/generated/assignments/assignments";
import type {
  AssignmentLessonResponseDto,
  LessonAssignmentResponseDto,
  PendingApplicationGroupResponseDto,
} from "@api/generated/model";
import { Alert, Button, Dialog, Skeleton, toast } from "@shared/ui";

import { toReviewError, type ReviewErrorKind } from "../lib/application-errors";
import { lessonLabel, ASSIGNMENT_ROLE_LABEL_KEYS } from "../lib/assignment-labels";
import { invalidateAfterReviewed, PENDING_APPLICATIONS_PARAMS } from "../lib/assignment-queries";
import { formatCoverage } from "../lib/coverage";
import { formatLessonDay, formatSentDate, META_SEPARATOR } from "../lib/format";
import { RejectApplicationDialog } from "./RejectApplicationDialog";

export interface PendingApplicationsDialogProps {
  onClose: () => void;
}

type ReviewKind = "approve" | "reject";

interface Acting {
  id: string;
  kind: ReviewKind;
}

type OnAct = (
  kind: ReviewKind,
  application: LessonAssignmentResponseDto,
  lesson: AssignmentLessonResponseDto,
) => void;

/** The application whose Recusar asks for the confirmation, with its lesson. */
interface Rejection {
  application: LessonAssignmentResponseDto;
  lesson: AssignmentLessonResponseDto;
}

/**
 * The refusals after which what the dialog shows is out of date, so the queue and the coverage are
 * read again: somebody decided it first, or it expired when its lesson was cancelled or happened
 * (`notPending`, `notFound`), the place was filled by another confirmation (`roleFull`), or the
 * lesson is cancelled (`lessonCancelled`, the answer for a lesson cancelled before its applications
 * were expired along with it, GUS-179).
 */
const STALE_QUEUE_ERRORS: ReadonlySet<ReviewErrorKind> = new Set([
  "notPending",
  "notFound",
  "roleFull",
  "lessonCancelled",
]);

/** The text for an empty queue. After an action emptied it, it takes the focus the button that was pressed lost. */
function EmptyMessage({ text, autoFocus }: { text: string; autoFocus: boolean }): ReactElement {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  return (
    <p ref={ref} tabIndex={-1} className="text-base text-foreground outline-none">
      {text}
    </p>
  );
}

interface ApplicationGroupProps {
  group: PendingApplicationGroupResponseDto;
  idPrefix: string;
  acting: Acting | null;
  onAct: OnAct;
}

/** A lesson with its pending applications: the lesson and its coverage, then who asked for what. */
function ApplicationGroup({ group, idPrefix, acting, onAct }: ApplicationGroupProps): ReactElement {
  const { t, i18n } = useTranslation("assignments");
  const { lesson, coverage, applications } = group;
  const headingId = `${idPrefix}-${lesson.id}-title`;
  const isBusy = acting !== null;

  const meta = [
    lesson.class.name,
    formatLessonDay(lesson.date, i18n.language),
    t("timeRange", { start: lesson.startTime, end: lesson.endTime }),
    formatCoverage(coverage, t),
  ].join(META_SEPARATOR);

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col rounded-xl bg-surface-secondary p-3 text-foreground"
    >
      <h3 id={headingId} className="text-base font-semibold">
        {lessonLabel(lesson, t)}
      </h3>
      {/* The body of the dialog is `text-muted`, 4,2:1 on this background: the lines take a darker gray. */}
      <p className="text-sm text-pretty text-tedi-neutral-foreground">{meta}</p>

      <ul className="mt-2 flex flex-col">
        {applications.map((application) => {
          const name = application.person?.name ?? t("pendingApplications.removedPerson");
          const day = formatSentDate(application.createdAt, i18n.language);
          const isApproving = acting?.id === application.id && acting.kind === "approve";
          const isRejecting = acting?.id === application.id && acting.kind === "reject";

          return (
            <li
              key={application.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-tedi-divider py-3 last:pb-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium">
                  {t("pendingApplications.requestedBy", {
                    name,
                    role: t(ASSIGNMENT_ROLE_LABEL_KEYS[application.role]),
                  })}
                </p>
                <p className="text-sm break-words text-tedi-neutral-foreground">
                  {application.note === null
                    ? t("pendingApplications.sentOn", { day })
                    : t("pendingApplications.sentOnWithNote", { day, note: application.note })}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  variant="danger-soft"
                  aria-label={t("pendingApplications.rejectLabel", { name })}
                  isLoading={isRejecting}
                  isDisabled={isBusy && !isRejecting}
                  onPress={() => onAct("reject", application, lesson)}
                >
                  {t("pendingApplications.reject")}
                </Button>
                <Button
                  variant="primary"
                  aria-label={t("pendingApplications.confirmLabel", { name })}
                  isLoading={isApproving}
                  isDisabled={isBusy && !isApproving}
                  onPress={() => onAct("approve", application, lesson)}
                >
                  {t("pendingApplications.confirm")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * "Candidaturas pendentes (N)" (F5.5, RF-053): the queue of the applications that wait for the board
 * or the coordination, grouped by lesson (the soonest first, as the API sends them), each with who
 * asked, for which role, when, and the note, if there is one. The lesson shows its coverage, so the
 * person decides knowing what is missing. **Confirmar** sends `PATCH /applications/:id/approve`;
 * **Recusar** first asks for the confirmation (`RejectApplicationDialog`, GUS-186) and only its
 * Recusar sends `PATCH /applications/:id/reject`; Fechar leaves. The warning at the end says what
 * each action does. The button that opens it (`PendingApplicationsButton`) and the lists of lessons
 * mount it; it is mounted only while open, so each opening starts clean.
 *
 * - **One query with the button.** The key is the same (`PENDING_APPLICATIONS_PARAMS`), so the number
 *   on the button is the `total` of this very list. It is read again when the dialog opens, since the
 *   person decides on what they see.
 * - **Recusar asks first (GUS-186).** A decline cannot be undone, so Recusar of a row opens the
 *   confirmation, with who, the role, the lesson, the day and the class, and sends nothing. Voltar,
 *   the X and Esc close only the confirmation, and the focus goes back to Recusar of the row. Its
 *   Recusar sends the request and loads until the answer: then the confirmation leaves, before the
 *   focus goes to the list (while it is open its focus scope would pull that focus back into it),
 *   and the rest is the same as for Confirmar. It is a modal over the modal, drawn inside this dialog as React
 *   Aria expects: the queue is hidden behind it and gets the focus back when it closes.
 * - **Confirmar and Recusar.** While one is on its way, the others are turned off and the dialog
 *   cannot be closed. On success the toast says who, which role and which day, the cache is told
 *   (the queue, the agenda, the coverage of the lesson in the lists, the detail and the calendar)
 *   and the row goes away when the queue is read again: that is the only read the dialog waits
 *   for, the others (the page behind it) go on in the background. The button that was pressed went
 *   with its row, so the focus goes to the list (or, when the queue is empty, to its message).
 * - **A cancelled lesson is not in the queue.** Cancelling a lesson expires its pending applications,
 *   and the API leaves out of the queue the lessons that are cancelled or before today (GUS-179), so
 *   the dialog draws no tag nor line about it, and the `total` of the button stays the number it
 *   lists (C9). Whoever had the dialog open when the lesson was cancelled gets the refusal of
 *   the API (`notPending`, or `lessonCancelled` for a lesson cancelled before GUS-179), the queue is
 *   read again and the lesson leaves it.
 * - **The refusals of the API** show as an alert on top of the list, with the focus, the ones of
 *   Recusar too (the confirmation closes, since the application it shows may be gone). After a
 *   refusal that says the screen is out of date (`STALE_QUEUE_ERRORS`) the queue and the coverage
 *   are read again.
 * - **States.** Loading shows skeletons; a failed read with nothing to show says so with "Tentar de
 *   novo" (a failed re-read keeps the list); an empty queue says there is none.
 */
export function PendingApplicationsDialog({
  onClose,
}: PendingApplicationsDialogProps): ReactElement {
  const { t, i18n } = useTranslation("assignments");
  const queryClient = useQueryClient();
  const idPrefix = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const [acting, setActing] = useState<Acting | null>(null);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [actionError, setActionError] = useState<ReviewErrorKind | null>(null);
  const [hasActed, setHasActed] = useState(false);

  const query = useListPendingApplications(PENDING_APPLICATIONS_PARAMS, {
    query: { refetchOnMount: "always" },
  });
  // The cache is told even if the dialog is gone by the time the answer arrives, and the callbacks
  // of `mutate` run only after the queue has been read again. What is behind the dialog is read
  // again in the background, so a slow read there does not hold the buttons.
  const approve = useApproveApplication({
    mutation: { onSuccess: (application) => invalidateAfterReviewed(queryClient, application) },
  });
  const reject = useRejectApplication({
    mutation: { onSuccess: (application) => invalidateAfterReviewed(queryClient, application) },
  });

  const page = query.data;
  const groups = page?.lessons.filter((group) => group.applications.length > 0) ?? [];
  const isActing = acting !== null;
  const title =
    page === undefined
      ? t("pendingApplications.titleWithoutCount")
      : t("pendingApplications.title", { count: page.total });

  useEffect(() => {
    if (actionError !== null) errorRef.current?.focus();
  }, [actionError]);

  /**
   * Takes the confirmation of Recusar off the screen right away. While it is open its focus scope
   * keeps the focus inside it, and on success the focus goes to the list in this same call: the
   * confirmation has to be gone by then. (The focus of the message of the empty queue and of the
   * alert comes from effects, which run after it is unmounted anyway.)
   */
  function closeRejection() {
    flushSync(() => setRejection(null));
  }

  function handleError(error: unknown, application: LessonAssignmentResponseDto) {
    const kind = toReviewError(error);

    if (STALE_QUEUE_ERRORS.has(kind)) void invalidateAfterReviewed(queryClient, application);
    setActionError(kind);
  }

  const act: OnAct = (kind, application, lesson) => {
    if (isActing || inFlightRef.current) return;
    inFlightRef.current = true;
    setActing({ id: application.id, kind });
    setActionError(null);

    const mutation = kind === "approve" ? approve : reject;
    mutation.mutate(
      { id: application.id },
      {
        onSuccess: () => {
          closeRejection();
          toast.success(
            t(
              kind === "approve"
                ? "pendingApplications.toastConfirmed"
                : "pendingApplications.toastRejected",
            ),
            {
              description: t("pendingApplications.toastDescription", {
                name: application.person?.name ?? t("pendingApplications.removedPerson"),
                role: t(ASSIGNMENT_ROLE_LABEL_KEYS[application.role]),
                day: formatLessonDay(lesson.date, i18n.language),
              }),
            },
          );
          setHasActed(true);
          contentRef.current?.focus();
        },
        onError: (error) => {
          closeRejection();
          handleError(error, application);
        },
        onSettled: () => {
          inFlightRef.current = false;
          setActing(null);
        },
      },
    );
  };

  /** What the buttons of a row do: Confirmar decides at once, Recusar asks for the confirmation first. */
  const onRowAct: OnAct = (kind, application, lesson) => {
    if (isActing || inFlightRef.current) return;
    if (kind === "reject") setRejection({ application, lesson });
    else act(kind, application, lesson);
  };

  function renderContent(): ReactElement | ReactElement[] {
    if (query.isPending) {
      return (
        <div role="status" className="flex flex-col gap-3">
          <p className="sr-only">{t("pendingApplications.loading")}</p>
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      );
    }

    // A failed re-read with the queue in the cache keeps the queue: the error is for when there is
    // nothing to show.
    if (page === undefined) {
      return (
        <div className="flex flex-col items-start gap-3">
          <Alert variant="error">{t("pendingApplications.error")}</Alert>
          <Button
            variant="secondary"
            isLoading={query.isFetching}
            onPress={() => void query.refetch()}
          >
            {t("retry")}
          </Button>
        </div>
      );
    }

    if (groups.length === 0) {
      return <EmptyMessage text={t("pendingApplications.empty")} autoFocus={hasActed} />;
    }

    return groups.map((group) => (
      <ApplicationGroup
        key={group.lesson.id}
        group={group}
        idPrefix={idPrefix}
        acting={acting}
        onAct={onRowAct}
      />
    ));
  }

  return (
    <Dialog
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={title}
      closeLabel={t("close")}
      isDismissable={!isActing}
      footer={
        <Button variant="primary" isDisabled={isActing} onPress={onClose}>
          {t("close")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {actionError !== null ? (
          <div ref={errorRef} tabIndex={-1} className="outline-none">
            <Alert variant="error">{t(`pendingApplications.errors.${actionError}`)}</Alert>
          </div>
        ) : null}

        {/* Always there, so the focus has somewhere to go when the pressed button leaves with its row. */}
        <div
          ref={contentRef}
          role="group"
          aria-label={title}
          aria-busy={isActing || query.isFetching}
          tabIndex={-1}
          className="flex flex-col gap-4 outline-none"
        >
          {renderContent()}
        </div>

        {groups.length > 0 ? <Alert variant="info">{t("pendingApplications.info")}</Alert> : null}

        {/* A modal over this modal is drawn inside it, as React Aria expects: its focus scope is a
            child of this one, so when it closes the focus comes back to Recusar of the row. */}
        {rejection !== null ? (
          <RejectApplicationDialog
            application={rejection.application}
            lesson={rejection.lesson}
            isRejecting={acting?.kind === "reject"}
            onConfirm={() => act("reject", rejection.application, rejection.lesson)}
            onBack={() => setRejection(null)}
          />
        ) : null}
      </div>
    </Dialog>
  );
}
