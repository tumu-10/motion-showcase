import { dataSource, isDemoMode } from "@/lib/data-source";
import type { LedgerEntry, TenantNotification, Unit } from "@/lib/sample-data";
import type {
  DepositLedgerEntry,
  MoveInPaymentRequest,
  Tenancy,
  TenantTermination,
} from "@/lib/tenancy";
import type {
  HomeServiceRequest,
  HouseHelpBooking,
  HouseHelpProviderBlock,
  HouseHelpReport,
  HouseHelpReview,
  PropertyHomeServiceSettings,
} from "@/lib/home-services";
import { homeServiceCategories } from "@/lib/home-service-categories";
import type { RentScoreSnapshot } from "@/lib/rent-score";
import type {
  Caretaker,
  CaretakerActivity,
  CaretakerCashPayment,
  CaretakerComplaintUpdate,
  CaretakerExpense,
  CaretakerNotice,
  CaretakerViewing,
} from "@/lib/caretaker";

const storageKey = "propatiz-demo-rent-state";

export type RentDemoState = {
  units: Unit[];
  ledger: LedgerEntry[];
  notifications: TenantNotification[];
  tenancies: Tenancy[];
  depositLedger: DepositLedgerEntry[];
  moveInRequests: MoveInPaymentRequest[];
  homeServiceRequests: HomeServiceRequest[];
  houseHelpBookings: HouseHelpBooking[];
  houseHelpReviews: HouseHelpReview[];
  houseHelpReports: HouseHelpReport[];
  houseHelpProviderBlocks: HouseHelpProviderBlock[];
  propertyHomeServiceSettings: PropertyHomeServiceSettings[];
  auditLog: RentAuditLogEntry[];
  tenantImportBatches: TenantImportBatch[];
  terminations: TenantTermination[];
  rentScoreApplications: RentScoreApplication[];
  rentScoreConsents: RentScoreConsent[];
  rentScoreViews: RentScoreView[];
  rentScoreDisputes: RentScoreDispute[];
  caretakers: Caretaker[];
  caretakerExpenses: CaretakerExpense[];
  caretakerCashPayments: CaretakerCashPayment[];
  caretakerActivity: CaretakerActivity[];
  caretakerComplaintUpdates: CaretakerComplaintUpdate[];
  caretakerNotices: CaretakerNotice[];
  caretakerViewings: CaretakerViewing[];
};

export type RentAuditLogEntry = {
  id: string;
  unitId: string;
  actor: string;
  createdAt: string;
  action: string;
  changes: string;
};

export type TenantImportBatch = {
  id: string;
  createdAt: string;
  actor: string;
  fileName: string;
  rowCount: number;
  importedCount: number;
  skippedCount: number;
  results: Array<{
    rowNumber: number;
    tenantName: string;
    unitLabel: string;
    outcome: "created" | "skipped";
    tenancyId?: string | undefined;
    reason?: string | undefined;
  }>;
  tenancyIds: string[];
  unitIds: string[];
  createdUnitIds: string[];
  previousUnits: Unit[];
  ledgerEntryIds: string[];
  preImportLedgerEntryIds: string[];
  depositEntryIds: string[];
  invites: Array<{
    tenancyId: string;
    code: string;
    status: "not-sent" | "queued" | "sent" | "opted-out";
    channel?: "sms" | "whatsapp" | undefined;
    queuedUntil?: string | undefined;
  }>;
  undoneAt?: string | undefined;
};

export type RentScoreApplication = {
  id: string;
  listingId: string;
  tenancyId: string;
  unitId: string | null;
  tenantName: string;
  tenantPhone: string;
  landlordId: string;
  landlordName: string;
  createdAt: string;
  scoreSnapshot?: RentScoreSnapshot | undefined;
};

export type RentScoreConsent = {
  id: string;
  tenancyId: string;
  landlordId: string;
  applicationId: string;
  consentedAt: string;
  revokedAt: string | null;
};

export type RentScoreView = {
  id: string;
  tenancyId: string;
  unitId: string;
  tenantName: string;
  landlordId: string;
  landlordName: string;
  viewedAt: string;
};

export type RentScoreDispute = {
  id: string;
  tenancyId: string;
  unitId: string;
  tenantName: string;
  recordId: string;
  recordLabel: string;
  reason: string;
  createdAt: string;
  status: "pending" | "upheld" | "rejected";
  resolvedAt: string | null;
  resolvedBy: string | null;
};

type StoredRentDemoState = Pick<RentDemoState, "units" | "ledger" | "notifications"> &
  Partial<
    Pick<
      RentDemoState,
      | "tenancies"
      | "depositLedger"
      | "moveInRequests"
      | "homeServiceRequests"
      | "houseHelpBookings"
      | "houseHelpReviews"
      | "houseHelpReports"
      | "houseHelpProviderBlocks"
      | "propertyHomeServiceSettings"
      | "auditLog"
      | "tenantImportBatches"
      | "terminations"
      | "rentScoreApplications"
      | "rentScoreConsents"
      | "rentScoreViews"
      | "rentScoreDisputes"
      | "caretakers"
      | "caretakerExpenses"
      | "caretakerCashPayments"
      | "caretakerActivity"
      | "caretakerComplaintUpdates"
      | "caretakerNotices"
      | "caretakerViewings"
    >
  >;

