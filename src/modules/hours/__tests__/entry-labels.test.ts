import { describe, expect, it } from "vitest";

import { HourEntryCategory, HourEntryOrigin, HourEntryStatus } from "@api/generated/model";
import i18n from "@shared/i18n";

// Registers the "hours" namespace.
import "../index";
import {
  ENTRY_CATEGORY_LABEL_KEYS,
  ENTRY_ORIGIN_LABEL_KEYS,
  ENTRY_STATUS_LABEL_KEYS,
  LOGGABLE_CATEGORIES,
  STATUS_ORDER,
  toCategory,
  toEntryStatus,
  toLoggableCategory,
} from "../lib/entry-labels";

const LANGUAGES = ["pt-BR", "en-US"] as const;

describe("entry labels", () => {
  it("offers every category of the contract to log but lesson, in the F7.7 order", () => {
    expect(LOGGABLE_CATEGORIES).toEqual([
      "planning",
      "event",
      "management",
      "meeting",
      "support",
      "other",
    ]);
    // A new category in the contract breaks this until it is placed in the order above.
    expect([...LOGGABLE_CATEGORIES].sort()).toEqual(
      Object.values(HourEntryCategory)
        .filter((category) => category !== HourEntryCategory.lesson)
        .sort(),
    );
  });

  it("has a label in both languages for every category and every status of the contract", () => {
    const keys = [
      ...Object.values(HourEntryCategory).map((category) => ENTRY_CATEGORY_LABEL_KEYS[category]),
      ...Object.values(HourEntryStatus).map((status) => ENTRY_STATUS_LABEL_KEYS[status]),
    ];

    for (const language of LANGUAGES) {
      const t = i18n.getFixedT(language, "hours");
      for (const key of keys) {
        expect(i18n.exists(key, { ns: "hours", lng: language }), `${language} ${key}`).toBe(true);
        expect(t(key).trim(), `${language} ${key}`).not.toBe("");
      }
    }
  });

  it("names meeting Reunião and support Atendimento", () => {
    const t = i18n.getFixedT("pt-BR", "hours");

    expect(t(ENTRY_CATEGORY_LABEL_KEYS.meeting)).toBe("Reunião");
    expect(t(ENTRY_CATEGORY_LABEL_KEYS.support)).toBe("Atendimento");
    expect(t(ENTRY_CATEGORY_LABEL_KEYS.lesson)).toBe("Aula");
  });

  it("has a label key for every origin of the contract, and on_behalf reads Manual (P6)", () => {
    expect(Object.keys(ENTRY_ORIGIN_LABEL_KEYS).sort()).toEqual(
      Object.values(HourEntryOrigin).sort(),
    );
    for (const language of LANGUAGES) {
      for (const origin of Object.values(HourEntryOrigin)) {
        const key = ENTRY_ORIGIN_LABEL_KEYS[origin];
        expect(i18n.exists(key, { ns: "hours", lng: language }), `${language} ${key}`).toBe(true);
      }
    }

    const t = i18n.getFixedT("pt-BR", "hours");
    expect(t(ENTRY_ORIGIN_LABEL_KEYS.attendance)).toBe("Automático");
    expect(t(ENTRY_ORIGIN_LABEL_KEYS.manual)).toBe("Manual");
    expect(t(ENTRY_ORIGIN_LABEL_KEYS.on_behalf)).toBe("Manual");
  });

  it("turns a value of the select into a loggable category and anything else into null", () => {
    expect(toLoggableCategory("event")).toBe("event");
    expect(toLoggableCategory("lesson")).toBeNull();
    expect(toLoggableCategory("x")).toBeNull();
    expect(toLoggableCategory("")).toBeNull();
  });

  it("turns a value of a filter into a category of the contract, lesson included, and anything else into null", () => {
    expect(toCategory("planning")).toBe("planning");
    expect(toCategory("lesson")).toBe("lesson");
    expect(toCategory(null)).toBeNull();
    expect(toCategory("")).toBeNull();
    expect(toCategory("xyz")).toBeNull();
    expect(toCategory("Planning")).toBeNull();
  });

  it("turns a value of a filter into a status of the contract and anything else into null", () => {
    expect(STATUS_ORDER).toEqual(["pending", "approved", "adjusted", "rejected"]);
    expect(toEntryStatus("adjusted")).toBe("adjusted");
    expect(toEntryStatus(null)).toBeNull();
    expect(toEntryStatus("")).toBeNull();
    expect(toEntryStatus("done")).toBeNull();
  });
});
