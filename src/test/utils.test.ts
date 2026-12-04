import { describe, expect, it } from "vitest";
import { classFromValues, formatCoordinates, getStatus } from "../utils";

describe("AquaSense utilities", () => {
  it("formats a selected location consistently", () => {
    expect(formatCoordinates({ latitude: 13.2644, longitude: 77.55525, accuracy: 5, updatedAt: "2026-01-01T00:00:00Z" })).toBe("13.26440, 77.55525");
    expect(formatCoordinates(null)).toBe("Location not set");
  });

  it("classifies configured values", () => {
    const config = { standard: { good: 500, warn: 2000, direction: "high" as const }, min: 0, max: 10000 };
    expect(getStatus(284, config as never)).toBe("within");
    expect(getStatus(2500, config as never)).toBe("exceeds");
  });

  it("returns a transparent screening class", () => {
    expect(classFromValues({ pH: 7.34, TDS_mg_L: 284, turbidity_ntu: 2.4, temperature_c: 25 })).toEqual({ label: "Excellent", confidence: null });
  });
});
