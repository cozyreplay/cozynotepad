import { describe, expect, it } from "vitest";
import { wheelZoom } from "./zoom";

describe("wheelZoom", () => {
  it("steps once per mouse notch, larger when scrolling up", () => {
    expect(wheelZoom(0, -100)).toEqual({ step: 1, remainder: 0 });
    expect(wheelZoom(0, 100)).toEqual({ step: -1, remainder: 0 });
  });

  it("adds up small movements", () => {
    expect(wheelZoom(0, -20)).toEqual({ step: 0, remainder: -20 });
    expect(wheelZoom(-40, -20)).toEqual({ step: 1, remainder: 0 });
  });

  it("starts afresh when the direction changes", () => {
    expect(wheelZoom(-40, 20)).toEqual({ step: 0, remainder: 20 });
  });
});
