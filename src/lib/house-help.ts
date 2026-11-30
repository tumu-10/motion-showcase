import {
  houseHelpServiceTypes,
  houseHelpVerificationKeys,
  type DemoHomeServiceProvider,
  type HouseHelpBooking,
  type HouseHelpBookingEvent,
  type HouseHelpBookingStatus,
  type HouseHelpProviderProfile,
} from "@/lib/home-services";

export function isHouseHelpProviderProfile(value: unknown): value is HouseHelpProviderProfile {
  if (typeof value !== "object" || value === null) return false;
  const profile = value as Record<string, unknown>;
  const verification = profile["verification"];
  if (typeof verification !== "object" || verification === null) return false;
  const isVerificationKey = (key: string) =>
    houseHelpVerificationKeys.some((verificationKey) => verificationKey === key);
  const isHouseHelpService = (service: unknown) =>
    typeof service === "string" && houseHelpServiceTypes.some((item) => item === service);
  const validVerification = Object.entries(verification).every(
    ([key, record]) =>
      isVerificationKey(key) &&
      typeof record === "object" &&
      record !== null &&
      typeof (record as Record<string, unknown>)["reviewedAt"] === "string" &&
      typeof (record as Record<string, unknown>)["reviewedBy"] === "string",
  );
  return (
    typeof profile["phone"] === "string" &&
    /^\+256[37]\d{8}$/.test(profile["phone"]) &&
    Array.isArray(profile["services"]) &&
    profile["services"].length > 0 &&
    profile["services"].every(isHouseHelpService) &&
    Array.isArray(profile["languages"]) &&
    profile["languages"].length > 0 &&
    profile["languages"].every(
      (language) => typeof language === "string" && language.trim().length > 0,
    ) &&
    typeof profile["yearsExperience"] === "number" &&
    Number.isInteger(profile["yearsExperience"]) &&
    profile["yearsExperience"] >= 0 &&
    Array.isArray(profile["weeklyAvailability"]) &&
    profile["weeklyAvailability"].every(
      (day) => Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6,
    ) &&
    Array.isArray(profile["availableDates"]) &&
    profile["availableDates"].every(isDateOnly) &&
    typeof profile["directoryConsent"] === "boolean" &&
    typeof profile["submittedAt"] === "string" &&
    Array.isArray(profile["verificationRequests"]) &&
    profile["verificationRequests"].every(isVerificationKey) &&
    validVerification
  );
}

export function isHouseHelpProviderVisible(provider: DemoHomeServiceProvider) {
  return (
    provider.serviceId === "house-help" && provider.houseHelpProfile?.directoryConsent === true
  );
}

export function canRevealHouseHelpPhone(booking: HouseHelpBooking) {
  return booking.status === "Confirmed" || booking.status === "Completed";
}

export function transitionHouseHelpBooking(
  booking: HouseHelpBooking,
  status: HouseHelpBookingStatus,
  actor: HouseHelpBookingEvent["actor"],
  note: string,
  createdAt: string = new Date().toISOString(),
) {
  const allowed =
    (booking.status === "Requested" &&
      actor === "provider" &&
      (status === "Accepted" || status === "Declined")) ||
    (booking.status === "Accepted" && actor === "tenant" && status === "Confirmed") ||
    (booking.status === "Confirmed" && actor === "provider" && status === "Completed");
  if (!allowed) throw new Error("This booking status transition is not allowed.");
  const event: HouseHelpBookingEvent = { status, actor, createdAt, note };
  return {
    ...booking,
    status,
    timeline: [...booking.timeline, event],
  };
}

export function isHouseHelpAvailableForDate(profile: HouseHelpProviderProfile, date: string) {
  if (!isDateOnly(date)) return false;
  return (
    profile.availableDates.includes(date) ||
    profile.weeklyAvailability.includes(new Date(`${date}T12:00:00`).getDay())
  );
}

export function getHouseHelpEntryApproval(
  requireApproval: boolean,
  approvedProviderIds: string[],
  providerId: string,
): HouseHelpBooking["entryApproval"] {
  if (!requireApproval) return "not-required";
  return approvedProviderIds.includes(providerId) ? "approved" : "pending";
}

export function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
