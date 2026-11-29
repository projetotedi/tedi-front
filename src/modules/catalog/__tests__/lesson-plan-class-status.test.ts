import { describe, expect, it } from "vitest";

import { LessonPlanClassStatus } from "@api/generated/model";
import i18n from "@shared/i18n";

import "../index";
import {
  LESSON_PLAN_CLASS_STATUS_LABEL_KEYS,
  LESSON_PLAN_CLASS_STATUS_TONES,
} from "../lib/lesson-plan-class-status";

describe("lesson plan class status", () => {
  it.each([
    [LessonPlanClassStatus.planned, "Planejada", "Planned", "warning"],
    [LessonPlanClassStatus.in_progress, "Em andamento", "In progress", "info"],
    [LessonPlanClassStatus.completed, "Encerrada", "Completed", "neutral"],
    [LessonPlanClassStatus.cancelled, "Cancelada", "Cancelled", "danger"],
  ] as const)(
    // That these are also the labels of the `classes` module is checked in `app/__tests__`.
    "gives %s its label in both languages and its tone",
    (status, portuguese, english, tone) => {
      const key = LESSON_PLAN_CLASS_STATUS_LABEL_KEYS[status];

      expect(i18n.getFixedT("pt-BR", "catalog")(key)).toBe(portuguese);
      expect(i18n.getFixedT("en-US", "catalog")(key)).toBe(english);
      expect(LESSON_PLAN_CLASS_STATUS_TONES[status]).toBe(tone);
    },
  );
});
