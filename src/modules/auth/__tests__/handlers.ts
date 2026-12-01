import { http, HttpResponse } from "msw";

import {
  InviteListItemDtoStatus,
  InviteType,
  MemberRegistrationStatus,
  MemberStatus,
  type AcceptInviteDto,
  type AccessResponseDto,
  type ApiFieldErrorDto,
  type CreateInviteDto,
  type CreateInviteResponseDto,
  type DepartmentResponseDto,
  type InviteListItemDto,
  type InviteResponseDto,
  type ListMembers200,
  type LoginDto,
  type MemberListItemResponseDto,
  type MeResponseDto,
  type PasswordResetResponseDto,
  type UpdateAccessEnabledDto,
  type UpdateAccessRoleDto,
} from "@api/generated/model";
import { Role } from "@shared/lib/role";

import { PERMISSIONS_BY_ROLE } from "./fixtures/permissions";

/**
 * Handlers MSW escritos à mão sobre o contrato real (GET /auth/me, POST /auth/login,
 * POST /auth/logout, GET /auth/invites/:token, POST /auth/invites/accept).
 * `buildInvite` devolve `person: null` (tipo access); o tipo password_reset leva `{ name, ra }`.
 * Path com curinga de prefixo (ver http.get abaixo) porque http-client.ts prefixa a URL
 * com VITE_API_URL em runtime — o teste não precisa saber qual é o prefixo.
 */

export function buildMeUser(overrides: Partial<MeResponseDto> = {}): MeResponseDto {
  const role = overrides.role ?? Role.coordinator;
  return {
    id: "01952ef7-0000-7000-8000-000000000001",
    name: "Ana Coordenadora",
    // ra/email saem tipados como objeto pelo Orval (wart do MeResponseDto do back — ver
    // risco 10 do plano de GUS-83); este card só usa id/name/role, então ficam null aqui.
    ra: null,
    email: null,
    role,
    permissions: PERMISSIONS_BY_ROLE[role],
    mustChangePassword: false,
    ...overrides,
  };
}

interface MeHandlerOptions {
  /** null = 401 (anônimo). */
  user?: MeResponseDto | null;
  /**
   * API fora, e vale mais que `user`: "network" faz o fetch rejeitar (TypeError); um número é esse
   * status devolvido (500 do proxy do Vite, 502/503/504 do Vercel).
   */
  failure?: "network" | number;
  /** Segura a resposta até a promessa resolver. */
  delay?: Promise<void>;
  onCall?: () => void;
}

export function meHandler({ user = buildMeUser(), failure, delay, onCall }: MeHandlerOptions = {}) {
  return http.get("*/auth/me", async () => {
    onCall?.();
    if (delay) await delay;

    if (failure === "network") return HttpResponse.error();
    if (failure !== undefined) {
      return HttpResponse.json(
        { statusCode: failure, message: "Service unavailable" },
        { status: failure },
      );
    }
    if (!user) {
      return HttpResponse.json({ statusCode: 401, message: "Unauthorized" }, { status: 401 });
    }
    return HttpResponse.json(user);
  });
}

export function logoutHandler(onCall?: () => void) {
  return http.post("*/auth/logout", () => {
    onCall?.();
    return new HttpResponse(null, { status: 204 });
  });
}

interface LoginHandlerOptions {
  user?: MeResponseDto;
  error?: { statusCode: number; error: string; message?: string };
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (body: LoginDto) => void;
}

export function loginHandler({
  user = buildMeUser(),
  error,
  networkError = false,
  delay,
  onCall,
}: LoginHandlerOptions = {}) {
  return http.post("*/auth/login", async ({ request }) => {
    onCall?.((await request.json()) as LoginDto);
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) {
      return HttpResponse.json(
        { statusCode: error.statusCode, error: error.error, message: error.message ?? error.error },
        { status: error.statusCode },
      );
    }
    return HttpResponse.json(user);
  });
}

export interface ApiErrorOptions {
  statusCode: number;
  error: string;
  message?: string;
  /** Os campos do 400 VALIDATION_FAILED, em notação de ponto (`registration.cpf`). */
  details?: ApiFieldErrorDto[];
}

function apiErrorResponse({ statusCode, error, message, details }: ApiErrorOptions) {
  return HttpResponse.json(
    { statusCode, error, message: message ?? error, ...(details ? { details } : {}) },
    { status: statusCode },
  );
}

