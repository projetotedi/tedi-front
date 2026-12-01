import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useRef, useState, type ReactElement } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import type { MyProfileResponseDto } from "@api/generated/model";
import { useUpdateMyProfile } from "@api/generated/people/people";
import { ActionError } from "@modules/auth";
import { Button, Dialog, toast } from "@shared/ui";

import { toUpdateMyProfileError } from "../lib/member-errors";
import { applyMyProfileUpdate } from "../lib/member-queries";
import {
  myProfileFormSchema,
  toMyProfileFormValues,
  toUpdateMyProfileBody,
  type MyProfileFormValues,
} from "../schemas/member.schema";
import { MyProfileFields } from "./MyProfileFields";

export interface EditMyProfileDialogProps {
  /** The profile on the screen, as `GET /members/me` answered it. */
  profile: MyProfileResponseDto;
  onClose: () => void;
}

/**
 * Editar meus dados (GUS-182; Figma "Meu perfil · modal Editar meus dados"), opened from the header
 * of "Meu perfil". The person changes her own contact and academic data, the nine fields of
 * `PATCH /members/me` (GUS-176); what only the coordination changes is said in the description.
 * Salvar alterações sends only what changed (with nothing changed it only closes), keeps the
 * answer as the profile of the screen and closes with a toast. A field the API refuses (the
 * personal e-mail of another person, a 400) gets its message and the focus; any other refusal is an
 * alert above the form, and the dialog stays open with what was typed.
 */
export function EditMyProfileDialog({ profile, onClose }: EditMyProfileDialogProps): ReactElement {
  const { t } = useTranslation("people");
  const queryClient = useQueryClient();
  const formId = useId();
  const inFlightRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const initialValues = useMemo(() => toMyProfileFormValues(profile), [profile]);
  const { control, handleSubmit, setError } = useForm<MyProfileFormValues>({
    resolver: zodResolver(myProfileFormSchema),
    defaultValues: initialValues,
  });

  const updateMyProfile = useUpdateMyProfile();
  const isSaving = updateMyProfile.isPending;

  function showError(error: unknown) {
    const result = toUpdateMyProfileError(error);
    if (result.kind !== "fields") {
      setActionError(t(`profile.edit.actionErrors.${result.kind}`));
      return;
    }
    result.fields.forEach(({ name, message }, index) =>
      setError(name, { type: "server", message }, { shouldFocus: index === 0 }),
    );
  }

  async function save(values: MyProfileFormValues) {
    if (inFlightRef.current) return;
    const body = toUpdateMyProfileBody(values, initialValues);
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }

    inFlightRef.current = true;
    setActionError(null);
    try {
      const updated = await updateMyProfile.mutateAsync({ data: body });
      applyMyProfileUpdate(queryClient, updated, { emailChanged: "personalEmail" in body });
      toast.success(t("profile.edit.saved"));
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      inFlightRef.current = false;
    }
  }

  return (
    <Dialog
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      size="wide"
      title={t("profile.edit.title")}
      description={t("profile.edit.description")}
      closeLabel={t("profile.edit.close")}
      isDismissable={!isSaving}
      footer={
        <>
          <Button variant="secondary" isDisabled={isSaving} onPress={onClose}>
            {t("profile.edit.cancel")}
          </Button>
          <Button type="submit" form={formId} isLoading={isSaving}>
            {isSaving ? t("profile.edit.saving") : t("profile.edit.save")}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        aria-busy={isSaving}
        onSubmit={(event) => void handleSubmit(save)(event)}
        className="flex flex-col gap-4 pt-2"
      >
        <ActionError message={actionError} />
        <MyProfileFields control={control} />
      </form>
    </Dialog>
  );
}
