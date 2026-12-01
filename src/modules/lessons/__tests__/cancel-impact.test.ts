import { describe, expect, it } from "vitest";

import { AssignmentRole, AssignmentSource, AssignmentStatus } from "@api/generated/model";

import { countCancellationImpact } from "../lib/cancel-impact";
import { buildLessonAssignmentRow } from "./handlers";

const row = (status: AssignmentStatus, source: AssignmentSource = AssignmentSource.direct) =>
  buildLessonAssignmentRow({ status, source });

describe("countCancellationImpact", () => {
  it("is zero and zero for a lesson with nobody in it", () => {
    expect(countCancellationImpact([])).toEqual({ assignments: 0, applications: 0 });
  });

  it.each([AssignmentSource.direct, AssignmentSource.application])(
    "counts a confirmed assignment as an assignment, whatever its source (%s)",
    (source) => {
      expect(countCancellationImpact([row(AssignmentStatus.confirmed, source)])).toEqual({
        assignments: 1,
        applications: 0,
      });
    },
  );

  it("counts a pending assignment that a coordinator made as an assignment", () => {
    expect(
      countCancellationImpact([row(AssignmentStatus.pending, AssignmentSource.direct)]),
    ).toEqual({ assignments: 1, applications: 0 });
  });

  it("counts a pending application as an application, not as an assignment", () => {
    expect(
      countCancellationImpact([row(AssignmentStatus.pending, AssignmentSource.application)]),
    ).toEqual({ assignments: 0, applications: 1 });
  });

  it.each([AssignmentStatus.declined, AssignmentStatus.cancelled, AssignmentStatus.expired])(
    "counts neither an assignment nor an application that is already %s",
    (status) => {
      for (const source of Object.values(AssignmentSource)) {
        expect(countCancellationImpact([row(status, source)])).toEqual({
          assignments: 0,
          applications: 0,
        });
      }
    },
  );

  it("does not count the application of a lesson before today: the API already answers it expired", () => {
    const pastApplication = buildLessonAssignmentRow({
      status: AssignmentStatus.expired,
      source: AssignmentSource.application,
      statusReason: null,
    });

    expect(countCancellationImpact([pastApplication])).toEqual({
      assignments: 0,
      applications: 0,
    });
  });

  it("adds up a lesson with a bit of everything, each place once", () => {
    const list = [
      buildLessonAssignmentRow({ role: AssignmentRole.teacher }),
      row(AssignmentStatus.confirmed, AssignmentSource.application),
      row(AssignmentStatus.pending, AssignmentSource.direct),
      row(AssignmentStatus.pending, AssignmentSource.application),
      row(AssignmentStatus.pending, AssignmentSource.application),
      row(AssignmentStatus.declined, AssignmentSource.application),
      row(AssignmentStatus.cancelled, AssignmentSource.direct),
      row(AssignmentStatus.expired, AssignmentSource.application),
    ];

    expect(countCancellationImpact(list)).toEqual({ assignments: 3, applications: 2 });
  });
});
