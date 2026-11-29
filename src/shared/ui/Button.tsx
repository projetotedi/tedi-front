import { Button as HeroButton, Spinner, type ButtonProps as HeroButtonProps } from "@heroui/react";

export type ButtonProps = Omit<HeroButtonProps, "className" | "isPending"> & {
  className?: string;
  isLoading?: boolean;
  /**
   * While loading, the spinner goes over the content instead of beside it: the content stays,
   * invisible and still the accessible name, so the button keeps its width and nothing around it
   * moves. For a button whose label does not change while it loads; without it, the spinner comes
   * before the label, which a progress label ("Salvando…") needs to be read.
   */
  keepWidthWhileLoading?: boolean;
};

export function Button({
  className = "",
  isLoading = false,
  keepWidthWhileLoading = false,
  isIconOnly,
  children,
  ...props
}: ButtonProps) {
  const classes = [
    "min-h-11 text-base",
    isIconOnly ? "min-w-11" : "",
    // O estado pendente do HeroUI usa `aria-disabled`, que aplica o esmaecimento de desabilitado.
    // Enquanto carrega o botão precisa continuar legível (texto branco sobre azul, 4,5:1).
    isLoading ? "opacity-100" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <HeroButton {...props} isIconOnly={isIconOnly} isPending={isLoading} className={classes}>
      {(renderProps) => {
        const content = typeof children === "function" ? children(renderProps) : children;
        if (!isLoading) return content;

        if (keepWidthWhileLoading) {
          return (
            <>
              {/* The same row as the button (`gap-2`), so the width is the one it had. */}
              <span className="inline-flex items-center gap-2 opacity-0">{content}</span>
              <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                <Spinner size="sm" color="current" />
              </span>
            </>
          );
        }

        return (
          <>
            <Spinner aria-hidden="true" size="sm" color="current" />
            {content}
          </>
        );
      }}
    </HeroButton>
  );
}
