import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, backendAuth } from "../api/client";

describe("AquaSense API client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = "aquasense_csrf=test-csrf";
  });

  it("sends credentials and CSRF headers", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await expect(apiFetch("/api/health")).resolves.toEqual({ ok: true });
    const options = fetchMock.mock.calls[0][1] as RequestInit;
    expect((options.headers as Headers).get("X-CSRF-Token")).toBe("test-csrf");
    expect(options.credentials).toBe("include");
  });

  it("throws backend error details", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ detail: "Invalid request" }), { status: 400, headers: { "Content-Type": "application/json" } }));
    await expect(apiFetch("/api/health")).rejects.toThrow("Invalid request");
  });

  it("normalizes successful authentication", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ user: { id: "u1", name: "Pavan", email: "p@example.com", role: "user" } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await expect(backendAuth("signin", { email: "p@example.com", password: "secret" })).resolves.toMatchObject({ user: { id: "u1", role: "user" } });
  });
});
