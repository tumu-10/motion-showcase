import { evictionNoticeEarliestDate } from "@/lib/compliance";
import type { TerminationLineItem } from "@/lib/tenancy";

export function getEarliestTerminationDate(
  reason: "tenant-leaving" | "non-payment" | "breach" | "lease-expired",
  noticeDate: string,
  reasonText: string,
) {
  if (reason === "non-payment" || reason === "breach") {
    return evictionNoticeEarliestDate(noticeDate, reasonText);
  }
  if (!isIsoDate(noticeDate)) throw new RangeError("Choose a valid notice date.");
  return noticeDate;
}

export function calculateFinalStatement(lineItems: TerminationLineItem[], depositHeld: number) {
  if (!Number.isSafeInteger(depositHeld) || depositHeld < 0) {
    throw new RangeError("Deposit held must be a non-negative whole-UGX amount.");
  }
  for (const item of lineItems) {
    if (!Number.isSafeInteger(item.amount) || item.amount < 0) {
      throw new RangeError("Final statement amounts must be non-negative whole UGX.");
    }
  }
  const totalCharges = lineItems.reduce((sum, item) => sum + item.amount, 0);
  return {
    totalCharges,
    refundDue: Math.max(0, depositHeld - totalCharges),
    amountOwed: Math.max(0, totalCharges - depositHeld),
  };
}

export function isTerminationLineItemItemized(item: TerminationLineItem) {
  return item.category !== "damages" || !!(item.description.trim() && item.note.trim());
}

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
