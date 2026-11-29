import { beforeAll, describe, expect, it } from "vitest";

import {
  AssignmentRole,
  AssignmentSource,
  AssignmentStatus,
  AssignmentStatusReason,
} from "@api/generated/model";
import i18n from "@shared/i18n";

import {
  APPLY_ROLE_ORDER,
  ASSIGNABLE_STATUSES,
  ASSIGNMENT_ROLE_LABEL_KEYS,
  ASSIGNMENT_STATUS_REASON_LABEL_KEYS,
  assignmentRoleTone,
  assignmentStatusLabelKey,
  assignmentStatusTone,
  lessonLabel,
  MY_LESSON_STATUS_LABEL_KEYS,
  ROLE_INLINE_KEYS,
  statusReasonLabelKey,
} from "../lib/assignment-labels";
import ptBR from "../locales/pt-BR.json";
import "../index";

/** Reads a key such as `status.applied` from the pt-BR texts: what the screen would show for it. */
function text(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], ptBR);
}

describe("ASSIGNMENT_ROLE_LABEL_KEYS", () => {
  it("has the neutral label of each role", () => {
    expect(ASSIGNMENT_ROLE_LABEL_KEYS).toEqual({
      teacher: "role.teacher",
      monitor: "role.monitor",
    });
    expect(text(ASSIGNMENT_ROLE_LABEL_KEYS.teacher)).toBe("Professor(a)");
    expect(text(ASSIGNMENT_ROLE_LABEL_KEYS.monitor)).toBe("Monitor(a)");
  });
});

describe("assignmentStatusLabelKey", () => {
  it("says Inscrita for a pending assignment that came from an application", () => {
    const key = assignmentStatusLabelKey(AssignmentStatus.pending, AssignmentSource.application);

    expect(key).toBe("status.applied");
    expect(text(key)).toBe("Inscrita");
  });

  it("says Pendente for a pending assignment that a coordinator made", () => {
    const key = assignmentStatusLabelKey(AssignmentStatus.pending, AssignmentSource.direct);

    expect(key).toBe("status.pending");
    expect(text(key)).toBe("Pendente");
  });

  it.each([
    [AssignmentStatus.confirmed, "status.confirmed", "Confirmada"],
    [AssignmentStatus.declined, "status.declined", "Recusada"],
    [AssignmentStatus.cancelled, "status.cancelled", "Cancelada"],
    [AssignmentStatus.expired, "status.expired", "Expirada"],
  ])("gives %s the same label whatever its source", (status, expectedKey, expectedText) => {
    for (const source of Object.values(AssignmentSource)) {
      const key = assignmentStatusLabelKey(status, source);

      expect(key).toBe(expectedKey);
      expect(text(key)).toBe(expectedText);
    }
  });

  it("says Outro status for a status the contract of the front does not know", () => {
    // What the back may send before the front has it: the type is the contract, the value comes from
    // JSON. `archived` is made up: `expired` is part of the contract now.
    const fromTheBack: AssignmentStatus = JSON.parse('"archived"');

    for (const source of Object.values(AssignmentSource)) {
      const key = assignmentStatusLabelKey(fromTheBack, source);

      expect(key).toBe("status.unknown");
      expect(text(key)).toBe("Outro status");
    }
  });

  it("has a text in the translations for every status and source", () => {
    for (const status of Object.values(AssignmentStatus)) {
      for (const source of Object.values(AssignmentSource)) {
        expect(typeof text(assignmentStatusLabelKey(status, source))).toBe("string");
      }
    }
  });
});

describe("assignmentStatusTone", () => {
  it.each([
    [AssignmentStatus.confirmed, "success"],
    [AssignmentStatus.pending, "warning"],
    [AssignmentStatus.declined, "danger"],
    [AssignmentStatus.cancelled, "neutral"],
    [AssignmentStatus.expired, "neutral"],
  ])("gives %s the tone %s", (status, tone) => {
    expect(assignmentStatusTone(status)).toBe(tone);
  });

  it("gives a status the contract of the front does not know the quiet tone", () => {
    const fromTheBack: AssignmentStatus = JSON.parse('"archived"');

    expect(assignmentStatusTone(fromTheBack)).toBe("neutral");
  });
});

describe("assignmentRoleTone", () => {
  it("makes the teacher blue and the monitor purple", () => {
    expect(assignmentRoleTone(AssignmentRole.teacher)).toBe("info");
    expect(assignmentRoleTone(AssignmentRole.monitor)).toBe("highlight");
  });
});