export function getInitialRentDemoState(units?: Unit[]): RentDemoState {
  return dataSource.getInitialRentDemoState(units);
}

export function readRentDemoState(): { state: RentDemoState; error?: Error | undefined } {
  if (!isDemoMode) return { state: dataSource.getInitialRentDemoState() };
  const initialRentDemoState = getInitialRentDemoState();
  const initialUnits = dataSource.units;
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return { state: initialRentDemoState };
    const value: unknown = JSON.parse(saved);
    if (!isRentDemoState(value)) throw new Error("Saved rent demo data has an invalid shape.");
    const savedUnits = value.units.map((unit) => ({
      ...unit,
      dueDay: unit.dueDay ?? initialUnits.find((sample) => sample.id === unit.id)?.dueDay,
      block: unit.block ?? initialUnits.find((sample) => sample.id === unit.id)?.block,
      vacantSince:
        unit.vacantSince ?? initialUnits.find((sample) => sample.id === unit.id)?.vacantSince,
    }));
    return {
      state: {
        ...value,
        units: savedUnits,
        tenancies: value.tenancies ?? [],
        depositLedger:
          value.depositLedger ?? dataSource.getInitialRentDemoState(savedUnits).depositLedger,
        moveInRequests: value.moveInRequests ?? [],
        homeServiceRequests: value.homeServiceRequests ?? [],
        houseHelpBookings: value.houseHelpBookings ?? [],
        houseHelpReviews: value.houseHelpReviews ?? [],
        houseHelpReports: value.houseHelpReports ?? [],
        houseHelpProviderBlocks: value.houseHelpProviderBlocks ?? [],
        propertyHomeServiceSettings: value.propertyHomeServiceSettings ?? [],
        auditLog: value.auditLog ?? [],
        tenantImportBatches: value.tenantImportBatches ?? [],
        terminations: value.terminations ?? [],
        rentScoreApplications: value.rentScoreApplications ?? [],
        rentScoreConsents: value.rentScoreConsents ?? [],
        rentScoreViews: value.rentScoreViews ?? [],
        rentScoreDisputes: value.rentScoreDisputes ?? [],
        caretakers: value.caretakers ?? [],
        caretakerExpenses: value.caretakerExpenses ?? [],
        caretakerCashPayments: value.caretakerCashPayments ?? [],
        caretakerActivity: value.caretakerActivity ?? [],
        caretakerComplaintUpdates: value.caretakerComplaintUpdates ?? [],
        caretakerNotices: value.caretakerNotices ?? [],
        caretakerViewings: value.caretakerViewings ?? [],
      },
    };
  } catch (error) {
    return {
      state: initialRentDemoState,
      error: error instanceof Error ? error : new Error("Could not read saved rent demo data."),
    };
  }
}

export function writeRentDemoState(state: RentDemoState) {
  if (!isDemoMode) throw new Error("Not connected yet");
  localStorage.setItem(storageKey, JSON.stringify(state));
}

