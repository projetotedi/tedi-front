import { Modal } from "@heroui/react";
import { useId, type ReactElement, type ReactNode } from "react";

export interface DialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  description?: ReactNode;
  closeLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  isDismissable?: boolean;
  /** `default` 640px, `wide` 800px (listas), `extraWide` 1040px (edição em duas colunas), `table` 1128px (a table of many columns, with no sideways scroll), `fullscreen` the whole screen (a form on a phone: the body scrolls and the footer stays at the bottom). */
  size?: "default" | "wide" | "extraWide" | "table" | "fullscreen";
  /**
   * The id (or ids, separated by spaces) of what in the body also describes the dialog, read when it
   * opens, after the `description`. For a notice that has to sit in the body, under the title.
   */
  "aria-describedby"?: string;
}

const SIZE_CLASSES = {
  default: "max-w-160",
  wide: "max-w-200",
  extraWide: "max-w-260",
  table: "max-w-282",
  fullscreen: "max-w-none",
} as const satisfies Record<NonNullable<DialogProps["size"]>, string>;

/**
 * The X: a 44px touch target (`size-11`) with no background of its own, drawn as a 32px circle
 * (`before:inset-1.5`) that lines up with the header (24px from the top and from the side, as the
 * padding of the dialog). The circle sits under the icon because the button isolates its stacking.
 */
const CLOSE_TRIGGER_CLASSES =
  "end-4.5 top-4.5 size-11 rounded-full bg-transparent before:absolute before:inset-1.5 before:-z-10 before:rounded-full before:bg-default hover:before:bg-default-hover";

/**
 * The header as tall as the circle of the X (`min-h-8`), with the title in its middle, so the body,
 * the only part that scrolls, starts below the X; `pe-11` keeps the title 12px away from it.
 */
const HEADER_CLASSES = "min-h-8 justify-center pe-11";

/** The description sits between the header and the body: `mb-2` is the gap the header leaves. */
const DESCRIPTION_CLASSES = "mb-2 text-base text-muted";

/**
 * The body is the only part that scrolls (the header, the description and the footer stay). Its end
 * side reaches into the padding of the dialog (`-me-4 pe-4`), so the scrollbar runs in that gutter,
 * away from the fields, and the fields still end where the header and the footer do.
 */
const BODY_CLASSES = "-me-4 pe-4";

export function Dialog({
  isOpen,
  onOpenChange,
  title,
  description,
  closeLabel,
  children,
  footer,
  isDismissable = true,
  size = "default",
  "aria-describedby": ariaDescribedBy,
}: DialogProps): ReactElement {
  const descriptionId = useId();
  const describedBy = [description ? descriptionId : undefined, ariaDescribedBy].filter(
    (id): id is string => id !== undefined && id !== "",
  );

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={false}
      isKeyboardDismissDisabled={!isDismissable}
    >
      {/* O HeroUI ajusta o container ao conteúdo (`sm:w-fit`) e limita o diálogo a 448px: `sm:w-full` e `max-w-160` dão os 640px. */}
      <Modal.Container
        placement="center"
        className="sm:w-full"
        size={size === "fullscreen" ? "full" : undefined}
      >
        <Modal.Dialog
          className={SIZE_CLASSES[size]}
          aria-describedby={describedBy.length === 0 ? undefined : describedBy.join(" ")}
        >
          <Modal.CloseTrigger
            aria-label={closeLabel}
            className={CLOSE_TRIGGER_CLASSES}
            isDisabled={!isDismissable}
          />
          <Modal.Header className={HEADER_CLASSES}>
            <Modal.Heading>{title}</Modal.Heading>
          </Modal.Header>
          {description ? (
            <p id={descriptionId} className={DESCRIPTION_CLASSES}>
              {description}
            </p>
          ) : null}
          <Modal.Body className={BODY_CLASSES}>{children}</Modal.Body>
          {footer ? <Modal.Footer>{footer}</Modal.Footer> : null}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
