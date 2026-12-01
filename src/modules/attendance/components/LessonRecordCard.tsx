import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  useListMemberAttendance,
  useListStudentAttendance,
} from "@api/generated/attendance/attendance";
import type { LessonResponseDto } from "@api/generated/model";
import { DetailsCard } from "@shared/components/DetailsCard";
import { Alert, Badge, Button, Card, Skeleton, type BadgeProps } from "@shared/ui";

import { formatSignedAt } from "../lib/attendance-format";
import {
  lastRecordOf,
  lessonRecordNoticeOf,
  summarizeMemberAttendance,
  summarizeStudentRollCall,
  type RecordState,
  type RecordSummary,
} from "../lib/lesson-record";

export interface LessonRecordCardProps {
  lesson: LessonResponseDto;
}

const STATE_TONES = {
  done: "success",
  pending: "warning",
  open: "neutral",
} as const satisfies Record<Exclude<RecordState, "empty">, BadgeProps["tone"]>;

/**
 * "Registro" of the screen of a lesson: where the roll call of the students and the presence of the
 * members stand, with the counts, the corrections and the last one who wrote in it.
 *
 * It reads the two lists of the card "Chamada" (`GET /lessons/:id/attendance/students` and
 * `/members`), with the same keys, so the screen makes no request for it, the two cards always agree,
 * and signing or correcting in "Chamada" changes this card with no reload: it keeps no copy. The
 * "late" of the students is the one of the API (`lesson.attendance.pending`, the rule of the notice
 * "Chamada pendente"); the members have no such rule, so an unfinished list of them is "Em aberto".
 *
 * A cancelled lesson takes no more records (it may have happened, and then "Chamada" still shows its
 * signatures), and one whose day has not come takes none yet: the card says so and asks for nothing.
 * It brings its own failure: while the lists load it is a skeleton, and when one fails
 * the error is the card's, with "Tentar de novo" for the one that failed.
 */
export function LessonRecordCard({ lesson }: LessonRecordCardProps): ReactElement {
  const { t, i18n } = useTranslation("attendance");
  const notice = lessonRecordNoticeOf(lesson);
  const enabled = notice === null;
  const studentsQuery = useListStudentAttendance(lesson.id, { query: { enabled } });
  const membersQuery = useListMemberAttendance(lesson.id, { query: { enabled } });
  const students = studentsQuery.data;
  const members = membersQuery.data;
  const title = t("record.title");

  if (notice !== null) {
    return (
      <Card title={title}>
        <p className="text-base text-muted">{t(`record.notice.${notice}`)}</p>
      </Card>
    );
  }

  // A failed refetch with the lists in the cache keeps them: the error is for when there is nothing
  // to show.
  if (students === undefined || members === undefined) {
    if (!studentsQuery.isError && !membersQuery.isError) {
      return (
        <Card title={title}>
          <div role="status" className="flex flex-col gap-3">
            <p className="sr-only">{t("record.loading")}</p>
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        </Card>
      );
    }

    return (
      <Card title={title}>
        <div className="flex flex-col items-start gap-3">
          <Alert variant="error">{t("record.loadError")}</Alert>
          <Button
            variant="secondary"
            isLoading={studentsQuery.isFetching || membersQuery.isFetching}
            onPress={() => {
              if (students === undefined) void studentsQuery.refetch();
              if (members === undefined) void membersQuery.refetch();
            }}
          >
            {t("retry")}
          </Button>
        </div>
      </Card>
    );
  }

  const studentRecord = summarizeStudentRollCall(students, lesson.attendance.pending);
  const memberRecord = summarizeMemberAttendance(members);
  const last = lastRecordOf(students, members);

  function progress(summary: RecordSummary, signedKey: string, emptyKey: string): ReactNode {
    if (summary.state === "empty") return t(emptyKey);

    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge tone={STATE_TONES[summary.state]}>{t(`record.state.${summary.state}`)}</Badge>
        <span>{t(signedKey, { signed: summary.signed, count: summary.total })}</span>
      </span>
    );
  }

  function presence(summary: RecordSummary): string | null {
    if (summary.state === "empty") return null;

    const parts = [
      t("record.present", { count: summary.present }),
      t("record.absent", { count: summary.absent }),
    ];
    if (summary.justified > 0) parts.push(t("record.justified", { count: summary.justified }));
    return parts.join(" · ");
  }

  return (
    <DetailsCard
      title={title}
      columns={4}
      fields={[
        {
          label: t("record.fields.students"),
          value: progress(studentRecord, "record.studentsSigned", "record.studentsEmpty"),
        },
        { label: t("record.fields.studentsAttendance"), value: presence(studentRecord) },
        {
          label: t("record.fields.members"),
          value: progress(memberRecord, "record.membersSigned", "record.membersEmpty"),
        },
        { label: t("record.fields.membersAttendance"), value: presence(memberRecord) },
        {
          label: t("record.fields.corrections"),
          value: studentRecord.corrections + memberRecord.corrections,
        },
        {
          label: t("record.fields.lastRecord"),
          value:
            last === null
              ? null
              : t("table.signedBy", {
                  name: last.name ?? t("removedPerson"),
                  time: formatSignedAt(last.at, lesson.date, i18n.language),
                }),
        },
      ]}
    />
  );
}