export function isRentDemoState(value: unknown): value is StoredRentDemoState {
  if (typeof value !== "object" || value === null) return false;
  const state = value as Record<string, unknown>;
  return (
    Array.isArray(state["units"]) &&
    state["units"].every(isUnit) &&
    Array.isArray(state["ledger"]) &&
    state["ledger"].every(isLedgerEntry) &&
    Array.isArray(state["notifications"]) &&
    state["notifications"].every(isTenantNotification) &&
    (state["tenancies"] === undefined ||
      (Array.isArray(state["tenancies"]) && state["tenancies"].every(isTenancy))) &&
    (state["depositLedger"] === undefined ||
      (Array.isArray(state["depositLedger"]) && state["depositLedger"].every(isDepositEntry))) &&
    (state["moveInRequests"] === undefined ||
      (Array.isArray(state["moveInRequests"]) && state["moveInRequests"].every(isMoveInRequest))) &&
    (state["homeServiceRequests"] === undefined ||
      (Array.isArray(state["homeServiceRequests"]) &&
        state["homeServiceRequests"].every(isHomeServiceRequest))) &&
    (state["houseHelpBookings"] === undefined ||
      (Array.isArray(state["houseHelpBookings"]) &&
        state["houseHelpBookings"].every(isHouseHelpBooking))) &&
    (state["houseHelpReviews"] === undefined ||
      (Array.isArray(state["houseHelpReviews"]) &&
        state["houseHelpReviews"].every(isHouseHelpReview))) &&
    (state["houseHelpReports"] === undefined ||
      (Array.isArray(state["houseHelpReports"]) &&
        state["houseHelpReports"].every(isHouseHelpReport))) &&
    (state["houseHelpProviderBlocks"] === undefined ||
      (Array.isArray(state["houseHelpProviderBlocks"]) &&
        state["houseHelpProviderBlocks"].every(isHouseHelpProviderBlock))) &&
    (state["propertyHomeServiceSettings"] === undefined ||
      (Array.isArray(state["propertyHomeServiceSettings"]) &&
        state["propertyHomeServiceSettings"].every(isPropertyHomeServiceSettings))) &&
    (state["auditLog"] === undefined ||
      (Array.isArray(state["auditLog"]) && state["auditLog"].every(isRentAuditLogEntry))) &&
    (state["tenantImportBatches"] === undefined ||
      (Array.isArray(state["tenantImportBatches"]) &&
        state["tenantImportBatches"].every(isTenantImportBatch))) &&
    (state["terminations"] === undefined ||
      (Array.isArray(state["terminations"]) && state["terminations"].every(isTenantTermination))) &&
    (state["rentScoreApplications"] === undefined ||
      (Array.isArray(state["rentScoreApplications"]) &&
        state["rentScoreApplications"].every(isRentScoreApplication))) &&
    (state["rentScoreConsents"] === undefined ||
      (Array.isArray(state["rentScoreConsents"]) &&
        state["rentScoreConsents"].every(isRentScoreConsent))) &&
    (state["rentScoreViews"] === undefined ||
      (Array.isArray(state["rentScoreViews"]) && state["rentScoreViews"].every(isRentScoreView))) &&
    (state["rentScoreDisputes"] === undefined ||
      (Array.isArray(state["rentScoreDisputes"]) &&
        state["rentScoreDisputes"].every(isRentScoreDispute))) &&
    (state["caretakers"] === undefined ||
      (Array.isArray(state["caretakers"]) && state["caretakers"].every(isCaretaker))) &&
    (state["caretakerExpenses"] === undefined ||
      (Array.isArray(state["caretakerExpenses"]) &&
        state["caretakerExpenses"].every(isCaretakerExpense))) &&
    (state["caretakerCashPayments"] === undefined ||
      (Array.isArray(state["caretakerCashPayments"]) &&
        state["caretakerCashPayments"].every(isCaretakerCashPayment))) &&
    (state["caretakerActivity"] === undefined ||
      (Array.isArray(state["caretakerActivity"]) &&
        state["caretakerActivity"].every(isCaretakerActivity))) &&
    (state["caretakerComplaintUpdates"] === undefined ||
      (Array.isArray(state["caretakerComplaintUpdates"]) &&
        state["caretakerComplaintUpdates"].every(isCaretakerComplaintUpdate))) &&
    (state["caretakerNotices"] === undefined ||
      (Array.isArray(state["caretakerNotices"]) &&
        state["caretakerNotices"].every(isCaretakerNotice))) &&
    (state["caretakerViewings"] === undefined ||
      (Array.isArray(state["caretakerViewings"]) &&
        state["caretakerViewings"].every(isCaretakerViewing)))
  );
}

function isHouseHelpBooking(value: unknown): value is HouseHelpBooking {
  if (typeof value !== "object" || value === null) return false;
  const booking = value as Record<string, unknown>;
  return (
    typeof booking["id"] === "string" &&
    typeof booking["providerId"] === "string" &&
    typeof booking["providerName"] === "string" &&
    typeof booking["tenant"] === "string" &&
    typeof booking["tenantPhone"] === "string" &&
    typeof booking["property"] === "string" &&
    typeof booking["unitId"] === "string" &&
    typeof booking["unit"] === "string" &&
    typeof booking["scheduledDate"] === "string" &&
    typeof booking["recurringWeekly"] === "boolean" &&
    typeof booking["tasks"] === "string" &&
    typeof booking["agreedRatePerDay"] === "number" &&
    Number.isSafeInteger(booking["agreedRatePerDay"]) &&
    booking["agreedRatePerDay"] > 0 &&
    ["Requested", "Accepted", "Confirmed", "Declined", "Completed"].includes(
      String(booking["status"]),
    ) &&
    ["not-required", "pending", "approved", "denied"].includes(String(booking["entryApproval"])) &&
    Array.isArray(booking["timeline"]) &&
    booking["timeline"].every(
      (event) =>
        typeof event === "object" &&
        event !== null &&
        ["Requested", "Accepted", "Confirmed", "Declined", "Completed"].includes(
          String((event as Record<string, unknown>)["status"]),
        ) &&
        ["tenant", "provider", "landlord", "caretaker"].includes(
          String((event as Record<string, unknown>)["actor"]),
        ) &&
        typeof (event as Record<string, unknown>)["createdAt"] === "string" &&
        typeof (event as Record<string, unknown>)["note"] === "string",
    ) &&
    typeof booking["createdAt"] === "string"
  );
}

function isHouseHelpReview(value: unknown): value is HouseHelpReview {
  if (typeof value !== "object" || value === null) return false;
  const review = value as Record<string, unknown>;
  return (
    typeof review["id"] === "string" &&
    typeof review["bookingId"] === "string" &&
    typeof review["providerId"] === "string" &&
    typeof review["tenant"] === "string" &&
    typeof review["tenantPhone"] === "string" &&
    typeof review["rating"] === "number" &&
    Number.isInteger(review["rating"]) &&
    review["rating"] >= 1 &&
    review["rating"] <= 5 &&
    typeof review["comment"] === "string" &&
    typeof review["providerReply"] === "string" &&
    typeof review["createdAt"] === "string"
  );
}

