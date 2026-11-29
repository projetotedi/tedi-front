import { z } from "zod";

import {
  BrazilianState,
  type DeactivateMemberDto,
  type MemberDetailResponseDto,
  type MyProfileResponseDto,
  type UpdateMemberDto,
  type UpdateMyProfileDto,
} from "@api/generated/model";
import {
  deactivateMemberBodyNoteMax,
  deactivateMemberBodyReasonMax,
  updateMemberBodyAddressMax,
  updateMemberBodyCityMax,
  updateMemberBodyClassNameMax,
  updateMemberBodyCourseMax,
  updateMemberBodyEmailMax,
  updateMemberBodyInstitutionalEmailMax,
  updateMemberBodyMainFunctionMax,
  updateMemberBodyNameMax,
  updateMemberBodyRaMax,
  updateMemberBodySemesterMax,
  updateMemberBodyVolunteerTermUrlMax,
} from "@api/generated/zod/people/people";
import { isCalendarDate, isValidCpf } from "@modules/auth";

import { maskPhone } from "../lib/format";
import { isValidBirthDate, todayInSaoPaulo } from "../lib/student";

/** The limits of `UpdateMemberDto` and `DeactivateMemberDto`, which the messages also take. */
export const MEMBER_LIMITS = {
  nameMax: updateMemberBodyNameMax,
  emailMax: updateMemberBodyEmailMax,
  addressMax: updateMemberBodyAddressMax,
  cityMax: updateMemberBodyCityMax,
  raMax: updateMemberBodyRaMax,
  courseMax: updateMemberBodyCourseMax,
  semesterMin: 1,
  semesterMax: updateMemberBodySemesterMax,
  classNameMax: updateMemberBodyClassNameMax,
  institutionalEmailMax: updateMemberBodyInstitutionalEmailMax,
  mainFunctionMax: updateMemberBodyMainFunctionMax,
  volunteerTermUrlMax: updateMemberBodyVolunteerTermUrlMax,
  reasonMax: deactivateMemberBodyReasonMax,
  noteMax: deactivateMemberBodyNoteMax,
} as const;

/** The first day the API takes as the join or the exit date of a member. */
const MIN_PROJECT_DATE = "2000-01-01";

const PHONE_DIGITS = /^\d{10,13}$/;
const WHOLE_NUMBER = /^\d+$/;
const BRAZILIAN_STATES: readonly string[] = Object.values(BrazilianState);

const onlyDigits = (value: string) => value.replace(/\D/g, "");

/** A trimmed text, or `null` when nothing is left: how the API clears an optional field. */
function text(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** A real day from `MIN_PROJECT_DATE` up to today in America/Sao_Paulo, the rule of the API. */
function isProjectDate(value: string): boolean {
  return isCalendarDate(value) && value >= MIN_PROJECT_DATE && value <= todayInSaoPaulo();
}

/** The volunteer term is a link to the Drive, and the API takes only HTTPS. */
function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".");
  } catch {
    return false;
  }
}

const requiredText = (max: number, requiredMessage: string, maxMessage: string) =>
  z.string().trim().min(1, { message: requiredMessage, abort: true }).max(max, maxMessage);

const optionalText = (max: number, maxMessage: string) => z.string().trim().max(max, maxMessage);

/** An e-mail that may be left empty; when typed, it is checked as the required one. */
const optionalEmail = (max: number, invalidMessage: string) =>
  z
    .string()
    .trim()
    .max(max, { message: invalidMessage, abort: true })
    .refine((value) => value === "" || z.email().safeParse(value).success, invalidMessage);

const requiredEmail = (max: number, requiredMessage: string, invalidMessage: string) =>
  z
    .string()
    .trim()
    .min(1, { message: requiredMessage, abort: true })
    .max(max, { message: invalidMessage, abort: true })
    .pipe(z.email({ message: invalidMessage }));

/**
 * The volunteer term of Editar membro: optional here, required by `memberFormSchemaFor` for a member
 * who already has one (the API replaces the term, never erases it, QA of 28/11).
 */
