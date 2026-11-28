import {
  AssignmentSource,
  AssignmentStatus,
  type LessonAssignmentResponseDto,
} from "@api/generated/model";

/** What cancelling a lesson does to the places in it: how many of each kind change. */
export interface LessonCancellationImpact {
  /** Assignments that become `cancelled`. */
  assignments: number;
  /** Applications that wait for an answer and become `expired`. */
  applications: number;
}

/**
 * How many assignments and how many pending applications cancelling the lesson will change, from the
 * list of the assignments of the lesson (`GET /lessons/:id/assignments`, whatever their status). The
 * back has no read for "who is affected", so the dialog counts with the rule the back applies when
 * it cancels (GUS-179):
 *
 * - a `confirmed` assignment, and a `pending` one that a coordinator made (`direct`), become
 *   `cancelled`: they count as **assignments**;
 * - a `pending` one that came from an application (`application`) becomes `expired`: it counts as an
 *   **application**;
 * - the rest is already final (`declined`, `cancelled`, `expired`) and counts as neither. That
 *   includes the application of a lesson before today, which the back answers as `expired` in this
 *   list.
 *
 * It is a picture of the moment the list was read: the back decides when it cancels.
 */
export function countCancellationImpact(
  list: readonly LessonAssignmentResponseDto[],
): LessonCancellationImpact {
  let assignments = 0;
  let applications = 0;

  for (const { status, source } of list) {
    if (status === AssignmentStatus.confirmed) {
      assignments += 1;
    } else if (status === AssignmentStatus.pending) {
      if (source === AssignmentSource.application) applications += 1;
      else assignments += 1;
    }
  }

  return { assignments, applications };
}