function isHouseHelpReport(value: unknown): value is HouseHelpReport {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return (
    typeof report["id"] === "string" &&
    typeof report["bookingId"] === "string" &&
    typeof report["providerId"] === "string" &&
    typeof report["providerName"] === "string" &&
    typeof report["tenant"] === "string" &&
    typeof report["reason"] === "string" &&
    typeof report["createdAt"] === "string" &&
    ["pending", "reviewed"].includes(String(report["status"]))
  );
}

function isHouseHelpProviderBlock(value: unknown): value is HouseHelpProviderBlock {
  if (typeof value !== "object" || value === null) return false;
  const block = value as Record<string, unknown>;
  return (
    typeof block["tenantPhone"] === "string" &&
    typeof block["providerId"] === "string" &&
    typeof block["createdAt"] === "string"
  );
}

function isHomeServiceRequest(value: unknown): value is HomeServiceRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  return (
    typeof request["id"] === "string" &&
    typeof request["property"] === "string" &&
    typeof request["unitId"] === "string" &&
    typeof request["unit"] === "string" &&
    typeof request["tenant"] === "string" &&
    homeServiceCategories.some((service) => service.id === request["serviceId"]) &&
    typeof request["serviceLabel"] === "string" &&
    typeof request["providerId"] === "string" &&
    typeof request["providerName"] === "string" &&
    (request["details"] === undefined || typeof request["details"] === "string") &&
    typeof request["requestedAt"] === "string" &&
    ["Requested", "Confirmed", "Done"].includes(String(request["status"]))
  );
}

function isPropertyHomeServiceSettings(value: unknown): value is PropertyHomeServiceSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  const monthlyChargeValue = settings["monthlyServiceCharge"];
  const monthlyCharge =
    typeof monthlyChargeValue === "object" && monthlyChargeValue !== null
      ? (monthlyChargeValue as Record<string, unknown>)
      : undefined;
  return (
    typeof settings["property"] === "string" &&
    Array.isArray(settings["preferredProviderIds"]) &&
    settings["preferredProviderIds"].every((providerId) => typeof providerId === "string") &&
    (settings["approvedHouseHelpProviderIds"] === undefined ||
      (Array.isArray(settings["approvedHouseHelpProviderIds"]) &&
        settings["approvedHouseHelpProviderIds"].every(
          (providerId) => typeof providerId === "string",
        ))) &&
    (settings["requireHouseHelpEntryApproval"] === undefined ||
      typeof settings["requireHouseHelpEntryApproval"] === "boolean") &&
    (monthlyChargeValue === undefined ||
      (monthlyCharge !== undefined &&
        typeof monthlyCharge["label"] === "string" &&
        typeof monthlyCharge["amount"] === "number" &&
        Number.isInteger(monthlyCharge["amount"]) &&
        monthlyCharge["amount"] >= 0 &&
        typeof monthlyCharge["enabled"] === "boolean"))
  );
}

function isUnit(value: unknown): value is Unit {
  if (typeof value !== "object" || value === null) return false;
  const unit = value as Record<string, unknown>;
  return (
    typeof unit["id"] === "string" &&
    typeof unit["unit"] === "string" &&
    typeof unit["property"] === "string" &&
    (typeof unit["tenant"] === "string" || unit["tenant"] === null) &&
    typeof unit["phone"] === "string" &&
    typeof unit["rent"] === "number" &&
    (unit["dueDay"] === undefined ||
      (typeof unit["dueDay"] === "number" &&
        Number.isInteger(unit["dueDay"]) &&
        unit["dueDay"] >= 1 &&
        unit["dueDay"] <= 31)) &&
    typeof unit["daysUntilDue"] === "number" &&
    typeof unit["paid"] === "boolean" &&
    typeof unit["leaseEnds"] === "string"
  );
}

function isLedgerEntry(value: unknown): value is LedgerEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry["id"] === "string" &&
    typeof entry["date"] === "string" &&
    typeof entry["receivedAt"] === "string" &&
    typeof entry["tenant"] === "string" &&
    typeof entry["unitId"] === "string" &&
    typeof entry["unit"] === "string" &&
    typeof entry["amount"] === "number" &&
    [
      "MTN Mobile Money",
      "Airtel Money",
      "Mobile money",
      "Cash",
      "Bank transfer",
      "Imported",
      "Visa",
      "Mastercard",
    ].includes(String(entry["method"])) &&
    typeof entry["reference"] === "string" &&
    (entry["entryType"] === undefined ||
      ["payment", "opening-balance"].includes(String(entry["entryType"]))) &&
    ["Confirmed", "Pending", "Failed"].includes(String(entry["status"])) &&
    isRentPeriod(entry["rentPeriod"]) &&
    Number.isInteger(entry["monthsCovered"]) &&
    Number(entry["monthsCovered"]) > 0 &&
    (entry["coverageAmounts"] === undefined ||
      (Array.isArray(entry["coverageAmounts"]) &&
        entry["coverageAmounts"].length === entry["monthsCovered"] &&
        entry["coverageAmounts"].every(
          (amount) => typeof amount === "number" && Number.isFinite(amount) && amount >= 0,
        ) &&
        entry["coverageAmounts"].reduce((sum, amount) => sum + Number(amount), 0) ===
          entry["amount"])) &&
    (entry["bankProofDataUrl"] === undefined || typeof entry["bankProofDataUrl"] === "string") &&
    (entry["receiptPhotoDataUrl"] === undefined || typeof entry["receiptPhotoDataUrl"] === "string")
  );
}