const volunteerTermUrl = z
  .string()
  .trim()
  .max(MEMBER_LIMITS.volunteerTermUrlMax, { message: "volunteerTermUrlMax", abort: true })
  .refine((value) => value === "" || isHttpsUrl(value), "volunteerTermUrlInvalid");

/**
 * The form of Editar membro (GUS-148, GUS-194). The fields the API never clears are required; the
 * phone, the personal e-mail, the address, the city and the state can be emptied. The volunteer term is required at sign-up since
 * the QA of 28/11 and the API never erases it: a member who has one keeps the field required
 * (`memberFormSchemaFor`); a member without one (approved before the rule) can save the other
 * fields and leave it empty. The CPF starts empty because `GET /members/:id` only brings it masked
 * (RNF-14): it is checked, and sent, only when typed. The messages are keys of
 * `member.edit.errors`, which take `MEMBER_LIMITS`.
 */
export const memberFormSchema = z.object({
  name: requiredText(MEMBER_LIMITS.nameMax, "nameRequired", "nameMax"),
  birthDate: z
    .string()
    .min(1, { message: "birthDateRequired", abort: true })
    .refine((value) => isValidBirthDate(value), "birthDateInvalid"),
  // The phone and the personal e-mail are optional since the QA of 28/11: empty clears them.
  phone: z
    .string()
    .trim()
    .refine((value) => value === "" || PHONE_DIGITS.test(onlyDigits(value)), "phoneInvalid"),
  email: optionalEmail(MEMBER_LIMITS.emailMax, "emailInvalid"),
  cpf: z
    .string()
    .trim()
    .refine((value) => value === "" || isValidCpf(value), "cpfInvalid"),
  address: optionalText(MEMBER_LIMITS.addressMax, "addressMax"),
  city: optionalText(MEMBER_LIMITS.cityMax, "cityMax"),
  state: z.union([z.literal(""), z.enum(BrazilianState)], { error: "stateInvalid" }),
  ra: requiredText(MEMBER_LIMITS.raMax, "raRequired", "raMax"),
  institutionalEmail: requiredEmail(
    MEMBER_LIMITS.institutionalEmailMax,
    "institutionalEmailRequired",
    "institutionalEmailInvalid",
  ),
  course: requiredText(MEMBER_LIMITS.courseMax, "courseRequired", "courseMax"),
  semester: z
    .string()
    .trim()
    .min(1, { message: "semesterRequired", abort: true })
    .refine((value) => {
      const semester = Number(value);
      return (
        WHOLE_NUMBER.test(value) &&
        semester >= MEMBER_LIMITS.semesterMin &&
        semester <= MEMBER_LIMITS.semesterMax
      );
    }, "semesterInvalid"),
  className: requiredText(MEMBER_LIMITS.classNameMax, "classNameRequired", "classNameMax"),
  departmentId: z.string(),
  mainFunction: requiredText(
    MEMBER_LIMITS.mainFunctionMax,
    "mainFunctionRequired",
    "mainFunctionMax",
  ),
  joinedAt: z
    .string()
    .min(1, { message: "joinedAtRequired", abort: true })
    .refine(isProjectDate, "joinedAtInvalid"),
  volunteerTermUrl,
});

/** Whether Editar membro asks for the volunteer term: only when the member already has one. */
export function isVolunteerTermRequired(member: Pick<MemberDetailResponseDto, "volunteerTermUrl">) {
  return member.volunteerTermUrl !== null && member.volunteerTermUrl.trim() !== "";
}

/** The schema of Editar membro for this member: the term is required when she already has one. */
export function memberFormSchemaFor(member: Pick<MemberDetailResponseDto, "volunteerTermUrl">) {
  return isVolunteerTermRequired(member)
    ? memberFormSchema.extend({
        volunteerTermUrl: z
          .string()
          .trim()
          .min(1, { message: "volunteerTermUrlRequired", abort: true })
          .pipe(volunteerTermUrl),
      })
    : memberFormSchema;
}

export type MemberFormValues = z.infer<typeof memberFormSchema>;
export type MemberFormFieldName = keyof MemberFormValues;

