import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useListStudentEnrollments } from "@api/generated/classes/classes";
import type { StudentEnrollmentItemResponseDto } from "@api/generated/model";
import { DataTable, type Column } from "@shared/components/DataTable";
import { formatPercent } from "@shared/lib/format";
import { Badge, Card } from "@shared/ui";

import { ENROLLMENT_STATUS_COLOR } from "../lib/status-colors";
import { EmptyValue } from "./EmptyValue";
import { StudentEnrollmentsFallback } from "./StudentEnrollmentsFallback";

export interface StudentEnrollmentsCardProps {
  studentId: string;
}

/**
 * "Matrículas" (main column): every enrollment of the student that was not removed, in the order of
 * the API (the newest first), as a table with the five columns of the Figma: class, course, edition,
 * status and attendance. A class with no name shows its code, and an enrollment with no roll call yet
 * has no attendance, so it shows the `EmptyValue` (decisions of 29/11). The status is a tag with
 * text: Ativa in green, and Concluída and Desistente in the same neutral tag. A student with no
 * enrollment has the headers and "Nenhuma matrícula ainda." under them.
 *
 * It asks for the enrollments by itself (`useListStudentEnrollments`), so the page does not know
 * about the read and a failure shows only in the cards that read it, each with "Tentar de novo"
 * (CA1 of GUS-124). `StudentSummaryCard` and `CourseHistoryCard` read the same query, and the cache
 * serves all three with one request. A refetch that fails keeps the table that was already on the
 * screen.
 */
export function StudentEnrollmentsCard({ studentId }: StudentEnrollmentsCardProps): ReactElement {
  const { t, i18n } = useTranslation("people");
  const query = useListStudentEnrollments(studentId);
  const title = t("student.enrollments.title");

  if (query.data === undefined) {
    return (
      <Card title={title}>
        <StudentEnrollmentsFallback
          isPending={query.isPending}
          isFetching={query.isFetching}
          onRetry={() => void query.refetch()}
          loadingLabel={t("student.enrollments.loading")}
          errorMessage={t("student.enrollments.loadError")}
        />
      </Card>
    );
  }

  const columns: Column<StudentEnrollmentItemResponseDto>[] = [
    {
      header: t("student.enrollments.columns.class"),
      render: (enrollment) => enrollment.class.name ?? enrollment.class.code,
      headerClassName: "text-sm uppercase",
      cellClassName: "break-words",
    },
    {
      header: t("student.enrollments.columns.course"),
      render: (enrollment) => enrollment.course.name,
      headerClassName: "text-sm uppercase",
      cellClassName: "break-words",
    },
    {
      header: t("student.enrollments.columns.edition"),
      render: (enrollment) => enrollment.class.edition.name,
      headerClassName: "text-sm uppercase",
      cellClassName: "whitespace-nowrap",
    },
    {
      header: t("student.enrollments.columns.status"),
      render: (enrollment) => (
        <Badge tone={ENROLLMENT_STATUS_COLOR[enrollment.status]}>
          {t(`student.enrollments.status.${enrollment.status}`)}
        </Badge>
      ),
      headerClassName: "text-sm uppercase",
    },
    {
      header: t("student.enrollments.columns.attendance"),
      render: (enrollment) =>
        enrollment.attendanceRate === null ? (
          <EmptyValue />
        ) : (
          formatPercent(enrollment.attendanceRate, i18n.language)
        ),
      headerClassName: "text-sm uppercase",
      cellClassName: "whitespace-nowrap",
    },
  ];

  return (
    <Card title={title}>
      <DataTable
        caption={title}
        columns={columns}
        rows={query.data.enrollments}
        rowKey={(enrollment) => enrollment.id}
        emptyMessage={t("student.enrollments.empty")}
      />
    </Card>
  );
}
