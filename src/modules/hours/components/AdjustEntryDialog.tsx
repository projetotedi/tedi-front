import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactElement } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { useAdjustHourEntry, useReviseHourEntry } from "@api/generated/hours/hours";
import {
  HourEntryStatus,
  type HourEntryResponseDto,
  type MemberHourEntryResponseDto,
} from "@api/generated/model";
import {
  adjustHourEntryBodyJustificationMax,
  adjustHourEntryBodyValidatedMinutesMax,
  reviseHourEntryBodyJustificationMax,
  reviseHourEntryBodyValidatedMinutesMax,
} from "@api/generated/zod/hours/hours";
import { formatHours } from "@shared/lib/format";
import { Alert, Button, Dialog, TextArea, TextField } from "@shared/ui";

import { SUMMARY_SEPARATOR } from "../lib/bank-format";
import { memberNameOf } from "../lib/bank-labels";
import { invalidFields, STALE_QUEUE_ERRORS, toReviewError } from "../lib/review-errors";
import {
  invalidateAfterReview,
  invalidateAfterRevision,
  invalidateIfStale,
  invalidateIfStaleRevision,
} from "../lib/review-queries";
import {
  adjustEntryFormSchema,
  reviseEntryFormSchema,
  toAdjustBody,
  toReviseBody,
  validNewMinutes,
  validRevisedMinutes,
  type AdjustEntryFormInput,
  type AdjustEntryFormValues,
} from "../schemas/adjust-entry.schema";
import { EntrySummary, loggedByText, reviewedOnText } from "./EntrySummary";

export interface AdjustEntryDialogProps {
  /**
   * The entry, with its member. Its status picks what the dialog does: a pending entry is adjusted
   * ("Ajustar lançamento"), and the validated hours of a reviewed one (approved, adjusted or
   * rejected) are revised ("Editar horas do lançamento", GUS-209).
   */
  entry: MemberHourEntryResponseDto;
  onClose: () => void;
  /**
   * The API saved the new validated hours, by the adjustment or by the revision: the entry as it
   * answered it, over the row (which carries the member), and the validated minutes that were sent,
   * which the toast says.
   */
  onSaved: (updated: MemberHourEntryResponseDto, validatedMinutes: number) => void;
  /**
   * The entry is not where the screen thought it was: somebody reviewed the pending one first, or the
   * reviewed one was removed or reversed. The lists were read again.
   */
  onStale: () => void;
}

/** The limits of the contract of each mode, as the messages of the fields say them ("24h", 500 characters). */
const LIMITS = {
  adjust: {
    newValue: formatHours(adjustHourEntryBodyValidatedMinutesMax),
    justification: adjustHourEntryBodyJustificationMax,
  },
  revise: {
    newValue: formatHours(reviseHourEntryBodyValidatedMinutesMax),
    justification: reviseHourEntryBodyJustificationMax,
  },
} as const;

type SubmitError = "adjust.errors.generic" | "revise.errors.generic" | "review.errors.selfReview";

// A row of the statement of the member (Lançamentos do membro) opens this dialog too, and it must
// say the new status by the time the dialog is gone: the adjustment waits for the hours of the member
// along with the queue. Where she is not on the screen (the queue of everyone, the page of Validação
// de horas) nothing of hers is being read, so nothing is waited for.
const WAIT_FOR_MEMBER = { waitForMembers: true } as const;