function isRentAuditLogEntry(value: unknown): value is RentAuditLogEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry["id"] === "string" &&
    typeof entry["unitId"] === "string" &&
    typeof entry["actor"] === "string" &&
    typeof entry["createdAt"] === "string" &&
    typeof entry["action"] === "string" &&
    typeof entry["changes"] === "string"
  );
}

function isTenantNotification(value: unknown): value is TenantNotification {
  if (typeof value !== "object" || value === null) return false;
  const notification = value as Record<string, unknown>;
  return (
    typeof notification["id"] === "string" &&
    typeof notification["unit"] === "string" &&
    ["rent", "payment", "advance", "update"].includes(String(notification["kind"])) &&
    typeof notification["title"] === "string" &&
    typeof notification["message"] === "string" &&
    typeof notification["createdAt"] === "string" &&
    typeof notification["read"] === "boolean" &&
    (notification["unitId"] === undefined || typeof notification["unitId"] === "string") &&
    (notification["audience"] === undefined ||
      ["landlord", "tenant"].includes(String(notification["audience"]))) &&
    (notification["eventType"] === undefined ||
      dataSource.notificationEventTypes.includes(
        notification["eventType"] as (typeof dataSource.notificationEventTypes)[number],
      )) &&
    (notification["dedupeKey"] === undefined || typeof notification["dedupeKey"] === "string") &&
    (notification["delivery"] === undefined ||
      (Array.isArray(notification["delivery"]) &&
        notification["delivery"].every(isNotificationDelivery)))
  );
}

function isNotificationDelivery(value: unknown) {
  if (typeof value !== "object" || value === null) return false;
  const delivery = value as Record<string, unknown>;
  return (
    ["in-app", "sms", "whatsapp"].includes(String(delivery["channel"])) &&
    ["mocked", "disabled"].includes(String(delivery["status"])) &&
    typeof delivery["note"] === "string"
  );
}

function isTenancy(value: unknown): value is Tenancy {
  if (typeof value !== "object" || value === null) return false;
  const tenancy = value as Record<string, unknown>;
  return (
    typeof tenancy["id"] === "string" &&
    typeof tenancy["unitId"] === "string" &&
    typeof tenancy["tenantName"] === "string" &&
    typeof tenancy["phone"] === "string" &&
    typeof tenancy["email"] === "string" &&
    typeof tenancy["monthlyRent"] === "number" &&
    typeof tenancy["startDate"] === "string" &&
    typeof tenancy["dueDay"] === "number" &&
    typeof tenancy["advanceMonths"] === "number" &&
    typeof tenancy["depositMonths"] === "number" &&
    typeof tenancy["advanceAgreedByBoth"] === "boolean" &&
    typeof tenancy["advanceAgreementNote"] === "string" &&
    ["Pending move-in", "Active", "Ending", "Ended"].includes(String(tenancy["status"])) &&
    (typeof tenancy["agreementFile"] === "string" || tenancy["agreementFile"] === null) &&
    typeof tenancy["tenantIdType"] === "string" &&
    typeof tenancy["tenantIdNumber"] === "string" &&
    (tenancy["accessCode"] === undefined || typeof tenancy["accessCode"] === "string") &&
    (tenancy["accessCodeExpiresAt"] === undefined ||
      typeof tenancy["accessCodeExpiresAt"] === "string") &&
    (tenancy["accessCodeLinkedAt"] === undefined ||
      typeof tenancy["accessCodeLinkedAt"] === "string") &&
    (tenancy["leaseEndDate"] === undefined || typeof tenancy["leaseEndDate"] === "string") &&
    (tenancy["agreementDataUrl"] === undefined ||
      typeof tenancy["agreementDataUrl"] === "string") &&
    (tenancy["agreementFileName"] === undefined ||
      typeof tenancy["agreementFileName"] === "string") &&
    (tenancy["inviteStatus"] === undefined ||
      ["Imported, not yet invited", "Invite queued", "Invited", "Joined"].includes(
        String(tenancy["inviteStatus"]),
      )) &&
    (tenancy["importBatchId"] === undefined || typeof tenancy["importBatchId"] === "string") &&
    (tenancy["notes"] === undefined || typeof tenancy["notes"] === "string") &&
    (tenancy["inviteOptOut"] === undefined || typeof tenancy["inviteOptOut"] === "boolean") &&
    (tenancy["openingBalanceOwed"] === undefined ||
      (typeof tenancy["openingBalanceOwed"] === "number" &&
        Number.isSafeInteger(tenancy["openingBalanceOwed"]) &&
        tenancy["openingBalanceOwed"] >= 0)) &&
    (typeof tenancy["copyGivenToTenantAt"] === "string" || tenancy["copyGivenToTenantAt"] === null)
  );
}

