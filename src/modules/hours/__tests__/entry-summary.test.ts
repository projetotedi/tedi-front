import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { HourEntryOrigin, HourEntryStatus } from "@api/generated/model";
import i18n from "@shared/i18n";

import { loggedByText, reviewedOnText } from "../components/EntrySummary";
import "../index";
import { buildEntry } from "./bank-fixtures";

describe("loggedByText", () => {
  let originalTimeZone: string | undefined;

  beforeAll(() => {
    originalTimeZone = process.env.TZ;
    process.env.TZ = "America/Sao_Paulo";
  });

  afterAll(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
  });

  it.each([
    [HourEntryOrigin.manual, "Lançado pelo próprio membro em 14/03"],
    [HourEntryOrigin.on_behalf, "Lançado em nome do membro em 14/03"],
    [HourEntryOrigin.attendance, "Registrado pela presença da aula em 14/03"],
  ])("says who logged an entry of origin %s, and when", (origin, text) => {
    const entry = buildEntry({
      id: "0197a000-0000-7000-8000-000000001403",
      origin,
      createdAt: "2026-03-14T21:42:00.000Z",
    });

    expect(loggedByText(entry, i18n.getFixedT("pt-BR", "hours"), "pt-BR")).toBe(text);
  });
});

describe("reviewedOnText", () => {
  let originalTimeZone: string | undefined;

  beforeAll(() => {
    originalTimeZone = process.env.TZ;
    process.env.TZ = "America/Sao_Paulo";
  });

  afterAll(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
  });

  const REVIEWED_AT = "2026-03-16T13:00:00.000Z";

  it.each([
    [HourEntryStatus.approved, "aprovado em 16/03"],
    [HourEntryStatus.adjusted, "ajustado em 16/03"],
    [HourEntryStatus.rejected, "rejeitado em 16/03"],
  ])("says when an entry left as %s was reviewed", (status, text) => {
    const entry = { status, reviewedAt: REVIEWED_AT };

    expect(reviewedOnText(entry, i18n.getFixedT("pt-BR", "hours"), "pt-BR")).toBe(text);
  });

  it("says the day in the time zone of the browser: 01:30 UTC is still the 15th in Brazil", () => {
    const entry = { status: HourEntryStatus.approved, reviewedAt: "2026-03-16T01:30:00.000Z" };

    expect(reviewedOnText(entry, i18n.getFixedT("pt-BR", "hours"), "pt-BR")).toBe(
      "aprovado em 15/03",
    );
  });

  it("says it in English, with the day in the order of the language", () => {
    const entry = { status: HourEntryStatus.adjusted, reviewedAt: REVIEWED_AT };

    expect(reviewedOnText(entry, i18n.getFixedT("en-US", "hours"), "en-US")).toBe(
      "adjusted on 03/16",
    );
  });

  it("says nothing of a pending entry, which was not reviewed, nor of one with no review date", () => {
    const t = i18n.getFixedT("pt-BR", "hours");

    expect(
      reviewedOnText({ status: HourEntryStatus.pending, reviewedAt: null }, t, "pt-BR"),
    ).toBeNull();
    expect(
      reviewedOnText({ status: HourEntryStatus.pending, reviewedAt: REVIEWED_AT }, t, "pt-BR"),
    ).toBeNull();
    expect(
      reviewedOnText({ status: HourEntryStatus.approved, reviewedAt: null }, t, "pt-BR"),
    ).toBeNull();
  });
});
