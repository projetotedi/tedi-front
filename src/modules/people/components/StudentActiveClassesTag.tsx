import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useListStudentEnrollments } from "@api/generated/classes/classes";
import { Badge } from "@shared/ui";

export interface StudentActiveClassesTagProps {
  studentId: string;
}

/**
 * The tag "2 turmas ativas" of the header of the student (decision of 28/11): `activeClasses` of the
 * read of the enrollments that Matrículas, Resumo and Histórico de cursos share, with no request of
 * its own.
 *
 * It is an item of the list of tags of the header: it gives its own `<li>`, or nothing, so the list
 * never has an empty item for a screen reader to count. Nothing while the enrollments are on their way
 * or after an error (the cards say those), and nothing when the student has no active class
 * (decision of 29/11).
 */
export function StudentActiveClassesTag({
  studentId,
}: StudentActiveClassesTagProps): ReactElement | null {
  const { t } = useTranslation("people");
  const query = useListStudentEnrollments(studentId);

  if (query.data === undefined || query.data.summary.activeClasses === 0) return null;

  return (
    <li>
      <Badge tone="info">
        {t("student.header.activeClasses", { count: query.data.summary.activeClasses })}
      </Badge>
    </li>
  );
}