function isTenantTermination(value: unknown): value is TenantTermination {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    typeof record["unitId"] === "string" &&
    typeof record["tenancyId"] === "string" &&
    ["tenant-leaving", "non-payment", "breach", "lease-expired"].includes(
      String(record["reason"]),
    ) &&
    typeof record["reasonText"] === "string" &&
    typeof record["noticeDate"] === "string" &&
    typeof record["moveOutDate"] === "string" &&
    typeof record["createdAt"] === "string" &&
    typeof record["createdBy"] === "string" &&
    ["scheduled", "completed"].includes(String(record["status"])) &&
    Array.isArray(record["lineItems"]) &&
    Array.isArray(record["moveInChecklist"]) &&
    Array.isArray(record["moveOutChecklist"]) &&
    typeof record["depositHeld"] === "number" &&
    typeof record["totalCharges"] === "number" &&
    typeof record["refundDue"] === "number" &&
    typeof record["amountOwed"] === "number" &&
    (typeof record["statementViewedAt"] === "string" || record["statementViewedAt"] === null) &&
    Array.isArray(record["disputes"]) &&
    typeof record["statementReference"] === "string" &&
    (typeof record["refundReceiptReference"] === "string" ||
      record["refundReceiptReference"] === null) &&
    (typeof record["completionNoticeSentAt"] === "string" ||
      record["completionNoticeSentAt"] === null)
  );
}

function isTenantImportBatch(value: unknown): value is TenantImportBatch {
  if (typeof value !== "object" || value === null) return false;
  const batch = value as Record<string, unknown>;
  return (
    typeof batch["id"] === "string" &&
    typeof batch["createdAt"] === "string" &&
    typeof batch["actor"] === "string" &&
    typeof batch["fileName"] === "string" &&
    Number.isInteger(batch["rowCount"]) &&
    Number.isInteger(batch["importedCount"]) &&
    Number.isInteger(batch["skippedCount"]) &&
    Array.isArray(batch["results"]) &&
    batch["results"].every(
      (result) =>
        typeof result === "object" &&
        result !== null &&
        Number.isInteger((result as Record<string, unknown>)["rowNumber"]) &&
        typeof (result as Record<string, unknown>)["tenantName"] === "string" &&
        typeof (result as Record<string, unknown>)["unitLabel"] === "string" &&
        ["created", "skipped"].includes(String((result as Record<string, unknown>)["outcome"])) &&
        ((result as Record<string, unknown>)["tenancyId"] === undefined ||
          typeof (result as Record<string, unknown>)["tenancyId"] === "string") &&
        ((result as Record<string, unknown>)["reason"] === undefined ||
          typeof (result as Record<string, unknown>)["reason"] === "string"),
    ) &&
    Array.isArray(batch["tenancyIds"]) &&
    Array.isArray(batch["unitIds"]) &&
    Array.isArray(batch["createdUnitIds"]) &&
    Array.isArray(batch["previousUnits"]) &&
    Array.isArray(batch["ledgerEntryIds"]) &&
    Array.isArray(batch["preImportLedgerEntryIds"]) &&
    Array.isArray(batch["depositEntryIds"]) &&
    Array.isArray(batch["invites"]) &&
    batch["invites"].every(
      (invite) =>
        typeof invite === "object" &&
        invite !== null &&
        typeof (invite as Record<string, unknown>)["tenancyId"] === "string" &&
        typeof (invite as Record<string, unknown>)["code"] === "string" &&
        ["not-sent", "queued", "sent", "opted-out"].includes(
          String((invite as Record<string, unknown>)["status"]),
        ) &&
        ((invite as Record<string, unknown>)["channel"] === undefined ||
          ["sms", "whatsapp"].includes(String((invite as Record<string, unknown>)["channel"]))) &&
        ((invite as Record<string, unknown>)["queuedUntil"] === undefined ||
          typeof (invite as Record<string, unknown>)["queuedUntil"] === "string"),
    ) &&
    (batch["undoneAt"] === undefined || typeof batch["undoneAt"] === "string")
  );
}

function isRentScoreApplication(value: unknown): value is RentScoreApplication {
  if (typeof value !== "object" || value === null) return false;
  const application = value as Record<string, unknown>;
  const scoreSnapshotValue = application["scoreSnapshot"];
  const scoreSnapshot =
    typeof scoreSnapshotValue === "object" && scoreSnapshotValue !== null
      ? (scoreSnapshotValue as Record<string, unknown>)
      : null;
  const reasons = scoreSnapshot?.["reasons"];
  return (
    typeof application["id"] === "string" &&
    typeof application["listingId"] === "string" &&
    typeof application["tenancyId"] === "string" &&
    (typeof application["unitId"] === "string" || application["unitId"] === null) &&
    typeof application["tenantName"] === "string" &&
    typeof application["tenantPhone"] === "string" &&
    typeof application["landlordId"] === "string" &&
    typeof application["landlordName"] === "string" &&
    typeof application["createdAt"] === "string" &&
    (scoreSnapshotValue === undefined ||
      (scoreSnapshot !== null &&
        typeof scoreSnapshot["score"] === "number" &&
        ["Excellent", "Good", "Fair", "Building", "Not enough history"].includes(
          String(scoreSnapshot["band"]),
        ) &&
        Array.isArray(reasons) &&
        reasons.every((reason: unknown) => typeof reason === "string") &&
        typeof scoreSnapshot["monthsOfHistory"] === "number" &&
        (typeof scoreSnapshot["onTimeRate"] === "number" || scoreSnapshot["onTimeRate"] === null)))
  );
}

