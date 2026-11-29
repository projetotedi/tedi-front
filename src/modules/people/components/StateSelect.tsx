import type { ReactElement, Ref } from "react";
import { useTranslation } from "react-i18next";

import { BrazilianState } from "@api/generated/model";
import { Select } from "@shared/ui";

/** The option that clears the state: the API takes `null` for it. */
const NO_STATE = "none";
const STATES = Object.values(BrazilianState).sort();

export interface StateSelectProps {
  /** The UF, or `""` when none is chosen. */
  value: BrazilianState | "";
  onChange: (value: BrazilianState | "") => void;
  onBlur?: () => void;
  name?: string;
  triggerRef?: Ref<HTMLButtonElement>;
  errorMessage?: string;
}

/**
 * The state (UF) of the address, in Editar membro and in Editar meus dados: the 27 UFs in
 * alphabetical order and "Não informar", which clears it.
 */
export function StateSelect({
  value,
  onChange,
  onBlur,
  name,
  triggerRef,
  errorMessage,
}: StateSelectProps): ReactElement {
  const { t } = useTranslation("people");

  const options = [
    { id: NO_STATE, label: t("member.edit.fields.noState") },
    ...STATES.map((state) => ({ id: state, label: state })),
  ];

  return (
    <Select
      label={t("member.edit.fields.state")}
      placeholder={t("member.edit.fields.statePlaceholder")}
      options={options}
      value={value === "" ? null : value}
      onChange={(id) => onChange(id === NO_STATE ? "" : (id as BrazilianState))}
      onBlur={onBlur}
      name={name}
      triggerRef={triggerRef}
      errorMessage={errorMessage}
    />
  );
}
