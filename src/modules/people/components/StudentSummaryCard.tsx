import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useListStudentEnrollments } from "@api/generated/classes/classes";
import { Card } from "@shared/ui";

import { formatInstantDate } from "../lib/format";
import { DetailsCard } from "./DetailsCard";
import { StudentEnrollmentsFallback } from "./StudentEnrollmentsFallback";

export interface StudentSummaryCardProps {
  studentId: string;
}

/**
 * "Resumo" (side column): Frequência, Turmas ativas, Cursos concluídos and Primeira matrícula, in the
 * order of the Figma, each one only a label and a short value, from the `summary` of the read of the
 * enrollments. Turmas ativas is `activeClasses`, Cursos concluídos is the number of
 * `completedCourses` and Primeira matrícula is the date of `firstEnrollmentAt`.
 *
 * Frequência is always the `EmptyValue`: the API has no overall attendance of the student yet
 * (GUS-202), and the screen does not work out an average of the enrollments in its place (decision
 * of 28/11). A student with no enrollment has 0, 0 and no date (decision of 29/11): zero is a value,
 * and only the missing date is a dash.
 *
 * It reads the enrollments by itself, like `StudentEnrollmentsCard`, with the same loading and the
 * same error with "Tentar de novo", and the cache serves both with one request.
 */
export function StudentSummaryCard({ studentId }: StudentSummaryCardProps): ReactElement {
  const { t, i18n } = useTranslation("people");
  const query = useListStudentEnrollments(studentId);
  const title = t("student.summary.title");

  if (query.data === undefined) {
    return (
      <Card title={title}>
        <StudentEnrollmentsFallback
          isPending={query.isPending}
          isFetching={query.isFetching}
          onRetry={() => void query.refetch()}
          loadingLabel={t("student.summary.loading")}
          errorMessage={t("student.summary.loadError")}
          skeletonRows={4}
        />
      </Card>
    );
  }

  const { activeClasses, completedCourses, firstEnrollmentAt } = query.data.summary;

  return (
    <DetailsCard
      title={title}
      columns={1}
      fields={[
        { label: t("student.summary.attendance"), value: null },
        { label: t("student.summary.activeClasses"), value: activeClasses },
        { label: t("student.summary.completedCourses"), value: completedCourses.length },
        {
          label: t("student.summary.firstEnrollment"),
          value:
            firstEnrollmentAt === null ? null : formatInstantDate(firstEnrollmentAt, i18n.language),
        },
      ]}
    />
  );
}