function isRentScoreConsent(value: unknown): value is RentScoreConsent {
  if (typeof value !== "object" || value === null) return false;
  const consent = value as Record<string, unknown>;
  return (
    typeof consent["id"] === "string" &&
    typeof consent["tenancyId"] === "string" &&
    typeof consent["landlordId"] === "string" &&
    typeof consent["applicationId"] === "string" &&
    typeof consent["consentedAt"] === "string" &&
    (typeof consent["revokedAt"] === "string" || consent["revokedAt"] === null)
  );
}

function isRentScoreView(value: unknown): value is RentScoreView {
  if (typeof value !== "object" || value === null) return false;
  const view = value as Record<string, unknown>;
  return (
    typeof view["id"] === "string" &&
    typeof view["tenancyId"] === "string" &&
    typeof view["unitId"] === "string" &&
    typeof view["tenantName"] === "string" &&
    typeof view["landlordId"] === "string" &&
    typeof view["landlordName"] === "string" &&
    typeof view["viewedAt"] === "string"
  );
}

function isRentScoreDispute(value: unknown): value is RentScoreDispute {
  if (typeof value !== "object" || value === null) return false;
  const dispute = value as Record<string, unknown>;
  return (
    typeof dispute["id"] === "string" &&
    typeof dispute["tenancyId"] === "string" &&
    typeof dispute["unitId"] === "string" &&
    typeof dispute["tenantName"] === "string" &&
    typeof dispute["recordId"] === "string" &&
    typeof dispute["recordLabel"] === "string" &&
    typeof dispute["reason"] === "string" &&
    typeof dispute["createdAt"] === "string" &&
    ["pending", "upheld", "rejected"].includes(String(dispute["status"])) &&
    (typeof dispute["resolvedAt"] === "string" || dispute["resolvedAt"] === null) &&
    (typeof dispute["resolvedBy"] === "string" || dispute["resolvedBy"] === null)
  );
}

function isCaretaker(value: unknown): value is Caretaker {
  if (typeof value !== "object" || value === null) return false;
  const caretaker = value as Record<string, unknown>;
  const permissions = caretaker["permissions"];
  const validPermissions =
    typeof permissions === "object" &&
    permissions !== null &&
    [
      "viewTenants",
      "viewPaymentAmounts",
      "manageComplaints",
      "logExpenses",
      "recordCashPayments",
      "postNotices",
      "viewVacancies",
      "scheduleViewings",
    ].every((key) => typeof (permissions as Record<string, unknown>)[key] === "boolean");
  return (
    typeof caretaker["id"] === "string" &&
    typeof caretaker["landlordId"] === "string" &&
    typeof caretaker["name"] === "string" &&
    typeof caretaker["phone"] === "string" &&
    Array.isArray(caretaker["propertyIds"]) &&
    caretaker["propertyIds"].every((propertyId) => typeof propertyId === "string") &&
    validPermissions &&
    typeof caretaker["expenseApprovalLimit"] === "number" &&
    ["invited", "active", "suspended", "removed"].includes(String(caretaker["status"])) &&
    (typeof caretaker["inviteCode"] === "string" || caretaker["inviteCode"] === null) &&
    typeof caretaker["createdAt"] === "string" &&
    (typeof caretaker["joinedAt"] === "string" || caretaker["joinedAt"] === null) &&
    (typeof caretaker["suspendedAt"] === "string" || caretaker["suspendedAt"] === null) &&
    (typeof caretaker["removedAt"] === "string" || caretaker["removedAt"] === null)
  );
}

function isCaretakerExpense(value: unknown): value is CaretakerExpense {
  if (typeof value !== "object" || value === null) return false;
  const expense = value as Record<string, unknown>;
  return (
    typeof expense["id"] === "string" &&
    typeof expense["caretakerId"] === "string" &&
    typeof expense["propertyId"] === "string" &&
    ["repairs", "cleaning", "security", "utilities", "garbage", "other"].includes(
      String(expense["category"]),
    ) &&
    typeof expense["amount"] === "number" &&
    typeof expense["note"] === "string" &&
    typeof expense["receiptDataUrl"] === "string" &&
    typeof expense["createdAt"] === "string" &&
    ["awaiting-approval", "approved", "rejected"].includes(String(expense["status"])) &&
    (typeof expense["reviewedAt"] === "string" || expense["reviewedAt"] === null) &&
    (typeof expense["reviewedBy"] === "string" || expense["reviewedBy"] === null)
  );
}

