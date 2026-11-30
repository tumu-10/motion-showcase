import type { Unit } from "@/lib/sample-data";

export const caretakerPermissionLabels = {
  viewTenants: "View tenant contact details and rent status",
  viewPaymentAmounts: "View rent and payment amounts",
  manageComplaints: "View and update complaints",
  logExpenses: "Log expenses with receipt photos",
  recordCashPayments: "Record cash payments for landlord approval",
  postNotices: "Post text notices from approved templates",
  viewVacancies: "View the vacancy list",
  scheduleViewings: "Schedule viewings",
} as const;

export type CaretakerPermission = keyof typeof caretakerPermissionLabels;
export type CaretakerPermissions = Record<CaretakerPermission, boolean>;

export const defaultCaretakerPermissions: CaretakerPermissions = {
  viewTenants: false,
  viewPaymentAmounts: false,
  manageComplaints: false,
  logExpenses: false,
  recordCashPayments: false,
  postNotices: false,
  viewVacancies: false,
  scheduleViewings: false,
};

export type CaretakerStatus = "invited" | "active" | "suspended" | "removed";
export type CaretakerExpenseCategory =
  "repairs" | "cleaning" | "security" | "utilities" | "garbage" | "other";

export const caretakerExpenseCategories: CaretakerExpenseCategory[] = [
  "repairs",
  "cleaning",
  "security",
  "utilities",
  "garbage",
  "other",
];

export type Caretaker = {
  id: string;
  landlordId: string;
  name: string;
  phone: string;
  propertyIds: string[];
  permissions: CaretakerPermissions;
  expenseApprovalLimit: number;
  status: CaretakerStatus;
  inviteCode: string | null;
  createdAt: string;
  joinedAt: string | null;
  suspendedAt: string | null;
  removedAt: string | null;
};

export type CaretakerExpense = {
  id: string;
  caretakerId: string;
  propertyId: string;
  category: CaretakerExpenseCategory;
  amount: number;
  note: string;
  receiptDataUrl: string;
  createdAt: string;
  status: "awaiting-approval" | "approved" | "rejected";
  reviewedAt: string | null;
  reviewedBy: string | null;
};

export type CaretakerCashPayment = {
  id: string;
  caretakerId: string;
  propertyId: string;
  unitId: string;
  tenantName: string;
  amount: number;
  receivedAt: string;
  note: string;
  status: "awaiting-approval" | "approved" | "rejected";
  reviewedAt: string | null;
  reviewedBy: string | null;
};

export type CaretakerActivity = {
  id: string;
  caretakerId: string;
  propertyId: string;
  action: string;
  createdAt: string;
  details: string;
};

export type CaretakerComplaintUpdate = {
  id: string;
  caretakerId: string;
  propertyId: string;
  complaintId: string;
  status: "acknowledged" | "in-progress" | "resolved";
  vendor: string;
  note: string;
  photoDataUrl: string | null;
  createdAt: string;
};

export type CaretakerNotice = {
  id: string;
  caretakerId: string;
  propertyId: string;
  templateId: string;
  message: string;
  createdAt: string;
};

export type CaretakerViewing = {
  id: string;
  caretakerId: string;
  propertyId: string;
  unitId: string;
  visitorName: string;
  visitorPhone: string;
  scheduledAt: string;
  createdAt: string;
};

export class CaretakerAccessError extends Error {
  readonly status = 403;

  constructor(message = "Caretaker access denied for this action or property.") {
    super(message);
    this.name = "CaretakerAccessError";
  }
}

