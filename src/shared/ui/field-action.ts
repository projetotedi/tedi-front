/**
 * The button at the end of a field (the eye of the password, the calendar of a date). It keeps the
 * 44px of the touch target, the whole height of the field, but draws nothing of its own: the gray of
 * hover and press and the ring of the keyboard focus go on the 32px circle inside it
 * (`FIELD_ACTION_VISUAL_CLASS`), 6px away from the border of the field. The icon is 20px.
 */
export const FIELD_ACTION_CLASS =
  "group [--button-bg-hover:transparent] [--button-bg-pressed:transparent] focus-visible:[box-shadow:none] data-[focus-visible=true]:[box-shadow:none]";

export const FIELD_ACTION_VISUAL_CLASS =
  "flex size-8 items-center justify-center rounded-full transition-colors group-data-[hovered=true]:bg-default group-data-[pressed=true]:bg-default group-data-[focus-visible=true]:ring-2 group-data-[focus-visible=true]:ring-focus";

/** The size of the icon inside the circle (HeroUI draws the icons of buttons at 16px). */
export const FIELD_ACTION_ICON_CLASS = "size-5";
