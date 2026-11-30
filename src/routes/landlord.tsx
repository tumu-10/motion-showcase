import { createFileRoute } from "@tanstack/react-router";
import {
  BadgeDollarSign,
  Bot,
  Building2,
  CalendarRange,
  ChartNoAxesCombined,
  LayoutGrid,
  Landmark,
  MessageSquareText,
  BellRing,
  Settings,
  ShieldCheck,
  Users,
  WalletCards,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdvanceView } from "@/components/landlord/AdvanceView";
import { AutomationView } from "@/components/landlord/AutomationView";
import { ComplaintsView } from "@/components/landlord/ComplaintsView";
import { CaretakerManagementView } from "@/components/landlord/CaretakerManagementView";
import { EfrisView } from "@/components/landlord/EfrisView";
import { HomeServicesManagement } from "@/components/landlord/HomeServicesManagement";
import { MoveInWizard, type MoveInSubmission } from "@/components/landlord/MoveInWizard";
import { NoticesView } from "@/components/landlord/NoticesView";
import { NotificationCenter } from "@/components/shared/NotificationCenter";
import { Overview } from "@/components/landlord/Overview";
import { PaymentsView } from "@/components/landlord/PaymentsView";
import { ReportsView } from "@/components/landlord/ReportsView";
import { ReceiptSettings } from "@/components/landlord/ReceiptSettings";
import { SecurityView } from "@/components/landlord/SecurityView";
import { UnitSheet } from "@/components/landlord/UnitSheet";
import { TenantProfileView } from "@/components/landlord/TenantProfileView";
import { UraView } from "@/components/landlord/UraView";
import { UnitsView } from "@/components/landlord/UnitsView";
import { TenantImportWizard } from "@/components/landlord/TenantImportWizard";
import { RentScoreApplicantsView } from "@/components/landlord/RentScoreApplicantsView";
import { DashShell, type NavItem } from "@/components/shared/DashShell";
import { CalendarView, type CalendarEvent } from "@/components/shared/CalendarView";
import { formatUGX, getRentStatus } from "@/lib/rent";
import { getReceiptRecords } from "@/lib/receipt-branding";
import {
  createNotification,
  readNotificationPreferences,
  sendNotification,
} from "@/lib/notifications";
import { calculateMoveInTotal, formatCoveredUntil, recordMoveInPayment } from "@/lib/tenancy";
import { issueDepositReceipt, issueRentReceipt } from "@/lib/receipt-helpers";
import type { DepositDeduction, Tenancy, TenantTermination } from "@/lib/tenancy";
import type { PropertyHomeServiceSettings, HomeServiceRequestStatus } from "@/lib/home-services";
import {
  addRentPeriodMonths,
  currentRentPeriod,
  formatRentPeriodRange,
  getNextUncoveredRentPeriod,
  getUnitPeriodCredit,
  getUnitRentChargeForMonths,
  localDateIso,
  allocateRentPayment,
} from "@/lib/rent-accounting";
import { useRentDemoData } from "@/lib/useRentDemoData";
import type { ReportKind } from "@/lib/reports";
import { setTenantActive, type TenantNotice } from "@/lib/tenant-demo";
import { defaultLandlordDemoSettings, readLandlordDemoSettings } from "@/lib/demo-settings";
import type {
  RentAuditLogEntry,
  RentDemoState,
  RentScoreApplication,
  TenantImportBatch,
} from "@/lib/rent-demo";
import { dataSource } from "@/lib/data-source";
import { requireRole } from "@/lib/auth/route-guards";
import { authService } from "@/lib/auth/auth-service";
import { isDemoMode } from "@/lib/demo-mode";
import { LandlordReviewDashboard } from "@/components/auth/LandlordOnboarding";
import { SessionActivityGuard } from "@/components/auth/SessionActivityGuard";
import type {
  LedgerEntry,
  RentPaymentMethod,
  Complaint,
  TenantNotification,
  Unit,
} from "@/lib/sample-data";
import type { TenantImportPreviewRow } from "@/lib/tenant-import";
import {
  caretakerPropertyId,
  type Caretaker,
  type CaretakerActivity,
  type CaretakerPermissions,
} from "@/lib/caretaker";
import { normalizeAuthPhone } from "@/lib/auth/auth-service";