/** The fields in the order of the form: the focus goes to the first one with an error. */
export const MEMBER_FORM_FIELDS: readonly MemberFormFieldName[] = [
  "name",
  "birthDate",
  "phone",
  "email",
  "cpf",
  "address",
  "city",
  "state",
  "ra",
  "institutionalEmail",
  "course",
  "semester",
  "className",
  "departmentId",
  "mainFunction",
  "joinedAt",
  "volunteerTermUrl",
];

function toStateValue(state: string | null): MemberFormValues["state"] {
  const upper = state?.toUpperCase() ?? "";
  return BRAZILIAN_STATES.includes(upper) ? (upper as BrazilianState) : "";
}

/** The member as the form shows it: `null` is the empty field and the phone is masked. */
export function toMemberFormValues(member: MemberDetailResponseDto): MemberFormValues {
  return {
    name: member.name,
    birthDate: member.birthDate ?? "",
    phone: maskPhone(member.phone ?? ""),
    email: member.email ?? "",
    cpf: "",
    address: member.address ?? "",
    city: member.city ?? "",
    state: toStateValue(member.state),
    ra: member.ra ?? "",
    institutionalEmail: member.institutionalEmail ?? "",
    course: member.course ?? "",
    semester: member.semester === null ? "" : String(member.semester),
    className: member.className ?? "",
    departmentId: member.department?.id ?? "",
    mainFunction: member.mainFunction ?? "",
    joinedAt: member.joinedAt ?? "",
    volunteerTermUrl: member.volunteerTermUrl ?? "",
  };
}

/**
 * The body the API takes: trimmed, the phone and the CPF in digits, the semester as a number and a
 * cleared optional field as `null`. The CPF, the department and the volunteer term are left out
 * while empty: the API never clears them (the term empty only gets here for a member who never had
 * one, see `memberFormSchemaFor`).
 */
function toBody(values: MemberFormValues): UpdateMemberDto {
  const cpf = onlyDigits(values.cpf);

  return {
    name: values.name.trim(),
    birthDate: values.birthDate,
    phone: text(onlyDigits(values.phone)),
    email: text(values.email),
    ...(cpf !== "" ? { cpf } : {}),
    address: text(values.address),
    city: text(values.city),
    state: values.state === "" ? null : values.state,
    ra: values.ra.trim(),
    institutionalEmail: values.institutionalEmail.trim(),
    course: values.course.trim(),
    semester: Number(values.semester),
    className: values.className.trim(),
    ...(values.departmentId !== "" ? { departmentId: values.departmentId } : {}),
    mainFunction: values.mainFunction.trim(),
    joinedAt: values.joinedAt,
    ...(text(values.volunteerTermUrl) !== null
      ? { volunteerTermUrl: values.volunteerTermUrl.trim() }
      : {}),
  };
}

/** The keys of `next` whose value is not the one of `before`: the API keeps an omitted field. */
function changedFields<Body extends object>(next: Body, before: Body): Partial<Body> {
  const changed: Partial<Body> = {};

  for (const key of Object.keys(next) as (keyof Body)[]) {
    if (next[key] !== before[key]) changed[key] = next[key];
  }
  return changed;
}

/**
 * Only what changed: the API keeps an omitted field and clears one sent as `null`. A typed CPF is
 * always sent, because the form never knows the one that is saved. An empty object means nothing
 * changed, and the form makes no request.
 */
export function toUpdateMemberBody(
  values: MemberFormValues,
  initial: MemberFormValues,
): UpdateMemberDto {
  return changedFields(toBody(values), toBody(initial));
}

const memberFields = memberFormSchema.shape;

/**
 * Editar meus dados (GUS-182): the nine fields `PATCH /members/me` takes, each one with the rule and
 * the message of the same field of Editar membro. The personal e-mail is `personalEmail`, the name
 * the API uses here (and in `details` of its 400 and 409). The limits are the ones of
 * `UpdateMyProfileDto`, which are the same numbers as `MEMBER_LIMITS` (a test checks it). Name, RA,
 * CPF, birth date, department, main function, join date and volunteer term are only changed by the
 * coordination, so they are not here.
 */
