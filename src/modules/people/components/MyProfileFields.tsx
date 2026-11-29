import type { ReactElement } from "react";
import { Controller, type Control } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { TextField } from "@shared/ui";

import { maskPhone } from "../lib/format";
import {
  MEMBER_LIMITS,
  type MyProfileFormFieldName,
  type MyProfileFormValues,
} from "../schemas/member.schema";
import { RequiredLabel } from "./RequiredLabel";
import { StateSelect } from "./StateSelect";

export interface MyProfileFieldsProps {
  control: Control<MyProfileFormValues>;
}

/**
 * The nine fields of Editar meus dados (GUS-182), in the two groups and in the order of Editar
 * membro, with its labels and messages: Informações pessoais (phone, personal e-mail, address, city,
 * state) and Dados acadêmicos e institucionais (institutional e-mail, course, semester, class). The
 * six fields the API never clears have the asterisk.
 */
export function MyProfileFields({ control }: MyProfileFieldsProps): ReactElement {
  const { t } = useTranslation("people");

  const errorText = (message: string | undefined) =>
    message ? t(`member.edit.errors.${message}`, MEMBER_LIMITS) : undefined;

  const textField = (
    name: Exclude<MyProfileFormFieldName, "state">,
    label: string,
    extra: {
      type?: "email";
      inputMode?: "numeric" | "tel";
      autoComplete?: string;
      description?: string;
      placeholder?: string;
      isRequired?: boolean;
      format?: (value: string) => string;
    } = {},
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          label={extra.isRequired ? <RequiredLabel>{label}</RequiredLabel> : label}
          type={extra.type}
          value={field.value}
          onChange={(value) => field.onChange(extra.format ? extra.format(value) : value)}
          onBlur={field.onBlur}
          name={field.name}
          inputRef={field.ref}
          inputMode={extra.inputMode}
          autoComplete={extra.autoComplete ?? "off"}
          description={extra.description}
          placeholder={extra.placeholder}
          isRequired={extra.isRequired}
          errorMessage={errorText(fieldState.error?.message)}
        />
      )}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className="mb-2 text-base font-semibold text-foreground">
          {t("member.edit.sections.personal")}
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {textField("phone", t("member.edit.fields.phone"), {
            inputMode: "tel",
            autoComplete: "tel",
            placeholder: t("member.edit.fields.phonePlaceholder"),
            isRequired: true,
            format: maskPhone,
          })}
          {textField("personalEmail", t("member.edit.fields.email"), {
            type: "email",
            autoComplete: "email",
            isRequired: true,
          })}
          <div className="sm:col-span-2">
            {textField("address", t("member.edit.fields.address"), {
              autoComplete: "street-address",
            })}
          </div>
          {textField("city", t("member.edit.fields.city"), { autoComplete: "address-level2" })}
          <Controller
            name="state"
            control={control}
            render={({ field, fieldState }) => (
              <StateSelect
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                name={field.name}
                triggerRef={field.ref}
                errorMessage={errorText(fieldState.error?.message)}
              />
            )}
          />
        </div>
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className="mb-2 text-base font-semibold text-foreground">
          {t("member.edit.sections.academic")}
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {textField("institutionalEmail", t("member.edit.fields.institutionalEmail"), {
            type: "email",
            isRequired: true,
          })}
          {textField("course", t("member.edit.fields.course"), { isRequired: true })}
          {textField("semester", t("member.edit.fields.semester"), {
            inputMode: "numeric",
            description: t("member.edit.fields.semesterHint", MEMBER_LIMITS),
            isRequired: true,
          })}
          {textField("className", t("member.edit.fields.className"), { isRequired: true })}
        </div>
      </fieldset>
    </div>
  );
}