/** O 400 VALIDATION_FAILED do aceite: cada nome é o caminho que o back devolve, como `registration.cpf`. */
export function validationFailed(...fields: string[]): ApiErrorOptions {
  return {
    statusCode: 400,
    error: "VALIDATION_FAILED",
    message: "Bad request.",
    details: fields.map((field) => ({ field, message: `${field} is invalid` })),
  };
}

/** Os departamentos que o convite oferece, na ordem de nome em que o back os devolve. */
export const DEPARTMENTS: DepartmentResponseDto[] = [
  { id: "01999a3e-1111-7000-8000-000000000001", name: "Pedagogia" },
  { id: "01999a3e-1111-7000-8000-000000000002", name: "Tecnologia" },
];

export function buildInvite(overrides: Partial<InviteResponseDto> = {}): InviteResponseDto {
  return {
    type: InviteType.access,
    role: Role.member,
    expiresAt: "2026-09-22T12:00:00.000Z",
    person: null,
    departments: [],
    ...overrides,
  };
}

interface GetInviteHandlerOptions {
  invite?: InviteResponseDto;
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (token: string) => void;
}

export function getInviteHandler({
  invite = buildInvite(),
  error,
  networkError = false,
  delay,
  onCall,
}: GetInviteHandlerOptions = {}) {
  return http.get("*/auth/invites/:token", async ({ params }) => {
    onCall?.(String(params.token));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(invite);
  });
}

interface AcceptInviteHandlerOptions {
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (body: AcceptInviteDto) => void;
}

export function acceptInviteHandler({
  error,
  networkError = false,
  delay,
  onCall,
}: AcceptInviteHandlerOptions = {}) {
  return http.post("*/auth/invites/accept", async ({ request }) => {
    onCall?.((await request.json()) as AcceptInviteDto);
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return new HttpResponse(null, { status: 204 });
  });
}

export const MEMBER_DEPARTMENT = {
  id: "01952ef7-0000-7000-8000-0000000000d1",
  name: "Pedagogia",
} as const;

/** A member of the list as `GET /members` returns it: approved, in the project, with department and function. */
export function buildMember(
  overrides: Partial<MemberListItemResponseDto> = {},
): MemberListItemResponseDto {
  return {
    id: "01952ef7-0000-7000-8000-000000000010",
    name: "Ana Coordenadora",
    ra: "2024RA0001",
    role: Role.coordinator,
    accessEnabled: true,
    department: MEMBER_DEPARTMENT,
    mainFunction: "Monitora",
    joinedAt: "2025-03-01",
    registrationStatus: MemberRegistrationStatus.approved,
    status: MemberStatus.active,
    exitDate: null,
    exitReason: null,
    ...overrides,
  };
}

interface ListMembersHandlerOptions {
  data?: MemberListItemResponseDto[];
  total?: number;
  page?: number;
  limit?: number;
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (params: URLSearchParams) => void;
}

// Exact path "members": not to be confused with GET /members/me (the profile of the user).
export function listMembersHandler({
  data = [buildMember()],
  total,
  page = 1,
  limit = 12,
  error,
  networkError = false,
  delay,
  onCall,
}: ListMembersHandlerOptions = {}) {
  return http.get("*/members", async ({ request }) => {
    onCall?.(new URL(request.url).searchParams);
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    const body: ListMembers200 = { data, page, limit, total: total ?? data.length };
    return HttpResponse.json(body);
  });
}

export function buildInviteListItem(overrides: Partial<InviteListItemDto> = {}): InviteListItemDto {
  return {
    id: "01952ef7-0000-7000-8000-000000000020",
    type: InviteType.access,
    role: Role.member,
    status: InviteListItemDtoStatus.pending,
    createdAt: "2026-09-22T12:00:00.000Z",
    expiresAt: "2026-09-24T12:00:00.000Z",
    ...overrides,
  };
}

interface ListInvitesHandlerOptions {
  data?: InviteListItemDto[];
  error?: ApiErrorOptions;
  onCall?: (params: URLSearchParams) => void;
}

export function listInvitesHandler({ data = [], error, onCall }: ListInvitesHandlerOptions = {}) {
  return http.get("*/invites", ({ request }) => {
    onCall?.(new URL(request.url).searchParams);

    if (error) return apiErrorResponse(error);
    return HttpResponse.json(data);
  });
}