/**
 * "Ajustar lançamento" and "Editar horas do lançamento": the coordination accepts other minutes than
 * the ones the entry has, with a justification. The declared value stays recorded next to them,
 * which the notice says, with the new validated hours once the new value is valid. Mounted only while
 * open.
 *
 * The status of the entry picks the mode. A **pending** entry is adjusted (`PATCH …/adjust`): the new
 * value must differ from the declared one. A **reviewed** one has its validated hours revised (`PATCH
 * …/revise`): the dialog shows the declared and the current validated hours (0h for a rejected
 * entry), starts with the current ones in the new value, shows what the coordination wrote the last
 * time (the justification, or the reason of a rejection), and refuses only the current validated
 * hours as the new value. A new value equal to the declared one is accepted, and the notice says the
 * entry goes back to Aprovado.
 *
 * The lists are read again inside the mutation (the hook awaits it): the button stays busy and the
 * dialog open until they answer, so the screen already says the new status when the dialog is gone.
 * The adjustment waits for the queue and for the hours of the member (her totals and her statement,
 * where she is on the screen); the revision, for the hours of the member. The same goes for an entry
 * that is not where the screen thought (`onStale`), which closes the dialog once the lists are read.
 * A refusal of a field shows on the field, with the focus; anything else is an alert in the dialog,
 * which stays open.
 */
