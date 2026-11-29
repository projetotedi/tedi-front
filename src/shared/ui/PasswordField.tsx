import { useState } from "react";

import { Button } from "./Button";
import { TextField, type TextFieldProps } from "./TextField";

export interface PasswordFieldProps extends Omit<TextFieldProps, "type" | "endContent"> {
  showLabel: string;
  hideLabel: string;
}

/**
 * The button keeps the 44px of the touch target, the whole height of the field, but draws nothing of
 * its own: the gray of hover and press and the ring of the keyboard focus go on a 32px circle inside
 * it, 6px away from the border of the field.
 */
const TOGGLE_CLASS =
  "group [--button-bg-hover:transparent] [--button-bg-pressed:transparent] focus-visible:[box-shadow:none] data-[focus-visible=true]:[box-shadow:none]";
const TOGGLE_VISUAL_CLASS =
  "flex size-8 items-center justify-center rounded-full transition-colors group-data-[hovered=true]:bg-default group-data-[pressed=true]:bg-default group-data-[focus-visible=true]:ring-2 group-data-[focus-visible=true]:ring-focus";

export function PasswordField({ showLabel, hideLabel, ...fieldProps }: PasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <TextField
      {...fieldProps}
      type={isVisible ? "text" : "password"}
      endContent={
        <Button
          type="button"
          isIconOnly
          variant="ghost"
          className={TOGGLE_CLASS}
          aria-label={isVisible ? hideLabel : showLabel}
          isDisabled={fieldProps.isDisabled}
          onPress={() => setIsVisible((visible) => !visible)}
        >
          <span data-slot="toggle-visual" className={TOGGLE_VISUAL_CLASS}>
            {isVisible ? <EyeOffIcon /> : <EyeIcon />}
          </span>
        </Button>
      }
    />
  );
}

const ICON_PROPS = {
  "aria-hidden": true,
  focusable: false,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  // 20px dentro do círculo de 32px (o HeroUI reduz svgs de botão para 16px).
  className: "size-5",
} as const;

function EyeIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M4 4l16 16" />
    </svg>
  );
}
