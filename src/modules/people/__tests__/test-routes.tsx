// Registers the "people" namespace, as importing the module does.
import "../index";
import type { ProfilePageProps } from "../pages/ProfilePage";
import { createPeopleRoutes, type PeopleRouteSlots } from "../routes";

/**
 * The slots of "Meu perfil" and of the sheet of a member as the tests of `people` (and the tests of
 * the layout of `app/`) render them. The hours, the allocations and the attendance belong to other
 * modules, which `people` does not import, so here each slot is a stand-in that only says where it
 * goes and, on the sheet, for which member. The real pieces are tested in their modules and put
 * together with these routes in `app/__tests__/people-slots.test.tsx`.
 *
 * The actions of the header of the sheet are a text and not a button, so the tests that list the
 * buttons of the header (the actions of `people`) and the tests of the layout see the same buttons.
 */
export const STUB_PEOPLE_SLOTS: PeopleRouteSlots = {
  renderProfileActions: () => <button type="button">Ação de horas (slot)</button>,
  renderProfileHoursSummary: () => <section aria-label="Resumo de horas (slot)" />,
  renderProfileHoursCards: () => <section aria-label="Cards de horas (slot)" />,
  renderMemberHeaderTags: (memberId) => <li>Horas aprovadas (slot) {memberId}</li>,
  renderMemberActions: (member) => (
    <span>{`Ações do membro (slot) ${member.id} ${member.name}`}</span>
  ),
  renderMemberAssignments: (memberId) => (
    <section aria-label="Alocações em aulas (slot)">{memberId}</section>
  ),
  renderMemberEntries: (memberId) => (
    <section aria-label="Lançamentos de horas (slot)">{memberId}</section>
  ),
  renderMemberHoursBank: (memberId) => (
    <section aria-label="Banco de horas (slot)">{memberId}</section>
  ),
  renderMemberAttendance: (memberId) => <section aria-label="Presença (slot)">{memberId}</section>,
};

/** The stand-ins of "Meu perfil", by the names of the props of `ProfilePage`. */
export const STUB_PROFILE_PAGE_PROPS: ProfilePageProps = {
  renderActions: STUB_PEOPLE_SLOTS.renderProfileActions,
  renderHoursSummary: STUB_PEOPLE_SLOTS.renderProfileHoursSummary,
  renderHoursCards: STUB_PEOPLE_SLOTS.renderProfileHoursCards,
};

/** The routes of `people` with the stand-ins: what a test that is not about the other modules mounts. */
export const peopleRoutes = createPeopleRoutes(STUB_PEOPLE_SLOTS);
