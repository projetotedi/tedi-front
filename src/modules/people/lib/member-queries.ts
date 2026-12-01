import type { QueryClient } from "@tanstack/react-query";

import { getMeQueryKey } from "@api/generated";
import type { MyProfileResponseDto } from "@api/generated/model";
import { getGetMemberQueryKey, getGetMyProfileQueryKey } from "@api/generated/people/people";
import { invalidateAccessList } from "@modules/auth";

/**
 * After a member is edited, deactivated or gets another access profile: the record of the member
 * (`getMember`) and every cached page of `listMembers` and `listAccess`. `listMembers` is also the
 * list that Nova alocação offers (`status=active`), so a deactivated member leaves it at once.
 */
export async function invalidateAfterMemberChanged(
  queryClient: QueryClient,
  memberId: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetMemberQueryKey(memberId) }),
    invalidateAccessList(queryClient),
  ]);
}

/**
 * After Editar meus dados (GUS-182). The answer of `PATCH /members/me` is the profile read after
 * the write, the same as `GET /members/me`, so it becomes the cached profile and "Meu perfil" shows
 * it at once, with no request. Of the nine fields, only the personal e-mail is in the session too
 * (`email` of `GET /auth/me`): the session is read again only when it changed.
 */
export function applyMyProfileUpdate(
  queryClient: QueryClient,
  profile: MyProfileResponseDto,
  { emailChanged }: { emailChanged: boolean },
): void {
  queryClient.setQueryData(getGetMyProfileQueryKey(), profile);
  if (emailChanged) void queryClient.invalidateQueries({ queryKey: getMeQueryKey() });
}
