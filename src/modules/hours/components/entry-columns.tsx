import type { TFunction } from "i18next";
import type { ReactNode } from "react";

import { HourEntryStatus, type HourEntryResponseDto } from "@api/generated/model";
import type { Column } from "@shared/components/DataTable";
import { formatHours } from "@shared/lib/format";

import { formatDayMonth } from "../lib/entry-format";
import { ENTRY_CATEGORY_LABEL_KEYS, ENTRY_ORIGIN_LABEL_KEYS } from "../lib/entry-labels";
import { EntryLinkNote } from "./EntryLinkNote";
import { EntryStatusTag } from "./EntryStatusTag";

/** The width of each column, as a class (the measures of the Figma over the width of the table). */
export interface EntryColumnWidths {
  date: string;
  activity: string;
  category: string;
  declared: string;
  validated: string;
  status: string;
}

export interface EntryColumnsOptions {
  widths: EntryColumnWidths;
  /** Shows, under the activity of an adjusted or rejected entry, what the coordination wrote. */
  withReviewNote: boolean;
}

/**
 * The statuses whose entry carries the note of the coordination (the justification of an adjustment,
 * the reason of a rejection), with its color: the yellow of Ajustado and the red of Rejeitado.
 */
const REVIEW_NOTE_CLASSES = {
  [HourEntryStatus.adjusted]: "text-tedi-status-warning-foreground",
  [HourEntryStatus.rejected]: "text-tedi-status-danger-foreground",
} as const;

type ReviewNoteStatus = keyof typeof REVIEW_NOTE_CLASSES;

function hasReviewNote(status: HourEntryStatus): status is ReviewNoteStatus {
  return status === HourEntryStatus.adjusted || status === HourEntryStatus.rejected;
}

/** The headers are in capitals by CSS; the text in the locale stays "Data", "Atividade"… */
function headerClass(width: string): string {
  return `uppercase ${width}`.trim();
}

/**
 * The validated time, or a dash while it was not validated. The API sends `null` only until the
 * review (a rejected entry is validated with 0), so a screen reader reads the dash as "Ainda não
 * validado", which says why there is no value, and not as "Não informado".
 */
function validatedCell(t: TFunction<"hours">, entry: HourEntryResponseDto) {
  return entry.validatedMinutes === null ? (
    <>
      <span aria-hidden="true">{t("details.empty", { ns: "common" })}</span>
      <span className="sr-only">{t("entries.notValidated")}</span>
    </>
  ) : (
    formatHours(entry.validatedMinutes)
  );
}

/**
 * What the coordination wrote about an adjusted or a rejected entry, in quotes and in the color of
 * its status ("Ajustado pela coordenação: “…”"), to go under the activity. The API sends a note only
 * with these two statuses; one that comes with another is not shown.
 */
function reviewNoteOf(t: TFunction<"hours">, entry: HourEntryResponseDto): ReactNode {
  const { status, reviewNote: note } = entry;
  if (note === null || !hasReviewNote(status)) return null;

  return (
    <span className={`mt-0.5 block text-sm ${REVIEW_NOTE_CLASSES[status]}`}>
      {t(`myEntries.reviewNote.${status}`, { note })}
    </span>
  );
}

/**
 * The columns of a list of the person's entries: Data, Atividade, Categoria, Declarado, Validado and
 * Status. The hours are always in the format of the TEDI ("2h30"); a time that was not validated yet
 * is a dash a screen reader reads as "Ainda não validado", and a rejected entry is validated with "0h".
 * Under the activity goes its link (`EntryLinkNote`, GUS-174), with the tag "Aula cancelada".
 * With `withReviewNote`, the justification of an adjustment or the reason of a rejection goes under
 * the activity, in quotes ("Ajustado pela coordenação: “…”").
 */
export function entryColumns(
  t: TFunction<"hours">,
  locale: string,
  { widths, withReviewNote }: EntryColumnsOptions,
): Column<HourEntryResponseDto>[] {
  return [
    {
      header: t("entries.columns.date"),
      headerClassName: headerClass(widths.date),
      cellClassName: "whitespace-nowrap",
      render: (entry) => formatDayMonth(entry.date, locale),
    },
    {
      header: t("entries.columns.activity"),
      headerClassName: headerClass(widths.activity),
      render: (entry) => (
        <>
          <span className="block">{entry.activity}</span>
          <EntryLinkNote entry={entry} />
          {withReviewNote ? reviewNoteOf(t, entry) : null}
        </>
      ),
    },
    {
      header: t("entries.columns.category"),
      headerClassName: headerClass(widths.category),
      render: (entry) => t(ENTRY_CATEGORY_LABEL_KEYS[entry.category]),
    },
    {
      header: t("entries.columns.declared"),
      headerClassName: headerClass(widths.declared),
      cellClassName: "whitespace-nowrap",
      render: (entry) => formatHours(entry.declaredMinutes),
    },
    {
      header: t("entries.columns.validated"),
      headerClassName: headerClass(widths.validated),
      cellClassName: "whitespace-nowrap",
      render: (entry) => validatedCell(t, entry),
    },
    {
      header: t("entries.columns.status"),
      headerClassName: headerClass(widths.status),
      cellClassName: "whitespace-nowrap",
      render: (entry) => <EntryStatusTag status={entry.status} />,
    },
  ];
}