export const Route = createFileRoute("/landlord")({
  beforeLoad: () => requireRole("landlord", { allowDemo: true }),
  head: () => ({
    meta: [
      { title: "Landlord dashboard | Propatiz" },
      {
        name: "description",
        content:
          "See who has paid, send rent reminders, manage tenant complaints and export payment records. Explore the Propatiz landlord dashboard.",
      },
      { property: "og:title", content: "Propatiz landlord dashboard" },
      {
        property: "og:description",
        content:
          "Rent collection, units, complaints and payments in one dashboard for landlords and property managers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandlordPage,
});

type View =
  | "overview"
  | "units"
  | "applicants"
  | "complaints"
  | "payments"
  | "calendar"
  | "reports"
  | "automation"
  | "advance"
  | "security"
  | "notices"
  | "notifications"
  | "ura"
  | "efris"
  | "home-services"
  | "caretakers"
  | "settings"
  | "tenant-profile";

function LandlordPage() {
  const session = authService.getSession();
  if (session?.role === "landlord" && session.landlordStatus !== "verified") {
    return (
      <SessionActivityGuard>
        <LandlordReviewDashboard />
      </SessionActivityGuard>
    );
  }
  return (
    <SessionActivityGuard>
      <LandlordDashboard />
    </SessionActivityGuard>
  );
}

function LandlordDashboard() {
  const [view, setView] = useState<View>("automation");
  const [defaultRentDueDay, setDefaultRentDueDay] = useState(
    defaultLandlordDemoSettings.defaultRentDueDay,
  );
  const [reportsInitialReport, setReportsInitialReport] = useState<ReportKind | undefined>();
  const { data: rentData, setData: setRentData } = useRentDemoData();
  const signedInLandlord = dataSource.landlords.find(
    (landlord) =>
      landlord.contact.toLowerCase() === authService.getOnboarding().name.trim().toLowerCase(),
  );
  const landlordId = signedInLandlord?.id ?? dataSource.landlords[0]?.id ?? "ll1";
  const landlordName = signedInLandlord?.name ?? "Your landlord account";
  const period = currentRentPeriod();
  const units = useMemo(
    () =>
      rentData.units.map((unit) => {
        const pending = rentData.tenancies.find(
          (tenancy) => tenancy.unitId === unit.id && tenancy.status === "Pending move-in",
        );
        return {
          ...unit,
          pendingMoveIn: !!pending,
          pendingTenant: pending?.tenantName,
          paid: !!unit.tenant && getUnitPeriodCredit(unit, rentData.ledger, period) >= unit.rent,
        };
      }),
    [period, rentData.ledger, rentData.tenancies, rentData.units],
  );
  const ledger = rentData.ledger;
  const landlordNotifications = rentData.notifications.filter(
    (notification) => notification.audience === "landlord",
  );
  const unreadLandlordNotifications = landlordNotifications.filter(
    (notification) => !notification.read,
  ).length;
  const [requests, setRequests] = useState<Complaint[]>(() => dataSource.complaints);
  const [reminded, setReminded] = useState<string[]>([]);
  const [openUnitId, setOpenUnitId] = useState<string | null>(null);
  const [profileTenancyId, setProfileTenancyId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [presetUnit, setPresetUnit] = useState<string | undefined>();
  const [noticePresetUnitId, setNoticePresetUnitId] = useState<string | undefined>();

  useEffect(() => {
    try {
      setDefaultRentDueDay(readLandlordDemoSettings().defaultRentDueDay);
    } catch (error) {
      toast.error("Landlord settings could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  }, []);

  useEffect(() => {
    const due = rentData.terminations.filter(
      (termination) =>
        termination.status === "scheduled" && termination.moveOutDate <= localDateIso(),
    );
    if (due.length === 0) return;
    let nextState = rentData;
    const actor = authService.getSession()?.userId ?? "demo-landlord";
    for (const termination of due) {
      const tenancy = rentData.tenancies.find((item) => item.id === termination.tenancyId);
      if (tenancy?.accessCode) authService.revokeInvite(tenancy.accessCode);
      nextState = completeTenantTermination(nextState, termination, actor);
      const unit = rentData.units.find((item) => item.id === termination.unitId);
      if (unit) setTenantActive(false, unit.unit);
    }
    setRentData(nextState);
    toast.success(
      `${due.length} scheduled tenancy termination${due.length === 1 ? "" : "s"} completed.`,
    );
  }, [rentData, setRentData]);

  const openUnit = units.find((u) => u.id === openUnitId) ?? null;
  const openTenancy = openUnit
    ? (rentData.tenancies.find(
        (tenancy) => tenancy.unitId === openUnit.id && tenancy.status !== "Ended",
      ) ?? null)
    : null;
  const profileTenancy =
    rentData.tenancies.find((tenancy) => tenancy.id === profileTenancyId) ?? null;
  const profileUnit = profileTenancy
    ? (units.find((unit) => unit.id === profileTenancy.unitId) ?? null)
    : null;
  const profileTermination =
    rentData.terminations.find((termination) => termination.tenancyId === profileTenancy?.id) ??
    null;
  const openMoveInRequest = openTenancy
    ? (rentData.moveInRequests.find((request) => request.tenancyId === openTenancy.id) ?? null)
    : null;
  const vacant = useMemo(
    () => units.filter((unit) => !unit.tenant && !unit.pendingMoveIn),
    [units],
  );
  const caretakerProperties = useMemo(
    () =>
      Array.from(
        new Map(units.map((unit) => [caretakerPropertyId(unit.property), unit.property])),
      ).map(([id, name]) => ({ id, name })),
    [units],
  );
  const landlordCaretakerIds = useMemo(
    () =>
      new Set(
        rentData.caretakers
          .filter((caretaker) => caretaker.landlordId === landlordId)
          .map((caretaker) => caretaker.id),
      ),
    [landlordId, rentData.caretakers],
  );
  const overdueCount = units.filter(
    (u) => u.tenant && getRentStatus(u.daysUntilDue, u.paid) === "overdue",
  ).length;
  const openComplaints = requests.filter((r) => r.stage !== "resolved").length;

  const importTenantRows = async (
    rows: TenantImportPreviewRow[],
    fileName: string,
    createMissingUnits: boolean,
    onProgress: (progress: number) => void,
  ): Promise<TenantImportBatch> => {
    if (!isDemoMode) {
      throw new Error(
        "Bulk tenant import is not available until landlord data storage is connected.",
      );
    }

    const now = new Date();
    const today = localDateIso(now);
    const batchId = `tenant-import-${crypto.randomUUID()}`;
    const actor = authService.getSession()?.userId ?? "demo-landlord";
    const landlordName = authService.getOnboarding().name.trim() || "Your landlord";
    const nextUnits = [...rentData.units];
    const nextTenancies = [...rentData.tenancies];
    const nextLedger = [...rentData.ledger];
    const nextDeposits = [...rentData.depositLedger];
    const rowResults: TenantImportBatch["results"] = [];
    const tenancyIds: string[] = [];
    const unitIds: string[] = [];
    const createdUnitIds: string[] = [];
    const previousUnits: Unit[] = [];
    const ledgerEntryIds: string[] = [];
    const depositEntryIds: string[] = [];
    const invites: TenantImportBatch["invites"] = [];
    const inviteCodes: string[] = [];
    const preImportLedgerEntryIds = rentData.ledger.map((entry) => entry.id);

    try {
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index]!;
        const { value } = row;
        const unitLabel = `${value.propertyName} · Unit ${value.unit}`;
        if (row.errors.length > 0) {
          rowResults.push({
            rowNumber: row.rowNumber,
            tenantName: value.tenantName,
            unitLabel,
            outcome: "skipped",
            reason: row.errors.join(" "),
          });
        } else {
          let unit = nextUnits.find(
            (item) =>
              item.property.trim().toLocaleLowerCase() ===
                value.propertyName.trim().toLocaleLowerCase() &&
              item.unit.trim().toLocaleLowerCase() === value.unit.trim().toLocaleLowerCase(),
          );
          const pendingMoveIn = unit
            ? nextTenancies.some(
                (tenancy) => tenancy.unitId === unit?.id && tenancy.status === "Pending move-in",
              )
            : false;
          if (unit?.tenant || pendingMoveIn) {
            rowResults.push({
              rowNumber: row.rowNumber,
              tenantName: value.tenantName,
              unitLabel,
              outcome: "skipped",
              reason: "The unit is already occupied or has a pending move-in.",
            });
          } else if (!unit && !createMissingUnits) {
            rowResults.push({
              rowNumber: row.rowNumber,
              tenantName: value.tenantName,
              unitLabel,
              outcome: "skipped",
              reason: "Unit not found. Select “Create units” to include this row.",
            });
          } else {
            if (!unit) {
              unit = {
                id: `import-unit-${crypto.randomUUID()}`,
                property: value.propertyName.trim(),
                unit: value.unit.trim(),
                tenant: null,
                phone: "",
                rent: value.monthlyRent,
                dueDay: value.dueDay,
                daysUntilDue: 0,
                paid: false,
                leaseEnds: "-",
              };
              nextUnits.push(unit);
              createdUnitIds.push(unit.id);
            } else if (!previousUnits.some((previous) => previous.id === unit!.id)) {
              previousUnits.push({ ...unit });
            }

            const tenancyId = `import-tenancy-${crypto.randomUUID()}`;
            const tenancy: Tenancy = {
              id: tenancyId,
              unitId: unit.id,
              tenantName: value.tenantName.trim(),
              phone: value.phone,
              email: "",
              monthlyRent: value.monthlyRent,
              startDate: value.moveInDate,
              dueDay: value.dueDay,
              advanceMonths: value.monthsPaidInAdvance,
              depositMonths: value.securityDepositHeld / value.monthlyRent,
              advanceAgreedByBoth: false,
              advanceAgreementNote: "",
              status: "Active",
              agreementFile: null,
              tenantIdType: value.nationalId ? "National ID" : "",
              tenantIdNumber: value.nationalId.trim(),
              copyGivenToTenantAt: null,
              inviteStatus: "Imported, not yet invited",
              importBatchId: batchId,
              notes: value.notes.trim(),
              openingBalanceOwed: value.currentBalanceOwed,
              inviteOptOut: false,
            };
            const code = authService.createInvite({
              landlordName,
              propertyName: unit.property,
              unitName: unit.unit,
              tenancyId,
            });
            const inviteDetails = authService.getInvite(code);
            tenancy.accessCode = code;
            if (inviteDetails?.expiresAt) tenancy.accessCodeExpiresAt = inviteDetails.expiresAt;
            inviteCodes.push(code);
            invites.push({ tenancyId, code, status: "not-sent" });
            tenancyIds.push(tenancyId);
            unitIds.push(unit.id);
            nextTenancies.unshift(tenancy);

            const openingBalance: LedgerEntry = {
              id: `import-opening-balance-${crypto.randomUUID()}`,
              date: formatLedgerDate(today),
              receivedAt: today,
              tenant: tenancy.tenantName,
              unitId: unit.id,
              unit: unit.unit,
              amount: value.currentBalanceOwed,
              method: "Imported",
              reference: `OPENING-BALANCE-${batchId}-${row.rowNumber}`,
              status: "Confirmed",
              entryType: "opening-balance",
              rentPeriod: currentRentPeriod(now),
              monthsCovered: 1,
            };
            nextLedger.unshift(openingBalance);
            ledgerEntryIds.push(openingBalance.id);

            if (value.lastPaymentAmount > 0 && value.lastPaymentDate) {
              const lastPayment: LedgerEntry = {
                id: `import-payment-${crypto.randomUUID()}`,
                date: formatLedgerDate(value.lastPaymentDate),
                receivedAt: value.lastPaymentDate,
                tenant: tenancy.tenantName,
                unitId: unit.id,
                unit: unit.unit,
                amount: value.lastPaymentAmount,
                method: "Imported",
                reference: `LAST-PAYMENT-${batchId}-${row.rowNumber}`,
                status: "Confirmed",
                entryType: "payment",
                rentPeriod: value.lastPaymentDate.slice(0, 7),
                monthsCovered: 1,
              };
              nextLedger.unshift(lastPayment);
              ledgerEntryIds.push(lastPayment.id);
            }

            if (value.securityDepositHeld > 0) {
              const depositId = `import-deposit-${crypto.randomUUID()}`;
              nextDeposits.unshift({
                id: depositId,
                tenancyId,
                unitId: unit.id,
                tenant: tenancy.tenantName,
                unit: unit.unit,
                amount: value.securityDepositHeld,
                receivedAt: today,
                status: "Held",
                deductions: [],
                arrearsAtRefund: 0,
                refundAmount: null,
                refundRequestedAt: null,
                resolvedAt: null,
              });
              depositEntryIds.push(depositId);
            }

            const dueDay = value.dueDay;
            const updatedUnit: Unit = {
              ...unit,
              tenant: tenancy.tenantName,
              phone: value.phone,
              email: undefined,
              rent: value.monthlyRent,
              dueDay,
              daysUntilDue: dueDay - now.getDate(),
              paid: false,
              leaseEnds: new Intl.DateTimeFormat("en-UG", {
                month: "short",
                year: "numeric",
              }).format(
                new Date(`${addRentPeriodMonths(value.moveInDate.slice(0, 7), 12)}-01T00:00:00`),
              ),
              occupants: undefined,
              occupation: undefined,
              sex: undefined,
              pendingMoveIn: false,
              pendingTenant: undefined,
              vacantSince: undefined,
            };
            const updatedIndex = nextUnits.findIndex((item) => item.id === unit?.id);
            nextUnits[updatedIndex] = updatedUnit;
            if (
              getUnitPeriodCredit(updatedUnit, nextLedger, currentRentPeriod(now)) >=
              updatedUnit.rent
            ) {
              nextUnits[updatedIndex] = { ...updatedUnit, paid: true };
            }
            rowResults.push({
              rowNumber: row.rowNumber,
              tenantName: value.tenantName,
              unitLabel,
              outcome: "created",
              tenancyId,
            });
          }
        }

        if ((index + 1) % 25 === 0 || index === rows.length - 1) {
          onProgress(Math.round(((index + 1) / rows.length) * 90));
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }
    } catch (error) {
      for (const code of inviteCodes) authService.revokeInvite(code);
      throw error;
    }

    const importedCount = rowResults.filter((result) => result.outcome === "created").length;
    const skippedCount = rowResults.length - importedCount;
    const batch: TenantImportBatch = {
      id: batchId,
      createdAt: now.toISOString(),
      actor,
      fileName,
      rowCount: rows.length,
      importedCount,
      skippedCount,
      results: rowResults,
      tenancyIds,
      unitIds: [...new Set(unitIds)],
      createdUnitIds,
      previousUnits,
      ledgerEntryIds,
      preImportLedgerEntryIds,
      depositEntryIds,
      invites,
    };
    const auditEntry: RentAuditLogEntry = {
      id: `audit-${batchId}`,
      unitId: batch.unitIds[0] ?? "",
      actor,
      createdAt: now.toISOString(),
      action: "Tenant import",
      changes: JSON.stringify({
        batchId,
        fileName,
        rowCount: rows.length,
        importedCount,
        skippedCount,
      }),
    };
    setRentData({
      ...rentData,
      units: nextUnits,
      tenancies: nextTenancies,
      ledger: nextLedger,
      depositLedger: nextDeposits,
      tenantImportBatches: [batch, ...rentData.tenantImportBatches],
      auditLog: [auditEntry, ...rentData.auditLog],
    });
    onProgress(100);
    return batch;
  };

  const undoTenantImport = (batchId: string) => {
    const batch = rentData.tenantImportBatches.find((item) => item.id === batchId);
    if (!batch || batch.undoneAt)
      return { ok: false, reason: "This import is no longer available to undo." };
    if (Date.now() - new Date(batch.createdAt).getTime() > 24 * 60 * 60 * 1000) {
      return { ok: false, reason: "Imports can only be undone within 24 hours." };
    }
    const baselineEntryIds = new Set([...batch.ledgerEntryIds, ...batch.preImportLedgerEntryIds]);
    const paymentRecorded = rentData.ledger.some(
      (entry) =>
        batch.unitIds.includes(entry.unitId) &&
        entry.entryType !== "opening-balance" &&
        !baselineEntryIds.has(entry.id),
    );
    if (paymentRecorded) {
      return {
        ok: false,
        reason: "A payment has been recorded on an imported tenant. This import cannot be undone.",
      };
    }

    const previousUnits = new Map(batch.previousUnits.map((unit) => [unit.id, unit]));
    for (const invite of batch.invites) authService.revokeInvite(invite.code);
    const undoneAt = new Date().toISOString();
    setRentData((current) => ({
      ...current,
      units: current.units
        .filter((unit) => !batch.createdUnitIds.includes(unit.id))
        .map((unit) => previousUnits.get(unit.id) ?? unit),
      tenancies: current.tenancies.filter((tenancy) => !batch.tenancyIds.includes(tenancy.id)),
      ledger: current.ledger.filter((entry) => !batch.ledgerEntryIds.includes(entry.id)),
      depositLedger: current.depositLedger.filter(
        (entry) => !batch.depositEntryIds.includes(entry.id),
      ),
      tenantImportBatches: current.tenantImportBatches.map((item) =>
        item.id === batchId ? { ...item, undoneAt } : item,
      ),
      auditLog: [
        {
          id: `audit-undo-${batchId}`,
          unitId: batch.unitIds[0] ?? "",
          actor: authService.getSession()?.userId ?? "demo-landlord",
          createdAt: undoneAt,
          action: "Tenant import undone",
          changes: JSON.stringify({ batchId, fileName: batch.fileName }),
        },
        ...current.auditLog,
      ],
    }));
    return { ok: true };
  };

  const sendTenantInvites = (batchId: string, channel: "sms" | "whatsapp") => {
    const batch = rentData.tenantImportBatches.find((item) => item.id === batchId);
    if (!batch || batch.undoneAt) {
      return { sent: 0, queued: 0, skipped: 0, message: "This import is no longer available." };
    }
    const preferences = readNotificationPreferences();
    const now = new Date();
    const localHour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Kampala",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(now),
    );
    const isQuietHours = localHour < 7 || localHour >= 21;
    const queuedUntil = isQuietHours ? nextKampalaInviteTime(now) : undefined;
    let sent = 0;
    let queued = 0;
    let skipped = 0;
    const updatedInvites = batch.invites.map((invite) => {
      if (invite.status === "sent" || invite.status === "opted-out") return invite;
      const tenancy = rentData.tenancies.find((item) => item.id === invite.tenancyId);
      if (!tenancy || tenancy.inviteOptOut || !preferences.tenant[channel]) {
        skipped += 1;
        return { ...invite, status: "opted-out" as const, channel };
      }
      if (isQuietHours) {
        queued += 1;
        return { ...invite, status: "queued" as const, channel, queuedUntil };
      }
      const unit = rentData.units.find((item) => item.id === tenancy.unitId);
      if (!unit) throw new Error("The unit for an imported tenant invitation could not be found.");
      const inviteUrl = `${window.location.origin}/join/${invite.code}`;
      const delivery = sendNotification(tenancy.phone, channel, "tenant-import-invite", {
        id: `tenant-import-invite:${batchId}:${tenancy.id}:${channel}`,
        audience: "tenant",
        unitId: unit.id,
        unit: unit.unit,
        kind: "update",
        title: "Your landlord invited you to Propatiz",
        message: `Join ${unit.property} · Unit ${unit.unit} on Propatiz. Use invite code ${invite.code}: ${inviteUrl}`,
        createdAt: now.toISOString(),
        read: false,
      });
      if (delivery.status === "disabled") {
        queued += 1;
        return { ...invite, status: "queued" as const, channel };
      }
      sent += 1;
      return { ...invite, status: "sent" as const, channel };
    });
    const updatedTenancies = rentData.tenancies.map((tenancy) => {
      const invite = updatedInvites.find((item) => item.tenancyId === tenancy.id);
      if (!invite) return tenancy;
      if (invite.status === "sent") return { ...tenancy, inviteStatus: "Invited" as const };
      if (invite.status === "queued") return { ...tenancy, inviteStatus: "Invite queued" as const };
      return tenancy;
    });
    setRentData({
      ...rentData,
      tenancies: updatedTenancies,
      tenantImportBatches: rentData.tenantImportBatches.map((item) =>
        item.id === batchId ? { ...item, invites: updatedInvites } : item,
      ),
    });
    return {
      sent,
      queued,
      skipped,
      ...(queued > 0 && !isQuietHours
        ? { message: "Channel is not configured; no messages were sent." }
        : isQuietHours
          ? { message: "Quiet hours: invitations were queued for 7am Kampala time." }
          : {}),
    };
  };

  const createTenantAccessCode = (
    tenancy: Tenancy,
    unit: Unit,
    action = "Tenant access code created",
  ) => {
    const code = authService.createInvite({
      landlordName: authService.getOnboarding().name.trim() || "Your landlord",
      propertyName: unit.property,
      unitName: unit.unit,
      tenancyId: tenancy.id,
    });
    const invite = authService.getInvite(code);
    if (!invite?.expiresAt) throw new Error("The new tenant access code could not be verified.");
    setRentData((current) => ({
      ...current,
      tenancies: current.tenancies.map((item) =>
        item.id === tenancy.id
          ? {
              ...item,
              accessCode: code,
              accessCodeExpiresAt: invite.expiresAt,
              inviteStatus: "Imported, not yet invited",
            }
          : item,
      ),
      auditLog: [
        {
          id: `audit-access-code-${crypto.randomUUID()}`,
          unitId: unit.id,
          actor: authService.getSession()?.userId ?? "demo-landlord",
          createdAt: new Date().toISOString(),
          action,
          changes: `A single-use access code was issued for ${tenancy.tenantName}.`,
        },
        ...current.auditLog,
      ],
    }));
    return code;
  };

  const inviteCaretaker = (input: {
    name: string;
    phone: string;
    propertyIds: string[];
    permissions: CaretakerPermissions;
    expenseApprovalLimit: number;
  }) => {
    if (!isDemoMode) throw new Error("Caretaker invites require connected backend storage.");
    const phone = normalizeAuthPhone(input.phone);
    if (!phone) throw new Error("Enter a valid MTN or Airtel number.");
    if (
      rentData.caretakers.some(
        (caretaker) => caretaker.phone === phone && caretaker.status !== "removed",
      )
    ) {
      throw new Error("A caretaker with this phone is already on your team.");
    }
    const id = `caretaker-${crypto.randomUUID()}`;
    const assignedNames = caretakerProperties
      .filter((property) => input.propertyIds.includes(property.id))
      .map((property) => property.name);
    if (assignedNames.length === 0) throw new Error("Choose at least one assigned property.");
    const code = authService.createInvite({
      landlordName: landlordName,
      propertyName: assignedNames.join(", "),
      unitName: "Caretaker access",
      role: "caretaker",
      caretakerId: id,
    });
    const now = new Date().toISOString();
    const caretaker: Caretaker = {
      id,
      landlordId,
      name: input.name,
      phone,
      propertyIds: input.propertyIds,
      permissions: input.permissions,
      expenseApprovalLimit: input.expenseApprovalLimit,
      status: "invited",
      inviteCode: code,
      createdAt: now,
      joinedAt: null,
      suspendedAt: null,
      removedAt: null,
    };
    const events: CaretakerActivity[] = input.propertyIds.map((propertyId) => ({
      id: `caretaker-activity-${crypto.randomUUID()}`,
      caretakerId: id,
      propertyId,
      action: "Caretaker invited",
      createdAt: now,
      details: input.name,
    }));
    setRentData((current) => ({
      ...current,
      caretakers: [caretaker, ...current.caretakers],
      caretakerActivity: [...events, ...current.caretakerActivity],
    }));
    return code;
  };

  const saveCaretakerControls = (
    caretakerId: string,
    permissions: CaretakerPermissions,
    expenseApprovalLimit: number,
  ) => {
    const now = new Date().toISOString();
    setRentData((current) => {
      const caretaker = current.caretakers.find((item) => item.id === caretakerId);
      if (!caretaker || caretaker.landlordId !== landlordId) return current;
      return {
        ...current,
        caretakers: current.caretakers.map((item) =>
          item.id === caretakerId ? { ...item, permissions, expenseApprovalLimit } : item,
        ),
        caretakerActivity: [
          ...caretaker.propertyIds.map((propertyId) => ({
            id: `caretaker-activity-${crypto.randomUUID()}`,
            caretakerId,
            propertyId,
            action: "Caretaker permissions updated",
            createdAt: now,
            details: "Access permissions and expense approval limit changed.",
          })),
          ...current.caretakerActivity,
        ],
      };
    });
  };

  const changeCaretakerStatus = (caretaker: Caretaker, status: "suspended" | "removed") => {
    if (caretaker.landlordId !== landlordId) return;
    const now = new Date().toISOString();
    if (caretaker.inviteCode) authService.revokeInvite(caretaker.inviteCode);
    authService.revokeCaretakerAccess(caretaker.id);
    setRentData((current) => ({
      ...current,
      caretakers: current.caretakers.map((item) =>
        item.id === caretaker.id
          ? {
              ...item,
              status,
              inviteCode: null,
              suspendedAt: status === "suspended" ? now : item.suspendedAt,
              removedAt: status === "removed" ? now : item.removedAt,
            }
          : item,
      ),
      caretakerActivity: [
        ...caretaker.propertyIds.map((propertyId) => ({
          id: `caretaker-activity-${crypto.randomUUID()}`,
          caretakerId: caretaker.id,
          propertyId,
          action: status === "removed" ? "Caretaker removed" : "Caretaker suspended",
          createdAt: now,
          details: "Access was revoked immediately in this demo browser.",
        })),
        ...current.caretakerActivity,
      ],
    }));
    toast.success(status === "removed" ? "Caretaker removed." : "Caretaker access suspended.");
  };

  const reviewCaretakerExpense = (expenseId: string, decision: "approved" | "rejected") => {
    const expense = rentData.caretakerExpenses.find(
      (item) =>
        item.id === expenseId &&
        item.status === "awaiting-approval" &&
        landlordCaretakerIds.has(item.caretakerId),
    );
    if (!expense) {
      toast.error("This expense is no longer waiting for your decision.");
      return;
    }
    const now = new Date().toISOString();
    setRentData((current) => ({
      ...current,
      caretakerExpenses: current.caretakerExpenses.map((expense) =>
        expense.id === expenseId &&
        expense.status === "awaiting-approval" &&
        landlordCaretakerIds.has(expense.caretakerId)
          ? { ...expense, status: decision, reviewedAt: now, reviewedBy: landlordName }
          : expense,
      ),
      auditLog: [
        {
          id: `caretaker-expense-review:${expenseId}:${now}`,
          unitId: "portfolio",
          actor: landlordName,
          createdAt: now,
          action: `Caretaker expense ${decision}`,
          changes: `${expense.category} expense of UGX ${expense.amount.toLocaleString("en-UG")} reviewed.`,
        },
        ...current.auditLog,
      ],
    }));
    toast.success(decision === "approved" ? "Expense approved." : "Expense rejected.");
  };

  const editCaretakerExpense = (expenseId: string, patch: { amount: number; note: string }) => {
    if (!Number.isSafeInteger(patch.amount) || patch.amount <= 0 || !patch.note.trim()) {
      toast.error("Enter a positive whole-UGX amount and a note before saving.");
      return;
    }
    const expense = rentData.caretakerExpenses.find(
      (item) =>
        item.id === expenseId &&
        item.status === "awaiting-approval" &&
        landlordCaretakerIds.has(item.caretakerId),
    );
    if (!expense) {
      toast.error("This expense is no longer waiting for your decision.");
      return;
    }
    const now = new Date().toISOString();
    setRentData((current) => {
      const expense = current.caretakerExpenses.find(
        (item) =>
          item.id === expenseId &&
          item.status === "awaiting-approval" &&
          landlordCaretakerIds.has(item.caretakerId),
      );
      if (!expense) return current;
      return {
        ...current,
        caretakerExpenses: current.caretakerExpenses.map((item) =>
          item.id === expenseId ? { ...item, amount: patch.amount, note: patch.note.trim() } : item,
        ),
        auditLog: [
          {
            id: `caretaker-expense-edit:${expenseId}:${now}`,
            unitId: "portfolio",
            actor: landlordName,
            createdAt: now,
            action: "Caretaker expense edited",
            changes: `UGX ${expense.amount.toLocaleString("en-UG")} changed to UGX ${patch.amount.toLocaleString("en-UG")}; note updated.`,
          },
          ...current.auditLog,
        ],
      };
    });
    toast.success("Expense changes saved for review.");
  };

  const reviewCaretakerCashPayment = (paymentId: string, decision: "approved" | "rejected") => {
    const now = new Date();
    const reviewedAt = now.toISOString();
    setRentData((current) => {
      const payment = current.caretakerCashPayments.find(
        (entry) =>
          entry.id === paymentId &&
          entry.status === "awaiting-approval" &&
          landlordCaretakerIds.has(entry.caretakerId),
      );
      if (!payment) return current;
      const unit = current.units.find((item) => item.id === payment.unitId);
      const approvedLedgerEntry: LedgerEntry | null =
        decision === "approved" && unit
          ? {
              id: `caretaker-cash-${payment.id}`,
              date: new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short" }).format(
                now,
              ),
              receivedAt: payment.receivedAt,
              tenant: payment.tenantName,
              unitId: unit.id,
              unit: unit.unit,
              amount: payment.amount,
              method: "Cash",
              reference: `Caretaker cash · ${payment.id}`,
              status: "Confirmed",
              rentPeriod: getNextUncoveredRentPeriod(unit, current.ledger, currentRentPeriod(now)),
              monthsCovered: 1,
            }
          : null;
      return {
        ...current,
        caretakerCashPayments: current.caretakerCashPayments.map((entry) =>
          entry.id === paymentId
            ? { ...entry, status: decision, reviewedAt, reviewedBy: landlordName }
            : entry,
        ),
        ...(approvedLedgerEntry ? { ledger: [approvedLedgerEntry, ...current.ledger] } : {}),
      };
    });
    toast.success(
      decision === "approved"
        ? "Cash payment approved and added to the rent ledger."
        : "Cash payment rejected; it was not added to the rent ledger.",
    );
  };

  const nav: NavItem<View>[] = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "units", label: "Units", icon: Building2, badge: overdueCount },
    { id: "applicants", label: "Applicants", icon: Users, mobileMore: true },
    { id: "caretakers", label: "Caretakers", icon: Users, mobileMore: true },
    { id: "complaints", label: "Repairs", icon: MessageSquareText, badge: openComplaints },
    { id: "payments", label: "Payments", icon: WalletCards },
    { id: "reports", label: "Reports", icon: ChartNoAxesCombined },
    { id: "automation", label: "Autopilot", icon: Bot, mobileMore: true },
    {
      id: "notifications",
      label: "Notifications",
      icon: BellRing,
      badge: unreadLandlordNotifications,
      mobileMore: true,
    },
    { id: "advance", label: "Advance", icon: BadgeDollarSign, mobileMore: true },
    { id: "security", label: "Security", icon: ShieldCheck, mobileMore: true },
    { id: "notices", label: "Notices", icon: BellRing, mobileMore: true },
    { id: "ura", label: "URA", icon: Landmark, mobileMore: true },
    { id: "efris", label: "EFRIS", icon: ChartNoAxesCombined, mobileMore: true },
    { id: "home-services", label: "Home services", icon: Wrench, mobileMore: true },
    { id: "calendar", label: "Calendar", icon: CalendarRange, mobileMore: true },
    { id: "settings", label: "Settings", icon: Settings, mobileMore: true },
  ];

  const remind = (id: string) => {
    const u = units.find((x) => x.id === id);
    const reminderId = u ? `reminder-${u.id}-${Date.now()}` : null;
    setReminded((r) => [...r, id]);
    if (u) {
      const now = new Date();
      const notification = createNotification({
        id: reminderId!,
        unitId: u.id,
        unit: u.unit,
        audience: "tenant",
        eventType: "rent-due-soon",
        kind: "rent",
        title: "Rent reminder from your landlord",
        message: `Your rent of ${formatUGX(u.rent)} is due. Please contact your landlord if you need help.`,
        createdAt: now.toISOString(),
        read: false,
      });
      setRentData((current) => ({
        ...current,
        notifications: [
          notification,
          ...current.notifications.filter((item) => item.id !== notification.id),
        ],
      }));
    }
    toast.success("Tenant reminder added", {
      description: `${u?.tenant} will see a rent reminder for ${formatUGX(u?.rent ?? 0)}.`,
      action: u
        ? {
            label: "Undo",
            onClick: () => {
              setReminded((r) => r.filter((unitId) => unitId !== u.id));
              setRentData((current) => ({
                ...current,
                notifications: current.notifications.filter((item) => item.id !== reminderId),
              }));
              toast.success("Reminder removed");
            },
          }
        : undefined,
    });
  };

  const remindAdvance = (unit: Unit, coveredUntil: string) => {
    const now = new Date();
    const notification = createNotification({
      id: `advance-reminder-${unit.id}-${Date.now()}`,
      unitId: unit.id,
      unit: unit.unit,
      audience: "tenant",
      eventType: "advance-running-out",
      kind: "advance",
      title: "Your rent advance is running out",
      message: `Your rent is covered through ${formatCoveredUntil(coveredUntil)}. Please plan for your next rent payment.`,
      createdAt: now.toISOString(),
      read: false,
    });
    setReminded((current) => [...current, unit.id]);
    setRentData((current) => ({
      ...current,
      notifications: [notification, ...current.notifications],
    }));
    toast.success("Advance reminder sent", {
      description: `${unit.tenant} has been reminded that rent coverage ends ${formatCoveredUntil(coveredUntil)}.`,
    });
  };

  const createMoveIn = (input: MoveInSubmission) => {
    const now = new Date();
    const { initialPayment, ...moveInFields } = input;
    const tenancy: Tenancy = {
      ...moveInFields,
      id: `tenancy-${Date.now()}`,
      status: "Pending move-in",
    };
    const request = {
      id: `move-in-request-${Date.now()}`,
      tenancyId: tenancy.id,
      unitId: tenancy.unitId,
      tenantName: tenancy.tenantName,
      amountDue: calculateMoveInTotal(
        tenancy.monthlyRent,
        tenancy.advanceMonths,
        tenancy.depositMonths,
      ),
      amountPaid: 0,
      rentPaid: 0,
      depositPaid: 0,
      status: "Pending" as const,
      createdAt: now.toISOString(),
    };
    const unit = rentData.units.find((item) => item.id === tenancy.unitId);
    if (!unit) {
      toast.error("Could not start the move-in", {
        description: "The selected unit is no longer available.",
      });
      return;
    }

    const pendingUnits = rentData.units.map((item) =>
      item.id === unit.id
        ? { ...item, pendingMoveIn: true, pendingTenant: tenancy.tenantName }
        : item,
    );
    const notification = createNotification({
      id: `move-in-notification-${request.id}`,
      unitId: unit.id,
      unit: unit.unit,
      audience: "tenant",
      kind: "rent",
      title: "Move-in payment request",
      message: `${formatUGX(request.amountDue)} is due to start your tenancy at ${unit.unit}. Part payments are allowed.`,
      createdAt: now.toISOString(),
      read: false,
    });
    let nextState = {
      ...rentData,
      units: pendingUnits,
      tenancies: [tenancy, ...rentData.tenancies],
      moveInRequests: [request, ...rentData.moveInRequests],
      notifications: [notification, ...rentData.notifications],
    };
    let moveInPayment: ReturnType<typeof recordMoveInPayment> | undefined;
    let moveInPaymentId: string | undefined;

    try {
      if (initialPayment > 0) {
        moveInPaymentId = `move-in-payment-${Date.now()}`;
        const payment = recordMoveInPayment({
          tenancy,
          request,
          amount: initialPayment,
          units: pendingUnits,
          rentLedger: rentData.ledger,
          depositLedger: rentData.depositLedger,
          receivedAt: localDateIso(now),
          id: moveInPaymentId,
        });
        moveInPayment = payment;
        const paymentNotifications: TenantNotification[] = [
          createNotification({
            id: `move-in-receipt:${moveInPaymentId}`,
            audience: "tenant",
            eventType: "receipt",
            unitId: unit.id,
            unit: unit.unit,
            kind: "payment",
            title: "Move-in payment receipt",
            message: `${formatUGX(initialPayment)} was recorded for ${unit.property} · Unit ${unit.unit}.`,
            createdAt: now.toISOString(),
            read: false,
          }),
        ];
        if (payment.request.rentPaid > 0) {
          paymentNotifications.push(
            createNotification({
              id: `move-in-rent-received:${moveInPaymentId}`,
              audience: "landlord",
              eventType: tenancy.advanceMonths > 1 ? "advance-received" : "payment-received",
              unitId: unit.id,
              unit: unit.unit,
              kind: tenancy.advanceMonths > 1 ? "advance" : "payment",
              title: tenancy.advanceMonths > 1 ? "Advance rent received" : "Rent payment received",
              message: `${formatUGX(payment.request.rentPaid)} was received for ${tenancy.tenantName} · ${unit.property} · Unit ${unit.unit}.`,
              createdAt: now.toISOString(),
              read: false,
            }),
          );
        }
        if (payment.request.depositPaid > 0) {
          paymentNotifications.push(
            createNotification({
              id: `move-in-deposit-received:${moveInPaymentId}`,
              audience: "landlord",
              eventType: "deposit-received",
              unitId: unit.id,
              unit: unit.unit,
              kind: "update",
              title: "Security deposit received",
              message: `${formatUGX(payment.request.depositPaid)} deposit was received for ${tenancy.tenantName} · ${unit.property} · Unit ${unit.unit}.`,
              createdAt: now.toISOString(),
              read: false,
            }),
          );
        }
        nextState = {
          ...nextState,
          units: payment.units,
          ledger: payment.rentLedger,
          depositLedger: payment.depositLedger,
          tenancies: [payment.tenancy, ...rentData.tenancies],
          moveInRequests: [payment.request, ...rentData.moveInRequests],
          notifications: [...paymentNotifications, ...nextState.notifications],
        };
        if (payment.tenancy.status === "Active" && unit.id === "u3") {
          setTenantActive(true, unit.unit);
        }
      }
    } catch (error) {
      toast.error("The initial part payment could not be recorded", {
        description: error instanceof Error ? error.message : "Check the payment amount and retry.",
      });
      return;
    }

    setRentData(nextState);
    if (moveInPayment && moveInPaymentId) {
      try {
        issueMoveInReceipts(moveInPayment, moveInPaymentId, unit.property);
      } catch (error) {
        toast.error("Move-in payment recorded, but a receipt could not be generated", {
          description:
            error instanceof Error ? error.message : "Open Security or Payments and retry.",
        });
      }
    }
    toast.success("Move-in payment request sent", {
      description: `${formatUGX(request.amountDue)} for ${tenancy.tenantName} · Unit ${unit.unit}.`,
    });
  };

  const recordMoveInPartPayment = (amount: number) => {
    if (!openTenancy || !openMoveInRequest || !openUnit) {
      toast.error("This move-in payment request is no longer available.");
      return;
    }
    const now = new Date();
    const paymentId = `move-in-payment-${Date.now()}`;
    try {
      const payment = recordMoveInPayment({
        tenancy: openTenancy,
        request: openMoveInRequest,
        amount,
        units: rentData.units,
        rentLedger: rentData.ledger,
        depositLedger: rentData.depositLedger,
        receivedAt: localDateIso(now),
        id: paymentId,
      });
      const paymentNotifications: TenantNotification[] = [
        createNotification({
          id: `move-in-payment-notification-${Date.now()}`,
          unitId: openUnit.id,
          unit: openUnit.unit,
          audience: "tenant",
          eventType: "receipt",
          kind: "payment",
          title: "Move-in payment received",
          message: `${formatUGX(amount)} was received. ${payment.request.status === "Paid" ? "Your tenancy is active." : `${formatUGX(payment.request.amountDue - payment.request.amountPaid)} remains due.`}`,
          createdAt: now.toISOString(),
          read: false,
        }),
      ];
      const rentReceived = payment.request.rentPaid - openMoveInRequest.rentPaid;
      const depositReceived = payment.request.depositPaid - openMoveInRequest.depositPaid;
      if (rentReceived > 0) {
        paymentNotifications.push(
          createNotification({
            id: `move-in-rent-received:${paymentId}`,
            audience: "landlord",
            eventType: payment.tenancy.advanceMonths > 1 ? "advance-received" : "payment-received",
            unitId: openUnit.id,
            unit: openUnit.unit,
            kind: payment.tenancy.advanceMonths > 1 ? "advance" : "payment",
            title:
              payment.tenancy.advanceMonths > 1 ? "Advance rent received" : "Rent payment received",
            message: `${formatUGX(rentReceived)} was received for ${openTenancy.tenantName} · ${openUnit.property} · Unit ${openUnit.unit}.`,
            createdAt: now.toISOString(),
            read: false,
          }),
        );
      }
      if (depositReceived > 0) {
        paymentNotifications.push(
          createNotification({
            id: `move-in-deposit-received:${paymentId}`,
            audience: "landlord",
            eventType: "deposit-received",
            unitId: openUnit.id,
            unit: openUnit.unit,
            kind: "update",
            title: "Security deposit received",
            message: `${formatUGX(depositReceived)} deposit was received for ${openTenancy.tenantName} · ${openUnit.property} · Unit ${openUnit.unit}.`,
            createdAt: now.toISOString(),
            read: false,
          }),
        );
      }
      setRentData((current) => ({
        ...current,
        units: payment.units,
        ledger: payment.rentLedger,
        depositLedger: payment.depositLedger,
        tenancies: current.tenancies.map((tenancy) =>
          tenancy.id === payment.tenancy.id ? payment.tenancy : tenancy,
        ),
        moveInRequests: current.moveInRequests.map((request) =>
          request.id === payment.request.id ? payment.request : request,
        ),
        notifications: [...paymentNotifications, ...current.notifications],
      }));
      try {
        issueMoveInReceipts(payment, paymentId, openUnit.property);
      } catch (error) {
        toast.error("Part payment recorded, but a receipt could not be generated", {
          description:
            error instanceof Error ? error.message : "Open Security or Payments and retry.",
        });
      }
      if (payment.tenancy.status === "Active" && openUnit.id === "u3") {
        setTenantActive(true, openUnit.unit);
      }
      toast.success(
        payment.tenancy.status === "Active" ? "Tenancy is now active" : "Part payment recorded",
        {
          description:
            payment.tenancy.status === "Active"
              ? `${openTenancy.tenantName} has paid the move-in minimum.`
              : `${formatUGX(payment.request.amountDue - payment.request.amountPaid)} remains before activation.`,
        },
      );
    } catch (error) {
      toast.error("Could not record the part payment", {
        description: error instanceof Error ? error.message : "Check the amount and try again.",
      });
    }
  };

  const proposeDepositRefund = (
    entryId: string,
    deductions: DepositDeduction[],
    arrears: number,
    refundAmount: number,
  ) => {
    const entry = rentData.depositLedger.find((item) => item.id === entryId);
    if (!entry || entry.status === "Refunded" || entry.status === "Partly refunded") {
      toast.error("This deposit can no longer be refunded from this request.");
      return;
    }
    const now = new Date();
    const notification = createNotification({
      id: `deposit-refund-${entry.id}-${Date.now()}`,
      unitId: entry.unitId,
      unit: entry.unit,
      audience: "tenant",
      eventType: "refund-update",
      kind: "update",
      title: "Security deposit refund proposed",
      message: `${formatUGX(refundAmount)} is proposed after ${formatUGX(arrears)} in arrears and ${formatUGX(deductions.reduce((sum, item) => sum + item.amount, 0))} in itemised deductions. You can accept or dispute.`,
      createdAt: now.toISOString(),
      read: false,
    });
    setRentData((current) => ({
      ...current,
      depositLedger: current.depositLedger.map((item) =>
        item.id === entryId
          ? {
              ...item,
              status: "Refund pending",
              deductions,
              arrearsAtRefund: arrears,
              refundAmount,
              refundRequestedAt: now.toISOString(),
              resolvedAt: null,
            }
          : item,
      ),
      notifications: [notification, ...current.notifications],
    }));
    toast.success("Refund proposal sent to the tenant");
  };

  const recordTenantDepositDecision = (entryId: string, decision: "accept" | "dispute") => {
    const entry = rentData.depositLedger.find((item) => item.id === entryId);
    if (!entry || entry.status !== "Refund pending") {
      toast.error("This refund is no longer waiting for a tenant response.");
      return;
    }
    const resolvedAt = new Date().toISOString();
    const status =
      decision === "accept"
        ? (entry.refundAmount ?? 0) < entry.amount
          ? "Partly refunded"
          : "Refunded"
        : "Disputed";
    const notification = createNotification({
      id: `deposit-decision-${entry.id}-${Date.now()}`,
      unitId: entry.unitId,
      unit: entry.unit,
      audience: "landlord",
      eventType: "refund-update",
      kind: "update",
      title: decision === "accept" ? "Deposit refund accepted" : "Deposit refund disputed",
      message:
        decision === "accept"
          ? `The proposed refund of ${formatUGX(entry.refundAmount ?? 0)} was accepted.`
          : "The tenant disputed the proposed deposit deductions. Please contact them to resolve it.",
      createdAt: resolvedAt,
      read: false,
    });
    setRentData((current) => ({
      ...current,
      depositLedger: current.depositLedger.map((item) =>
        item.id === entryId
          ? { ...item, status, resolvedAt: decision === "accept" ? resolvedAt : null }
          : item,
      ),
      notifications: [notification, ...current.notifications],
    }));
  };

  const recordRentPayment = (
    id: string,
    monthsCovered: number,
    method: RentPaymentMethod,
    reference: string,
    receiptPhotoDataUrl?: string,
  ) => {
    const u = units.find((x) => x.id === id);
    if (!u?.tenant) {
      toast.error("Choose an occupied unit before recording rent.");
      return false;
    }
    if (!Number.isInteger(monthsCovered) || monthsCovered < 1 || monthsCovered > 12) {
      toast.error("Choose between 1 and 12 rent months.");
      return false;
    }
    if (!reference.trim() || reference.trim().length > 120) {
      toast.error("Enter a payment reference of 120 characters or fewer.");
      return false;
    }
    if (receiptPhotoDataUrl && method !== "Cash") {
      toast.error("A cash receipt photo can only be attached to a cash payment.");
      return false;
    }
    const now = new Date();
    const receivedAt = localDateIso(now);
    const rentPeriod = getNextUncoveredRentPeriod(u, ledger, period);
    const coverageAmounts = Array.from({ length: monthsCovered }, (_, index) => {
      const month = addRentPeriodMonths(rentPeriod, index);
      return Math.max(0, u.rent - getUnitPeriodCredit(u, ledger, month));
    });
    const entry: LedgerEntry = {
      id: `l-${Date.now()}`,
      date: new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short" }).format(now),
      receivedAt,
      tenant: u.tenant,
      unitId: u.id,
      unit: u.unit,
      amount: coverageAmounts.reduce((sum, amount) => sum + amount, 0),
      method,
      reference: reference.trim(),
      status: "Confirmed",
      rentPeriod,
      monthsCovered,
      coverageAmounts,
      ...(receiptPhotoDataUrl ? { receiptPhotoDataUrl } : {}),
    };
    const nextLedger = [entry, ...ledger];
    const paidAfter = getUnitPeriodCredit(u, nextLedger, period) >= u.rent;
    const auditEntry: RentAuditLogEntry = {
      id: `audit-${entry.id}`,
      unitId: u.id,
      actor: "Landlord demo account",
      createdAt: now.toISOString(),
      action: "Rent payment recorded",
      changes: `${formatUGX(entry.amount)} recorded via ${method}; reference ${entry.reference}; ${monthsCovered} rent month${monthsCovered === 1 ? "" : "s"} added. Rent status: ${u.paid ? "Paid" : "Not fully paid"} → ${paidAfter ? "Paid" : "Not fully paid"}${receiptPhotoDataUrl ? "; cash receipt photo attached" : ""}.`,
    };
    const notification = createNotification({
      id: `payment-${entry.id}`,
      unitId: u.id,
      unit: u.unit,
      audience: "tenant",
      eventType: "receipt",
      kind: monthsCovered > 1 ? "advance" : "payment",
      title: monthsCovered > 1 ? "Advance rent recorded" : "Rent payment recorded",
      message: `${formatUGX(entry.amount)} was recorded for ${formatRentPeriodRange(
        entry.rentPeriod,
        monthsCovered,
      )}.`,
      createdAt: now.toISOString(),
      read: false,
    });
    const landlordNotification = createNotification({
      id: `payment-received:landlord:${entry.id}`,
      unitId: u.id,
      unit: u.unit,
      audience: "landlord",
      eventType: monthsCovered > 1 ? "advance-received" : "payment-received",
      kind: monthsCovered > 1 ? "advance" : "payment",
      title: monthsCovered > 1 ? "Advance rent received" : "Rent payment received",
      message: `${formatUGX(entry.amount)} was recorded for ${u.tenant} · ${u.property} · Unit ${u.unit}.`,
      createdAt: now.toISOString(),
      read: false,
    });
    setRentData((current) => {
      return {
        ...current,
        ledger: [entry, ...current.ledger],
        auditLog: [auditEntry, ...current.auditLog],
        units: current.units.map((unit) =>
          unit.id === u.id
            ? {
                ...unit,
                paid: getUnitPeriodCredit(unit, [entry, ...current.ledger], period) >= unit.rent,
              }
            : unit,
        ),
        notifications: [
          notification,
          landlordNotification,
          ...current.notifications.filter((item) => item.id !== notification.id),
        ],
      };
    });
    try {
      const nextLedger = [entry, ...ledger];
      const balanceAfter = Math.max(0, u.rent - getUnitPeriodCredit(u, nextLedger, rentPeriod));
      issueRentReceipt(entry, u.property, balanceAfter);
    } catch (error) {
      toast.error("Payment recorded, but its receipt could not be generated", {
        description: error instanceof Error ? error.message : "Open payment history and try again.",
      });
    }
    toast.success("Payment recorded", {
      description: `${formatUGX(entry.amount)} for ${u.tenant} · ${u.unit}.`,
    });
    return true;
  };

  const recordCashPayment = (unitId: string, amount: number, receivedAt: string) => {
    const now = new Date();
    const unit = units.find((item) => item.id === unitId);
    if (!unit?.tenant) {
      toast.error("Choose an occupied unit before recording rent.");
      return false;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      toast.error("Enter a positive whole-UGX amount.");
      return false;
    }
    const receivedDate = new Date(`${receivedAt}T12:00:00`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(receivedAt) ||
      Number.isNaN(receivedDate.getTime()) ||
      localDateIso(receivedDate) !== receivedAt ||
      receivedAt > localDateIso(now)
    ) {
      toast.error("Choose a valid received date that is not in the future.");
      return false;
    }

    const allocationPeriod = currentRentPeriod(receivedDate);
    let coverage: ReturnType<typeof allocateRentPayment>;
    try {
      coverage = allocateRentPayment(unit, ledger, allocationPeriod, amount);
    } catch (error) {
      toast.error("Cash payment could not be recorded.", {
        description:
          error instanceof Error ? error.message : "Check the amount and outstanding rent.",
      });
      return false;
    }

    const reference = `CASH-${receivedAt.replace(/-/g, "")}-${Date.now().toString(36).toUpperCase()}`;
    const entry: LedgerEntry = {
      id: `cash-${reference}`,
      date: new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short" }).format(
        receivedDate,
      ),
      receivedAt,
      tenant: unit.tenant,
      unitId: unit.id,
      unit: unit.unit,
      amount,
      method: "Cash",
      reference,
      status: "Confirmed",
      ...coverage,
    };
    const createdAt = now.toISOString();
    let notification: TenantNotification;
    let landlordNotification: TenantNotification;
    try {
      notification = createNotification({
        id: `cash-receipt:tenant:${entry.id}`,
        unitId: unit.id,
        unit: unit.unit,
        audience: "tenant",
        eventType: "receipt",
        kind: entry.monthsCovered > 1 ? "advance" : "payment",
        title: "Cash payment received",
        message: `${formatUGX(amount)} recorded for ${formatRentPeriodRange(
          entry.rentPeriod,
          entry.monthsCovered,
        )}. Receipt reference ${reference}.`,
        createdAt,
        read: false,
      });
      landlordNotification = createNotification({
        id: `cash-payment:landlord:${entry.id}`,
        unitId: unit.id,
        unit: unit.unit,
        audience: "landlord",
        eventType: entry.monthsCovered > 1 ? "advance-received" : "payment-received",
        kind: entry.monthsCovered > 1 ? "advance" : "payment",
        title: "Cash rent payment recorded",
        message: `${formatUGX(amount)} received from ${unit.tenant} · ${unit.property} · Unit ${unit.unit}.`,
        createdAt,
        read: false,
      });
    } catch (error) {
      toast.error("Payment notifications could not be prepared.", {
        description: error instanceof Error ? error.message : "Check notification settings.",
      });
      return false;
    }

    const nextLedger = [entry, ...ledger];
    const paidAfter = getUnitPeriodCredit(unit, nextLedger, period) >= unit.rent;
    const auditEntry: RentAuditLogEntry = {
      id: `audit-${entry.id}`,
      unitId: unit.id,
      actor: "Landlord demo account",
      createdAt,
      action: "Cash rent payment recorded",
      changes: `${formatUGX(entry.amount)} recorded via Cash; reference ${entry.reference}; ${entry.monthsCovered} rent month${entry.monthsCovered === 1 ? "" : "s"} allocated. Rent status: ${unit.paid ? "Paid" : "Not fully paid"} → ${paidAfter ? "Paid" : "Not fully paid"}.`,
    };
    setRentData((current) => ({
      ...current,
      ledger: [entry, ...current.ledger],
      auditLog: [auditEntry, ...current.auditLog],
      units: current.units.map((currentUnit) =>
        currentUnit.id === unit.id
          ? {
              ...currentUnit,
              paid: getUnitPeriodCredit(currentUnit, nextLedger, period) >= currentUnit.rent,
            }
          : currentUnit,
      ),
      notifications: [notification, landlordNotification, ...current.notifications],
    }));

    try {
      const balanceAfter = Math.max(
        0,
        unit.rent - getUnitPeriodCredit(unit, nextLedger, entry.rentPeriod),
      );
      issueRentReceipt(entry, unit.property, balanceAfter);
    } catch (error) {
      toast.error("Payment recorded, but its receipt could not be generated.", {
        description: error instanceof Error ? error.message : "Open payment history to try again.",
      });
    }
    toast.success("Cash payment recorded", {
      description: `${formatUGX(amount)} for ${unit.tenant} · ${unit.unit}.`,
    });
    return true;
  };

  const confirmPayment = (id: string) => {
    const pending = ledger.find((entry) => entry.id === id);
    if (!pending || pending.status !== "Pending") {
      toast.error("This payment is no longer waiting for confirmation.");
      return;
    }
    const now = new Date();
    const notification = createNotification({
      id: `payment-${pending.id}`,
      unitId: pending.unitId,
      unit: pending.unit,
      audience: "tenant",
      eventType: "receipt",
      kind: "payment",
      title: "Rent payment confirmed",
      message: `${formatUGX(pending.amount)} was confirmed for ${pending.unit}.`,
      createdAt: now.toISOString(),
      read: false,
    });
    const landlordNotification = createNotification({
      id: `payment-received:landlord:${pending.id}`,
      unitId: pending.unitId,
      unit: pending.unit,
      audience: "landlord",
      eventType: pending.monthsCovered > 1 ? "advance-received" : "payment-received",
      kind: pending.monthsCovered > 1 ? "advance" : "payment",
      title: pending.monthsCovered > 1 ? "Advance rent confirmed" : "Rent payment received",
      message: `${formatUGX(pending.amount)} was confirmed for ${pending.tenant} · Unit ${pending.unit}.`,
      createdAt: now.toISOString(),
      read: false,
    });
    const confirmedEntry = { ...pending, status: "Confirmed" as const };
    const nextLedgerForReceipt = ledger.map((entry) => (entry.id === id ? confirmedEntry : entry));
    setRentData((current) => {
      const nextLedger = current.ledger.map((entry) => (entry.id === id ? confirmedEntry : entry));
      const unit = current.units.find((item) => item.id === pending.unitId);
      const paidAfter = unit ? getUnitPeriodCredit(unit, nextLedger, period) >= unit.rent : false;
      const auditEntry: RentAuditLogEntry = {
        id: `audit-${pending.id}`,
        unitId: pending.unitId,
        actor: "Landlord demo account",
        createdAt: now.toISOString(),
        action: "Pending rent payment confirmed",
        changes: `${formatUGX(pending.amount)} confirmed via ${pending.method}; reference ${pending.reference}. Rent status is now ${paidAfter ? "Paid" : "Not fully paid"}.`,
      };
      return {
        ...current,
        ledger: nextLedger,
        auditLog: [auditEntry, ...current.auditLog],
        units: current.units.map((unit) =>
          unit.id === pending.unitId && unit.tenant === pending.tenant
            ? {
                ...unit,
                paid: getUnitPeriodCredit(unit, nextLedger, period) >= unit.rent,
              }
            : unit,
        ),
        notifications: [
          notification,
          landlordNotification,
          ...current.notifications.filter((item) => item.id !== notification.id),
        ],
      };
    });
    try {
      const unit = units.find((item) => item.id === pending.unitId);
      if (!unit) throw new Error("The property for this payment could not be found.");
      const balanceAfter = Math.max(
        0,
        unit.rent - getUnitPeriodCredit(unit, nextLedgerForReceipt, pending.rentPeriod),
      );
      issueRentReceipt(confirmedEntry, unit.property, balanceAfter);
    } catch (error) {
      toast.error("Payment confirmed, but its receipt could not be generated", {
        description: error instanceof Error ? error.message : "Open payment history and try again.",
      });
    }
    toast.success("Payment confirmed", {
      description: `${formatUGX(pending.amount)} for ${pending.tenant} · ${pending.unit}.`,
    });
  };

  const advance = (id: string) => {
    const request = requests.find((item) => item.id === id);
    if (!request || request.stage === "resolved") return;
    const next =
      dataSource.stageOrder[
        Math.min(dataSource.stageOrder.indexOf(request.stage) + 1, dataSource.stageOrder.length - 1)
      ];
    if (!next || next === request.stage) return;
    const changedAt = new Date().toISOString();
    setRequests((list) =>
      list.map((item) =>
        item.id === id
          ? {
              ...item,
              stage: next,
              ...(item.firstResponseAt ? {} : { firstResponseAt: changedAt }),
              ...(next === "resolved" ? { resolvedAt: changedAt } : {}),
            }
          : item,
      ),
    );
    const unit = units.find(
      (item) => item.unit === request.unit && item.property === request.property,
    );
    const notification = createNotification({
      id: `repair-update:${request.id}:${next}`,
      audience: "tenant",
      eventType: "repair-update",
      ...(unit ? { unitId: unit.id } : {}),
      unit: request.unit,
      kind: "update",
      title: `Repair update: ${dataSource.stageLabel[next]}`,
      message: `${request.title} · ${request.property} · Unit ${request.unit} is now ${dataSource.stageLabel[next].toLowerCase()}.`,
      createdAt: new Date().toISOString(),
      read: false,
    });
    setRentData((current) => ({
      ...current,
      notifications: [notification, ...current.notifications],
    }));
  };

  return (
    <DashShell
      current="/landlord"
      nav={nav}
      view={view}
      accountSettings={!!authService.getSession()}
      notificationCount={unreadLandlordNotifications}
      onOpenNotifications={() => setView("notifications")}
      onView={(nextView) => {
        if (nextView === "reports") setReportsInitialReport(undefined);
        setView(nextView);
      }}
      account={{ name: "Patricia Auma", role: "Kololo Heights Management" }}
    >
      {view === "overview" && (
        <Overview
          units={units}
          ledger={ledger}
          depositLedger={rentData.depositLedger}
          requests={requests}
          reminded={reminded}
          onRemind={remind}
          onAddTenant={() => {
            setPresetUnit(undefined);
            setAddOpen(true);
          }}
          onOpenUnits={() => setView("units")}
          onOpenComplaints={() => setView("complaints")}
          onOpenUnit={(u) => setOpenUnitId(u.id)}
        />
      )}
      {view === "applicants" && (
        <RentScoreApplicantsView
          landlordName={landlordName}
          applications={rentData.rentScoreApplications.filter(
            (application) => application.landlordId === landlordId,
          )}
          consents={rentData.rentScoreConsents}
          onViewScore={(application: RentScoreApplication) => {
            const consent = rentData.rentScoreConsents.find(
              (item) =>
                item.applicationId === application.id &&
                item.tenancyId === application.tenancyId &&
                item.landlordId === landlordId &&
                !item.revokedAt,
            );
            if (!consent || !application.scoreSnapshot) {
              toast.error("The tenant has not consented to share this Rent Score.");
              return;
            }
            const viewedAt = new Date().toISOString();
            const viewRecord = {
              id: `rent-score-view-${crypto.randomUUID()}`,
              tenancyId: application.tenancyId,
              unitId: application.unitId ?? "",
              tenantName: application.tenantName,
              landlordId,
              landlordName,
              viewedAt,
            };
            setRentData((current) => ({
              ...current,
              rentScoreViews: [viewRecord, ...current.rentScoreViews],
              auditLog: application.unitId
                ? [
                    {
                      id: `audit-${viewRecord.id}`,
                      unitId: application.unitId,
                      actor: landlordId,
                      createdAt: viewedAt,
                      action: "Landlord viewed a tenant Rent Score",
                      changes: `${landlordName} viewed the score for ${application.tenantName}.`,
                    },
                    ...current.auditLog,
                  ]
                : current.auditLog,
            }));
          }}
        />
      )}
      {view === "caretakers" && (
        <CaretakerManagementView
          caretakers={rentData.caretakers.filter(
            (caretaker) => caretaker.landlordId === landlordId,
          )}
          properties={caretakerProperties}
          expenses={rentData.caretakerExpenses.filter((expense) =>
            landlordCaretakerIds.has(expense.caretakerId),
          )}
          cashPayments={rentData.caretakerCashPayments.filter((payment) =>
            landlordCaretakerIds.has(payment.caretakerId),
          )}
          activity={rentData.caretakerActivity.filter((entry) =>
            landlordCaretakerIds.has(entry.caretakerId),
          )}
          complaintUpdates={rentData.caretakerComplaintUpdates.filter((update) =>
            landlordCaretakerIds.has(update.caretakerId),
          )}
          onInvite={inviteCaretaker}
          onSaveControls={saveCaretakerControls}
          onChangeStatus={changeCaretakerStatus}
          onReviewExpense={reviewCaretakerExpense}
          onReviewCashPayment={reviewCaretakerCashPayment}
        />
      )}
      {view === "units" && (
        <UnitsView
          units={units}
          onOpenUnit={(u) => setOpenUnitId(u.id)}
          onAddTenant={() => {
            setPresetUnit(undefined);
            setAddOpen(true);
          }}
          onImportTenants={() => setImportOpen(true)}
          onOpenReports={() => setView("reports")}
        />
      )}
      {view === "complaints" && <ComplaintsView requests={requests} onAdvance={advance} />}
      {view === "payments" && (
        <PaymentsView
          ledger={ledger}
          units={units}
          onConfirm={confirmPayment}
          onRecordCashPayment={recordCashPayment}
        />
      )}
      {view === "calendar" && (
        <CalendarView events={landlordCalendarEvents(units, requests)} audience="landlord" />
      )}
      {view === "reports" && (
        <ReportsView
          {...(reportsInitialReport ? { initialReport: reportsInitialReport } : {})}
          units={units}
          ledger={ledger}
          deposits={rentData.depositLedger}
          notifications={rentData.notifications}
          complaints={requests}
          tenancies={rentData.tenancies}
          receipts={getReceiptRecords()}
        />
      )}
      {view === "automation" && (
        <AutomationView
          landlordId={landlordId}
          landlordName={landlordName}
          rentData={rentData}
          units={units}
          complaints={requests}
          caretakers={rentData.caretakers.filter(
            (caretaker) => caretaker.landlordId === landlordId,
          )}
          onExpenseDecision={reviewCaretakerExpense}
          onExpenseEdit={editCaretakerExpense}
          onAudit={(run) => {
            setRentData((current) => ({
              ...current,
              auditLog: [
                {
                  id: `autopilot:${run.id}`,
                  unitId: run.unitId ?? "portfolio",
                  actor: run.actor,
                  createdAt: run.finishedAt,
                  action: `Autopilot: ${run.outcome}`,
                  changes: run.result,
                },
                ...current.auditLog,
              ],
            }));
          }}
          onPaymentMatched={(paymentId) => {
            setRentData((current) => ({
              ...current,
              ledger: current.ledger.map((entry) =>
                entry.id === paymentId ? { ...entry, status: "Confirmed" } : entry,
              ),
            }));
          }}
          onNotification={(notification) => {
            setRentData((current) => {
              if (current.notifications.some((item) => item.id === notification.id)) return current;
              return { ...current, notifications: [notification, ...current.notifications] };
            });
          }}
          onComplaintAcknowledged={(complaintId, finishedAt) => {
            const complaint = requests.find((item) => item.id === complaintId);
            if (!complaint) return;
            setRequests((current) =>
              current.map((item) =>
                item.id === complaintId
                  ? { ...item, stage: "assigned", firstResponseAt: finishedAt }
                  : item,
              ),
            );
            const caretaker = rentData.caretakers.find(
              (item) =>
                item.landlordId === landlordId &&
                item.status === "active" &&
                item.permissions.manageComplaints &&
                item.propertyIds.includes(caretakerPropertyId(complaint.property)),
            );
            if (caretaker) {
              setRentData((current) => {
                if (
                  current.caretakerComplaintUpdates.some((item) => item.complaintId === complaintId)
                ) {
                  return current;
                }
                return {
                  ...current,
                  caretakerComplaintUpdates: [
                    {
                      id: `autopilot-complaint:${complaintId}`,
                      caretakerId: caretaker.id,
                      propertyId: caretakerPropertyId(complaint.property),
                      complaintId,
                      status: "acknowledged",
                      vendor: "",
                      note: "Acknowledged and assigned by Propatiz Autopilot.",
                      photoDataUrl: null,
                      createdAt: finishedAt,
                    },
                    ...current.caretakerComplaintUpdates,
                  ],
                };
              });
            }
          }}
        />
      )}
      {view === "advance" && (
        <AdvanceView units={units} ledger={ledger} reminded={reminded} onRemind={remindAdvance} />
      )}
      {view === "security" && (
        <SecurityView
          units={units}
          rentLedger={ledger}
          depositLedger={rentData.depositLedger}
          onRequestRefund={proposeDepositRefund}
          onTenantDecision={recordTenantDepositDecision}
        />
      )}
      {view === "notices" && (
        <NoticesView
          units={units}
          ledger={ledger}
          tenancies={rentData.tenancies}
          presetUnitId={noticePresetUnitId}
          onNoticeSaved={(notice: TenantNotice) => {
            const now = new Date();
            const noticeUnit = units.find(
              (unit) => unit.unit === notice.unit && unit.property === notice.property,
            );
            const notification = createNotification({
              id: `notice-${notice.id}`,
              ...(noticeUnit ? { unitId: noticeUnit.id } : {}),
              unit: notice.unit,
              audience: "tenant",
              eventType: "notice-received",
              kind: "update",
              title: "A notice from your landlord",
              message: `${notice.reason}${notice.effectiveDate ? ` · Effective ${notice.effectiveDate}` : ""}`,
              createdAt: now.toISOString(),
              read: false,
            });
            setRentData((current) => ({
              ...current,
              notifications: [notification, ...current.notifications],
            }));
          }}
        />
      )}
      {view === "notifications" && (
        <NotificationCenter
          audience="landlord"
          notifications={landlordNotifications}
          onRead={(id) =>
            setRentData((current) => ({
              ...current,
              notifications: current.notifications.map((item) =>
                item.id === id ? { ...item, read: true } : item,
              ),
            }))
          }
          onMarkAllRead={() =>
            setRentData((current) => ({
              ...current,
              notifications: current.notifications.map((item) =>
                item.audience === "landlord" ? { ...item, read: true } : item,
              ),
            }))
          }
        />
      )}
      {view === "ura" && (
        <UraView
          units={units}
          onOpenTaxPack={() => {
            setReportsInitialReport("annual-tax");
            setView("reports");
          }}
          onOpenEfris={() => setView("efris")}
        />
      )}
      {view === "efris" && (
        <EfrisView
          units={units}
          onEfrisFailure={(receipt, errorMessage) => {
            const unit = units.find(
              (item) =>
                item.property === receipt.content.property && item.unit === receipt.content.unit,
            );
            const notification = createNotification({
              id: `efris-failure:${receipt.receiptNumber}:${receipt.efris.attemptCount}`,
              audience: "landlord",
              eventType: "efris-failure",
              ...(unit ? { unitId: unit.id } : {}),
              unit: receipt.content.unit,
              kind: "update",
              title: "Mock EFRIS submission failed",
              message: `${receipt.content.tenant} · ${receipt.content.property} · Unit ${receipt.content.unit}: ${errorMessage}`,
              createdAt: new Date().toISOString(),
              read: false,
            });
            setRentData((current) => ({
              ...current,
              notifications: [notification, ...current.notifications],
            }));
          }}
          onOpenReconciliation={() => {
            setReportsInitialReport("efris");
            setView("reports");
          }}
        />
      )}
      {view === "home-services" && (
        <HomeServicesManagement
          properties={[...new Set(rentData.units.map((unit) => unit.property))]}
          requests={rentData.homeServiceRequests}
          houseHelpBookings={rentData.houseHelpBookings}
          settings={rentData.propertyHomeServiceSettings}
          onSaveSettings={(property, updates: Partial<PropertyHomeServiceSettings>) =>
            setRentData((current) => {
              const existing = current.propertyHomeServiceSettings.find(
                (item) => item.property === property,
              );
              const next = {
                property,
                preferredProviderIds: [],
                ...existing,
                ...updates,
              };
              return {
                ...current,
                propertyHomeServiceSettings: [
                  next,
                  ...current.propertyHomeServiceSettings.filter(
                    (item) => item.property !== property,
                  ),
                ],
              };
            })
          }
          onRequestStatusChange={(id, status: HomeServiceRequestStatus) => {
            setRentData((current) => ({
              ...current,
              homeServiceRequests: current.homeServiceRequests.map((request) =>
                request.id === id ? { ...request, status } : request,
              ),
            }));
          }}
          onHouseHelpEntryDecision={(id, decision) => {
            const booking = rentData.houseHelpBookings.find((item) => item.id === id);
            if (!booking || booking.entryApproval !== "pending") return;
            const now = new Date().toISOString();
            const unit = rentData.units.find((item) => item.id === booking.unitId);
            const notification = createNotification({
              id: `house-help-entry:${booking.id}:${decision}`,
              audience: "tenant",
              ...(unit ? { unitId: unit.id } : {}),
              unit: booking.unit,
              kind: "update",
              title:
                decision === "approved" ? "House-help entry approved" : "House-help entry declined",
              message:
                decision === "approved"
                  ? `${booking.providerName} is approved to enter ${booking.property} on ${booking.scheduledDate}.`
                  : `Entry for ${booking.providerName} at ${booking.property} was not approved.`,
              createdAt: now,
              read: false,
            });
            setRentData((current) => ({
              ...current,
              houseHelpBookings: current.houseHelpBookings.map((item) =>
                item.id === booking.id
                  ? {
                      ...item,
                      entryApproval: decision,
                      timeline: [
                        ...item.timeline,
                        {
                          status: item.status,
                          actor: "landlord",
                          createdAt: now,
                          note:
                            decision === "approved"
                              ? "Landlord approved compound entry."
                              : "Landlord declined compound entry.",
                        },
                      ],
                    }
                  : item,
              ),
              notifications: [notification, ...current.notifications],
            }));
            toast.success(
              decision === "approved" ? "Provider entry approved." : "Provider entry denied.",
            );
          }}
        />
      )}
      {view === "settings" && (
        <ReceiptSettings
          defaultRentDueDay={defaultRentDueDay}
          onDefaultRentDueDayChange={setDefaultRentDueDay}
        />
      )}
      {view === "tenant-profile" && profileTenancy && profileUnit && (
        <TenantProfileView
          unit={profileUnit}
          tenancy={profileTenancy}
          ledger={ledger}
          deposits={rentData.depositLedger}
          complaints={requests}
          audits={rentData.auditLog.filter((entry) => entry.unitId === profileUnit.id)}
          termination={profileTermination}
          scoreDisputes={rentData.rentScoreDisputes.filter(
            (dispute) => dispute.tenancyId === profileTenancy.id,
          )}
          canViewRentScore={
            profileTenancy.status === "Active" ||
            profileTenancy.status === "Ending" ||
            rentData.rentScoreConsents.some(
              (consent) =>
                consent.tenancyId === profileTenancy.id &&
                consent.landlordId === landlordId &&
                !consent.revokedAt &&
                rentData.rentScoreApplications.some(
                  (application) =>
                    application.id === consent.applicationId &&
                    application.tenancyId === profileTenancy.id,
                ),
            )
          }
          accessCode={profileTenancy.accessCode ?? null}
          accessCodeExpiresAt={profileTenancy.accessCodeExpiresAt ?? null}
          onBack={() => {
            setProfileTenancyId(null);
            setView("units");
          }}
          onGenerateAccessCode={() => {
            try {
              createTenantAccessCode(profileTenancy, profileUnit);
              toast.success("A single-use access code was created.");
            } catch (error) {
              toast.error("Could not create an access code.", {
                description: error instanceof Error ? error.message : "Please try again.",
              });
            }
          }}
          onRegenerateAccessCode={() => {
            try {
              if (profileTenancy.accessCode) authService.revokeInvite(profileTenancy.accessCode);
              authService.unlinkTenant(profileTenancy.id);
              createTenantAccessCode(profileTenancy, profileUnit, "Tenant access code regenerated");
              toast.success("The previous code was invalidated.");
            } catch (error) {
              toast.error("Could not regenerate the access code.", {
                description: error instanceof Error ? error.message : "Please try again.",
              });
            }
          }}
          onSendAccessCode={(channel) => {
            if (profileTenancy.inviteOptOut) {
              toast.error("This tenant has opted out of messages.");
              return;
            }
            try {
              const code =
                profileTenancy.accessCode ?? createTenantAccessCode(profileTenancy, profileUnit);
              const now = new Date();
              const localHour = Number(
                new Intl.DateTimeFormat("en-GB", {
                  timeZone: "Africa/Kampala",
                  hour: "2-digit",
                  hourCycle: "h23",
                }).format(now),
              );
              if (localHour < 7 || localHour >= 21) {
                setRentData((current) => ({
                  ...current,
                  tenancies: current.tenancies.map((item) =>
                    item.id === profileTenancy.id
                      ? { ...item, inviteStatus: "Invite queued" }
                      : item,
                  ),
                  tenantImportBatches: current.tenantImportBatches.map((batch) => ({
                    ...batch,
                    invites: batch.invites.map((invite) =>
                      invite.tenancyId === profileTenancy.id
                        ? {
                            ...invite,
                            status: "queued",
                            channel,
                            queuedUntil: nextKampalaInviteTime(now),
                          }
                        : invite,
                    ),
                  })),
                }));
                toast.info("Quiet hours are in effect; the invite is queued for 7am Kampala time.");
                return;
              }
              const preferences = readNotificationPreferences();
              if (!preferences.tenant[channel]) {
                toast.error("This tenant has disabled that notification channel.");
                return;
              }
              const delivery = sendNotification(
                profileTenancy.phone,
                channel,
                "tenant-profile-access-code",
                {
                  id: `tenant-profile-invite:${profileTenancy.id}:${code}`,
                  audience: "tenant",
                  unitId: profileUnit.id,
                  unit: profileUnit.unit,
                  kind: "update",
                  title: "Your Propatiz tenant access code",
                  message: `Join ${profileUnit.property} · Unit ${profileUnit.unit} at ${window.location.origin}/join/${code}. Code: ${code}. It expires in 14 days.`,
                  createdAt: now.toISOString(),
                  read: false,
                },
              );
              setRentData((current) => ({
                ...current,
                tenancies: current.tenancies.map((item) =>
                  item.id === profileTenancy.id ? { ...item, inviteStatus: "Invite queued" } : item,
                ),
              }));
              toast.error("The message could not be sent.", { description: delivery.note });
            } catch (error) {
              toast.error("Could not queue the tenant invite.", {
                description: error instanceof Error ? error.message : "Please try again.",
              });
            }
          }}
          onUnlinkPhone={() => {
            if (profileTenancy.accessCode) authService.revokeInvite(profileTenancy.accessCode);
            authService.unlinkTenant(profileTenancy.id);
            setRentData((current) => ({
              ...current,
              tenancies: current.tenancies.map((item) =>
                item.id === profileTenancy.id
                  ? {
                      ...item,
                      accessCode: undefined,
                      accessCodeExpiresAt: undefined,
                      accessCodeLinkedAt: undefined,
                      inviteStatus: "Imported, not yet invited",
                    }
                  : item,
              ),
              auditLog: [
                {
                  id: `audit-unlink-${crypto.randomUUID()}`,
                  unitId: profileUnit.id,
                  actor: authService.getSession()?.userId ?? "demo-landlord",
                  createdAt: new Date().toISOString(),
                  action: "Tenant phone unlinked",
                  changes: `Access to ${profileUnit.property} · Unit ${profileUnit.unit} was revoked.`,
                },
                ...current.auditLog,
              ],
            }));
            toast.success("Tenant access was unlinked.");
          }}
          onSaveAgreement={(fileName, dataUrl) => {
            const createdAt = new Date().toISOString();
            setRentData((current) => ({
              ...current,
              tenancies: current.tenancies.map((item) =>
                item.id === profileTenancy.id
                  ? { ...item, agreementFileName: fileName, agreementDataUrl: dataUrl }
                  : item,
              ),
              auditLog: [
                {
                  id: `audit-agreement-${crypto.randomUUID()}`,
                  unitId: profileUnit.id,
                  actor: authService.getSession()?.userId ?? "demo-landlord",
                  createdAt,
                  action: "Tenancy agreement uploaded",
                  changes: `Agreement file ${fileName} was attached to ${profileTenancy.tenantName}.`,
                },
                ...current.auditLog,
              ],
            }));
          }}
          onRevealNationalId={(pin) => {
            if (!authService.verifyCurrentPin(pin)) return false;
            setRentData((current) => ({
              ...current,
              auditLog: [
                {
                  id: `audit-national-id-${crypto.randomUUID()}`,
                  unitId: profileUnit.id,
                  actor: authService.getSession()?.userId ?? "demo-landlord",
                  createdAt: new Date().toISOString(),
                  action: "National ID viewed",
                  changes: `Full national ID was viewed for ${profileTenancy.tenantName}.`,
                },
                ...current.auditLog,
              ],
            }));
            return true;
          }}
          onStartTermination={(record) => {
            const now = new Date().toISOString();
            const actor = authService.getSession()?.userId ?? "demo-landlord";
            const termination: TenantTermination = {
              ...record,
              id: `termination-${crypto.randomUUID()}`,
              createdAt: now,
              createdBy: actor,
            };
            if (termination.status === "completed") {
              setRentData((current) => completeTenantTermination(current, termination, actor));
              if (profileTenancy.accessCode) authService.revokeInvite(profileTenancy.accessCode);
              setTenantActive(false, profileUnit.unit);
              toast.success("Tenancy ended and the unit is now vacant.");
              return;
            }
            setRentData((current) => ({
              ...current,
              terminations: [termination, ...current.terminations],
              tenancies: current.tenancies.map((item) =>
                item.id === profileTenancy.id ? { ...item, status: "Ending" } : item,
              ),
              auditLog: [
                {
                  id: `audit-termination-${termination.id}`,
                  unitId: profileUnit.id,
                  actor,
                  createdAt: now,
                  action: "Tenancy termination scheduled",
                  changes: `Move-out scheduled for ${termination.moveOutDate}.`,
                },
                ...current.auditLog,
              ],
            }));
            toast.success("Move-out date recorded.", {
              description: `The unit remains occupied until ${termination.moveOutDate}.`,
            });
          }}
          onDispute={(terminationId, lineItemId, comment) => {
            const now = new Date().toISOString();
            const dispute = {
              id: `dispute-${crypto.randomUUID()}`,
              lineItemId,
              tenant: profileTenancy.tenantName,
              comment: comment.trim(),
              createdAt: now,
            };
            setRentData((current) => ({
              ...current,
              terminations: current.terminations.map((item) =>
                item.id === terminationId
                  ? { ...item, disputes: [...item.disputes, dispute] }
                  : item,
              ),
              auditLog: [
                {
                  id: `audit-dispute-${dispute.id}`,
                  unitId: profileUnit.id,
                  actor: authService.getSession()?.userId ?? "demo-landlord",
                  createdAt: now,
                  action: "Tenant disputed final-statement item",
                  changes: `${profileTenancy.tenantName}: ${comment.trim()}`,
                },
                ...current.auditLog,
              ],
            }));
          }}
          onRentScoreView={() => {
            const canView =
              profileTenancy.status === "Active" ||
              profileTenancy.status === "Ending" ||
              rentData.rentScoreConsents.some(
                (consent) =>
                  consent.tenancyId === profileTenancy.id &&
                  consent.landlordId === landlordId &&
                  !consent.revokedAt &&
                  rentData.rentScoreApplications.some(
                    (application) =>
                      application.id === consent.applicationId &&
                      application.tenancyId === profileTenancy.id,
                  ),
              );
            if (!canView) return;
            const viewedAt = new Date().toISOString();
            const viewRecord = {
              id: `rent-score-view-${crypto.randomUUID()}`,
              tenancyId: profileTenancy.id,
              unitId: profileUnit.id,
              tenantName: profileTenancy.tenantName,
              landlordId,
              landlordName,
              viewedAt,
            };
            setRentData((current) => ({
              ...current,
              rentScoreViews: [viewRecord, ...current.rentScoreViews],
              auditLog: [
                {
                  id: `audit-${viewRecord.id}`,
                  unitId: profileUnit.id,
                  actor: landlordId,
                  createdAt: viewedAt,
                  action: "Landlord viewed a tenant Rent Score",
                  changes: `${landlordName} viewed the score for ${profileTenancy.tenantName}.`,
                },
                ...current.auditLog,
              ],
            }));
          }}
        />
      )}

      <UnitSheet
        unit={openUnit}
        tenancy={openTenancy}
        moveInRequest={openMoveInRequest}
        auditLog={rentData.auditLog.filter((entry) => entry.unitId === openUnit?.id)}
        onClose={() => setOpenUnitId(null)}
        reminded={!!openUnit && reminded.includes(openUnit.id)}
        onRemind={() => openUnit && remind(openUnit.id)}
        onRecordPayment={(monthsCovered, method, reference, receiptPhotoDataUrl) =>
          openUnit
            ? recordRentPayment(openUnit.id, monthsCovered, method, reference, receiptPhotoDataUrl)
            : false
        }
        onRecordMoveInPayment={recordMoveInPartPayment}
        amountForMonths={(monthsCovered) =>
          openUnit ? getUnitRentChargeForMonths(openUnit, ledger, period, monthsCovered) : 0
        }
        onOpenProfile={() => {
          if (!openUnit?.tenant) return;
          let tenancy = openTenancy;
          if (!tenancy) {
            tenancy = {
              id: `legacy-tenancy-${openUnit.id}`,
              unitId: openUnit.id,
              tenantName: openUnit.tenant,
              phone: openUnit.phone,
              email: openUnit.email ?? "",
              monthlyRent: openUnit.rent,
              startDate: "",
              dueDay: openUnit.dueDay ?? defaultRentDueDay,
              advanceMonths: 0,
              depositMonths: 0,
              advanceAgreedByBoth: false,
              advanceAgreementNote: "",
              status: "Active",
              agreementFile: null,
              tenantIdType: "",
              tenantIdNumber: "",
              copyGivenToTenantAt: null,
            };
            const createdAt = new Date().toISOString();
            setRentData((current) => ({
              ...current,
              tenancies: current.tenancies.some((item) => item.unitId === openUnit.id)
                ? current.tenancies
                : [tenancy!, ...current.tenancies],
              auditLog: [
                {
                  id: `audit-legacy-tenancy-${openUnit.id}`,
                  unitId: openUnit.id,
                  actor: authService.getSession()?.userId ?? "demo-landlord",
                  createdAt,
                  action: "Tenant profile opened",
                  changes:
                    "Created a legacy tenancy record from the existing unit details; move-in date and national ID were not recorded.",
                },
                ...current.auditLog,
              ],
            }));
          }
          setProfileTenancyId(tenancy.id);
          setView("tenant-profile");
          setOpenUnitId(null);
        }}
        onEvictionNotice={() => {
          if (!openUnit) return;
          setNoticePresetUnitId(openUnit.id);
          setView("notices");
          setOpenUnitId(null);
        }}
        onAddTenant={() => {
          setPresetUnit(openUnit?.id);
          setOpenUnitId(null);
          setAddOpen(true);
        }}
      />
      <MoveInWizard
        open={addOpen}
        onOpenChange={setAddOpen}
        vacantUnits={vacant}
        {...(presetUnit ? { presetUnitId: presetUnit } : {})}
        defaultRentDueDay={defaultRentDueDay}
        onCreate={createMoveIn}
      />
      <TenantImportWizard
        open={importOpen}
        onOpenChange={setImportOpen}
        units={units}
        tenancies={rentData.tenancies}
        batches={rentData.tenantImportBatches}
        onImport={importTenantRows}
        onUndo={undoTenantImport}
        onSendInvites={sendTenantInvites}
        onToggleOptOut={(batchId, tenancyId, optedOut) => {
          setRentData((current) => ({
            ...current,
            tenancies: current.tenancies.map((tenancy) =>
              tenancy.id === tenancyId ? { ...tenancy, inviteOptOut: optedOut } : tenancy,
            ),
            tenantImportBatches: current.tenantImportBatches.map((batch) =>
              batch.id === batchId
                ? {
                    ...batch,
                    invites: batch.invites.map((invite) =>
                      invite.tenancyId === tenancyId
                        ? {
                            ...invite,
                            status: optedOut ? "opted-out" : "not-sent",
                            queuedUntil: undefined,
                          }
                        : invite,
                    ),
                  }
                : batch,
            ),
          }));
        }}
      />
    </DashShell>
  );
}

function completeTenantTermination(
  state: RentDemoState,
  termination: TenantTermination,
  actor: string,
): RentDemoState {
  const unit = state.units.find((item) => item.id === termination.unitId);
  const tenancy = state.tenancies.find((item) => item.id === termination.tenancyId);
  if (!unit || !tenancy) {
    throw new Error("The unit or tenancy for this termination could not be found.");
  }
  if (
    state.terminations.some((item) => item.id === termination.id && item.status === "completed")
  ) {
    return state;
  }

  let refundRemaining = termination.refundDue;
  let refundReceiptReference: string | null = null;
  const now = new Date().toISOString();
  const deductions = termination.lineItems
    .filter((item) => item.amount > 0)
    .map((item) => ({ description: item.description || item.category, amount: item.amount }));
  const depositLedger = state.depositLedger.map((entry) => {
    if (
      entry.tenancyId !== termination.tenancyId ||
      (entry.status !== "Held" && entry.status !== "Partly refunded")
    ) {
      return entry;
    }
    const refundAmount = Math.min(entry.amount, refundRemaining);
    refundRemaining -= refundAmount;
    const updated = {
      ...entry,
      status: refundAmount >= entry.amount ? ("Refunded" as const) : ("Partly refunded" as const),
      deductions,
      arrearsAtRefund: termination.amountOwed,
      refundAmount,
      refundRequestedAt: entry.refundRequestedAt ?? now,
      resolvedAt: now,
    };
    if (refundAmount > 0 && !refundReceiptReference) {
      refundReceiptReference = issueDepositReceipt(updated, unit.property).receipt.receiptNumber;
    }
    return updated;
  });
  const completedTermination: TenantTermination = {
    ...termination,
    status: "completed",
    refundReceiptReference,
    completionNoticeSentAt: now,
  };
  const notification = createNotification({
    id: `tenancy-final-statement:${termination.id}`,
    audience: "tenant",
    eventType: "tenancy-ending",
    unitId: unit.id,
    unit: unit.unit,
    kind: "update",
    title: "Final tenancy statement",
    message: `Your tenancy at ${unit.property} · Unit ${unit.unit} has ended. Final statement ${termination.statementReference}: ${formatUGX(termination.totalCharges)} in charges, ${formatUGX(termination.refundDue)} refund due, and ${formatUGX(termination.amountOwed)} owed. You may review and dispute individual line items in your tenant account.`,
    createdAt: now,
    read: false,
  });
  return {
    ...state,
    units: state.units.map((item) =>
      item.id === unit.id
        ? {
            ...item,
            tenant: null,
            phone: "",
            email: undefined,
            occupants: undefined,
            occupation: undefined,
            sex: undefined,
            paid: false,
            daysUntilDue: 0,
            leaseEnds: "-",
            vacantSince: localDateIso(),
          }
        : item,
    ),
    tenancies: state.tenancies.map((item) =>
      item.id === tenancy.id
        ? {
            ...item,
            status: "Ended",
            accessCode: undefined,
            accessCodeExpiresAt: undefined,
          }
        : item,
    ),
    depositLedger,
    terminations: state.terminations.some((item) => item.id === termination.id)
      ? state.terminations.map((item) => (item.id === termination.id ? completedTermination : item))
      : [completedTermination, ...state.terminations],
    notifications: [notification, ...state.notifications],
    auditLog: [
      {
        id: `audit-termination-complete-${termination.id}`,
        unitId: unit.id,
        actor,
        createdAt: now,
        action: "Tenancy termination completed",
        changes: JSON.stringify({
          terminationId: termination.id,
          moveOutDate: termination.moveOutDate,
          statementReference: termination.statementReference,
          refundReceiptReference,
          totalCharges: termination.totalCharges,
          refundDue: termination.refundDue,
          amountOwed: termination.amountOwed,
        }),
      },
      ...state.auditLog,
    ],
  };
}

function ComingSoonView({ title, description }: { title: string; description: string }) {
  return (
    <section className="surface min-h-[18rem] p-6 sm:p-8">
      <p className="text-eyebrow text-primary">Coming in the next phase</p>
      <h1 className="mt-3 text-3xl font-bold text-primary-deep">{title}</h1>
      <p className="mt-3 max-w-xl text-muted-foreground">{description}</p>
    </section>
  );
}

function formatLedgerDate(dateIso: string) {
  const date = new Date(`${dateIso}T00:00:00`);
  return new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short" }).format(date);
}

function nextKampalaInviteTime(now: Date) {
  let nextSend = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 4, 0, 0),
  );
  if (nextSend.getTime() <= now.getTime()) {
    nextSend = new Date(nextSend.getTime() + 24 * 60 * 60 * 1000);
  }
  return nextSend.toISOString();
}

function issueMoveInReceipts(
  payment: ReturnType<typeof recordMoveInPayment>,
  paymentId: string,
  property: string,
) {
  const rentEntry = payment.rentLedger.find((entry) => entry.id === paymentId);
  if (rentEntry) {
    const unit = payment.units.find((item) => item.id === rentEntry.unitId);
    if (!unit) throw new Error("The property for this move-in payment could not be found.");
    const balanceAfter = Math.max(
      0,
      unit.rent - getUnitPeriodCredit(unit, payment.rentLedger, rentEntry.rentPeriod),
    );
    issueRentReceipt(rentEntry, property, balanceAfter);
  }
  const depositEntry = payment.depositLedger.find(
    (entry) => entry.tenancyId === payment.tenancy.id,
  );
  if (depositEntry) issueDepositReceipt(depositEntry, property);
}

function landlordCalendarEvents(units: Unit[], complaints: Complaint[]): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const unit of units) {
    if (unit.tenant) {
      events.push({
        id: `rent-${unit.id}`,
        title: unit.paid
          ? `November rent paid · ${unit.unit}`
          : unit.daysUntilDue < 0
            ? `Rent overdue · ${unit.unit}`
            : `November rent due · ${unit.unit}`,
        date: unit.paid ? new Date(2026, 10, 16) : new Date(2026, 10, 16 + unit.daysUntilDue),
        detail: `${unit.tenant} · ${unit.property} · ${formatUGX(unit.rent)}`,
        kind: unit.paid ? "payment" : "rent",
        amount: unit.rent,
        coverage: unit.paid
          ? "Covers November 1–30"
          : unit.daysUntilDue < 0
            ? `Due November ${16 + unit.daysUntilDue} · ${Math.abs(unit.daysUntilDue)} days overdue`
            : `Due November ${16 + unit.daysUntilDue} · ${unit.daysUntilDue} days left`,
      });
      if (unit.leaseEnds !== "-") {
        const leaseDate = new Date(`1 ${unit.leaseEnds}`);
        if (!Number.isNaN(leaseDate.getTime())) {
          events.push({
            id: `lease-${unit.id}`,
            title: `Lease ends · ${unit.unit}`,
            date: leaseDate,
            detail: `${unit.tenant} · ${unit.property}`,
            kind: "lease",
          });
        }
      }
    }
  }
  for (const complaint of complaints) {
    const date =
      complaint.reported === "Today"
        ? new Date(2026, 10, 16)
        : new Date(`${complaint.reported} 2026`);
    if (!Number.isNaN(date.getTime())) {
      events.push({
        id: `complaint-${complaint.id}`,
        title: `Complaint · ${complaint.unit}`,
        date,
        detail: `${complaint.title} · ${complaint.tenant}`,
        kind: "complaint",
      });
    }
  }
  return events;
}
