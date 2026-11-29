import { describe, expect, it } from "vitest";

import { ClassStatus, LessonPlanClassStatus } from "@api/generated/model";
import i18n from "@shared/i18n";

// Only the public entry of each module: it registers the namespace of its texts.
import "@modules/catalog";
import "@modules/classes";

/**
 * The card "Turmas que já usaram este plano" of the `catalog` (GUS-181) shows the status of each
 * class with its own copy of the labels, because a module cannot import another. This guard is the
 * one place that knows both: the copy has to say what the `classes` module says, in every language,
 * so a class reads the same on the plan and on its own screen.
 *
 * The keys are the ones of each module (`detail.classes.status.<k>` in `catalog`, `<k>` in
 * `classes`); a status the contract learns breaks the typecheck of the table below.
 */
const LABEL_KEYS = {
  [LessonPlanClassStatus.planned]: "planned",
  [LessonPlanClassStatus.in_progress]: "inProgress",
  [LessonPlanClassStatus.completed]: "completed",
  [LessonPlanClassStatus.cancelled]: "cancelled",
} as const satisfies Record<LessonPlanClassStatus, string>;

const LANGUAGES = ["pt-BR", "en-US"] as const;

describe("the status of a class in the catalog and in the classes module", () => {
  it("has the same statuses in the two enums of the contract", () => {
    expect(Object.values(LessonPlanClassStatus)).toEqual(Object.values(ClassStatus));
  });

  it.each(
    LANGUAGES.flatMap((language) =>
      Object.entries(LABEL_KEYS).map(([status, key]) => [language, status, key] as const),
    ),
  )("reads the same in %s for %s", (language, _status, key) => {
    const catalogLabel = i18n.getFixedT(language, "catalog")(`detail.classes.status.${key}`);
    const classesLabel = i18n.getFixedT(language, "classes")(key);

    expect(catalogLabel).toBe(classesLabel);
    // A missing key gives the key back: two missing keys must not pass for the same label.
    expect(catalogLabel).not.toBe(`detail.classes.status.${key}`);
    expect(classesLabel).not.toBe(key);
  });
});
