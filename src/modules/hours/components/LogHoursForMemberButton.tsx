import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useAuth, useCan } from "@modules/auth";
import { Button } from "@shared/ui";

import { LogHoursDialog, type LogHoursMember } from "./LogHoursDialog";

export interface LogHoursForMemberButtonProps {
  /** The member whose hours are logged, as the screen that draws the button knows her. */
  member: LogHoursMember;
}

/**
 * "+ Lançar horas" on behalf of a member (her sheet and her view in Banco de horas): opens
 * `LogHoursDialog` for that member. It is drawn only for who may log for others
 * (`hours.logForOthers`: the director for the members of her department, the coordination for
 * anyone) and for nobody else, not even disabled; whether this member is in the department of the
 * director is for the API to say (403 `FORBIDDEN_SCOPE`, which the dialog tells). It is not drawn
 * for the person signed in either, on her own sheet or her own view: the API refuses to log on
 * behalf of oneself (400 `SELF_ON_BEHALF_NOT_ALLOWED`), and her own hours go by "+ Lançar horas" of
 * "Meu perfil". The sheet of a member draws it by the slot of `people`, and the view of the member
 * in Banco de horas next to the export, both only once the member was read (GUS-192).
 */
export function LogHoursForMemberButton({
  member,
}: LogHoursForMemberButtonProps): ReactElement | null {
  const { t } = useTranslation("hours");
  const canLogForOthers = useCan("hours.logForOthers");
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  if (!canLogForOthers || member.id === user?.id) return null;

  return (
    <>
      <Button variant="secondary" onPress={() => setIsOpen(true)}>
        <span aria-hidden="true">+</span> {t("logHours.open")}
      </Button>
      {isOpen ? <LogHoursDialog member={member} onClose={() => setIsOpen(false)} /> : null}
    </>
  );
}