export const myProfileFormSchema = z.object({
  phone: memberFields.phone,
  personalEmail: memberFields.email,
  address: memberFields.address,
  city: memberFields.city,
  state: memberFields.state,
  institutionalEmail: memberFields.institutionalEmail,
  course: memberFields.course,
  semester: memberFields.semester,
  className: memberFields.className,
});

export type MyProfileFormValues = z.infer<typeof myProfileFormSchema>;
export type MyProfileFormFieldName = keyof MyProfileFormValues;

/** The profile as the form shows it: `null` is the empty field and the phone is masked. */
export function toMyProfileFormValues(profile: MyProfileResponseDto): MyProfileFormValues {
  return {
    phone: maskPhone(profile.phone ?? ""),
    personalEmail: profile.personalEmail ?? "",
    address: profile.address ?? "",
    city: profile.city ?? "",
    state: toStateValue(profile.state),
    institutionalEmail: profile.institutionalEmail ?? "",
    course: profile.course ?? "",
    semester: profile.semester === null ? "" : String(profile.semester),
    className: profile.className ?? "",
  };
}

/** The whole body of `PATCH /members/me`, in the same shapes as the one of Editar membro. */
function toMyProfileBody(values: MyProfileFormValues): UpdateMyProfileDto {
  return {
    phone: text(onlyDigits(values.phone)),
    personalEmail: text(values.personalEmail),
    address: text(values.address),
    city: text(values.city),
    state: values.state === "" ? null : values.state,
    institutionalEmail: values.institutionalEmail.trim(),
    course: values.course.trim(),
    semester: Number(values.semester),
    className: values.className.trim(),
  };
}

/**
 * Only what changed, as in Editar membro: the API keeps an omitted field and clears the phone, the
 * personal e-mail, the address, the city and the state sent as `null`. An empty object means
 * nothing changed: no request.
 */
export function toUpdateMyProfileBody(
  values: MyProfileFormValues,
  initial: MyProfileFormValues,
): UpdateMyProfileDto {
  return changedFields(toMyProfileBody(values), toMyProfileBody(initial));
}

/**
 * Inativar membro (GUS-149, GUS-194): the exit date (a real day from 2000-01-01 up to today, and not
 * before the member joined the project), the reason, required, and an optional note. The messages
 * are keys of `member.deactivate.errors`, which take `MEMBER_LIMITS`.
 */
export function createDeactivateMemberSchema(joinedAt: string | null) {
  return z.object({
    exitDate: z
      .string()
      .min(1, { message: "exitDateRequired", abort: true })
      .refine(isProjectDate, { message: "exitDateInvalid", abort: true })
      .refine((value) => joinedAt === null || value >= joinedAt, "exitDateBeforeJoinedAt"),
    reason: requiredText(MEMBER_LIMITS.reasonMax, "reasonRequired", "reasonMax"),
    note: optionalText(MEMBER_LIMITS.noteMax, "noteMax"),
  });
}

export type DeactivateMemberFormValues = z.infer<ReturnType<typeof createDeactivateMemberSchema>>;
export type DeactivateMemberFieldName = keyof DeactivateMemberFormValues;

/** The fields in the order of the dialog: the focus goes to the first one with an error. */
export const DEACTIVATE_MEMBER_FIELDS: readonly DeactivateMemberFieldName[] = [
  "exitDate",
  "reason",
  "note",
];

/** The exit date starts on today, the most common case. */
export function emptyDeactivateMemberValues(): DeactivateMemberFormValues {
  return { exitDate: todayInSaoPaulo(), reason: "", note: "" };
}

/** The body of `PATCH /members/:id/deactivate`: trimmed, and without the note when it is empty. */
export function toDeactivateMemberBody(values: DeactivateMemberFormValues): DeactivateMemberDto {
  const note = values.note.trim();
  return {
    exitDate: values.exitDate,
    reason: values.reason.trim(),
    ...(note !== "" ? { note } : {}),
  };
}
