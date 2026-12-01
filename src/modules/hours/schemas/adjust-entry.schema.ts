import { z } from "zod";

import type { AdjustHourEntryDto, ReviseHourEntryDto } from "@api/generated/model";
import {
  adjustHourEntryBodyJustificationMax,
  adjustHourEntryBodyValidatedMinutesMax,
  reviseHourEntryBodyJustificationMax,
  reviseHourEntryBodyValidatedMinutesMax,
} from "@api/generated/zod/hours/hours";

const HOURS_INPUT = /^(\d{1,2})h([0-5]\d)?$/i;

/** "2h" → 120, "2h30" → 150, " 2H30 " → 150; anything else → null. The TEDI form of hours (formatHours). */
export function parseHoursInput(value: string): number | null {
  const parts = HOURS_INPUT.exec(value.trim());
  if (parts === null) return null;

  const minutes = parts[2] === undefined ? 0 : Number(parts[2]);
  return Number(parts[1]) * 60 + minutes;
}

interface NewValueRules {
  /** The longest value the contract takes, in minutes. */
  max: number;
  /** The minutes the form refuses, the ones the API answers a 400 for: what the entry already has. */
  refusedMinutes: number;
  /** The key of `adjust.errors` or `revise.errors` that says why that value is refused. */
  refusedMessage: "unchanged" | "validatedUnchanged";
}

/** The new value as the person types it ("2h30"), as minutes from 0h01 up to the limit of the contract. */
function newValueSchema({ max, refusedMinutes, refusedMessage }: NewValueRules) {
  return z
    .string()
    .trim()
    .min(1, "newValueRequired")
    .transform((value, ctx) => {
      const minutes = parseHoursInput(value);
      if (minutes === null) {
        ctx.addIssue({ code: "custom", message: "newValueFormat" });
        return z.NEVER;
      }
      return minutes;
    })
    .pipe(
      z
        .number()
        .min(1, "newValueRange")
        .max(max, "newValueRange")
        .refine((minutes) => minutes !== refusedMinutes, refusedMessage),
    );
}

/** The justification: required, with no spaces around it, up to the limit of the contract. */
function justificationSchema(max: number) {
  return z.string().trim().min(1, "justificationRequired").max(max, "tooLong");
}

/**
 * The form of Ajustar lançamento. It is not the DTO (AdjustHourEntryBody): the new value is typed in
 * hours ("2h30") and becomes minutes, and it must differ from the declared minutes (the API answers
 * 400 ADJUSTED_MINUTES_UNCHANGED). Limits come from the contract. The messages are keys of `adjust.errors`.
 */
export function adjustEntryFormSchema(declaredMinutes: number) {
  return z.object({
    newValue: newValueSchema({
      max: adjustHourEntryBodyValidatedMinutesMax,
      refusedMinutes: declaredMinutes,
      refusedMessage: "unchanged",
    }),
    justification: justificationSchema(adjustHourEntryBodyJustificationMax),
  });
}

/**
 * The form of Editar horas, the revision of the validated hours of a reviewed entry. It is the form
 * of the adjustment (hours typed as "2h30", the limits of the contract, a justification), except for
 * the one value it refuses: the validated minutes the entry has now (the API answers 400
 * VALIDATED_MINUTES_UNCHANGED). The declared minutes are accepted: the validated hours may go back to
 * them, and the entry goes back to Aprovado. The messages are keys of `adjust.errors`, plus
 * `validatedUnchanged` of `revise.errors`.
 *
 * A rejected entry has 0 validated minutes, which the form never accepts as a new value (the minimum
 * is 0h01): rejecting an entry again is another flow.
 */
export function reviseEntryFormSchema(currentValidatedMinutes: number) {
  return z.object({
    newValue: newValueSchema({
      max: reviseHourEntryBodyValidatedMinutesMax,
      refusedMinutes: currentValidatedMinutes,
      refusedMessage: "validatedUnchanged",
    }),
    justification: justificationSchema(reviseHourEntryBodyJustificationMax),
  });
}

/** The minutes of `value` when the schema accepts it as a new value, or `null`. */
function acceptedMinutes(
  newValue: ReturnType<typeof adjustEntryFormSchema>["shape"]["newValue"],
  value: string,
): number | null {
  const result = newValue.safeParse(value);
  return result.success ? result.data : null;
}

/**
 * The minutes of a new value the form of the adjustment accepts for an entry with `declaredMinutes`,
 * or `null` when the form would refuse it. The notice of the dialog reads this, so it follows the
 * same rule.
 */
export function validNewMinutes(value: string, declaredMinutes: number): number | null {
  return acceptedMinutes(adjustEntryFormSchema(declaredMinutes).shape.newValue, value);
}

/**
 * The same for the form of the revision, over an entry whose validated minutes are
 * `currentValidatedMinutes`: the minutes the form accepts, or `null`.
 */
export function validRevisedMinutes(value: string, currentValidatedMinutes: number): number | null {
  return acceptedMinutes(reviseEntryFormSchema(currentValidatedMinutes).shape.newValue, value);
}

export type AdjustEntryFormInput = z.input<ReturnType<typeof adjustEntryFormSchema>>;
export type AdjustEntryFormValues = z.output<ReturnType<typeof adjustEntryFormSchema>>;
export type ReviseEntryFormValues = z.output<ReturnType<typeof reviseEntryFormSchema>>;

/** The body of `PATCH /hour-entries/:id/adjust`: the minutes and the trimmed justification. */
export function toAdjustBody(values: AdjustEntryFormValues): AdjustHourEntryDto {
  return { validatedMinutes: values.newValue, justification: values.justification };
}

/** The body of `PATCH /hour-entries/:id/revise`: the new validated minutes and the trimmed justification. */
export function toReviseBody(values: ReviseEntryFormValues): ReviseHourEntryDto {
  return { validatedMinutes: values.newValue, justification: values.justification };
}
