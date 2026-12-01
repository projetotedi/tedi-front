import { MemberAssignmentsCard, NewAssignmentButton } from "@modules/assignments";
import { MemberAttendanceCard } from "@modules/attendance";
import {
  LogHoursButton,
  LogHoursForMemberButton,
  MemberApprovedHoursTag,
  MemberBankCard,
  MemberEntriesCard,
  MyCategoryHoursCard,
  MyEntriesCard,
  MyHoursSummary,
} from "@modules/hours";
import type { PeopleRouteSlots } from "@modules/people";

/**
 * O que as telas do `people` pedem a outros módulos. `people` não importa `hours`, `assignments`
 * nem `attendance` (módulo é caixa fechada, e pelo domínio o lançamento de horas, a alocação e a
 * presença pertencem à pessoa), então o que as telas dele mostram que é de outro módulo chega por
 * slot, e quem compõe é o `app/`, o único lugar que conhece todos:
 *
 * - no Meu perfil, do `hours`: "+ Lançar horas" (GUS-163), no cabeçalho, depois de "Editar meus
 *   dados"; os quatro números das horas, entre o cabeçalho e as colunas; e os cards "Meus
 *   lançamentos" e "Horas por categoria", no topo da coluna principal;
 * - na ficha do membro (GUS-188), pelo id dele: a tag "Nh aprovadas" do `hours`, depois do
 *   departamento; "Alocações em aulas" do `assignments` e "Lançamentos de horas" do `hours`, na
 *   coluna principal; "Banco de horas" do `hours` e "Presença" do `attendance`, na lateral;
 * - no cabeçalho da ficha do membro (GUS-192), depois de "Editar membro", na ordem do Figma: "+ Lançar
 *   horas" do `hours` (só com `hours.logForOthers`, e nunca na própria ficha de quem está logado) e
 *   "+ Nova alocação" do `assignments` (só com `assignments.create`, e só para membro ativo: a API
 *   recusa o inativo com 409 `MEMBER_INACTIVE`, GUS-204), os dois com o membro fixo. Só são pedidos depois que o membro foi lido:
 *   para a diretora, um membro de outro departamento é o 403 `FORBIDDEN_SCOPE` da ficha, e aí não
 *   aparece botão nenhum.
 *
 * Cada peça faz a própria consulta, então a falha de uma aparece só nela.
 */
export const peopleRouteSlots: PeopleRouteSlots = {
  renderProfileActions: () => <LogHoursButton />,
  renderProfileHoursSummary: () => <MyHoursSummary />,
  renderProfileHoursCards: () => (
    <>
      <MyEntriesCard />
      <MyCategoryHoursCard />
    </>
  ),
  renderMemberHeaderTags: (memberId) => <MemberApprovedHoursTag memberId={memberId} />,
  renderMemberActions: (member) => (
    <>
      <LogHoursForMemberButton member={member} />
      {member.active ? <NewAssignmentButton member={{ id: member.id, name: member.name }} /> : null}
    </>
  ),
  renderMemberAssignments: (memberId) => <MemberAssignmentsCard memberId={memberId} />,
  renderMemberEntries: (memberId) => <MemberEntriesCard memberId={memberId} />,
  renderMemberHoursBank: (memberId) => <MemberBankCard memberId={memberId} />,
  renderMemberAttendance: (memberId) => <MemberAttendanceCard memberId={memberId} />,
};
