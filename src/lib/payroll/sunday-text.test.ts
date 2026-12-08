import { describe, expect, it } from "vitest";

import { sundayHoursText, sundayPayText } from "./sunday-text";

describe("Sunday work written as normal x 2", () => {
  it("shows the duty doubled", () => {
    expect(sundayHoursText(12)).toBe("12 x 2 = 24");
    expect(sundayPayText(1333.33)).toBe("Rs 1,333 x 2 = Rs 2,667");
  });

  it("keeps overtime past duty apart, because it is not doubled", () => {
    expect(sundayHoursText(8, 4)).toBe("8 x 2 = 16 + 4 OT");
    expect(sundayPayText(1302, 651)).toBe("Rs 1,302 x 2 = Rs 2,604 + OT Rs 651");
  });

  it("is empty when there was no Sunday work", () => {
    expect(sundayHoursText(0)).toBe("");
    expect(sundayPayText(0)).toBe("");
  });
});
