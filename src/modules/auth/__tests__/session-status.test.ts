import { describe, expect, it } from "vitest";

import { isServiceUnavailableError, resolveAuthStatus } from "../lib/session-status";

function apiError(statusCode: number) {
  return Object.assign(new Error("api error"), { statusCode });
}

describe("isServiceUnavailableError", () => {
  it("treats a fetch that rejects (TypeError) as the API being down", () => {
    expect(isServiceUnavailableError(new TypeError("Failed to fetch"))).toBe(true);
  });

  it.each([500, 502, 503, 504, 599])("treats a %i answer as the API being down", (statusCode) => {
    expect(isServiceUnavailableError(apiError(statusCode))).toBe(true);
  });

  it.each([400, 401, 403, 404, 429])(
    "does not treat a %i answer as the API being down: the API answered",
    (statusCode) => {
      expect(isServiceUnavailableError(apiError(statusCode))).toBe(false);
    },
  );

  it.each([
    ["an unrelated Error", new Error("boom")],
    ["undefined", undefined],
    ["null", null],
    ["a string", "Failed to fetch"],
    ["an empty object", {}],
    ["a status that is not a number", { statusCode: "503" }],
  ])("does not treat %s as the API being down", (_label, error) => {
    expect(isServiceUnavailableError(error)).toBe(false);
  });
});

describe("resolveAuthStatus", () => {
  it("is loading while the first answer is pending", () => {
    expect(resolveAuthStatus({ isPending: true, hasData: false, error: null })).toBe("loading");
  });

  it("is authenticated when there is a session", () => {
    expect(resolveAuthStatus({ isPending: false, hasData: true, error: null })).toBe(
      "authenticated",
    );
  });

  it.each([500, 502, 503, 504])("is unavailable when GET /auth/me answers %i", (statusCode) => {
    expect(
      resolveAuthStatus({ isPending: false, hasData: false, error: apiError(statusCode) }),
    ).toBe("unavailable");
  });

  it("is unavailable when GET /auth/me does not reach the API", () => {
    expect(
      resolveAuthStatus({
        isPending: false,
        hasData: false,
        error: new TypeError("Failed to fetch"),
      }),
    ).toBe("unavailable");
  });

  it("is anonymous when GET /auth/me answers 401", () => {
    expect(resolveAuthStatus({ isPending: false, hasData: false, error: apiError(401) })).toBe(
      "anonymous",
    );
  });

  it.each([403, 404, 429])("is anonymous when GET /auth/me answers %i", (statusCode) => {
    expect(
      resolveAuthStatus({ isPending: false, hasData: false, error: apiError(statusCode) }),
    ).toBe("anonymous");
  });

  it("keeps the session when a refetch fails with the session in cache", () => {
    expect(resolveAuthStatus({ isPending: false, hasData: true, error: apiError(503) })).toBe(
      "authenticated",
    );
  });

  it("stays unavailable while a retry is pending, instead of going back to loading", () => {
    expect(
      resolveAuthStatus({ isPending: true, hasData: false, error: null, isRetrying: true }),
    ).toBe("unavailable");
  });

  it("a retry that is answered decides by the answer", () => {
    expect(
      resolveAuthStatus({
        isPending: false,
        hasData: false,
        error: apiError(401),
        isRetrying: true,
      }),
    ).toBe("anonymous");
    expect(
      resolveAuthStatus({ isPending: false, hasData: true, error: null, isRetrying: true }),
    ).toBe("authenticated");
  });
});
