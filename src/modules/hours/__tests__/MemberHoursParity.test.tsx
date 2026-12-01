import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MemberApprovedHoursTag } from "../components/MemberApprovedHoursTag";
import { MemberBankCard } from "../components/MemberBankCard";
import { MemberEntriesCard } from "../components/MemberEntriesCard";
import { MyCategoryHoursCard } from "../components/MyCategoryHoursCard";
import { MyEntriesCard } from "../components/MyEntriesCard";
import { MyHoursSummary } from "../components/MyHoursSummary";
import { ANA_ID, createHoursStore } from "./entries-handlers";
import {
  freezeToday,
  renderWithProviders,
  server,
  sessionUser,
  setupHoursEntriesTestServer,
} from "./entries-test-utils";

setupHoursEntriesTestServer();

/*
 * The acceptance criterion 2 of GUS-188: the sheet of a member shows the numbers of her own "Meu
 * perfil". Ana is a coordinator, so she has both (`account.manageOwn` and `hours.viewOthers`): the
 * pieces of her profile and the ones of her sheet are drawn together, in the same cache, and served by
 * one store of her hours, as the API would serve `/me/*` and `/members/:id/hours`.
 */

/** Ana's profile and Ana's sheet, side by side. */
async function renderBoth() {
  const store = createHoursStore();
  server.use(...store.handlers);
  const view = await renderWithProviders(
    <>
      <MyHoursSummary />
      <MyEntriesCard />
      <MyCategoryHoursCard />
      <ul aria-label="Tags do membro">
        <MemberApprovedHoursTag memberId={ANA_ID} />
      </ul>
      <MemberEntriesCard memberId={ANA_ID} />
      <MemberBankCard memberId={ANA_ID} />
    </>,
    { user: sessionUser() },
  );
  await screen.findByRole("table", { name: "Meus lançamentos" });
  await screen.findByRole("table", { name: "Lançamentos de horas" });
  await screen.findByRole("table", { name: "Horas por categoria" });
  // On the screen: the card of the bank is another element once its loading state is gone.
  await screen.findByText("Planejamento no mês", { selector: "dt" });
  await screen.findByText(/aprovadas$/);
  return view;
}

function card(title: string): HTMLElement {
  const root = screen.getByRole("heading", { name: title }).closest("[data-slot='card']");
  if (!(root instanceof HTMLElement)) throw new Error(`No card titled "${title}"`);
  return root;
}

/** The value of a tile of "Meu perfil". */
function tileValue(label: string): string | null | undefined {
  const tiles = screen.getByRole("region", { name: "Resumo de horas" });
  return within(tiles).getByText(label).closest("li")?.lastElementChild?.textContent;
}

/** The value (`<dd>`) of the pair `label` of the card Banco de horas. */
function bankValue(label: string): string | null | undefined {
  return within(card("Banco de horas")).getByText(label, { selector: "dt" }).nextElementSibling
    ?.textContent;
}

/** The text of the cells of each body row of the table `name`, by the header of the column. */
function rowsOf(name: string): Record<string, string>[] {
  const table = screen.getByRole("table", { name });
  const headers = within(table)
    .getAllByRole("columnheader")
    .map((header) => header.textContent ?? "");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      Object.fromEntries(
        within(row)
          .getAllByRole("cell")
          .map((cell, index) => [headers[index], cell.textContent ?? ""]),
      ),
    );
}

const pick = (row: Record<string, string>) => [
  row.Data,
  row.Categoria,
  row.Declarado,
  row.Validado,
  row.Status,
];

describe("the sheet of a member and her own My profile", () => {
  freezeToday();
  afterEach(() => {
    server.events.removeAllListeners("request:start");
  });

  it("asks GET /members/:id/hours with no period once for the entries, the bank and the tag together", async () => {
    const reads: string[] = [];
    server.events.on("request:start", ({ request }) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith(`/members/${ANA_ID}/hours`)) reads.push(url.search);
    });

    await renderBoth();

    expect(reads.filter((search) => !search.includes("from="))).toEqual(["?limit=5"]);
    expect(reads.filter((search) => search.includes("from="))).toEqual([
      "?from=2026-03-01&to=2026-03-31&page=1&limit=1",
    ]);
  });

  it("shows the same Horas validadas and Pendentes as the tiles of My profile, and the same as the tag of the header", async () => {
    await renderBoth();

    expect(tileValue("Horas validadas")).toBe("48h");
    expect(tileValue("Pendentes de validação")).toBe("8h");
    expect(bankValue("Horas validadas")).toBe(tileValue("Horas validadas"));
    expect(bankValue("Pendentes")).toBe(tileValue("Pendentes de validação"));
    expect(
      within(screen.getByRole("list", { name: "Tags do membro" })).getByRole("listitem"),
    ).toHaveTextContent(`${tileValue("Horas validadas")} aprovadas`);
  });

  it("shows as Planejamento no mês the HORAS of the row Planejamento of Horas por categoria, with the cap", async () => {
    await renderBoth();

    const planning = rowsOf("Horas por categoria").find((row) => row.Categoria === "Planejamento");
    expect(planning?.Horas).toBe("8h");
    expect(bankValue("Planejamento no mês")).toBe(`${planning?.Horas} de 20h`);
  });

  it("lists the same five entries as Meus lançamentos, in the same order, with the same date, category, hours and status", async () => {
    await renderBoth();

    const mine = rowsOf("Meus lançamentos").map(pick);
    const sheet = rowsOf("Lançamentos de horas").map(pick);
    expect(mine).toHaveLength(5);
    expect(sheet).toEqual(mine);
  });
});