function isCaretakerCashPayment(value: unknown): value is CaretakerCashPayment {
  if (typeof value !== "object" || value === null) return false;
  const payment = value as Record<string, unknown>;
  return (
    typeof payment["id"] === "string" &&
    typeof payment["caretakerId"] === "string" &&
    typeof payment["propertyId"] === "string" &&
    typeof payment["unitId"] === "string" &&
    typeof payment["tenantName"] === "string" &&
    typeof payment["amount"] === "number" &&
    typeof payment["receivedAt"] === "string" &&
    typeof payment["note"] === "string" &&
    ["awaiting-approval", "approved", "rejected"].includes(String(payment["status"])) &&
    (typeof payment["reviewedAt"] === "string" || payment["reviewedAt"] === null) &&
    (typeof payment["reviewedBy"] === "string" || payment["reviewedBy"] === null)
  );
}

function isCaretakerActivity(value: unknown): value is CaretakerActivity {
  if (typeof value !== "object" || value === null) return false;
  const activity = value as Record<string, unknown>;
  return (
    typeof activity["id"] === "string" &&
    typeof activity["caretakerId"] === "string" &&
    typeof activity["propertyId"] === "string" &&
    typeof activity["action"] === "string" &&
    typeof activity["createdAt"] === "string" &&
    typeof activity["details"] === "string"
  );
}

function isCaretakerComplaintUpdate(value: unknown): value is CaretakerComplaintUpdate {
  if (typeof value !== "object" || value === null) return false;
  const update = value as Record<string, unknown>;
  return (
    typeof update["id"] === "string" &&
    typeof update["caretakerId"] === "string" &&
    typeof update["propertyId"] === "string" &&
    typeof update["complaintId"] === "string" &&
    ["acknowledged", "in-progress", "resolved"].includes(String(update["status"])) &&
    typeof update["vendor"] === "string" &&
    typeof update["note"] === "string" &&
    (typeof update["photoDataUrl"] === "string" || update["photoDataUrl"] === null) &&
    typeof update["createdAt"] === "string"
  );
}

function isCaretakerNotice(value: unknown): value is CaretakerNotice {
  if (typeof value !== "object" || value === null) return false;
  const notice = value as Record<string, unknown>;
  return (
    typeof notice["id"] === "string" &&
    typeof notice["caretakerId"] === "string" &&
    typeof notice["propertyId"] === "string" &&
    typeof notice["templateId"] === "string" &&
    typeof notice["message"] === "string" &&
    typeof notice["createdAt"] === "string"
  );
}

function isCaretakerViewing(value: unknown): value is CaretakerViewing {
  if (typeof value !== "object" || value === null) return false;
  const viewing = value as Record<string, unknown>;
  return (
    typeof viewing["id"] === "string" &&
    typeof viewing["caretakerId"] === "string" &&
    typeof viewing["propertyId"] === "string" &&
    typeof viewing["unitId"] === "string" &&
    typeof viewing["visitorName"] === "string" &&
    typeof viewing["visitorPhone"] === "string" &&
    typeof viewing["scheduledAt"] === "string" &&
    typeof viewing["createdAt"] === "string"
  );
}

function isDepositEntry(value: unknown): value is DepositLedgerEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry["id"] === "string" &&
    (typeof entry["tenancyId"] === "string" || entry["tenancyId"] === null) &&
    typeof entry["unitId"] === "string" &&
    typeof entry["tenant"] === "string" &&
    typeof entry["unit"] === "string" &&
    typeof entry["amount"] === "number" &&
    typeof entry["receivedAt"] === "string" &&
    ["Held", "Refund pending", "Partly refunded", "Refunded", "Disputed"].includes(
      String(entry["status"]),
    ) &&
    Array.isArray(entry["deductions"]) &&
    entry["deductions"].every(
      (deduction) =>
        typeof deduction === "object" &&
        deduction !== null &&
        typeof (deduction as Record<string, unknown>)["description"] === "string" &&
        typeof (deduction as Record<string, unknown>)["amount"] === "number",
    ) &&
    typeof entry["arrearsAtRefund"] === "number" &&
    (typeof entry["refundAmount"] === "number" || entry["refundAmount"] === null) &&
    (typeof entry["refundRequestedAt"] === "string" || entry["refundRequestedAt"] === null) &&
    (typeof entry["resolvedAt"] === "string" || entry["resolvedAt"] === null)
  );
}

function isMoveInRequest(value: unknown): value is MoveInPaymentRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  return (
    typeof request["id"] === "string" &&
    typeof request["tenancyId"] === "string" &&
    typeof request["unitId"] === "string" &&
    typeof request["tenantName"] === "string" &&
    typeof request["amountDue"] === "number" &&
    typeof request["amountPaid"] === "number" &&
    typeof request["rentPaid"] === "number" &&
    typeof request["depositPaid"] === "number" &&
    ["Pending", "Paid"].includes(String(request["status"])) &&
    typeof request["createdAt"] === "string"
  );
}

function isRentPeriod(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