export function AdjustEntryDialog({
  entry,
  onClose,
  onSaved,
  onStale,
}: AdjustEntryDialogProps): ReactElement {
  const { t, i18n } = useTranslation("hours");
  const queryClient = useQueryClient();
  const formId = useId();
  const errorRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);

  const isRevision = entry.status !== HourEntryStatus.pending;
  const mode = isRevision ? "revise" : "adjust";
  const limits = LIMITS[mode];
  // A rejected entry has 0 validated minutes, and the form never takes 0 as a new value: it starts empty.
  const currentValidated = entry.validatedMinutes ?? 0;

  const { control, handleSubmit, setError, setFocus } = useForm<
    AdjustEntryFormInput,
    unknown,
    AdjustEntryFormValues
  >({
    resolver: zodResolver(
      isRevision
        ? reviseEntryFormSchema(currentValidated)
        : adjustEntryFormSchema(entry.declaredMinutes),
    ),
    defaultValues: {
      newValue: isRevision && currentValidated > 0 ? formatHours(currentValidated) : "",
      justification: "",
    },
  });
  const newValue = useWatch({ control, name: "newValue" });

  const adjust = useAdjustHourEntry({
    mutation: {
      onSuccess: () => invalidateAfterReview(queryClient, [entry], WAIT_FOR_MEMBER),
      onError: (error) => invalidateIfStale(queryClient, error, [entry], WAIT_FOR_MEMBER),
    },
  });
  const revise = useReviseHourEntry({
    mutation: {
      onSuccess: () => invalidateAfterRevision(queryClient, entry),
      onError: (error) => invalidateIfStaleRevision(queryClient, error, entry),
    },
  });
  const isPending = adjust.isPending || revise.isPending;

  useEffect(() => {
    if (submitError !== null) errorRef.current?.focus();
  }, [submitError]);

  function handleError(error: unknown) {
    const kind = toReviewError(error);

    if (kind === "unchanged" || kind === "validatedUnchanged") {
      setError("newValue", { type: "server", message: kind });
      setFocus("newValue");
      return;
    }
    if (kind === "invalid") {
      // A refusal that points at no field of the form is the generic alert, below.
      const fields = invalidFields(error);
      const named: Array<keyof AdjustEntryFormInput> = [];
      if (fields.includes("validatedMinutes")) {
        setError("newValue", { type: "server", message: "newValueRange" });
        named.push("newValue");
      }
      if (fields.includes("justification")) {
        setError("justification", { type: "server", message: "justificationRequired" });
        named.push("justification");
      }
      if (named.length > 0) {
        setFocus(named[0]);
        return;
      }
    }
    if (STALE_QUEUE_ERRORS.has(kind)) {
      onStale();
      return;
    }
    setSubmitError(kind === "selfReview" ? "review.errors.selfReview" : `${mode}.errors.generic`);
  }

  function save(values: AdjustEntryFormValues) {
    if (isPending || inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitError(null);

    const callbacks = {
      onSuccess: (updated: HourEntryResponseDto) =>
        onSaved({ ...entry, ...updated }, values.newValue),
      onError: handleError,
      onSettled: () => {
        inFlightRef.current = false;
      },
    };
    if (isRevision) revise.mutate({ id: entry.id, data: toReviseBody(values) }, callbacks);
    else adjust.mutate({ id: entry.id, data: toAdjustBody(values) }, callbacks);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    void handleSubmit(save)(event);
  }

  /** The message of a field: the ones of the adjustment, except the one only the revision has. */
  function errorText(message: string, max: string | number): string {
    return message === "validatedUnchanged"
      ? t("revise.errors.validatedUnchanged")
      : t(`adjust.errors.${message}`, { max });
  }

  const declared = formatHours(entry.declaredMinutes);
  const current = formatHours(currentValidated);
  const validated = isRevision
    ? validRevisedMinutes(newValue, currentValidated)
    : validNewMinutes(newValue, entry.declaredMinutes);

  function noticeText(): string {
    if (!isRevision) {
      return validated === null
        ? t("adjust.noticeDeclaredOnly", { declared })
        : t("adjust.notice", { declared, validated: formatHours(validated) });
    }
    if (validated === null) return t("revise.noticeCurrentOnly", { declared, current });
    if (validated === entry.declaredMinutes) {
      return t("revise.noticeBackToDeclared", { declared, from: current });
    }
    return t("revise.notice", { declared, from: current, to: formatHours(validated) });
  }

  const summaryDetail = [
    loggedByText(entry, t, i18n.language),
    isRevision ? reviewedOnText(entry, t, i18n.language) : t("review.entrySummary.pendingSuffix"),
  ]
    .filter((part): part is string => part !== null)
    .join(SUMMARY_SEPARATOR);

  return (
    <Dialog
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t(`${mode}.title`)}
      closeLabel={t("adjust.close")}
      isDismissable={!isPending}
      footer={
        <>
          <Button variant="secondary" isDisabled={isPending} onPress={onClose}>
            {t("adjust.back")}
          </Button>
          <Button variant="primary" type="submit" form={formId} isLoading={isPending}>
            {t(`${mode}.submit`)}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        aria-busy={isPending}
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
      >
        <EntrySummary entry={entry} memberName={memberNameOf(entry, t)} detail={summaryDetail} />

        <div
          className={`grid grid-cols-1 gap-4 ${isRevision ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
        >
          <TextField isDisabled label={t("adjust.declared")} value={declared} onChange={() => {}} />
          {isRevision ? (
            <TextField
              isDisabled
              label={t("revise.currentValidated")}
              value={current}
              onChange={() => {}}
            />
          ) : null}
          <Controller
            name="newValue"
            control={control}
            render={({ field, fieldState }) => (
              <TextField
                isRequired
                label={t(`${mode}.newValue`)}
                placeholder={t("adjust.newValuePlaceholder")}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                name={field.name}
                inputRef={field.ref}
                autoComplete="off"
                errorMessage={
                  fieldState.error?.message
                    ? errorText(fieldState.error.message, limits.newValue)
                    : undefined
                }
              />
            )}
          />
        </div>

        {isRevision && entry.reviewNote !== null ? (
          // What the coordination wrote the last time, to read before writing the new justification.
          <p className="rounded-[10px] bg-tedi-surface-subtle px-3.5 py-3 text-sm text-foreground">
            {t(
              entry.status === HourEntryStatus.rejected
                ? "revise.previousReason"
                : "revise.previousJustification",
              { note: entry.reviewNote },
            )}
          </p>
        ) : null}

        <Controller
          name="justification"
          control={control}
          render={({ field, fieldState }) => (
            <TextArea
              isRequired
              rows={2}
              label={t(`${mode}.justification`)}
              description={t(`${mode}.justificationHelp`)}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              name={field.name}
              inputRef={field.ref}
              errorMessage={
                fieldState.error?.message
                  ? errorText(fieldState.error.message, limits.justification)
                  : undefined
              }
            />
          )}
        />

        <p className="rounded-[10px] bg-tedi-badge px-3.5 py-3 text-sm text-tedi-badge-foreground">
          {noticeText()}
        </p>

        {submitError !== null ? (
          <div ref={errorRef} tabIndex={-1} className="outline-none">
            <Alert variant="error">{t(submitError)}</Alert>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
