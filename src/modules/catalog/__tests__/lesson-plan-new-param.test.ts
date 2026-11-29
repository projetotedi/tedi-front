import { describe, expect, it } from "vitest";

import {
  NEW_LESSON_PLAN_PATH,
  wantsNewLessonPlan,
  withoutNewLessonPlan,
} from "../lib/lesson-plan-new-param";

describe("NEW_LESSON_PLAN_PATH", () => {
  it("is the list of lesson plans with new=1", () => {
    expect(NEW_LESSON_PLAN_PATH).toBe("/lesson-plans?new=1");
  });
});

describe("wantsNewLessonPlan", () => {
  it("wants the form only for new=1", () => {
    expect(wantsNewLessonPlan(new URLSearchParams("new=1"))).toBe(true);
    expect(wantsNewLessonPlan(new URLSearchParams("page=2&new=1"))).toBe(true);

    for (const search of ["new=0", "new=true", "new=", "new", "", "page=2"]) {
      expect(wantsNewLessonPlan(new URLSearchParams(search)), `"${search}"`).toBe(false);
    }
  });
});

describe("withoutNewLessonPlan", () => {
  it("removes new and keeps the other parameters", () => {
    expect(withoutNewLessonPlan(new URLSearchParams("page=2&new=1&usage=used")).toString()).toBe(
      "page=2&usage=used",
    );
  });

  it("does not change the parameters it receives", () => {
    const params = new URLSearchParams("new=1&page=2");

    const next = withoutNewLessonPlan(params);

    expect(next).not.toBe(params);
    expect(params.toString()).toBe("new=1&page=2");
  });
});
