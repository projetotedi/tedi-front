import { LessonPlanClassStatus } from "@api/generated/model";
import type { BadgeProps } from "@shared/ui";

/**
 * The tag of the status of a class that used a lesson plan: the key of its label in the `catalog`
 * namespace and its tone. They mirror the tag of the `classes` module (`classes/lib/class-status.ts`),
 * which this module cannot import, so a class reads the same here and on its own screen. A status
 * the contract learns breaks the typecheck until it gets its label and its tone here.
 */
export const LESSON_PLAN_CLASS_STATUS_LABEL_KEYS = {
  [LessonPlanClassStatus.planned]: "detail.classes.status.planned",
  [LessonPlanClassStatus.in_progress]: "detail.classes.status.inProgress",
  [LessonPlanClassStatus.completed]: "detail.classes.status.completed",
  [LessonPlanClassStatus.cancelled]: "detail.classes.status.cancelled",
} as const satisfies Record<LessonPlanClassStatus, string>;

export const LESSON_PLAN_CLASS_STATUS_TONES = {
  [LessonPlanClassStatus.planned]: "warning",
  [LessonPlanClassStatus.in_progress]: "info",
  [LessonPlanClassStatus.completed]: "neutral",
  [LessonPlanClassStatus.cancelled]: "danger",
} as const satisfies Record<LessonPlanClassStatus, BadgeProps["tone"]>;
