import { describe, expect, it } from "vitest";
import {
  canRevealHouseHelpPhone,
  getHouseHelpEntryApproval,
  isHouseHelpAvailableForDate,
  isHouseHelpProviderVisible,
  transitionHouseHelpBooking,
} from "@/lib/house-help";
import type { HouseHelpBooking, HouseHelpProviderProfile } from "@/lib/home-services";

const profile: HouseHelpProviderProfile = {
  phone: "+256772123456",
  services: ["Cleaning"],
  languages: ["Luganda", "English"],
  yearsExperience: 4,
  weeklyAvailability: [1, 2, 3, 4, 5],
  availableDates: [],
  directoryConsent: true,
  submittedAt: "2026-11-30T10:00:00.000Z",
  verificationRequests: ["idChecked", "phoneVerified", "referencesChecked", "backgroundCheck"],
  verification: {},
};

const booking: HouseHelpBooking = {
  id: "booking-1",
  providerId: "provider-1",
  providerName: "Amina",
  tenant: "Tenant",
  tenantPhone: "+256772000001",
  property: "Kololo Heights",
  unitId: "unit-a1",
  unit: "A1",
  scheduledDate: "2026-12-01",
  recurringWeekly: false,
  tasks: "Cleaning and laundry",
  agreedRatePerDay: 45_000,
  status: "Requested",
  entryApproval: "not-required",
  timeline: [],
  createdAt: "2026-11-30T10:00:00.000Z",
};

describe("house-help safety and booking rules", () => {
  it("only lists providers who consented to directory display", () => {
    const provider = {
      id: "provider-1",
      serviceId: "house-help" as const,
      name: "Amina",
      area: "Ntinda",
      minimumPrice: 40_000,
      maximumPrice: 60_000,
      priceUnit: "per day",
      rating: 0,
      ratingCount: 0,
      houseHelpProfile: profile,
    };

    expect(isHouseHelpProviderVisible(provider)).toBe(true);
    expect(
      isHouseHelpProviderVisible({
        ...provider,
        houseHelpProfile: { ...profile, directoryConsent: false },
      }),
    ).toBe(false);
  });

  it("keeps contact details private until the booking is confirmed", () => {
    expect(canRevealHouseHelpPhone(booking)).toBe(false);
    expect(canRevealHouseHelpPhone({ ...booking, status: "Accepted" })).toBe(false);
    expect(canRevealHouseHelpPhone({ ...booking, status: "Confirmed" })).toBe(true);
  });

  it("requires a provider to accept before the tenant can confirm", () => {
    expect(() => transitionHouseHelpBooking(booking, "Confirmed", "tenant", "Confirmed")).toThrow(
      "This booking status transition is not allowed.",
    );
    const accepted = transitionHouseHelpBooking(booking, "Accepted", "provider", "Accepted");
    const confirmed = transitionHouseHelpBooking(
      accepted,
      "Confirmed",
      "tenant",
      "Tenant confirmed the agreed rate and tasks.",
    );
    expect(confirmed.timeline.map((event) => event.status)).toEqual(["Accepted", "Confirmed"]);
  });

  it("checks recurring weekly availability and compound-entry rules", () => {
    expect(isHouseHelpAvailableForDate(profile, "2026-12-01")).toBe(true);
    expect(isHouseHelpAvailableForDate(profile, "2026-11-29")).toBe(false);
    expect(getHouseHelpEntryApproval(false, [], "provider-1")).toBe("not-required");
    expect(getHouseHelpEntryApproval(true, [], "provider-1")).toBe("pending");
    expect(getHouseHelpEntryApproval(true, ["provider-1"], "provider-1")).toBe("approved");
  });
});
