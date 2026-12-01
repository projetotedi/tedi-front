import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { LessonPlanClassItemResponseDto } from "@api/generated/model";
import { useCan } from "@modules/auth";
import { DataTable, type Column } from "@shared/components/DataTable";
import { Badge, Card } from "@shared/ui";

import {
  LESSON_PLAN_CLASS_STATUS_LABEL_KEYS,
  LESSON_PLAN_CLASS_STATUS_TONES,
} from "../lib/lesson-plan-class-status";
import { LINK_CLASSES } from "./link-classes";

export interface LessonPlanClassesCardProps {
  usedInClasses: LessonPlanClassItemResponseDto[];
}

/**
 * The classes that already used the plan (`usedInClasses` of the detail, GUS-175): those with a
 * lesson of the plan that was not cancelled. It is the history of the plan, so an archived class
 * stays, with its tag and the status it had, and the course is the class's own, which may no longer
 * have the plan in its sequence (RN-18). The order is the API's (newest edition first), and there is
 * no page: the API sends them all.
 *
 * The name opens the screen of the class (`/classes/:classId`, the route of the `classes` module,
 * which is only a path here) for who can open it, `classes.view`; for anybody else it stays as text,
 * so the link never ends on the page of "sem acesso". The course opens its screen in this module.
 */
export function LessonPlanClassesCard({ usedInClasses }: LessonPlanClassesCardProps): ReactElement {
  const { t } = useTranslation("catalog");
  const canOpenClass = useCan("classes.view");

  const columns: Column<LessonPlanClassItemResponseDto>[] = [
    {
      header: t("detail.classes.columns.class"),
      headerClassName: "uppercase",
      cellClassName: "py-0",
      render: (item) => {
        const label = item.className || item.classCode;

        return (
          <span className="flex flex-wrap items-center gap-x-2">
            {canOpenClass ? (
              <Link to={`/classes/${item.classId}`} className={LINK_CLASSES}>
                {label}
              </Link>
            ) : (
              // The same height as the link, so the row does not shrink without it.
              <span className="inline-flex min-h-11 items-center">{label}</span>
            )}
            {item.classArchivedAt !== null ? (
              <Badge tone="neutral">{t("detail.classes.archivedClass")}</Badge>
            ) : null}
          </span>
        );
      },
    },
    {
      header: t("detail.classes.columns.course"),
      headerClassName: "uppercase",
      cellClassName: "py-0",
      render: (item) => (
        <Link to={`/courses/${item.courseId}`} className={LINK_CLASSES}>
          {item.courseName}
        </Link>
      ),
    },
    {
      header: t("detail.classes.columns.edition"),
      headerClassName: "uppercase",
      cellClassName: "whitespace-nowrap",
      render: (item) => item.editionName,
    },
    {
      header: t("detail.classes.columns.status"),
      headerClassName: "uppercase",
      render: (item) => (
        <Badge tone={LESSON_PLAN_CLASS_STATUS_TONES[item.classStatus]}>
          {t(LESSON_PLAN_CLASS_STATUS_LABEL_KEYS[item.classStatus])}
        </Badge>
      ),
    },
  ];

  return (
    <Card title={t("detail.classes.title")}>
      {usedInClasses.length === 0 ? (
        <p className="text-base text-muted">{t("detail.classes.empty")}</p>
      ) : (
        <DataTable
          columns={columns}
          rows={usedInClasses}
          rowKey={(item) => item.classId}
          caption={t("detail.classes.title")}
        />
      )}
    </Card>
  );
}
