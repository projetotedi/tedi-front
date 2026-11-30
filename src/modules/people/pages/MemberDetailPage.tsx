import { useState, type ReactElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import type { MemberDetailResponseDto } from "@api/generated/model";
import { useGetMember } from "@api/generated/people/people";
import { ForbiddenPage, useAuth, useCan } from "@modules/auth";
import { Alert, Button, Card, Skeleton } from "@shared/ui";

import { DeactivateMemberDialog } from "../components/DeactivateMemberDialog";
import { EditMemberDialog } from "../components/EditMemberDialog";
import { LINK_CLASSES } from "../components/link-classes";
import { MemberBreadcrumb } from "../components/MemberBreadcrumb";
import { MemberDataCard } from "../components/MemberDataCard";
import { MemberDetailHeader } from "../components/MemberDetailHeader";
import { MemberRecordCard } from "../components/MemberRecordCard";
import {
  isActiveApprovedMember,
  isActiveMember,
  isMemberForbidden,
  isMemberId,
  isMemberNotFound,
} from "../lib/member";

/**
 * The two columns start at 90rem (1440px, the width of the Figma). The main column holds a card of
 * three columns and two tables; with the side column at 27.5rem they would be left with about 24rem
 * at 1280px. Below 90rem the cards stack in one column and have the whole width. The same
 * breakpoint as the screen of a student and the one of a course.
 */
const TWO_COLUMNS = "grid grid-cols-1 gap-5 min-[90rem]:grid-cols-[minmax(0,1fr)_27.5rem]";

function LoadingPlaceholder({ label }: { label: string }): ReactElement {
  return (
    <div role="status" className="flex flex-col gap-5">
      <p className="sr-only">{label}</p>
      <Skeleton className="h-28 w-full rounded-2xl" />
      <div className={TWO_COLUMNS}>
        <div className="flex flex-col gap-5">
          <Skeleton className="h-96 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
        <div className="flex flex-col gap-5">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * The member does not exist, or the id cannot be one: the page says it. The way back to the list is
 * only offered to who can open it (`members.list`, the permission of `/members`); without it a link
 * to a page of "no access" would not be a way back.
 */
function MemberNotFound(): ReactElement {
  const { t } = useTranslation("people");
  const canOpenList = useCan("members.list");

  return (
    <Card title={t("member.notFoundTitle")}>
      <div className="flex flex-col items-start gap-3">
        <p className="text-base text-muted">{t("member.notFoundDescription")}</p>
        {canOpenList ? (
          <Link to="/members" className={LINK_CLASSES}>
            {t("member.backToList")}
          </Link>
        ) : null}
      </div>
    </Card>
  );
}

type OpenDialog = "edit" | "deactivate";

/**
 * What the actions of other modules get of the member: the id, the name and whether she is active
 * (`isActiveMember`, GUS-204: an action the API refuses for an inactive member is not drawn), and
 * nothing else of the registration.
 */
export type MemberActionsTarget = Pick<MemberDetailResponseDto, "id" | "name"> & {
  active: boolean;
};

/**
 * The blocks and the actions of other modules on the sheet, the blocks by the id of the member
 * (GUS-188) and the actions by her id and name (GUS-192). The page only calls them once the member
 * is loaded, so a 403 `FORBIDDEN_SCOPE` (a director opening a member of another department) never
 * reaches them; each block brings its own request, so a failure of one shows only in it.
 */
export interface MemberDetailPageProps {
  /** The tags after the department, in the header: each one an `<li>`, or nothing. */
  renderHeaderTags: (memberId: string) => ReactNode;
  /**
   * The actions of other modules in the header, after Editar membro and in the same container: each
   * one with its own permission, or nothing.
   */
  renderActions: (member: MemberActionsTarget) => ReactNode;
  /** "Alocações em aulas", in the main column, under the data of the member. */
  renderAssignments: (memberId: string) => ReactNode;
  /** "Lançamentos de horas", in the main column, under the allocations. */
  renderEntries: (memberId: string) => ReactNode;
  /** "Banco de horas", on top of the side column. */
  renderHoursBank: (memberId: string) => ReactNode;
  /** "Presença", in the side column, under the hours bank and above the record. */
  renderAttendance: (memberId: string) => ReactNode;
}

/**
 * The member that was loaded: the trail, the header and the two columns of cards. The header has
 * the actions of the record, each only with its permission (`useCan`) and in the order of the
 * Figma: Inativar (`members.deactivate`), for an approved member still in the project who is not
 * the person signed in (the API answers 403 OWN_ACCOUNT), and Editar membro (GUS-194). Editar
 * membro is for who edits the data of this member (`members.edit`, the record of an approved
 * member still in the project) or manages its access (`access.manage`, any record): the same rule
 * as the pencil of the list. After them come the actions of other modules (`renderActions`,
 * GUS-192), which get only the id and the name, not the masked CPF, the phone or the address.
 */
function MemberDetailView({
  member,
  slots,
}: {
  member: MemberDetailResponseDto;
  slots: MemberDetailPageProps;
}): ReactElement {
  const { t } = useTranslation("people");
  const { user } = useAuth();
  const canEditData = useCan("members.edit");
  const canManageAccess = useCan("access.manage");
  const canDeactivate = useCan("members.deactivate");
  const [openDialog, setOpenDialog] = useState<OpenDialog | null>(null);
  const closeDialog = () => setOpenDialog(null);

  const isActiveApproved = isActiveApprovedMember(member);
  const showDeactivate = canDeactivate && isActiveApproved && member.id !== user?.id;
  const showEdit = canManageAccess || (canEditData && isActiveApproved);

  return (
    <div className="flex flex-col gap-5">
      <MemberBreadcrumb name={member.name} />
      <MemberDetailHeader
        member={member}
        tags={slots.renderHeaderTags(member.id)}
        actions={
          <>
            {showDeactivate ? (
              <Button variant="danger" onPress={() => setOpenDialog("deactivate")}>
                {t("member.actions.deactivate")}
              </Button>
            ) : null}
            {showEdit ? (
              <Button variant="secondary" onPress={() => setOpenDialog("edit")}>
                {t("member.actions.edit")}
              </Button>
            ) : null}
            {slots.renderActions({
              id: member.id,
              name: member.name,
              active: isActiveMember(member),
            })}
          </>
        }
      />
      <div className={TWO_COLUMNS}>
        <div className="flex min-w-0 flex-col gap-5">
          <MemberDataCard member={member} />
          {slots.renderAssignments(member.id)}
          {slots.renderEntries(member.id)}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {slots.renderHoursBank(member.id)}
          {slots.renderAttendance(member.id)}
          <MemberRecordCard
            registrationStatus={member.registrationStatus}
            reviewedBy={member.reviewedBy}
            reviewedAt={member.reviewedAt}
          />
        </div>
      </div>

      {openDialog === "edit" ? (
        <EditMemberDialog memberId={member.id} onClose={closeDialog} />
      ) : null}
      {openDialog === "deactivate" ? (
        <DeactivateMemberDialog member={member} onClose={closeDialog} />
      ) : null}
    </div>
  );
}

function MemberDetail({
  memberId,
  slots,
}: {
  memberId: string;
  slots: MemberDetailPageProps;
}): ReactElement {
  const { t } = useTranslation("people");
  // `gcTime: 0` drops the registration from the cache as soon as the page unmounts, which is what
  // happens when the person signs out or the session expires. It holds the phone, the address and
  // the masked CPF of a person, and signing out does not clear the cache: without it, whoever signs
  // in on this tab within the global `staleTime` (30 s) would see the registration that the
  // previous person opened (the same reason as "Meu perfil").
  const memberQuery = useGetMember(memberId, { query: { gcTime: 0 } });
  const member = memberQuery.data;

  if (memberQuery.isPending) return <LoadingPlaceholder label={t("member.loading")} />;

  if (member === undefined) {
    if (isMemberNotFound(memberQuery.error)) return <MemberNotFound />;
    // The member is outside the scope of the person (a director opening a member of another
    // department) or the permission was taken away since the route opened: the page of no access,
    // with the session kept, as for any other route (decision 18).
    if (isMemberForbidden(memberQuery.error)) return <ForbiddenPage />;

    // A 401 also lands here, but the AuthProvider handles it (`tedi:unauthorized`) and sends the
    // person to the sign in screen, so this alert may only flash before the redirect.
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="error">{t("member.loadError")}</Alert>
        <Button
          variant="secondary"
          isLoading={memberQuery.isFetching}
          onPress={() => void memberQuery.refetch()}
        >
          {t("member.retry")}
        </Button>
      </div>
    );
  }

  return <MemberDetailView member={member} slots={slots} />;
}

/**
 * The screen of a member (GUS-145, Figma "Membro · detalhe"), opened from the row of the list of
 * members. The page asks the API for one thing, `getMember` (`members.view`), and the header and
 * the cards of the registration come from that answer. Alocações em aulas, Lançamentos de horas,
 * Banco de horas, Presença and the tag of the approved hours belong to other modules and come by the
 * slots (GUS-188), each with the id of the member, once the member is loaded: each block asks for
 * its data inside itself, so that a failure of one query shows only in that block and the rest of
 * the screen keeps its data. So do the actions of other modules in the header, after Editar membro
 * (+ Lançar horas and + Nova alocação, GUS-192): while the member loads or when she could not be
 * read (403, 404 or another failure), they are not even asked.
 *
 * The title of the page is on the topbar (`handle.title` of the route) and it is static, "Membro":
 * the topbar only reads the `handle`, so the trail "Membros › name" is part of the page, above the
 * header, and the name is the `<h2>` of the header. The page has no `<h1>` and no
 * `useDocumentTitle`.
 *
 * A 403 (`FORBIDDEN` or `FORBIDDEN_SCOPE`, the member is of another department) shows the page of no
 * access, and the 404 `MEMBER_NOT_FOUND` shows "Membro não encontrado". An id that is not a UUID is
 * "not found" at once, with no request. The id is also the `key` of the detail, so nothing of a
 * member stays on the screen when the route changes to another one.
 */
export function MemberDetailPage(slots: MemberDetailPageProps): ReactElement {
  const { memberId = "" } = useParams();

  if (!isMemberId(memberId)) return <MemberNotFound />;

  return <MemberDetail key={memberId} memberId={memberId} slots={slots} />;
}
