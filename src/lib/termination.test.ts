import { describe, expect, it } from "vitest";
import {
  calculateFinalStatement,
  getEarliestTerminationDate,
  isTerminationLineItemItemized,
} from "@/lib/termination";
import type { TerminationLineItem } from "@/lib/tenancy";

const item: TerminationLineItem = {
  id: "damage-1",
  category: "damages",
  description: "Broken window",
  amount: 150_000,
  note: "Tenant agreed this was not pre-existing.",
  photoDataUrl: null,
  photoName: null,
};

describe("tenant termination calculations", () => {
  it("uses the compliance minimum notice date for landlord-led termination", () => {
    expect(getEarliestTerminationDate("non-payment", "2026-11-30", "Rent arrears")).toBe(
      "2026-12-30",
    );
    expect(() => getEarliestTerminationDate("breach", "2026-11-30", "  ")).toThrow(
      "requires a reason",
    );
  });

  it("calculates deposit refund or tenant balance", () => {
    expect(calculateFinalStatement([item], 500_000)).toEqual({
      totalCharges: 150_000,
      refundDue: 350_000,
      amountOwed: 0,
    });
    expect(calculateFinalStatement([item], 0).amountOwed).toBe(150_000);
  });

  it("requires a description and note to itemize damage deductions", () => {
    expect(isTerminationLineItemItemized(item)).toBe(true);
    expect(isTerminationLineItemItemized({ ...item, note: "" })).toBe(false);
  });
});
