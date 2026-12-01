import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useListStudentEnrollments } from "@api/generated/classes/classes";
import { DataTable, type Column } from "@shared/components/DataTable";
import { Badge, Card } from "@shared/ui";

import { courseHistoryOf, type CourseHistoryItem } from "../lib/course-history";
import { COURSE_HISTORY_STATUS_COLOR } from "../lib/status-colors";
import { StudentEnrollmentsFallback } from "./StudentEnrollmentsFallback";

export interface CourseHistoryCardProps {
  studentId: string;
}

/**
 * "Histórico de cursos" (side column): the courses of the student and the status of each one, and
 * nothing else. There is no level column, on purpose (CA2 of GUS-124). The rows come from
 * `courseHistoryOf`: the completed courses and then the ones in progress, one row per course, each
 * with its tag, Concluído in green or Cursando in blue (decisions of 28/11 and 29/11). A student with
 * no course to show has the headers and "Nenhum curso ainda." under them.
 *
 * It reads the enrollments by itself, like `StudentEnrollmentsCard`, with the same loading and the
 * same error with "Tentar de novo", and the cache serves both with one request.
 */
export function CourseHistoryCard({ studentId }: CourseHistoryCardProps): ReactElement {
  const { t } = useTranslation("people");
  const query = useListStudentEnrollments(studentId);
  const title = t("student.courseHistory.title");

  if (query.data === undefined) {
    return (
      <Card title={title}>
        <StudentEnrollmentsFallback
          isPending={query.isPending}
          isFetching={query.isFetching}
          onRetry={() => void query.refetch()}
          loadingLabel={t("student.courseHistory.loading")}
          errorMessage={t("student.courseHistory.loadError")}
        />
      </Card>
    );
  }

  const columns: Column<CourseHistoryItem>[] = [
    {
      header: t("student.courseHistory.columns.course"),
      render: (item) => item.name,
      headerClassName: "text-sm uppercase",
      cellClassName: "break-words",
    },
    {
      header: t("student.courseHistory.columns.status"),
      render: (item) => (
        <Badge tone={COURSE_HISTORY_STATUS_COLOR[item.status]}>
          {t(`student.courseHistory.status.${item.status}`)}
        </Badge>
      ),
      headerClassName: "text-sm uppercase",
    },
  ];

  return (
    <Card title={title}>
      <DataTable
        caption={title}
        columns={columns}
        rows={courseHistoryOf(query.data)}
        rowKey={(item) => item.courseId}
        emptyMessage={t("student.courseHistory.empty")}
      />
    </Card>
  );
}