/**
 * The columns of the entries of a member on her sheet (GUS-188, Figma "Lançamentos de horas"): Data,
 * Categoria, Origem, Declarado, Validado and Status. There is no Atividade: the Figma puts the
 * origin in its place ("Automático" for the attendance, "Manual" for a person). The widths are the
 * ones of the Figma over the table (Data 80, Categoria 140, Origem 130, Declarado 110 and Validado
 * 110); Status takes the rest.
 */
export function memberEntryColumns(
  t: TFunction<"hours">,
  locale: string,
): Column<HourEntryResponseDto>[] {
  return [
    {
      header: t("entries.columns.date"),
      headerClassName: headerClass("w-[9%]"),
      cellClassName: "whitespace-nowrap",
      render: (entry) => formatDayMonth(entry.date, locale),
    },
    {
      header: t("entries.columns.category"),
      headerClassName: headerClass("w-[16%]"),
      render: (entry) => t(ENTRY_CATEGORY_LABEL_KEYS[entry.category]),
    },
    {
      header: t("entries.columns.origin"),
      headerClassName: headerClass("w-[15%]"),
      render: (entry) => t(ENTRY_ORIGIN_LABEL_KEYS[entry.origin]),
    },
    {
      header: t("entries.columns.declared"),
      headerClassName: headerClass("w-[12%]"),
      cellClassName: "whitespace-nowrap",
      render: (entry) => formatHours(entry.declaredMinutes),
    },
    {
      header: t("entries.columns.validated"),
      headerClassName: headerClass("w-[12%]"),
      cellClassName: "whitespace-nowrap",
      render: (entry) => validatedCell(t, entry),
    },
    {
      header: t("entries.columns.status"),
      headerClassName: "uppercase",
      cellClassName: "whitespace-nowrap",
      render: (entry) => <EntryStatusTag status={entry.status} />,
    },
  ];
}

/** The width of each column of "Lançamentos do membro", over the 960px of the table (`min-w-240`). */
interface StatementWidths {
  date: string;
  activity: string;
  category: string;
  origin: string;
  declared: string;
  validated: string;
  status: string;
  actions: string;
}

// With the column Ações (the coordination), the 44px of the pencil take the 8% of the last column;
// without it (the director) the rest goes to the others. Each row adds up to 100%.
const STATEMENT_WIDTHS: Record<"withActions" | "readOnly", StatementWidths> = {
  withActions: {
    date: "w-[8%]",
    activity: "w-[27%]",
    category: "w-[14%]",
    origin: "w-[12%]",
    declared: "w-[10%]",
    validated: "w-[10%]",
    status: "w-[11%]",
    actions: "w-[8%]",
  },
  readOnly: {
    date: "w-[9%]",
    activity: "w-[28%]",
    category: "w-[15%]",
    origin: "w-[13%]",
    declared: "w-[11%]",
    validated: "w-[11%]",
    status: "w-[13%]",
    actions: "",
  },
};

/**
 * The columns of "Lançamentos do membro" in the view of a member of Banco de horas (GUS-209): Data,
 * Atividade, Categoria, Origem, Declarado, Validado and Status, of an entry of any status, and, only
 * with `renderActions` (who reviews hours), Ações. Under the activity go its link, with the tag "Aula
 * cancelada" (`EntryLinkNote`), and what the coordination wrote about an adjusted or a rejected entry.
 * The hours are in the format of the TEDI; a time not validated yet is a dash read as "Ainda não
 * validado", and a rejected entry is validated with "0h". Origem is "Automático" for the hours the
 * attendance created and "Manual" for the ones a person typed.
 */
export function memberStatementColumns(
  t: TFunction<"hours">,
  locale: string,
  renderActions: ((entry: HourEntryResponseDto) => ReactNode) | null,
): Column<HourEntryResponseDto>[] {
  const widths = STATEMENT_WIDTHS[renderActions === null ? "readOnly" : "withActions"];

  const columns: Column<HourEntryResponseDto>[] = [
    {
      header: t("entries.columns.date"),
      headerClassName: headerClass(widths.date),
      cellClassName: "whitespace-nowrap",
      render: (entry) => formatDayMonth(entry.date, locale),
    },
    {
      header: t("entries.columns.activity"),
      headerClassName: headerClass(widths.activity),
      render: (entry) => (
        <>
          <span className="block">{entry.activity}</span>
          <EntryLinkNote entry={entry} />
          {reviewNoteOf(t, entry)}
        </>
      ),
    },
    {
      header: t("entries.columns.category"),
      headerClassName: headerClass(widths.category),
      render: (entry) => t(ENTRY_CATEGORY_LABEL_KEYS[entry.category]),
    },
    {
      header: t("entries.columns.origin"),
      headerClassName: headerClass(widths.origin),
      render: (entry) => t(ENTRY_ORIGIN_LABEL_KEYS[entry.origin]),
    },
    {
      header: t("entries.columns.declared"),
      headerClassName: headerClass(widths.declared),
      cellClassName: "whitespace-nowrap",
      render: (entry) => formatHours(entry.declaredMinutes),
    },
    {
      header: t("entries.columns.validated"),
      headerClassName: headerClass(widths.validated),
      cellClassName: "whitespace-nowrap",
      render: (entry) => validatedCell(t, entry),
    },
    {
      header: t("entries.columns.status"),
      headerClassName: headerClass(widths.status),
      cellClassName: "whitespace-nowrap",
      render: (entry) => <EntryStatusTag status={entry.status} />,
    },
  ];

  if (renderActions === null) return columns;

  return [
    ...columns,
    {
      header: t("entries.columns.actions"),
      headerClassName: headerClass(widths.actions),
      render: renderActions,
    },
  ];
}