export function caretakerPropertyId(propertyName: string) {
  return propertyName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function assertCaretakerAccess(
  caretaker: Caretaker,
  permission: CaretakerPermission,
  propertyId: string,
) {
  if (
    caretaker.status !== "active" ||
    !caretaker.permissions[permission] ||
    !caretaker.propertyIds.includes(propertyId)
  ) {
    throw new CaretakerAccessError();
  }
}

export type CaretakerTenantRecord = {
  unitId: string;
  propertyId: string;
  propertyName: string;
  unit: string;
  tenantName: string;
  phone: string;
  rentStatus: "Paid" | "Due soon" | "Overdue" | "Vacant";
  paid?: boolean;
  monthlyRent?: number;
};

export function readCaretakerTenantRecords(
  caretaker: Caretaker,
  units: Unit[],
  propertyId?: string,
): CaretakerTenantRecord[] {
  if (!caretaker.permissions.viewTenants) {
    throw new CaretakerAccessError("Caretaker does not have permission to view tenant records.");
  }
  if (propertyId && !caretaker.propertyIds.includes(propertyId)) {
    throw new CaretakerAccessError("Caretaker cannot read an unassigned property.");
  }
  if (caretaker.status !== "active") {
    throw new CaretakerAccessError("Caretaker access is not active.");
  }
  return units
    .filter(
      (unit) =>
        caretaker.propertyIds.includes(caretakerPropertyId(unit.property)) &&
        (!propertyId || caretakerPropertyId(unit.property) === propertyId),
    )
    .map((unit) => ({
      unitId: unit.id,
      propertyId: caretakerPropertyId(unit.property),
      propertyName: unit.property,
      unit: unit.unit,
      tenantName: unit.tenant ?? "Vacant",
      phone: unit.tenant ? unit.phone : "",
      rentStatus: !unit.tenant
        ? "Vacant"
        : unit.paid
          ? "Paid"
          : unit.daysUntilDue < 0
            ? "Overdue"
            : "Due soon",
      ...(caretaker.permissions.viewPaymentAmounts
        ? { paid: unit.paid, monthlyRent: unit.rent }
        : {}),
    }));
}

export function readCaretakerVacancies(caretaker: Caretaker, units: Unit[], propertyId?: string) {
  if (!caretaker.permissions.viewVacancies) {
    throw new CaretakerAccessError("Caretaker does not have permission to view vacancies.");
  }
  if (propertyId && !caretaker.propertyIds.includes(propertyId)) {
    throw new CaretakerAccessError("Caretaker cannot read an unassigned property.");
  }
  if (caretaker.status !== "active") {
    throw new CaretakerAccessError("Caretaker access is not active.");
  }
  return units.filter(
    (unit) =>
      !unit.tenant &&
      !unit.pendingMoveIn &&
      caretaker.propertyIds.includes(caretakerPropertyId(unit.property)) &&
      (!propertyId || caretakerPropertyId(unit.property) === propertyId),
  );
}

export function readCaretakerComplaints<T extends { property: string }>(
  caretaker: Caretaker,
  complaints: T[],
  propertyId?: string,
) {
  if (!caretaker.permissions.manageComplaints) {
    throw new CaretakerAccessError("Caretaker does not have permission to view complaints.");
  }
  if (propertyId && !caretaker.propertyIds.includes(propertyId)) {
    throw new CaretakerAccessError("Caretaker cannot read an unassigned property.");
  }
  if (caretaker.status !== "active") {
    throw new CaretakerAccessError("Caretaker access is not active.");
  }
  return complaints.filter(
    (complaint) =>
      caretaker.propertyIds.includes(caretakerPropertyId(complaint.property)) &&
      (!propertyId || caretakerPropertyId(complaint.property) === propertyId),
  );
}

export const CARETAKER_RESOLUTION_SLA_HOURS = {
  urgent: 24,
  normal: 72,
  low: 168,
} as const;

export type CaretakerComplaintSlaUpdate = Pick<CaretakerComplaintUpdate, "status" | "createdAt">;

export function getCaretakerComplaintSlaBreach(
  reportedAt: string | undefined,
  urgency: string,
  updates: CaretakerComplaintSlaUpdate[],
  now: number = Date.now(),
  alreadyResolved = false,
) {
  if (!reportedAt) return null;
  const reportedTime = new Date(reportedAt).getTime();
  if (!Number.isFinite(reportedTime)) return null;

  const responseDeadline = reportedTime + 24 * 60 * 60 * 1000;
  const firstResponseTime = updates.reduce<number | null>((first, update) => {
    const time = new Date(update.createdAt).getTime();
    return Number.isFinite(time) && (first === null || time < first) ? time : first;
  }, null);
  if (
    (firstResponseTime !== null && firstResponseTime > responseDeadline) ||
    (firstResponseTime === null && now > responseDeadline)
  ) {
    return "First response exceeded 24 hours";
  }

  const priority = urgency.toLowerCase() as keyof typeof CARETAKER_RESOLUTION_SLA_HOURS;
  const resolutionHours = CARETAKER_RESOLUTION_SLA_HOURS[priority];
  if (!resolutionHours) return null;
  const resolutionDeadline = reportedTime + resolutionHours * 60 * 60 * 1000;
  const resolvedAt = updates
    .filter((update) => update.status === "resolved")
    .reduce<number | null>((first, update) => {
      const time = new Date(update.createdAt).getTime();
      return Number.isFinite(time) && (first === null || time < first) ? time : first;
    }, null);
  if (alreadyResolved && resolvedAt === null) return null;
  if (
    (resolvedAt !== null && resolvedAt > resolutionDeadline) ||
    (resolvedAt === null && now > resolutionDeadline)
  ) {
    return `Resolution exceeded ${resolutionHours} hours`;
  }
  return null;
}

export const approvedCaretakerNoticeTemplates = [
  { id: "water-shutdown", label: "Water interruption", text: "Water service will be interrupted" },
  { id: "repair-visit", label: "Repair visit", text: "A repair visit is scheduled" },
  { id: "compound-work", label: "Compound maintenance", text: "Compound maintenance is planned" },
] as const;