export function buildCreateInviteResponse(
  overrides: Partial<CreateInviteResponseDto> = {},
): CreateInviteResponseDto {
  return {
    id: "01952ef7-0000-7000-8000-000000000099",
    role: Role.member,
    expiresAt: "2026-09-24T12:00:00.000Z",
    url: "https://tedi.example/invite?token=plain-text-token",
    ...overrides,
  };
}

interface CreateInviteHandlerOptions {
  response?: CreateInviteResponseDto;
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (body: CreateInviteDto) => void;
}

// Path exato "invites" (POST): não confundir com o GET de um convite por token nem com /accept.
export function createInviteHandler({
  response = buildCreateInviteResponse(),
  error,
  networkError = false,
  delay,
  onCall,
}: CreateInviteHandlerOptions = {}) {
  return http.post("*/invites", async ({ request }) => {
    onCall?.((await request.json()) as CreateInviteDto);
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

type AccessOverrides = Omit<Partial<AccessResponseDto>, "ra" | "email"> & {
  ra?: string | null;
  email?: string | null;
};

export function buildAccess(overrides: AccessOverrides = {}): AccessResponseDto {
  const { ra = "2024RA0001", email = "ana@example.com", ...rest } = overrides;
  return {
    id: "01952ef7-0000-7000-8000-000000000010",
    name: "Ana Coordenadora",
    ra: ra as unknown as AccessResponseDto["ra"],
    email: email as unknown as AccessResponseDto["email"],
    role: Role.coordinator,
    accessEnabled: true,
    ...rest,
  };
}

interface UpdateAccessHandlerOptions<Body> {
  /** A pessoa que o back devolve, já com o campo alterado pelo corpo; sem ela, uma pessoa padrão com o `id` da rota. */
  person?: AccessResponseDto;
  /** Resposta do PATCH pronta, no lugar da montada a partir de `person`. */
  response?: AccessResponseDto;
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (id: string, body: Body) => void;
}

// PATCH /access/:id/role (perfil). Não confundir com GET /access (lista) nem com /enabled.
export function updateAccessRoleHandler({
  person,
  response,
  error,
  networkError = false,
  delay,
  onCall,
}: UpdateAccessHandlerOptions<UpdateAccessRoleDto> = {}) {
  return http.patch("*/access/:id/role", async ({ params, request }) => {
    const id = String(params.id);
    const body = (await request.json()) as UpdateAccessRoleDto;
    onCall?.(id, body);
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response ?? { ...(person ?? buildAccess({ id })), role: body.role });
  });
}

// PATCH /access/:id/enabled (ativar/desativar o acesso).
export function updateAccessEnabledHandler({
  person,
  response,
  error,
  networkError = false,
  delay,
  onCall,
}: UpdateAccessHandlerOptions<UpdateAccessEnabledDto> = {}) {
  return http.patch("*/access/:id/enabled", async ({ params, request }) => {
    const id = String(params.id);
    const body = (await request.json()) as UpdateAccessEnabledDto;
    onCall?.(id, body);
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(
      response ?? { ...(person ?? buildAccess({ id })), accessEnabled: body.enabled },
    );
  });
}

export function buildPasswordResetResponse(
  overrides: Partial<PasswordResetResponseDto> = {},
): PasswordResetResponseDto {
  return {
    expiresAt: "2026-09-24T12:00:00.000Z",
    url: "https://tedi.example/reset-password?token=plain-text-reset-token",
    ...overrides,
  };
}

interface CreatePasswordResetHandlerOptions {
  response?: PasswordResetResponseDto;
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (id: string) => void;
}

// POST /access/:id/password-reset → 201 { url, expiresAt }.
export function createPasswordResetHandler({
  response = buildPasswordResetResponse(),
  error,
  networkError = false,
  delay,
  onCall,
}: CreatePasswordResetHandlerOptions = {}) {
  return http.post("*/access/:id/password-reset", async ({ params }) => {
    onCall?.(String(params.id));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

interface RevokeInviteHandlerOptions {
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (id: string) => void;
}

// DELETE /invites/:id → 204.
export function revokeInviteHandler({
  error,
  networkError = false,
  delay,
  onCall,
}: RevokeInviteHandlerOptions = {}) {
  return http.delete("*/invites/:id", async ({ params }) => {
    onCall?.(String(params.id));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return new HttpResponse(null, { status: 204 });
  });
}
