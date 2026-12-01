import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useListLessonAssignments } from "@api/generated/assignments/assignments";

import { countCancellationImpact } from "../lib/cancel-impact";

interface CancelLessonImpactProps {
  lessonId: string;
}

/**
 * The sentence of the warning of Cancelar aula that says who is affected: "1 alocação será cancelada
 * e 1 candidatura pendente vai expirar." (GUS-184). The back has no read for it, so it counts the
 * assignments of the lesson (`GET /lessons/:id/assignments`, which every profile that opens the
 * dialog can read: it asks for `lessons.view`) with the rule the back applies when it cancels
 * (`countCancellationImpact`). The read is made again each time the dialog opens, since the person
 * decides on what they see, and it is the picture of that moment: the back is the truth.
 *
 * It answers with plain text, with no element of its own, because it goes inside the description of
 * the warning (`Alert`), which is where the button that cancels points its description to. While the
 * list is read it says it is counting, and that includes the re-read of a list that is already in the
 * cache: the count of the cache is never shown as if it were of this moment. When the list cannot be
 * read it says so and that cancelling updates them anyway: a failure of the count never keeps the
 * lesson from being cancelled. A failed re-read that finds the list in the cache keeps the count.
 */
export function CancelLessonImpact({ lessonId }: CancelLessonImpactProps): ReactElement {
  const { t } = useTranslation("lessons");
  const query = useListLessonAssignments(lessonId, { query: { refetchOnMount: "always" } });

  const isCounting = query.isPending || (query.isFetching && !query.isError);
  if (isCounting) return <>{t("cancel.impact.loading")}</>;
  if (query.data === undefined) return <>{t("cancel.impact.error")}</>;

  const { assignments, applications } = countCancellationImpact(query.data);

  if (assignments === 0 && applications === 0) return <>{t("cancel.impact.none")}</>;
  if (applications === 0) {
    return (
      <>
        {t("cancel.impact.single", {
          text: t("cancel.impact.assignments", { count: assignments }),
        })}
      </>
    );
  }
  if (assignments === 0) {
    return (
      <>
        {t("cancel.impact.single", {
          text: t("cancel.impact.applications", { count: applications }),
        })}
      </>
    );
  }

  return (
    <>
      {t("cancel.impact.both", {
        assignments: t("cancel.impact.assignments", { count: assignments }),
        applications: t("cancel.impact.applications", { count: applications }),
      })}
    </>
  );
}
