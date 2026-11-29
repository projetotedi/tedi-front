import type { TFunction } from "i18next";

import {
  AssignmentRole,
  AssignmentSource,
  AssignmentStatus,
  AssignmentStatusReason,
  type AssignmentLessonResponseDto,
} from "@api/generated/model";
import type { BadgeProps } from "@shared/ui";

/**
 * The key of the label of each role under `role`, in the `assignments` namespace. The labels are
 * neutral ("Professor(a)", "Monitor(a)"): the Figma writes them in the feminine on the screens of
 * the member and in the masculine in the form, and a person of any gender can hold either role.
 */
export const ASSIGNMENT_ROLE_LABEL_KEYS = {
  [AssignmentRole.teacher]: "role.teacher",
  [AssignmentRole.monitor]: "role.monitor",
} as const satisfies Record<AssignmentRole, string>;

/**
 * The role inside a sentence ("como monitor(a)"), in lower case. The API has no gender for the
 * person, so the text keeps both forms instead of guessing one.
 */
export const ROLE_INLINE_KEYS = {
  [AssignmentRole.teacher]: "rolesInline.teacher",
  [AssignmentRole.monitor]: "rolesInline.monitor",
} as const satisfies Record<AssignmentRole, string>;

/** The order the roles are offered in when applying: Monitor(a) first, as in the Figma. */
export const APPLY_ROLE_ORDER = [AssignmentRole.monitor, AssignmentRole.teacher] as const;

const ASSIGNMENT_STATUS_LABEL_KEYS = {
  [AssignmentStatus.pending]: "status.pending",
  [AssignmentStatus.confirmed]: "status.confirmed",
  [AssignmentStatus.declined]: "status.declined",
  [AssignmentStatus.cancelled]: "status.cancelled",
  [AssignmentStatus.expired]: "status.expired",
} as const satisfies Record<AssignmentStatus, string>;

/**
 * The label of a status the API sends and the contract of the front does not know yet ("Outro
 * status"): the back may add one before the front is synchronized with it. The type says the status
 * is one of the contract, but the value comes from the network, so a tag with no text would be read
 * as nothing.
 */
const UNKNOWN_STATUS_LABEL_KEY = "status.unknown";

/**
 * The key of the label of an assignment under `status`. A pending assignment that came from an
 * application is not "Pendente" but "Inscrita": the member asked for the place and waits for the
 * answer, which is what the Figma shows. A pending one that a coordinator made (`direct`) waits for
 * a confirmation of its own, so it stays "Pendente". A status out of the contract is "Outro status".
 */
export function assignmentStatusLabelKey(
  status: AssignmentStatus,
  source: AssignmentSource,
): string {
  if (status === AssignmentStatus.pending && source === AssignmentSource.application) {
    return "status.applied";
  }

  return Object.prototype.hasOwnProperty.call(ASSIGNMENT_STATUS_LABEL_KEYS, status)
    ? ASSIGNMENT_STATUS_LABEL_KEYS[status]
    : UNKNOWN_STATUS_LABEL_KEY;
}

/**
 * The tone of a status out of the contract: quiet, as cancelled. The parameter is `never`, so the
 * call compiles only while every status of the contract has its own case.
 */
function unknownStatusTone(_status: never): BadgeProps["tone"] {
  return "neutral";
}

/**
 * The tone of the tag of each status, the same on every screen that shows one: confirmed is green,
 * pending (and applied) is yellow, declined is red, and cancelled and expired are quiet, as is a
 * status the contract of the front does not know yet.
 */
export function assignmentStatusTone(status: AssignmentStatus): BadgeProps["tone"] {
  switch (status) {
    case AssignmentStatus.confirmed:
      return "success";
    case AssignmentStatus.pending:
      return "warning";
    case AssignmentStatus.declined:
      return "danger";
    case AssignmentStatus.cancelled:
    case AssignmentStatus.expired:
      return "neutral";
    default:
      return unknownStatusTone(status);
  }
}

/** The tone of the tag of each role: the teacher is blue and the monitor is purple, as in the Figma. */
export function assignmentRoleTone(role: AssignmentRole): BadgeProps["tone"] {
  switch (role) {
    case AssignmentRole.teacher:
      return "info";
    case AssignmentRole.monitor:
      return "highlight";
  }
}

/**
 * The statuses the form offers for a new assignment, the confirmed one first (it is the one the
 * form starts with, F5). `declined`, `cancelled` and `expired` come out of a decision about an
 * assignment that exists (or of the cancellation of its lesson), so the API refuses them on a new
 * one (400 `VALIDATION_FAILED`, A8).
 */
export const ASSIGNABLE_STATUSES = [AssignmentStatus.confirmed, AssignmentStatus.pending] as const;

export type AssignableStatus = (typeof ASSIGNABLE_STATUSES)[number];

/**
 * The key of the label of each status in "Minhas aulas", under `myLessons.status`. It is not the one
 * of `assignmentStatusLabelKey`: there the member reads their own agenda, and the Figma says
 * "Aguardando confirmação" for what is waiting (an application or a direct allocation alike), the
 * way the summary on top of the page counts it.
 */
export const MY_LESSON_STATUS_LABEL_KEYS = {
  [AssignmentStatus.pending]: "myLessons.status.pending",
  [AssignmentStatus.confirmed]: "myLessons.status.confirmed",
  [AssignmentStatus.declined]: "myLessons.status.declined",
  [AssignmentStatus.cancelled]: "myLessons.status.cancelled",
  [AssignmentStatus.expired]: "myLessons.status.expired",
} as const satisfies Record<AssignmentStatus, string>;

/**
 * The key of the text of each reason the system gives for ending an assignment, under
 * `statusReasons`. The API sends a stable code and the front translates it: the screen shows
 * "Motivo: aula cancelada" next to the tag, so the person sees why a place went away without anyone
 * having decided it.
 */
export const ASSIGNMENT_STATUS_REASON_LABEL_KEYS = {
  [AssignmentStatusReason.lesson_cancelled]: "statusReasons.lessonCancelled",
} as const satisfies Record<AssignmentStatusReason, string>;

/**
 * The key of the text of the reason of a status, or `null` when there is none to say: the status
 * came from what a person decided, or from the date (an application nobody decided before its
 * lesson happened), and then the tag stands alone. It is `null` too for a code the contract of the
 * front does not know and for a reason the API does not send: like the status, the type says the
 * reason is one of the contract, but the value comes from the network, and a line "Motivo:" with no
 * text, or with the key of a translation as its text, would be worse than no line.
 */
export function statusReasonLabelKey(
  reason: AssignmentStatusReason | null | undefined,
): string | null {
  if (reason === null || reason === undefined) return null;

  return Object.prototype.hasOwnProperty.call(ASSIGNMENT_STATUS_REASON_LABEL_KEYS, reason)
    ? ASSIGNMENT_STATUS_REASON_LABEL_KEYS[reason]
    : null;
}

/**
 * The name of a lesson as the screens of this module show it: "Aula 3 · Arquivos e pastas", the
 * place of its plan in the sequence of the course and its title. A lesson on its own has no place,
 * so it shows only the title.
 */
export function lessonLabel(
  lesson: Pick<AssignmentLessonResponseDto, "title" | "sequenceOrder">,
  t: TFunction<"assignments">,
): string {
  if (lesson.sequenceOrder === null) return lesson.title;
  return t("lessonLabel", { order: lesson.sequenceOrder, title: lesson.title });
}