describe("ASSIGNABLE_STATUSES", () => {
  it("offers confirmed first and pending second, and nothing else (A8)", () => {
    expect([...ASSIGNABLE_STATUSES]).toEqual([
      AssignmentStatus.confirmed,
      AssignmentStatus.pending,
    ]);
  });
});

describe("ROLE_INLINE_KEYS", () => {
  it("has the role inside a sentence, in lower case, for every role of the contract", () => {
    expect(Object.keys(ROLE_INLINE_KEYS).sort()).toEqual(Object.values(AssignmentRole).sort());
    expect(text(ROLE_INLINE_KEYS.teacher)).toBe("professor(a)");
    expect(text(ROLE_INLINE_KEYS.monitor)).toBe("monitor(a)");
  });
});

describe("APPLY_ROLE_ORDER", () => {
  it("offers Monitor(a) before Professor(a), as the Figma does, and each role once", () => {
    expect(APPLY_ROLE_ORDER).toEqual(["monitor", "teacher"]);
    expect([...APPLY_ROLE_ORDER].sort()).toEqual(Object.values(AssignmentRole).sort());
  });
});

describe("MY_LESSON_STATUS_LABEL_KEYS", () => {
  it("has a label for every status of the contract, under myLessons.status", () => {
    expect(Object.keys(MY_LESSON_STATUS_LABEL_KEYS).sort()).toEqual(
      Object.values(AssignmentStatus).sort(),
    );
  });

  it("says Aguardando confirmação for what waits, as Minhas aulas does in the Figma", () => {
    expect(text(MY_LESSON_STATUS_LABEL_KEYS.pending)).toBe("Aguardando confirmação");
    expect(text(MY_LESSON_STATUS_LABEL_KEYS.confirmed)).toBe("Confirmada");
    expect(text(MY_LESSON_STATUS_LABEL_KEYS.declined)).toBe("Recusada");
    expect(text(MY_LESSON_STATUS_LABEL_KEYS.cancelled)).toBe("Cancelada");
    expect(text(MY_LESSON_STATUS_LABEL_KEYS.expired)).toBe("Expirada");
  });
});

describe("ASSIGNMENT_STATUS_REASON_LABEL_KEYS", () => {
  it("has a text for every reason of the contract", () => {
    expect(Object.keys(ASSIGNMENT_STATUS_REASON_LABEL_KEYS).sort()).toEqual(
      Object.values(AssignmentStatusReason).sort(),
    );
    expect(text(ASSIGNMENT_STATUS_REASON_LABEL_KEYS.lesson_cancelled)).toBe("aula cancelada");
  });

  it("is the line the screens show under the tag, with the reason inside it", () => {
    expect(text("statusReasonLine")).toBe("Motivo: {{reason}}");
  });
});

describe("statusReasonLabelKey", () => {
  it("is the key of the text of the reason the API gave", () => {
    expect(statusReasonLabelKey(AssignmentStatusReason.lesson_cancelled)).toBe(
      "statusReasons.lessonCancelled",
    );
  });

  it("is null when there is no reason, so the tag stands alone", () => {
    expect(statusReasonLabelKey(null)).toBeNull();
  });

  it("is null when the API does not send the reason at all", () => {
    expect(statusReasonLabelKey(undefined)).toBeNull();
  });

  it.each(["archived", "constructor", "toString"])(
    "is null for %s, a code the contract of the front does not know: no line Motivo",
    (code) => {
      // The type is the contract, the value comes from JSON: a code the back may add before the
      // front has it. `archived` is made up, and the other two are keys every object inherits.
      const fromTheBack = code as AssignmentStatusReason;

      expect(statusReasonLabelKey(fromTheBack)).toBeNull();
    },
  );
});

describe("lessonLabel", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("pt-BR");
  });

  it("joins the place in the sequence and the title", () => {
    const t = i18n.getFixedT("pt-BR", "assignments");

    expect(lessonLabel({ sequenceOrder: 3, title: "Arquivos e pastas" }, t)).toBe(
      "Aula 3 · Arquivos e pastas",
    );
  });

  it("shows only the title for a lesson on its own, with no place in a sequence", () => {
    const t = i18n.getFixedT("pt-BR", "assignments");

    expect(lessonLabel({ sequenceOrder: null, title: "Aula avulsa de revisão" }, t)).toBe(
      "Aula avulsa de revisão",
    );
  });

  it("speaks the language it is given", () => {
    const t = i18n.getFixedT("en-US", "assignments");

    expect(lessonLabel({ sequenceOrder: 5, title: "Email from scratch" }, t)).toBe(
      "Lesson 5 · Email from scratch",
    );
  });
});
