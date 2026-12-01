import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { MenuItem } from "@shared/lib/menu";

import { useExpandedMenuGroups } from "../layouts/useExpandedMenuGroups";

const lessons: MenuItem = {
  label: "common:nav.lessons",
  path: "/lessons",
  permission: "lessons.view",
  group: "lessons",
};
const calendar: MenuItem = {
  label: "common:nav.calendar",
  path: "/lessons/calendar",
  permission: "lessons.view",
  group: "lessons",
};
const students: MenuItem = {
  label: "common:nav.students",
  path: "/students",
  permission: "students.view",
  group: "people",
};

interface Route {
  item: MenuItem | null;
  pathname: string;
}

function renderGroups(initial: Route = { item: null, pathname: "/profile" }) {
  return renderHook(({ item, pathname }: Route) => useExpandedMenuGroups(item, pathname), {
    initialProps: initial,
  });
}

describe("useExpandedMenuGroups", () => {
  it("keeps every group closed outside the menu", () => {
    const { result } = renderGroups();

    expect(result.current.expandedGroups).toEqual([]);
  });

  it("opens only the group of the page on mount, as when the page is loaded by its URL", () => {
    const { result } = renderGroups({ item: calendar, pathname: "/lessons/calendar" });

    expect(result.current.expandedGroups).toEqual(["lessons"]);
  });

  it("leaves only the group of the new page open after a navigation", () => {
    const { result, rerender } = renderGroups({ item: calendar, pathname: "/lessons/calendar" });

    rerender({ item: students, pathname: "/students" });

    expect(result.current.expandedGroups).toEqual(["people"]);
  });

  it("closes every group when the new page is outside the menu", () => {
    const { result, rerender } = renderGroups({ item: calendar, pathname: "/lessons/calendar" });

    rerender({ item: null, pathname: "/profile" });

    expect(result.current.expandedGroups).toEqual([]);
  });

  it("keeps what the person opened by hand until the next navigation", () => {
    const { result, rerender } = renderGroups({ item: calendar, pathname: "/lessons/calendar" });

    act(() => result.current.setExpandedGroups(["lessons", "people", "catalog"]));
    // The same page drawn again (a filter of the list, say, changes only the search of the URL).
    rerender({ item: calendar, pathname: "/lessons/calendar" });
    expect(result.current.expandedGroups).toEqual(["lessons", "people", "catalog"]);

    rerender({ item: lessons, pathname: "/lessons" });
    expect(result.current.expandedGroups).toEqual(["lessons"]);
  });

  it("closes what the person opened by hand when a navigation stays on the same item", () => {
    const { result, rerender } = renderGroups({ item: students, pathname: "/students" });
    act(() => result.current.setExpandedGroups(["people", "hours"]));

    rerender({ item: students, pathname: "/students/6a1f" });

    expect(result.current.expandedGroups).toEqual(["people"]);
  });

  it("lets the person close the group of the page, and opens it again on the next navigation", () => {
    const { result, rerender } = renderGroups({ item: calendar, pathname: "/lessons/calendar" });

    act(() => result.current.setExpandedGroups([]));
    rerender({ item: calendar, pathname: "/lessons/calendar" });
    expect(result.current.expandedGroups).toEqual([]);

    rerender({ item: lessons, pathname: "/lessons" });
    expect(result.current.expandedGroups).toEqual(["lessons"]);
  });

  it("starts a new sidebar (the Drawer, when it opens) with only the group of the page", () => {
    const first = renderGroups({ item: calendar, pathname: "/lessons/calendar" });
    act(() => first.result.current.setExpandedGroups(["lessons", "people"]));
    first.unmount();

    const second = renderGroups({ item: calendar, pathname: "/lessons/calendar" });

    expect(second.result.current.expandedGroups).toEqual(["lessons"]);
  });

  it("returns a stable setter", () => {
    const { result, rerender } = renderGroups({ item: calendar, pathname: "/lessons/calendar" });
    const setter = result.current.setExpandedGroups;

    rerender({ item: students, pathname: "/students" });

    expect(result.current.setExpandedGroups).toBe(setter);
  });
});
