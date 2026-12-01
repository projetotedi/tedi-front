import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@shared/ui";

import { CALENDAR_VIEWS, type CalendarView } from "../lib/calendar-period";

/**
 * The title as the last row of the bar (`order-last basis-full`) and, once the bar is wide enough,
 * between the arrows and the views, taking what is left (`basis-0 flex-1`, so its width never
 * decides whether the row wraps).
 */
const TITLE_CLASSES = "order-last basis-full text-lg font-semibold first-letter:uppercase";
const MONTH_TITLE_CLASSES = `${TITLE_CLASSES} @2xl:order-none @2xl:min-w-0 @2xl:flex-1 @2xl:basis-0`;
const WEEK_TITLE_CLASSES = `${TITLE_CLASSES} min-h-14 @md:min-h-0 @4xl:order-none @4xl:min-w-0 @4xl:flex-1 @4xl:basis-0`;

export interface CalendarToolbarProps {
  view: CalendarView;
  /** The period on the screen, written out ("março de 2026"). */
  title: string;
  onViewChange: (view: CalendarView) => void;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
}

/**
 * The bar of the calendar: ‹ and › to go to the period before and after (a month, or a week in the
 * week), Hoje, the period on the screen, and the choice of the view (Lista, Mês and Semana), a
 * group of buttons that say which one is on by `aria-pressed`. The arrows are named by what they
 * do in the view that is open ("Mês anterior", "Próxima semana"), and the title is a polite live
 * region, so a screen reader says the new period when it changes.
 *
 * The width of the title never moves the buttons nor decides whether they wrap: it is a row of its
 * own, under the buttons, until the bar is wide enough for the longest title of the view between the
 * arrows and the views. The buttons take 432px (with the gaps); the longest month ("setembro de
 * 2030") is about 155px and fits a bar of 672px with room to spare, and the longest week ("30 de
 * dezembro de 2029 – 5 de janeiro de 2030", about 404px), one of 896px. On a narrow bar the title of
 * a week keeps room for two lines, so a long week after a short one does not push the calendar down.
 */
export function CalendarToolbar({
  view,
  title,
  onViewChange,
  onPrevious,
  onNext,
  onToday,
}: CalendarToolbarProps): ReactElement {
  const { t } = useTranslation("lessons");
  const isWeek = view === "week";

  return (
    <div className="@container">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            isIconOnly
            aria-label={t(isWeek ? "calendar.previousWeek" : "calendar.previousMonth")}
            onPress={onPrevious}
          >
            <span aria-hidden="true">‹</span>
          </Button>
          <Button
            variant="secondary"
            isIconOnly
            aria-label={t(isWeek ? "calendar.nextWeek" : "calendar.nextMonth")}
            onPress={onNext}
          >
            <span aria-hidden="true">›</span>
          </Button>
          <Button variant="secondary" onPress={onToday}>
            {t("calendar.today")}
          </Button>
        </div>
        <p aria-live="polite" className={isWeek ? WEEK_TITLE_CLASSES : MONTH_TITLE_CLASSES}>
          {title}
        </p>
        <div role="group" aria-label={t("calendar.views.label")} className="flex gap-2">
          {CALENDAR_VIEWS.map((option) => (
            <Button
              key={option}
              variant={option === view ? "primary" : "secondary"}
              aria-pressed={option === view}
              onPress={() => onViewChange(option)}
            >
              {t(`calendar.views.${option}`)}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
