import { describe, expect, it } from "vitest";
import {
  assertCaretakerAccess,
  CaretakerAccessError,
  defaultCaretakerPermissions,
  getCaretakerComplaintSlaBreach,
  readCaretakerTenantRecords,
  type Caretaker,
} from "@/lib/caretaker";

const caretaker: Caretaker = {
  id: "caretaker-1",
  landlordId: "landlord-1",
  name: "Sarah Caretaker",
  phone: "+256772123456",
  propertyIds: ["kololo-heights"],
  permissions: { ...defaultCaretakerPermissions, viewTenants: true },
  expenseApprovalLimit: 100_000,
  status: "active",
  inviteCode: null,
  createdAt: "2026-11-30T10:00:00.000Z",
  joinedAt: "2026-11-30T10:10:00.000Z",
  suspendedAt: null,
  removedAt: null,
};

const units = [
  {
    id: "unit-a1",
    unit: "A1",
    property: "Kololo Heights",
    tenant: "Amina Nakato",
    phone: "+256772000001",
    rent: 1_200_000,
    dueDay: 26,
    daysUntilDue: 5,
    paid: true,
    leaseEnds: "Jul 2027",
  },
  {
    id: "unit-b1",
    unit: "B1",
    property: "Ntinda Court",
    tenant: "Brian Okello",
    phone: "+256772000002",
    rent: 850_000,
    daysUntilDue: -4,
    paid: false,
    leaseEnds: "Jul 2027",
  },
];

describe("caretaker data access", () => {
  it("denies reads when the caretaker lacks the required permission", () => {
    const noTenantPermission = {
      ...caretaker,
      permissions: { ...caretaker.permissions, viewTenants: false },
    };

    expect(() => readCaretakerTenantRecords(noTenantPermission, units)).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });

  it("returns 403 for unassigned properties", () => {
    expect(() => readCaretakerTenantRecords(caretaker, units, "ntinda-court")).toThrow(
      CaretakerAccessError,
    );
    expect(() => assertCaretakerAccess(caretaker, "manageComplaints", "ntinda-court")).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });

  it("limits tenant records to assigned properties and hides payment amounts by default", () => {
    const records = readCaretakerTenantRecords(caretaker, units);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      tenantName: "Amina Nakato",
      phone: "+256772000001",
      rentStatus: "Paid",
    });
    expect(records[0]).not.toHaveProperty("monthlyRent");
    expect(records[0]).not.toHaveProperty("nationalId");
  });

  it("shows rent amounts only when the separate permission is enabled", () => {
    const withAmounts = {
      ...caretaker,
      permissions: { ...caretaker.permissions, viewPaymentAmounts: true },
    };

    expect(readCaretakerTenantRecords(withAmounts, units)[0]).toHaveProperty(
      "monthlyRent",
      1_200_000,
    );
  });

  it("denies suspended caretakers", () => {
    expect(() => readCaretakerTenantRecords({ ...caretaker, status: "suspended" }, units)).toThrow(
      CaretakerAccessError,
    );
  });
});

describe("caretaker complaint SLAs", () => {
  const reportedAt = "2026-11-30T10:00:00.000Z";
  const hour = 60 * 60 * 1000;
  const reportedTime = new Date(reportedAt).getTime();

  it("flags a first response that arrives after 24 hours", () => {
    expect(
      getCaretakerComplaintSlaBreach(
        reportedAt,
        "normal",
        [{ status: "acknowledged", createdAt: new Date(reportedTime + 25 * hour).toISOString() }],
        reportedTime + 26 * hour,
      ),
    ).toBe("First response exceeded 24 hours");
  });

  it("flags a resolution completed after the priority target", () => {
    expect(
      getCaretakerComplaintSlaBreach(
        reportedAt,
        "normal",
        [
          { status: "acknowledged", createdAt: new Date(reportedTime + hour).toISOString() },
          { status: "resolved", createdAt: new Date(reportedTime + 73 * hour).toISOString() },
        ],
        reportedTime + 74 * hour,
      ),
    ).toBe("Resolution exceeded 72 hours");
  });

  it("does not flag an on-time response and resolution", () => {
    expect(
      getCaretakerComplaintSlaBreach(
        reportedAt,
        "urgent",
        [
          { status: "acknowledged", createdAt: new Date(reportedTime + hour).toISOString() },
          { status: "resolved", createdAt: new Date(reportedTime + 23 * hour).toISOString() },
        ],
        reportedTime + 24 * hour,
      ),
    ).toBeNull();
  });
});
