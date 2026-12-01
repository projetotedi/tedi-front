import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { getGetMemberHoursQueryKey } from "@api/generated/hours/hours";

import { MemberApprovedHoursTag } from "../components/MemberApprovedHoursTag";
import { BEATRIZ_ID, buildSummary, memberHoursHandler } from "./entries-handlers";
import {
  createDeferred,
  renderWithProviders,
  server,
  sessionUserWith,
  setupHoursEntriesTestServer,
} from "./entries-test-utils";

setupHoursEntriesTestServer();

const SHEET_KEY = getGetMemberHoursQueryKey(BEATRIZ_ID, { limit: 5 });

/** The tag inside a list of tags, as the header of the sheet draws it. */
function renderTag(options: Parameters<typeof renderWithProviders>[1] = {}) {
  return renderWithProviders(
    <ul aria-label="Tags">
      <li>Tecnologia</li>
      <MemberApprovedHoursTag memberId={BEATRIZ_ID} />
    </ul>,
    options,
  );
}

const items = () =>
  within(screen.getByRole("list", { name: "Tags" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("MemberApprovedHoursTag", () => {
  it("is an item of the list of tags with the approved hours of the member: 42h30 aprovadas", async () => {
    server.use(memberHoursHandler());
    await renderTag();

    const tag = await screen.findByText("42h30 aprovadas");

    expect(items()).toEqual(["Tecnologia", "42h30 aprovadas"]);
    expect(tag.closest("li")?.parentElement).toBe(screen.getByRole("list", { name: "Tags" }));
  });

  it("shows 0h aprovadas for a member with no validated hours", async () => {
    server.use(memberHoursHandler({ all: buildSummary() }));
    await renderTag();

    expect(await screen.findByText("0h aprovadas")).toBeInTheDocument();
  });

  it("draws nothing while the hours are on their way", async () => {
    const response = createDeferred();
    server.use(memberHoursHandler({ delay: response.promise }));
    await renderTag();

    expect(items()).toEqual(["Tecnologia"]);

    response.resolve();
    expect(await screen.findByText("42h30 aprovadas")).toBeInTheDocument();
  });

  it.each([
    ["an error", { statusCode: 500, error: "INTERNAL_SERVER_ERROR" }],
    ["a 403", { statusCode: 403, error: "FORBIDDEN_SCOPE" }],
  ])("draws nothing after %s: the cards say it", async (_label, error) => {
    server.use(memberHoursHandler({ error }));
    const { queryClient } = await renderTag();

    await waitFor(() => expect(queryClient.getQueryState(SHEET_KEY)?.status).toBe("error"));

    expect(items()).toEqual(["Tecnologia"]);
    expect(screen.queryByText(/aprovadas/)).not.toBeInTheDocument();
  });

  it("draws nothing and asks nothing without hours.viewOthers", async () => {
    const onCall = vi.fn();
    server.use(memberHoursHandler({ onCall }));
    const { queryClient } = await renderTag({ user: sessionUserWith("hours.viewOthers", "none") });

    expect(items()).toEqual(["Tecnologia"]);
    expect(onCall).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(SHEET_KEY)?.fetchStatus).toBe("idle");
  });
});
