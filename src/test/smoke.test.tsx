import { beforeEach, describe, expect, it, vi } from "vitest";

describe("AquaSense frontend smoke test", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
  });

  it("mounts the application into #root without throwing", async () => {
    await import("../main");
    expect(document.getElementById("root")).not.toBeNull();
  });
});
