import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, getDaysInMonth, parse } from "date-fns";
import {
  Bug,
  BadgeCheck,
  BellRing,
  Camera,
  CalendarRange,
  CircleCheck,
  Clock3,
  ChevronRight,
  Droplets,
  Eye,
  Flame,
  Heart,
  Hammer,
  House,
  Lightbulb,
  MessageCircle,
  MessageSquare,
  MessageSquareText,
  MoreHorizontal,
  Paintbrush,
  Phone,
  Receipt,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  TriangleAlert,
  WalletCards,
  Wifi,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AppSheet } from "@/components/tenant/AppSheet";
import { ImageActionCard, ServiceImageBanner } from "@/components/tenant/ImageActionCard";
import { LandlordReliabilityCard } from "@/components/tenant/LandlordReliabilityCard";
import { PayFlow, type PaymentResult } from "@/components/tenant/PayFlow";
import { ReportFlow, type ReportInput } from "@/components/tenant/ReportFlow";
import { RentScorePanel } from "@/components/tenant/RentScorePanel";
import { SwipeDeck } from "@/components/tenant/SwipeDeck";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { CalendarView, type CalendarEvent } from "@/components/shared/CalendarView";
import { NotificationCenter } from "@/components/shared/NotificationCenter";
import { ReceiptActions } from "@/components/shared/ReceiptActions";
import { RentRing } from "@/components/shared/RentRing";
import { Pill, RentStatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUGX, getRentStatus } from "@/lib/rent";
import {
  currentRentPeriod,
  formatRentPeriod,
  formatRentPeriodRange,
  getNextUncoveredRentPeriod,
  getUnitPeriodCredit,
  localDateIso,
} from "@/lib/rent-accounting";
import { useRentDemoData } from "@/lib/useRentDemoData";
import { buildTenantRentDueNotification, createNotification } from "@/lib/notifications";
import {
  defaultTenantDemoSettings,
  readLandlordPaymentDetails,
  readTenantDemoSettings,
  saveTenantDemoSettings,
  type TenantPaymentPreference,
} from "@/lib/demo-settings";
import {
  houseHelpVerificationKeys,
  type DemoHomeServiceProvider,
  type HouseHelpBooking,
  type HouseHelpBookingStatus,
  type HouseHelpVerificationKey,
  type HouseHelpReview,
  type HomeServiceId,
  type HomeServiceRequest,
  type MonthlyServiceCharge,
} from "@/lib/home-services";
import { homeServiceCategories } from "@/lib/home-service-categories";
import {
  canRevealHouseHelpPhone,
  getHouseHelpEntryApproval,
  isHouseHelpAvailableForDate,
  isHouseHelpProviderVisible,
  transitionHouseHelpBooking,
} from "@/lib/house-help";
import { readHomeServiceProviders } from "@/lib/home-service-providers";
import { duration, ease } from "@/lib/motion";
import { quickActionImages, serviceImageById } from "@/lib/service-images";
import { issueTenantRentReceipt } from "@/lib/receipt-helpers";
import { authService } from "@/lib/auth/auth-service";
import { printPdf } from "@/lib/documents";
import { getReceiptBundle } from "@/lib/receipt-branding";
import {
  buildRentScoreHistoryFromLedger,
  computeRentScore,
  type RentScoreSnapshot,
} from "@/lib/rent-score";
import type { RentScoreHistory, RentScoreResult } from "@/lib/rent-score";
import { dataSource } from "@/lib/data-source";
import type {
  LandlordPaymentDetails,
  Landlord,
  LedgerEntry,
  Listing,
  Complaint,
  Payment,
  TenantNotification,
  Unit,
} from "@/lib/sample-data";
import type { DepositLedgerEntry, TenantTermination } from "@/lib/tenancy";
import {
  readTenantActive,
  readTenantMoveInChecklist,
  readTenantNotices,
  updateTenantMoveInChecklistItem,
  updateTenantNoticeResponse,
  type TenantMoveInChecklistItem,
  type TenantNotice,
} from "@/lib/tenant-demo";
import { cn } from "@/lib/utils";

export type TenantTask = "pay" | "report" | "home";
type Tab =
  | "home"
  | "payments"
  | "complaints"
  | "homes"
  | "calendar"
  | "notifications"
  | "services"
  | "deposit"
  | "settings";

const tabOrder: Tab[] = [
  "home",
  "payments",
  "complaints",
  "homes",
  "calendar",
  "notifications",
  "services",
  "deposit",
  "settings",
];
const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: House },
  { id: "payments", label: "Payments", icon: WalletCards },
  { id: "complaints", label: "Repairs", icon: MessageSquareText },
  { id: "homes", label: "Homes", icon: Search },
];
const moreTabs: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "calendar", label: "Calendar", icon: CalendarRange },
  { id: "notifications", label: "Notifications", icon: BellRing },
  { id: "services", label: "Services", icon: Sparkles },
  { id: "deposit", label: "Deposits", icon: Shield },
  { id: "settings", label: "Settings", icon: Settings },
];

const serviceIconById: Record<HomeServiceId, LucideIcon> = {
  "garbage-collection": Trash2,
  plumber: Wrench,
  electrician: Lightbulb,
  cleaning: Sparkles,
  "cooking-gas": Flame,
  "water-delivery": Droplets,
  internet: Wifi,
  painter: Paintbrush,
  carpenter: Hammer,
  security: Shield,
  "pest-control": Bug,
  movers: Truck,
  "house-help": Heart,
};
const weekdayNames: Record<number, string> = {
  0: "Sunday",
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
};

// Simulates the first network request so the loading state is visible.
async function fetchTenantHome(profile: typeof dataSource.tenantProfile) {
  await new Promise((r) => setTimeout(r, 1100));
  return { profile };
}

export function TenantApp({ onTaskDone }: { onTaskDone?: (t: TenantTask) => void }) {
  const reduceMotion = useReducedMotion();
  const { data: rentData, setData: setRentData, loaded: rentDataLoaded } = useRentDemoData();
  const session = authService.getSession();
  const linkedInvite = session?.role === "tenant" ? session.linkedInvite : undefined;
  const linkedTenancy =
    rentData.tenancies.find((tenancy) => tenancy.id === linkedInvite?.tenancyId) ?? null;
  const linkedUnit = linkedTenancy
    ? (rentData.units.find((unit) => unit.id === linkedTenancy.unitId) ?? null)
    : null;
  const tenantProfile =
    linkedTenancy && linkedUnit
      ? {
          ...dataSource.tenantProfile,
          name: linkedTenancy.tenantName,
          firstName: linkedTenancy.tenantName.split(/\s+/)[0] ?? linkedTenancy.tenantName,
          unit: `Unit ${linkedUnit.unit}`,
          property: linkedUnit.property,
          rent: linkedTenancy.monthlyRent,
          dueDay: linkedTenancy.dueDay,
          phone: linkedTenancy.phone,
        }
      : dataSource.tenantProfile;
  const tenantUnitLabel = tenantProfile.unit.replace("Unit ", "");
  const finalTermination = linkedTenancy
    ? (rentData.terminations.find((item) => item.tenancyId === linkedTenancy.id) ?? null)
    : null;
  const [serviceProviders, setServiceProviders] = useState(
    () => dataSource.demoHomeServiceProviders,
  );
  const [paymentDetails, setPaymentDetails] = useState<LandlordPaymentDetails>(
    tenantProfile.paymentDetails,
  );
  const [tab, setTab] = useState<Tab>("home");
  const [tenantSettings, setTenantSettings] = useState(defaultTenantDemoSettings);
  const [tenantSettingsLoaded, setTenantSettingsLoaded] = useState(false);
  const moreActive = moreTabs.some((item) => item.id === tab);
  const [dir, setDir] = useState(1);
  const [paid, setPaid] = useState(false);
  const [requests, setRequests] = useState<Complaint[]>(() =>
    dataSource.complaints.filter((m) => m.unit === tenantUnitLabel),
  );
  const [activeTenant, setActiveTenant] = useState(true);
  const [notices, setNotices] = useState<TenantNotice[]>([]);
  const [moveInChecklist, setMoveInChecklist] = useState<TenantMoveInChecklistItem[]>([]);
  const [sheet, setSheet] = useState<"pay" | "report" | "more" | null>(null);
  const tenantUnit = useMemo(
    () =>
      rentData.units.find(
        (unit) => unit.unit === tenantUnitLabel && unit.property === tenantProfile.property,
      ) ?? null,
    [rentData.units, tenantProfile.property, tenantUnitLabel],
  );
  const tenantLandlord =
    dataSource.landlords.find((landlord) => landlord.name === tenantProfile.landlord) ?? null;
  useEffect(() => {
    if (!rentDataLoaded || !linkedTenancy || !linkedInvite || linkedTenancy.accessCodeLinkedAt)
      return;
    const linkedAt = new Date().toISOString();
    setRentData((current) => ({
      ...current,
      tenancies: current.tenancies.map((tenancy) =>
        tenancy.id === linkedTenancy.id
          ? { ...tenancy, accessCodeLinkedAt: linkedAt, inviteStatus: "Joined" }
          : tenancy,
      ),
      auditLog: [
        {
          id: `audit-tenant-linked-${linkedTenancy.id}`,
          unitId: linkedTenancy.unitId,
          actor: linkedTenancy.tenantName,
          createdAt: linkedAt,
          action: "Tenant linked access code",
          changes: `${linkedTenancy.tenantName} linked to Unit ${linkedUnit?.unit ?? ""}.`,
        },
        ...current.auditLog,
      ],
    }));
  }, [linkedInvite, linkedTenancy, linkedUnit?.unit, rentDataLoaded, setRentData]);
  useEffect(() => {
    if (!rentDataLoaded || !finalTermination || finalTermination.statementViewedAt) return;
    setRentData((current) => ({
      ...current,
      terminations: current.terminations.map((termination) =>
        termination.id === finalTermination.id
          ? { ...termination, statementViewedAt: new Date().toISOString() }
          : termination,
      ),
    }));
  }, [finalTermination, rentDataLoaded, setRentData]);
  const tenantServiceSettings = rentData.propertyHomeServiceSettings.find(
    (settings) => settings.property === tenantProfile.property,
  );
  const monthlyServiceCharge = tenantServiceSettings?.monthlyServiceCharge;
  const tenantDeposit =
    rentData.depositLedger.find(
      (entry) => entry.unitId === tenantUnit?.id && entry.tenant === tenantProfile.name,
    ) ?? null;
  const tenantServiceRequests = rentData.homeServiceRequests
    .filter(
      (request) =>
        request.unitId === tenantUnit?.id &&
        request.tenant === tenantProfile.name &&
        request.property === tenantProfile.property,
    )
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const tenantHouseHelpBookings = rentData.houseHelpBookings
    .filter(
      (booking) =>
        booking.unitId === tenantUnit?.id &&
        booking.tenantPhone === tenantUnit?.phone &&
        booking.property === tenantProfile.property,
    )
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const tenantHouseHelpReviews = rentData.houseHelpReviews.filter(
    (review) => review.tenantPhone === tenantUnit?.phone,
  );
  const blockedHouseHelpProviderIds = rentData.houseHelpProviderBlocks
    .filter((block) => block.tenantPhone === tenantUnit?.phone)
    .map((block) => block.providerId);
  const period = currentRentPeriod();
  const nextRentPeriod = tenantUnit
    ? getNextUncoveredRentPeriod(tenantUnit, rentData.ledger, period)
    : period;
  const nextRentBalance = tenantUnit
    ? Math.max(
        0,
        tenantUnit.rent - getUnitPeriodCredit(tenantUnit, rentData.ledger, nextRentPeriod),
      )
    : tenantProfile.rent;
  const payments = useMemo(() => {
    const savedPayments: Payment[] = rentData.ledger
      .filter((entry) => entry.unitId === tenantUnit?.id && entry.tenant === tenantProfile.name)
      .map((entry) => ({
        id: entry.id,
        month: formatRentPeriodRange(entry.rentPeriod, entry.monthsCovered),
        amount: entry.amount,
        method: entry.method,
        date: new Intl.DateTimeFormat("en-UG", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }).format(new Date(`${entry.receivedAt}T00:00:00`)),
        reference: entry.reference,
        status: entry.status,
        rentPeriod: entry.rentPeriod,
        monthsCovered: entry.monthsCovered,
        receivedAt: entry.receivedAt,
      }));
    return [...savedPayments, ...dataSource.tenantPayments].sort(
      (a, b) =>
        new Date(b.receivedAt ?? b.date).getTime() - new Date(a.receivedAt ?? a.date).getTime(),
    );
  }, [rentData.ledger, tenantProfile.name, tenantUnit?.id]);
  const scoreTenancyId = linkedTenancy?.id ?? `demo-tenant:${tenantUnit?.id ?? tenantUnitLabel}`;
  const scoreDisputes = rentData.rentScoreDisputes.filter(
    (dispute) => dispute.tenancyId === scoreTenancyId,
  );
  const rentScoreHistory = useMemo(() => {
    if (!tenantUnit) {
      return {
        payments: [],
        monthsOfHistory: 0,
        complaints: [],
        tenancyCompletedCleanly: null,
        asOfDate: localDateIso(),
      } satisfies RentScoreHistory;
    }
    const scoreLedger: LedgerEntry[] = payments.flatMap((payment) => {
      if (
        !payment.rentPeriod ||
        !payment.receivedAt ||
        payment.status === "Failed" ||
        payment.status === "Pending"
      )
        return [];
      return [
        {
          id: payment.id,
          date: payment.date,
          receivedAt: payment.receivedAt,
          tenant: tenantProfile.name,
          unitId: tenantUnit.id,
          unit: tenantUnit.unit,
          amount: payment.amount,
          method: payment.method,
          reference: payment.reference,
          status: "Confirmed",
          rentPeriod: payment.rentPeriod,
          monthsCovered: payment.monthsCovered ?? 1,
        },
      ];
    });
    const earliestPeriod = scoreLedger
      .map((entry) => entry.rentPeriod)
      .sort()
      .at(0);
    const startDate = linkedTenancy?.startDate ?? `${earliestPeriod ?? currentRentPeriod()}-01`;
    const cleanTermination =
      finalTermination?.status === "completed"
        ? finalTermination.amountOwed === 0 && finalTermination.disputes.length === 0
        : null;
    return buildRentScoreHistoryFromLedger({
      ledger: scoreLedger,
      unitId: tenantUnit.id,
      tenantName: tenantProfile.name,
      monthlyRent: linkedTenancy?.monthlyRent ?? tenantUnit.rent,
      dueDay: linkedTenancy?.dueDay ?? tenantUnit.dueDay ?? tenantProfile.dueDay,
      startDate,
      asOfDate: localDateIso(),
      disputedPeriods: scoreDisputes
        .filter((dispute) => dispute.status === "pending" || dispute.status === "upheld")
        .map((dispute) => dispute.recordId),
      complaints: [],
      tenancyCompletedCleanly: cleanTermination,
    });
  }, [
    finalTermination,
    linkedTenancy,
    payments,
    scoreDisputes,
    tenantProfile.dueDay,
    tenantProfile.name,
    tenantUnit,
  ]);
  const rentScore = useMemo(() => computeRentScore(rentScoreHistory), [rentScoreHistory]);
  const rentScoreConsents = rentData.rentScoreConsents.filter(
    (consent) => consent.tenancyId === scoreTenancyId,
  );
  const rentScoreViews = rentData.rentScoreViews
    .filter((view) => view.tenancyId === scoreTenancyId)
    .sort((a, b) => b.viewedAt.localeCompare(a.viewedAt));
  const recordRentScoreDispute = (recordId: string, recordLabel: string, reason: string) => {
    if (!tenantUnit) {
      toast.error("This rent record cannot be disputed until your unit is linked.");
      return;
    }
    const now = new Date().toISOString();
    const disputeId = `rent-score-dispute-${crypto.randomUUID()}`;
    const dispute = {
      id: disputeId,
      tenancyId: scoreTenancyId,
      unitId: tenantUnit.id,
      tenantName: tenantProfile.name,
      recordId,
      recordLabel,
      reason,
      createdAt: now,
      status: "pending" as const,
      resolvedAt: null,
      resolvedBy: null,
    };
    const disputedScore = computeRentScore({
      ...rentScoreHistory,
      payments: rentScoreHistory.payments.map((payment) =>
        payment.id === recordId ? { ...payment, disputed: true } : payment,
      ),
    });
    const scoreSnapshot: RentScoreSnapshot = {
      score: disputedScore.score,
      band: disputedScore.band,
      reasons: disputedScore.reasons,
      monthsOfHistory: disputedScore.metrics.monthsOfHistory,
      onTimeRate: disputedScore.metrics.onTimeRate,
    };
    setRentData((current) => {
      if (
        current.rentScoreDisputes.some(
          (existing) =>
            existing.tenancyId === scoreTenancyId &&
            existing.recordId === recordId &&
            existing.status === "pending",
        )
      )
        return current;
      return {
        ...current,
        rentScoreDisputes: [dispute, ...current.rentScoreDisputes],
        rentScoreApplications: current.rentScoreApplications.map((application) =>
          application.tenancyId === scoreTenancyId && application.scoreSnapshot
            ? { ...application, scoreSnapshot }
            : application,
        ),
        auditLog: [
          {
            id: `audit-${disputeId}`,
            unitId: tenantUnit.id,
            actor: tenantProfile.name,
            createdAt: now,
            action: "Tenant disputed a Rent Score record",
            changes: `${recordLabel}: ${reason}`,
          },
          ...current.auditLog,
        ],
      };
    });
    toast.success("Record sent for admin review and temporarily excluded from your score.");
  };
  const revokeRentScoreConsent = (consentId: string) => {
    const now = new Date().toISOString();
    setRentData((current) => ({
      ...current,
      rentScoreConsents: current.rentScoreConsents.map((consent) =>
        consent.id === consentId ? { ...consent, revokedAt: now } : consent,
      ),
      auditLog: tenantUnit
        ? [
            {
              id: `audit-rent-score-revoke-${consentId}`,
              unitId: tenantUnit.id,
              actor: tenantProfile.name,
              createdAt: now,
              action: "Tenant revoked Rent Score sharing consent",
              changes: `Consent ${consentId} was revoked.`,
            },
            ...current.auditLog,
          ]
        : current.auditLog,
    }));
    toast.success("Rent Score access revoked.");
  };
  const requestListingViewing = (listing: Listing, consentToShare: boolean) => {
    const landlord = dataSource.landlords.find((item) => item.id === listing.landlordId);
    if (!landlord) {
      toast.error("This listing's landlord could not be verified.");
      return;
    }
    const applicationId = `rent-application-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const application = {
      id: applicationId,
      listingId: listing.id,
      tenancyId: scoreTenancyId,
      unitId: tenantUnit?.id ?? null,
      tenantName: tenantProfile.name,
      tenantPhone: tenantProfile.phone,
      landlordId: landlord.id,
      landlordName: landlord.name,
      createdAt,
      ...(consentToShare
        ? {
            scoreSnapshot: {
              score: rentScore.score,
              band: rentScore.band,
              reasons: rentScore.reasons,
              monthsOfHistory: rentScore.metrics.monthsOfHistory,
              onTimeRate: rentScore.metrics.onTimeRate,
            },
          }
        : {}),
    };
    setRentData((current) => {
      const existingApplication = current.rentScoreApplications.find(
        (existing) =>
          existing.listingId === listing.id &&
          existing.tenancyId === scoreTenancyId &&
          existing.landlordId === landlord.id,
      );
      const currentConsent = current.rentScoreConsents.find(
        (consent) =>
          consent.tenancyId === scoreTenancyId &&
          consent.landlordId === landlord.id &&
          !consent.revokedAt,
      );
      const nextApplications = existingApplication
        ? current.rentScoreApplications.map((existing) =>
            existing.id === existingApplication.id
              ? {
                  ...existing,
                  ...(consentToShare
                    ? {
                        scoreSnapshot: {
                          score: rentScore.score,
                          band: rentScore.band,
                          reasons: rentScore.reasons,
                          monthsOfHistory: rentScore.metrics.monthsOfHistory,
                          onTimeRate: rentScore.metrics.onTimeRate,
                        },
                      }
                    : {}),
                }
              : existing,
          )
        : [application, ...current.rentScoreApplications];
      return {
        ...current,
        rentScoreApplications: nextApplications,
        rentScoreConsents:
          consentToShare && !currentConsent
            ? [
                {
                  id: `rent-score-consent-${crypto.randomUUID()}`,
                  tenancyId: scoreTenancyId,
                  landlordId: landlord.id,
                  applicationId: existingApplication?.id ?? applicationId,
                  consentedAt: createdAt,
                  revokedAt: null,
                },
                ...current.rentScoreConsents,
              ]
            : current.rentScoreConsents,
      };
    });
    onTaskDone?.("home");
    toast.success("Viewing requested", {
      description: consentToShare
        ? `Your score summary was shared with ${landlord.name}.`
        : `The application was sent to ${landlord.name}; your Rent Score stays private.`,
    });
  };
  const notifications = rentData.notifications
    .filter(
      (notification) =>
        notification.unit === tenantUnitLabel && (notification.audience ?? "tenant") === "tenant",
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unreadNotifications = notifications.filter((notification) => !notification.read).length;
  const rentBalance = Math.max(
    0,
    tenantProfile.rent -
      (tenantUnit ? getUnitPeriodCredit(tenantUnit, rentData.ledger, period) : 0),
  );

  useEffect(() => {
    if (!rentDataLoaded) return;
    setPaid(rentBalance === 0);
  }, [rentBalance, rentDataLoaded]);

  useEffect(() => {
    try {
      setTenantSettings(readTenantDemoSettings());
    } catch (error) {
      console.error("Could not load tenant settings.", error);
      toast.error("Tenant settings could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    } finally {
      setTenantSettingsLoaded(true);
    }
  }, []);

  useEffect(() => {
    try {
      setPaymentDetails(readLandlordPaymentDetails());
    } catch (error) {
      console.error("Could not load landlord payment details.", error);
      toast.error("Landlord payment instructions could not be loaded.", {
        description: error instanceof Error ? error.message : "Check landlord settings and retry.",
      });
    }
  }, []);

  useEffect(() => {
    try {
      setServiceProviders(readHomeServiceProviders());
    } catch (error) {
      console.error("Could not load service providers.", error);
      toast.error("The service directory could not be loaded.");
    }
  }, []);

  useEffect(() => {
    try {
      setMoveInChecklist(readTenantMoveInChecklist());
    } catch (error) {
      console.error("Could not load the tenant move-in checklist.", error);
      toast.error("Move-in checklist could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  }, []);

  useEffect(() => {
    try {
      setActiveTenant(
        linkedTenancy
          ? linkedTenancy.status !== "Ended" && finalTermination?.status !== "completed"
          : readTenantActive(),
      );
      const tenantUnit = tenantProfile.unit.replace("Unit ", "");
      setNotices(
        readTenantNotices().filter(
          (savedNotice) =>
            savedNotice.unit === tenantUnit &&
            savedNotice.property === tenantProfile.property &&
            savedNotice.tenant === tenantProfile.name,
        ),
      );
    } catch (error) {
      console.error("Could not load tenant demo updates.", error);
      toast.error("Some tenant updates could not be loaded.");
    }
  }, [
    finalTermination?.status,
    linkedTenancy,
    linkedTenancy?.status,
    tenantProfile.name,
    tenantProfile.property,
    tenantProfile.unit,
  ]);

  useEffect(() => {
    if (!rentDataLoaded || !tenantUnit) return;
    const now = new Date();
    const pending: TenantNotification[] = [];
    const rentDue = buildTenantRentDueNotification(tenantUnit, rentBalance, now);
    if (rentDue) pending.push(createNotification(rentDue));
    for (const notice of notices) {
      pending.push(
        createNotification({
          id: `tenant-notice:${notice.id}`,
          audience: "tenant",
          eventType: "notice-received",
          unitId: tenantUnit.id,
          unit: tenantUnit.unit,
          kind: "update",
          title: `Landlord notice: ${notice.kind.replace(/-/g, " ")}`,
          message: `${notice.property} · Unit ${notice.unit}. ${notice.reason}`,
          createdAt: `${notice.issuedOn}T12:00:00.000Z`,
          read: false,
        }),
      );
    }
    for (const complaint of requests) {
      if (complaint.stage === "submitted") continue;
      pending.push(
        createNotification({
          id: `tenant-complaint-update:${complaint.id}:${complaint.stage}`,
          audience: "tenant",
          eventType: "repair-update",
          unitId: tenantUnit.id,
          unit: tenantUnit.unit,
          kind: "update",
          title: "Complaint update",
          message: `${complaint.category}: ${dataSource.stageLabel[complaint.stage]}. ${complaint.description}`,
          createdAt: now.toISOString(),
          read: false,
        }),
      );
    }
    const knownIds = new Set(rentData.notifications.map((notification) => notification.id));
    const newNotifications = pending.filter((notification) => !knownIds.has(notification.id));
    if (newNotifications.length === 0) return;
    setRentData((current) => {
      const currentIds = new Set(current.notifications.map((notification) => notification.id));
      const additions = newNotifications.filter((notification) => !currentIds.has(notification.id));
      return additions.length
        ? { ...current, notifications: [...additions, ...current.notifications] }
        : current;
    });
  }, [
    rentDataLoaded,
    rentData.notifications,
    requests,
    notices,
    rentBalance,
    setRentData,
    tenantUnit,
  ]);

  const updateMoveInChecklist = (
    id: string,
    update: Partial<Pick<TenantMoveInChecklistItem, "checked" | "note" | "photoDataUrl">>,
  ) => {
    try {
      setMoveInChecklist(updateTenantMoveInChecklistItem(id, update));
    } catch (error) {
      toast.error("Move-in checklist could not be saved.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  };

  const respondToNotice = (
    id: string,
    status: NonNullable<TenantNotice["response"]>["status"],
    message?: string,
  ) => {
    try {
      const updated = updateTenantNoticeResponse(id, {
        status,
        ...(message ? { message: message.trim() } : {}),
        updatedAt: new Date().toISOString(),
      });
      const tenantUnit = tenantProfile.unit.replace("Unit ", "");
      setNotices(
        updated.filter(
          (savedNotice) =>
            savedNotice.unit === tenantUnit &&
            savedNotice.property === tenantProfile.property &&
            savedNotice.tenant === tenantProfile.name,
        ),
      );
      if (status === "acknowledged" || status === "disputed") {
        const notice = updated.find((item) => item.id === id);
        if (notice) {
          const notification = createNotification({
            id: `notice-response:${id}:${status}`,
            dedupeKey: `notice-response:${id}:${status}`,
            audience: "landlord",
            eventType: "notice-response",
            unit: notice.unit,
            kind: "update",
            title:
              status === "acknowledged"
                ? "Tenant acknowledged a notice"
                : "Tenant disputed a notice",
            message: `${notice.tenant} · ${notice.property} · Unit ${notice.unit}${
              message?.trim() ? `: ${message.trim()}` : ""
            }`,
            createdAt: new Date().toISOString(),
            read: false,
          });
          setRentData((current) => ({
            ...current,
            notifications: [notification, ...current.notifications],
          }));
        }
      }
      if (status === "payment-started") setSheet("pay");
      else toast.success(status === "acknowledged" ? "Notice acknowledged" : "Response sent");
    } catch (error) {
      console.error("Could not save your notice response.", error);
      toast.error("Your response could not be saved.", {
        description: error instanceof Error ? error.message : "Try again.",
      });
    }
  };

  const go = (next: Tab) => {
    setDir(tabOrder.indexOf(next) > tabOrder.indexOf(tab) ? 1 : -1);
    setTab(next);
  };

  const updateTenantPaymentPreference = (preferredPaymentMethod: TenantPaymentPreference) => {
    try {
      setTenantSettings(saveTenantDemoSettings({ preferredPaymentMethod }));
      toast.success("Payment preference saved for this demo");
    } catch (error) {
      toast.error("Payment preference could not be saved.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  };

  const handlePaid = useCallback(
    (r: PaymentResult) => {
      const now = new Date();
      const entry: LedgerEntry = {
        id: r.reference,
        date: new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short" }).format(now),
        receivedAt: localDateIso(now),
        tenant: tenantProfile.name,
        unitId: tenantUnit?.id ?? "u3",
        unit: tenantUnitLabel,
        amount: r.amount,
        method: r.method,
        reference: r.reference,
        status: r.failed ? "Failed" : r.pending ? "Pending" : "Confirmed",
        rentPeriod: r.rentPeriod,
        monthsCovered: r.monthsCovered,
        coverageAmounts: r.coverageAmounts,
        bankProofDataUrl: r.bankProofDataUrl,
      };
      const notification = createNotification({
        id: `payment-${r.reference}`,
        unitId: tenantUnit?.id,
        unit: tenantUnitLabel,
        kind: r.pending || r.failed ? "payment" : r.monthsCovered > 1 ? "advance" : "payment",
        audience: "tenant",
        ...(entry.status === "Confirmed" ? { eventType: "receipt" as const } : {}),
        title: r.failed
          ? "Payment failed"
          : r.pending
            ? "Transfer awaiting confirmation"
            : r.monthsCovered > 1
              ? "Advance rent payment received"
              : "Rent payment received",
        message: `${formatUGX(r.amount)} · ${formatRentPeriodRange(r.rentPeriod, r.monthsCovered)}${
          r.failed
            ? " · Try again or choose another payment method"
            : r.pending
              ? " · Waiting for landlord confirmation"
              : ""
        }`,
        createdAt: now.toISOString(),
        read: false,
      });
      const landlordNotification =
        entry.status === "Confirmed"
          ? createNotification({
              id: `payment-received:landlord:${r.reference}`,
              audience: "landlord",
              eventType: r.monthsCovered > 1 ? "advance-received" : "payment-received",
              unitId: tenantUnit?.id,
              unit: tenantUnitLabel,
              kind: r.monthsCovered > 1 ? "advance" : "payment",
              title: r.monthsCovered > 1 ? "Advance rent received" : "Rent payment received",
              message: `${tenantProfile.name} paid ${formatUGX(r.amount)} for ${tenantProfile.property} · Unit ${tenantUnitLabel}.`,
              createdAt: now.toISOString(),
              read: false,
            })
          : null;
      setRentData((current) => ({
        ...current,
        ledger: [entry, ...current.ledger.filter((existing) => existing.id !== entry.id)],
        notifications: [
          notification,
          ...(landlordNotification ? [landlordNotification] : []),
          ...current.notifications,
        ],
      }));
      if (entry.status === "Confirmed") {
        try {
          const nextLedger = [
            entry,
            ...rentData.ledger.filter((existing) => existing.id !== entry.id),
          ];
          const balanceAfter = tenantUnit
            ? Math.max(
                0,
                tenantUnit.rent - getUnitPeriodCredit(tenantUnit, nextLedger, entry.rentPeriod),
              )
            : Math.max(0, rentBalance - entry.amount);
          const bundle = issueTenantRentReceipt(
            entry,
            tenantUnit?.property ?? tenantProfile.property,
            balanceAfter,
          );
          onTaskDone?.("pay");
          return bundle.receipt.receiptNumber;
        } catch (error) {
          toast.error("Payment succeeded, but its receipt could not be generated", {
            description:
              error instanceof Error ? error.message : "Open payment history and try again.",
          });
        }
      }
      onTaskDone?.("pay");
      return null;
    },
    [
      onTaskDone,
      rentData.ledger,
      rentBalance,
      setRentData,
      tenantProfile.name,
      tenantProfile.property,
      tenantUnit,
      tenantUnitLabel,
    ],
  );

  const handleReport = useCallback(
    (r: ReportInput) => {
      const now = new Date();
      const id = `m-${Date.now()}`;
      const complaint = {
        id,
        title: r.description.length > 42 ? r.description.slice(0, 40) + "…" : r.description,
        category: r.category,
        unit: tenantProfile.unit.replace("Unit ", ""),
        property: tenantProfile.property,
        tenant: tenantProfile.name,
        urgency: r.urgency,
        stage: "submitted" as const,
        reported: "Today",
        description: r.description,
      };
      setRequests((list) => [complaint, ...list]);
      const notification = createNotification({
        id: `new-complaint:${id}`,
        audience: "landlord",
        eventType: "new-complaint",
        unitId: tenantUnit?.id,
        unit: complaint.unit,
        kind: "update",
        title: "New tenant complaint",
        message: `${tenantProfile.name} reported ${complaint.category.toLowerCase()} at ${complaint.property} · Unit ${complaint.unit}: ${complaint.description}`,
        createdAt: now.toISOString(),
        read: false,
      });
      setRentData((current) => ({
        ...current,
        notifications: [notification, ...current.notifications],
      }));
      onTaskDone?.("report");
    },
    [
      onTaskDone,
      setRentData,
      tenantProfile.name,
      tenantProfile.property,
      tenantProfile.unit,
      tenantUnit?.id,
    ],
  );

  const requestHomeService = useCallback(
    (providerId: string, details: string) => {
      const provider = serviceProviders.find((item) => item.id === providerId);
      const service = provider
        ? homeServiceCategories.find((item) => item.id === provider.serviceId)
        : undefined;
      if (!provider || !service || !tenantUnit) {
        toast.error("This demo service request could not be created.");
        return;
      }
      if (!details.trim()) {
        toast.error("Describe the service you need before submitting.");
        return;
      }
      const request: HomeServiceRequest = {
        id: `home-service-${Date.now()}`,
        property: tenantProfile.property,
        unitId: tenantUnit.id,
        unit: tenantUnit.unit,
        tenant: tenantProfile.name,
        serviceId: provider.serviceId,
        serviceLabel: service.label,
        providerId: provider.id,
        providerName: provider.name,
        details: details.trim(),
        requestedAt: new Date().toISOString(),
        status: "Requested",
      };
      setRentData((current) => ({
        ...current,
        homeServiceRequests: [request, ...current.homeServiceRequests],
      }));
      toast.success("Demo service request saved", {
        description: `${provider.name} is a demo provider. No external request was sent.`,
      });
    },
    [serviceProviders, setRentData, tenantProfile.name, tenantProfile.property, tenantUnit],
  );

  const requestHouseHelpBooking = useCallback(
    (input: {
      providerId: string;
      scheduledDate: string;
      recurringWeekly: boolean;
      tasks: string;
      agreedRatePerDay: number;
    }) => {
      const provider = serviceProviders.find((item) => item.id === input.providerId);
      const profile = provider?.houseHelpProfile;
      const currentDay = localDateIso(new Date());
      if (!provider || !profile || !isHouseHelpProviderVisible(provider) || !tenantUnit) {
        toast.error("This house-help profile is no longer available.");
        return false;
      }
      if (blockedHouseHelpProviderIds.includes(provider.id)) {
        toast.error("You blocked this provider. Unblock them to request a booking.");
        return false;
      }
      if (
        input.scheduledDate < currentDay ||
        !isHouseHelpAvailableForDate(profile, input.scheduledDate)
      ) {
        toast.error("Choose a date in the provider's availability calendar.");
        return false;
      }
      if (
        !Number.isSafeInteger(input.agreedRatePerDay) ||
        input.agreedRatePerDay < provider.minimumPrice ||
        input.agreedRatePerDay > provider.maximumPrice
      ) {
        toast.error("Choose an agreed rate within the provider's daily range.");
        return false;
      }
      if (!input.tasks.trim()) {
        toast.error("Describe the tasks before requesting a booking.");
        return false;
      }
      const now = new Date().toISOString();
      const booking: HouseHelpBooking = {
        id: `house-help-booking-${crypto.randomUUID()}`,
        providerId: provider.id,
        providerName: provider.name,
        tenant: tenantProfile.name,
        tenantPhone: tenantUnit.phone,
        property: tenantProfile.property,
        unitId: tenantUnit.id,
        unit: tenantUnit.unit,
        scheduledDate: input.scheduledDate,
        recurringWeekly: input.recurringWeekly,
        tasks: input.tasks.trim(),
        agreedRatePerDay: input.agreedRatePerDay,
        status: "Requested",
        entryApproval: getHouseHelpEntryApproval(
          tenantServiceSettings?.requireHouseHelpEntryApproval ?? false,
          tenantServiceSettings?.approvedHouseHelpProviderIds ?? [],
          provider.id,
        ),
        timeline: [
          {
            status: "Requested",
            actor: "tenant",
            createdAt: now,
            note: "Tenant requested a date, tasks and daily rate.",
          },
        ],
        createdAt: now,
      };
      setRentData((current) => ({
        ...current,
        houseHelpBookings: [booking, ...current.houseHelpBookings],
      }));
      toast.success("Booking request sent.", {
        description: "The provider will accept or decline. No payment is processed in the app.",
      });
      return true;
    },
    [
      blockedHouseHelpProviderIds,
      serviceProviders,
      setRentData,
      tenantProfile.name,
      tenantProfile.property,
      tenantServiceSettings,
      tenantUnit,
    ],
  );

  const confirmHouseHelpBooking = useCallback(
    (booking: HouseHelpBooking) => {
      try {
        const confirmed = transitionHouseHelpBooking(
          booking,
          "Confirmed",
          "tenant",
          "Tenant confirmed the agreed date, tasks and rate.",
        );
        setRentData((current) => ({
          ...current,
          houseHelpBookings: current.houseHelpBookings.map((item) =>
            item.id === booking.id ? confirmed : item,
          ),
        }));
        toast.success("Booking confirmed.", {
          description: "A reminder is shown to both sides. No wages are collected in Propatiz.",
        });
      } catch (error) {
        toast.error("Booking could not be confirmed.", {
          description: error instanceof Error ? error.message : "Refresh and try again.",
        });
      }
    },
    [setRentData],
  );

  const reviewHouseHelpBooking = useCallback(
    (booking: HouseHelpBooking, rating: number, comment: string) => {
      if (
        booking.status !== "Completed" ||
        rentData.houseHelpReviews.some((review) => review.bookingId === booking.id)
      ) {
        toast.error("Only completed bookings can be reviewed, once per booking.");
        return;
      }
      const review: HouseHelpReview = {
        id: `house-help-review-${crypto.randomUUID()}`,
        bookingId: booking.id,
        providerId: booking.providerId,
        tenant: tenantProfile.name,
        tenantPhone: booking.tenantPhone,
        rating,
        comment: comment.trim(),
        providerReply: "",
        createdAt: new Date().toISOString(),
      };
      setRentData((current) => ({
        ...current,
        houseHelpReviews: [review, ...current.houseHelpReviews],
      }));
      toast.success("Thank you. Your review was saved.");
    },
    [rentData.houseHelpReviews, setRentData, tenantProfile.name],
  );

  const reportHouseHelpProvider = useCallback(
    (provider: DemoHomeServiceProvider, bookingId: string, reason: string) => {
      if (!reason.trim()) {
        toast.error("Add a short reason for the report.");
        return;
      }
      const report = {
        id: `house-help-report-${crypto.randomUUID()}`,
        bookingId,
        providerId: provider.id,
        providerName: provider.name,
        tenant: tenantProfile.name,
        reason: reason.trim(),
        createdAt: new Date().toISOString(),
        status: "pending" as const,
      };
      setRentData((current) => ({
        ...current,
        houseHelpReports: [report, ...current.houseHelpReports],
      }));
      toast.success("Report sent to the Propatiz admin review queue.");
    },
    [setRentData, tenantProfile.name],
  );

  const blockHouseHelpProvider = useCallback(
    (providerId: string) => {
      setRentData((current) => ({
        ...current,
        houseHelpProviderBlocks: current.houseHelpProviderBlocks.some(
          (block) => block.providerId === providerId && block.tenantPhone === tenantUnit?.phone,
        )
          ? current.houseHelpProviderBlocks
          : [
              {
                providerId,
                tenantPhone: tenantUnit?.phone ?? "",
                createdAt: new Date().toISOString(),
              },
              ...current.houseHelpProviderBlocks,
            ],
      }));
      toast.success("Provider blocked from your directory.");
    },
    [setRentData, tenantUnit?.phone],
  );
  const unblockHouseHelpProvider = useCallback(
    (providerId: string) => {
      setRentData((current) => ({
        ...current,
        houseHelpProviderBlocks: current.houseHelpProviderBlocks.filter(
          (block) => block.providerId !== providerId || block.tenantPhone !== tenantUnit?.phone,
        ),
      }));
      toast.success("Provider unblocked.");
    },
    [setRentData, tenantUnit?.phone],
  );

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-background">
      <OfflineBanner />
      <div className="relative flex-1 overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={tab}
            custom={dir}
            variants={{
              enter: (d: number) => ({ x: `${d * 18}%`, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              exit: (d: number) => ({ x: `${d * -18}%`, opacity: 0 }),
            }}
            initial={reduceMotion ? false : "enter"}
            animate="center"
            exit={reduceMotion ? undefined : "exit"}
            transition={{ duration: reduceMotion ? 0 : duration.base, ease: ease.outExpo }}
            className="scrollbar-hidden absolute inset-0 overflow-y-auto overscroll-contain pb-[calc(5.25rem+env(safe-area-inset-bottom))]"
          >
            {tab === "home" && (
              <HomeTab
                profile={tenantProfile}
                landlord={tenantLandlord}
                serviceProviders={serviceProviders}
                rentScore={rentScore}
                rentScoreHistory={rentScoreHistory}
                rentScoreConsents={rentScoreConsents.map((consent) => ({
                  ...consent,
                  landlordName:
                    dataSource.landlords.find((landlord) => landlord.id === consent.landlordId)
                      ?.name ?? "A landlord",
                }))}
                rentScoreViews={rentScoreViews}
                rentScoreDisputes={scoreDisputes}
                onRevokeRentScoreConsent={revokeRentScoreConsent}
                onDisputeRentScoreRecord={recordRentScoreDispute}
                paid={paid}
                activeTenant={activeTenant}
                lastPayment={payments[0]}
                request={requests[0]}
                notices={notices}
                onNoticeAcknowledge={(id) => respondToNotice(id, "acknowledged")}
                onNoticePay={(id) => respondToNotice(id, "payment-started")}
                onNoticeDispute={(id, message) => respondToNotice(id, "disputed", message)}
                notificationCount={unreadNotifications}
                periodLabel={formatRentPeriod(period)}
                balance={rentBalance}
                onPay={() => setSheet("pay")}
                onReport={() => setSheet("report")}
                onFindHome={() => go("homes")}
                onOpenPayments={() => go("payments")}
                onOpenComplaints={() => go("complaints")}
                onOpenNotifications={() => go("notifications")}
                onOpenServices={() => go("services")}
                monthlyServiceCharge={
                  monthlyServiceCharge?.enabled ? monthlyServiceCharge : undefined
                }
                finalTermination={
                  finalTermination?.status === "completed" ? finalTermination : null
                }
                onFinalDispute={(lineItemId, comment) => {
                  if (!finalTermination || !tenantUnit || !linkedTenancy) return;
                  const now = new Date().toISOString();
                  const dispute = {
                    id: `tenant-dispute-${crypto.randomUUID()}`,
                    lineItemId,
                    tenant: linkedTenancy.tenantName,
                    comment: comment.trim(),
                    createdAt: now,
                  };
                  const landlordNotification = createNotification({
                    id: `tenant-dispute-notice:${dispute.id}`,
                    audience: "landlord",
                    eventType: "tenancy-ending",
                    unitId: tenantUnit.id,
                    unit: tenantUnit.unit,
                    kind: "update",
                    title: "Final statement item disputed",
                    message: `${linkedTenancy.tenantName} disputed a final statement item for ${tenantUnit.property} · Unit ${tenantUnit.unit}: ${comment.trim()}`,
                    createdAt: now,
                    read: false,
                  });
                  setRentData((current) => ({
                    ...current,
                    terminations: current.terminations.map((item) =>
                      item.id === finalTermination.id
                        ? { ...item, disputes: [...item.disputes, dispute] }
                        : item,
                    ),
                    notifications: [landlordNotification, ...current.notifications],
                    auditLog: [
                      {
                        id: `audit-${dispute.id}`,
                        unitId: tenantUnit.id,
                        actor: linkedTenancy.tenantName,
                        createdAt: now,
                        action: "Tenant disputed final-statement item",
                        changes: comment.trim(),
                      },
                      ...current.auditLog,
                    ],
                  }));
                }}
              />
            )}
            {tab === "payments" && (
              <PaymentsTab
                payments={payments}
                paid={paid}
                balance={rentBalance}
                activeTenant={activeTenant}
                ledger={rentData.ledger}
                unit={tenantUnit}
                onPay={() => setSheet("pay")}
              />
            )}
            {tab === "complaints" && (
              <ComplaintsTab
                requests={requests}
                activeTenant={activeTenant}
                onReport={() => setSheet("report")}
              />
            )}
            {tab === "homes" && <HomesTab onRequestViewing={requestListingViewing} />}
            {tab === "notifications" && (
              <NotificationsTab
                notifications={notifications}
                onBack={() => go("home")}
                onRead={(id) =>
                  setRentData((current) => ({
                    ...current,
                    notifications: current.notifications.map((notification) =>
                      notification.id === id ? { ...notification, read: true } : notification,
                    ),
                  }))
                }
                onMarkAllRead={() =>
                  setRentData((current) => ({
                    ...current,
                    notifications: current.notifications.map((notification) =>
                      notification.unit === tenantUnitLabel &&
                      (notification.audience ?? "tenant") === "tenant"
                        ? { ...notification, read: true }
                        : notification,
                    ),
                  }))
                }
              />
            )}
            {tab === "calendar" && (
              <CalendarView
                events={tenantCalendarEvents(payments, requests, notices, activeTenant)}
                audience="tenant"
              />
            )}
            {tab === "services" && (
              <ServicesTab
                providers={serviceProviders}
                serviceRequests={tenantServiceRequests}
                preferredProviderIds={tenantServiceSettings?.preferredProviderIds ?? []}
                houseHelpBookings={tenantHouseHelpBookings}
                houseHelpReviews={rentData.houseHelpReviews}
                blockedHouseHelpProviderIds={blockedHouseHelpProviderIds}
                onBookHouseHelp={requestHouseHelpBooking}
                onConfirmHouseHelpBooking={confirmHouseHelpBooking}
                onReviewHouseHelpBooking={reviewHouseHelpBooking}
                onReportHouseHelpProvider={reportHouseHelpProvider}
                onBlockHouseHelpProvider={blockHouseHelpProvider}
                onUnblockHouseHelpProvider={unblockHouseHelpProvider}
                onRequestQuote={requestHomeService}
                onContactProvider={(providerName, channel) =>
                  toast.info(`${channel} is demo-only`, {
                    description: `No call or message was sent to ${providerName}.`,
                  })
                }
              />
            )}
            {tab === "deposit" && (
              <DepositTrackerTab
                deposit={tenantDeposit}
                checklist={moveInChecklist}
                onChecklistUpdate={updateMoveInChecklist}
              />
            )}
            {tab === "settings" && (
              <TenantSettingsTab
                settings={tenantSettings}
                settingsLoaded={tenantSettingsLoaded}
                onPaymentPreferenceChange={updateTenantPaymentPreference}
                onOpenNotifications={() => go("notifications")}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <nav
        className="absolute bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-2 right-2 z-20 mx-auto grid h-[4.25rem] max-w-[34rem] grid-cols-5 rounded-2xl border border-sidebar-border bg-primary-deep px-1 shadow-lift"
        aria-label="Tenant app"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => go(t.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[0.625rem] font-semibold transition-colors",
                active ? "text-accent-foreground" : "text-on-deep-muted hover:text-accent",
              )}
            >
              <span className="relative mt-1 grid size-9 place-items-center rounded-full transition-colors duration-200 group-hover:bg-accent/15">
                {active && (
                  <motion.span
                    layoutId="tenant-tab"
                    className="absolute inset-0 rounded-full bg-accent shadow-soft ring-2 ring-accent/25"
                    initial={false}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 420, damping: 34 }
                    }
                  />
                )}
                <Icon
                  className={cn(
                    "relative size-5 transition-transform duration-200 group-hover:-translate-y-0.5",
                    active
                      ? "text-accent-foreground"
                      : "text-on-deep-muted group-hover:text-accent",
                  )}
                  strokeWidth={1.8}
                  aria-hidden
                />
              </span>
              <span className="relative">{t.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setSheet("more")}
          aria-expanded={sheet === "more"}
          aria-label={
            unreadNotifications
              ? `More tenant options, ${unreadNotifications} unread notifications`
              : "More tenant options"
          }
          className={cn(
            "group relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[0.625rem] font-semibold transition-colors",
            moreActive ? "text-accent-foreground" : "text-on-deep-muted hover:text-accent",
          )}
        >
          <span className="relative mt-1 grid size-9 place-items-center rounded-full transition-colors duration-200 group-hover:bg-accent/15">
            {moreActive && (
              <motion.span
                layoutId="tenant-tab"
                className="absolute inset-0 rounded-full bg-accent shadow-soft ring-2 ring-accent/25"
                initial={false}
                transition={
                  reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }
                }
              />
            )}
            <MoreHorizontal
              className={cn(
                "relative size-5 transition-transform duration-200 group-hover:-translate-y-0.5",
                moreActive
                  ? "text-accent-foreground"
                  : "text-on-deep-muted group-hover:text-accent",
              )}
              strokeWidth={1.8}
              aria-hidden
            />
            {unreadNotifications > 0 && (
              <span className="figure absolute -right-1 -top-1 z-10 grid h-4 min-w-4 place-items-center rounded-full border-2 border-primary-deep bg-destructive px-1 text-[0.5625rem] font-bold leading-none text-destructive-foreground">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </span>
          <span className="relative">More</span>
        </button>
      </nav>

      <AppSheet
        open={sheet === "pay"}
        onClose={() => setSheet(null)}
        title={`Pay rent · ${formatRentPeriod(nextRentPeriod)}`}
      >
        <PayFlow
          rent={tenantProfile.rent}
          balance={nextRentBalance}
          rentPeriod={nextRentPeriod}
          invoiceId={`${tenantUnit?.id ?? "u3"}-${nextRentPeriod}`}
          unit={tenantUnit?.unit ?? tenantUnitLabel}
          defaultPhone={tenantProfile.phone}
          paymentDetails={paymentDetails}
          preferredPaymentMethod={tenantSettings.preferredPaymentMethod}
          onPaid={handlePaid}
          onOpenServices={() => {
            setSheet(null);
            go("services");
          }}
          onClose={() => setSheet(null)}
        />
      </AppSheet>
      <AppSheet open={sheet === "report"} onClose={() => setSheet(null)} title="Send a complaint">
        <ReportFlow onSubmitted={handleReport} onClose={() => setSheet(null)} />
      </AppSheet>
      <AppSheet open={sheet === "more"} onClose={() => setSheet(null)} title="More" tone="onDeep">
        <div className="space-y-2">
          {moreTabs.map((item) => {
            const Icon = item.icon;
            const active = item.id === tab;
            return (
              <motion.button
                key={item.id}
                onClick={() => {
                  go(item.id);
                  setSheet(null);
                }}
                {...(!reduceMotion
                  ? { whileHover: { x: 3, scale: 1.01 }, whileTap: { scale: 0.98 } }
                  : {})}
                transition={{ duration: reduceMotion ? 0 : duration.fast, ease: ease.outExpo }}
                className={cn(
                  "group flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-on-deep-muted hover:bg-accent hover:text-accent-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-full transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6",
                    active
                      ? "bg-primary-deep/10 text-accent-foreground"
                      : "bg-on-deep/5 text-on-deep-muted group-hover:bg-accent/15 group-hover:text-accent",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="flex-1">{item.label}</span>
                {item.id === "notifications" && unreadNotifications > 0 && (
                  <span className="figure grid h-6 min-w-6 place-items-center rounded-full bg-destructive px-1.5 text-xs text-destructive-foreground">
                    {unreadNotifications}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </AppSheet>
    </div>
  );
}

/* --------------------------------- Home tab -------------------------------- */

function HomeTab({
  profile,
  landlord,
  serviceProviders,
  rentScore,
  rentScoreHistory,
  rentScoreConsents,
  rentScoreViews,
  rentScoreDisputes,
  onRevokeRentScoreConsent,
  onDisputeRentScoreRecord,
  paid,
  activeTenant,
  lastPayment,
  request,
  notices,
  onNoticeAcknowledge,
  onNoticePay,
  onNoticeDispute,
  notificationCount,
  periodLabel,
  balance,
  onPay,
  onReport,
  onFindHome,
  onOpenPayments,
  onOpenComplaints,
  onOpenNotifications,
  onOpenServices,
  monthlyServiceCharge,
  finalTermination,
  onFinalDispute,
}: {
  profile: typeof dataSource.tenantProfile;
  landlord: Landlord | null;
  serviceProviders: DemoHomeServiceProvider[];
  rentScore: RentScoreResult;
  rentScoreHistory: RentScoreHistory;
  rentScoreConsents: Array<{
    id: string;
    landlordName: string;
    consentedAt: string;
    revokedAt: string | null;
  }>;
  rentScoreViews: Array<{ landlordName: string; viewedAt: string }>;
  rentScoreDisputes: Array<{
    recordId: string;
    status: "pending" | "upheld" | "rejected";
    reason: string;
  }>;
  onRevokeRentScoreConsent: (consentId: string) => void;
  onDisputeRentScoreRecord: (recordId: string, recordLabel: string, reason: string) => void;
  paid: boolean;
  activeTenant: boolean;
  lastPayment?: Payment | undefined;
  request?: Complaint | undefined;
  notices: TenantNotice[];
  onNoticeAcknowledge: (id: string) => void;
  onNoticePay: (id: string) => void;
  onNoticeDispute: (id: string, message: string) => void;
  notificationCount: number;
  periodLabel: string;
  balance: number;
  onPay: () => void;
  onReport: () => void;
  onFindHome: () => void;
  onOpenPayments: () => void;
  onOpenComplaints: () => void;
  onOpenNotifications: () => void;
  onOpenServices: () => void;
  monthlyServiceCharge: MonthlyServiceCharge | undefined;
  finalTermination: TenantTermination | null;
  onFinalDispute: (lineItemId: string, comment: string) => void;
}) {
  const tenantProfile = profile;
  const { data, isPending } = useQuery({
    queryKey: ["tenant-home", tenantProfile.name, tenantProfile.property, tenantProfile.unit],
    queryFn: () => fetchTenantHome(tenantProfile),
    staleTime: Infinity,
  });
  const serviceScrollerRef = useRef<HTMLDivElement>(null);
  const [hasMoreServices, setHasMoreServices] = useState(false);
  const status = getRentStatus(tenantProfile.daysUntilDue, paid);

  useEffect(() => {
    const scroller = serviceScrollerRef.current;
    if (!scroller) return;

    const updateScrollState = () => {
      setHasMoreServices(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1);
    };

    updateScrollState();
    scroller.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    return () => {
      scroller.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
    };
  }, [isPending]);

  if (isPending || !data) return <HomeSkeleton />;

  const stagger = (i: number) => ({
    initial: { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.5, ease: ease.outExpo, delay: 0.06 * i },
  });

  return (
    <div className="space-y-6 px-5 pb-8 pt-6">
      <motion.header {...stagger(0)} className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {activeTenant
              ? `${tenantProfile.unit}, ${tenantProfile.property}`
              : `Past home · ${tenantProfile.unit}, ${tenantProfile.property}`}
          </p>
          <h1 className="text-2xl font-bold">Hello, {data.profile.firstName}</h1>
        </div>
        <button
          onClick={onOpenNotifications}
          className="relative grid size-12 place-items-center rounded-full bg-card shadow-soft transition-transform duration-200 hover:-translate-y-0.5 active:scale-95"
          aria-label={
            notificationCount ? `Notifications, ${notificationCount} unread` : "Notifications"
          }
        >
          <BellRing className="size-5" strokeWidth={1.8} />
          {notificationCount > 0 && (
            <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-destructive text-[0.625rem] font-bold text-destructive-foreground">
              {notificationCount > 9 ? "9+" : notificationCount}
            </span>
          )}
        </button>
      </motion.header>

      {finalTermination && (
        <TenantFinalStatement termination={finalTermination} onDispute={onFinalDispute} />
      )}

      <RentScorePanel
        tenantName={tenantProfile.name}
        result={rentScore}
        history={rentScoreHistory}
        consents={rentScoreConsents}
        views={rentScoreViews}
        disputes={rentScoreDisputes}
        onRevokeConsent={onRevokeRentScoreConsent}
        onDispute={onDisputeRentScoreRecord}
      />
      {landlord && <LandlordReliabilityCard landlord={landlord} compact />}

      {!activeTenant ? (
        <motion.section {...stagger(1)} className="surface space-y-4 p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
              <House className="size-5" />
            </span>
            <div>
              <p className="font-bold">Your tenancy has ended</p>
              <p className="text-sm text-muted-foreground">
                You no longer have an active unit. Your payment history is still available.
              </p>
            </div>
          </div>
          {notices.map((notice) => (
            <NoticeCard
              key={notice.id}
              notice={notice}
              onAcknowledge={() => onNoticeAcknowledge(notice.id)}
              onPay={() => onNoticePay(notice.id)}
              onDispute={(message) => onNoticeDispute(notice.id, message)}
            />
          ))}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={onOpenPayments}>
              Payment history
            </Button>
            <Button onClick={onFindHome}>Available homes</Button>
          </div>
        </motion.section>
      ) : (
        <>
          <motion.section
            {...stagger(1)}
            className="deep-panel overflow-hidden rounded-2xl p-5"
            aria-label={`${periodLabel} rent`}
          >
            <div className="flex items-center gap-3">
              <RentRing
                daysLeft={tenantProfile.daysUntilDue}
                cycleDays={tenantProfile.cycleDays}
                status={status}
                size={88}
                stroke={9}
                trackClassName="stroke-on-deep/15"
                immediate
              >
                <AnimatePresence mode="wait" initial={false}>
                  {paid ? (
                    <motion.span
                      key="paid"
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="text-sm font-bold text-on-deep"
                    >
                      Paid
                    </motion.span>
                  ) : (
                    <motion.span key="days" exit={{ opacity: 0 }} className="leading-none">
                      <span className="figure block text-3xl font-bold text-on-deep">
                        {tenantProfile.daysUntilDue}
                      </span>
                      <span className="text-xs text-on-deep-muted">days left</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </RentRing>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-on-deep-muted">
                  {paid
                    ? "Monthly rent"
                    : balance < tenantProfile.rent
                      ? "Balance due"
                      : `${periodLabel} rent`}
                </p>
                <p className="figure mt-0.5 break-words text-lg font-bold leading-tight text-on-deep sm:text-xl">
                  {formatUGX(paid ? tenantProfile.rent : balance)}
                </p>
                <p className="mt-1 text-sm text-on-deep-muted">
                  {paid
                    ? `Payment ref ${lastPayment?.reference}`
                    : `Balance due · ${tenantProfile.daysUntilDue} days left`}
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
              <RentStatusPill status={status} />
              {paid ? (
                <Button variant="onDeepOutline" size="sm" onClick={onPay}>
                  Pay more months
                </Button>
              ) : (
                <Button variant="accent" onClick={onPay}>
                  Pay rent
                </Button>
              )}
            </div>
          </motion.section>

          <motion.section
            {...stagger(2)}
            className="grid grid-cols-2 gap-3"
            aria-label="Quick actions"
          >
            <QuickAction
              icon={MessageSquare}
              label="Send a complaint"
              meta="Tell your landlord"
              image={quickActionImages.complaint}
              onClick={onReport}
            />
            <QuickAction
              icon={House}
              label="Find a home"
              meta="Browse available spaces"
              image={quickActionImages.findHome}
              onClick={onFindHome}
              delay={0.06}
            />
          </motion.section>

          {monthlyServiceCharge?.enabled && (
            <motion.section {...stagger(3)} className="surface space-y-3 p-4">
              <div>
                <h2 className="font-bold text-primary-deep">Monthly invoice line items</h2>
                <p className="text-xs text-muted-foreground">{periodLabel}</p>
              </div>
              <dl className="divide-y divide-border text-sm">
                <div className="flex items-start justify-between gap-3 py-2">
                  <dt className="min-w-0">Rent balance</dt>
                  <dd className="figure shrink-0 font-semibold">{formatUGX(balance)}</dd>
                </div>
                <div className="flex items-start justify-between gap-3 py-2">
                  <dt className="min-w-0">
                    {monthlyServiceCharge.label}
                    <span className="block text-xs text-muted-foreground">
                      Separate service charge
                    </span>
                  </dt>
                  <dd className="figure shrink-0 font-semibold">
                    {formatUGX(monthlyServiceCharge.amount)}
                  </dd>
                </div>
              </dl>
              <p className="text-xs leading-relaxed text-muted-foreground">
                The service charge is itemised separately and is not included in the rent balance.
              </p>
            </motion.section>
          )}

          <motion.section {...stagger(4)} className="space-y-3">
            <SectionHeader
              title="Services for your home"
              action="See all"
              onAction={onOpenServices}
            />
            <div className="relative -mx-5">
              <div
                id="tenant-home-services"
                ref={serviceScrollerRef}
                role="region"
                aria-label="Home services"
                className="scrollbar-hidden flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2 pl-5 pr-16"
              >
                {homeServiceCategories.slice(0, 4).map((service, index) => {
                  const provider = serviceProviders.find((item) => item.serviceId === service.id);
                  return (
                    <ImageActionCard
                      key={service.id}
                      icon={serviceIconById[service.id]}
                      image={serviceImageById[service.id]}
                      label={service.label}
                      meta={provider ? `From ${formatUGX(provider.minimumPrice)}` : undefined}
                      onClick={onOpenServices}
                      className="min-h-32 w-[min(43vw,11rem)] min-w-36 flex-none snap-start sm:min-w-44"
                      delay={index * 0.045}
                    />
                  );
                })}
              </div>
              {hasMoreServices && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Show more home services"
                  aria-controls="tenant-home-services"
                  onClick={() => {
                    const scroller = serviceScrollerRef.current;
                    scroller?.scrollBy({
                      left: Math.max(1, scroller.clientWidth * 0.75),
                      behavior: "smooth",
                    });
                  }}
                  className="absolute right-2 top-1/2 z-10 size-11 -translate-y-1/2 border-0 bg-background/95 shadow-soft"
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Indicative prices · contact actions are demo-only.
            </p>
          </motion.section>

          {request && (
            <motion.section {...stagger(3)}>
              <SectionHeader
                title="Complaint update"
                action="All complaints"
                onAction={onOpenComplaints}
              />
              <RequestCard request={request} />
            </motion.section>
          )}
          {notices.map((notice) => (
            <NoticeCard
              key={notice.id}
              notice={notice}
              onAcknowledge={() => onNoticeAcknowledge(notice.id)}
              onPay={() => onNoticePay(notice.id)}
              onDispute={(message) => onNoticeDispute(notice.id, message)}
            />
          ))}
        </>
      )}

      <motion.section {...stagger(4)}>
        <SectionHeader title="Last payment" action="History" onAction={onOpenPayments} />
        {lastPayment && <PaymentRow payment={lastPayment} />}
      </motion.section>
    </div>
  );
}

const serviceRequestStatusClass: Record<HomeServiceRequest["status"], string> = {
  Requested: "bg-warning-soft text-warning-ink",
  Confirmed: "bg-primary-soft text-primary-deep",
  Done: "bg-success-soft text-success-ink",
};
const serviceRequestStatusIcon: Record<HomeServiceRequest["status"], LucideIcon> = {
  Requested: Clock3,
  Confirmed: BadgeCheck,
  Done: CircleCheck,
};
const houseHelpBookingStatusClass: Record<HouseHelpBookingStatus, string> = {
  Requested: "bg-warning-soft text-warning-ink",
  Accepted: "bg-primary-soft text-primary-deep",
  Confirmed: "bg-success-soft text-success-ink",
  Declined: "bg-destructive/10 text-destructive",
  Completed: "bg-success-soft text-success-ink",
};
const houseHelpStatusIcon: Record<HouseHelpBookingStatus, LucideIcon> = {
  Requested: Clock3,
  Accepted: BadgeCheck,
  Confirmed: BadgeCheck,
  Declined: TriangleAlert,
  Completed: CircleCheck,
};
const houseHelpVerificationLabels: Record<HouseHelpVerificationKey, string> = {
  idChecked: "ID checked",
  phoneVerified: "Phone verified",
  referencesChecked: "References checked",
  backgroundCheck: "Background check",
};

function ServicesTab({
  providers,
  serviceRequests,
  preferredProviderIds,
  houseHelpBookings,
  houseHelpReviews,
  blockedHouseHelpProviderIds,
  onBookHouseHelp,
  onConfirmHouseHelpBooking,
  onReviewHouseHelpBooking,
  onReportHouseHelpProvider,
  onBlockHouseHelpProvider,
  onUnblockHouseHelpProvider,
  onRequestQuote,
  onContactProvider,
}: {
  providers: DemoHomeServiceProvider[];
  serviceRequests: HomeServiceRequest[];
  preferredProviderIds: string[];
  houseHelpBookings: HouseHelpBooking[];
  houseHelpReviews: HouseHelpReview[];
  blockedHouseHelpProviderIds: string[];
  onBookHouseHelp: (input: {
    providerId: string;
    scheduledDate: string;
    recurringWeekly: boolean;
    tasks: string;
    agreedRatePerDay: number;
  }) => boolean;
  onConfirmHouseHelpBooking: (booking: HouseHelpBooking) => void;
  onReviewHouseHelpBooking: (booking: HouseHelpBooking, rating: number, comment: string) => void;
  onReportHouseHelpProvider: (
    provider: DemoHomeServiceProvider,
    bookingId: string,
    reason: string,
  ) => void;
  onBlockHouseHelpProvider: (providerId: string) => void;
  onUnblockHouseHelpProvider: (providerId: string) => void;
  onRequestQuote: (providerId: string, details: string) => void;
  onContactProvider: (providerName: string, channel: "Call" | "WhatsApp") => void;
}) {
  const [requestingProvider, setRequestingProvider] = useState<DemoHomeServiceProvider | null>(
    null,
  );
  const [requestDetails, setRequestDetails] = useState("");
  const [requestDate, setRequestDate] = useState("");
  const [requestRecurring, setRequestRecurring] = useState(false);
  const [requestRate, setRequestRate] = useState("");
  const [reportingProvider, setReportingProvider] = useState<{
    provider: DemoHomeServiceProvider;
    bookingId: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<string, { rating: string; comment: string }>
  >({});

  function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestingProvider || !requestDetails.trim()) return;
    if (requestingProvider.serviceId === "house-help") {
      const created = onBookHouseHelp({
        providerId: requestingProvider.id,
        scheduledDate: requestDate,
        recurringWeekly: requestRecurring,
        tasks: requestDetails.trim(),
        agreedRatePerDay: Number(requestRate),
      });
      if (!created) return;
    } else {
      onRequestQuote(requestingProvider.id, requestDetails.trim());
    }
    setRequestingProvider(null);
    setRequestDetails("");
    setRequestDate("");
    setRequestRecurring(false);
    setRequestRate("");
  }

  function submitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportingProvider) return;
    onReportHouseHelpProvider(
      reportingProvider.provider,
      reportingProvider.bookingId,
      reportReason,
    );
    setReportingProvider(null);
    setReportReason("");
  }

  return (
    <section className="space-y-5 p-5 pb-8">
      <header>
        <p className="text-sm font-medium text-muted-foreground">Kampala · Services directory</p>
        <h1 className="mt-1 text-2xl font-bold text-primary-deep">Services for your home</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Compare local providers and request a quote. Prices are indicative and contacts remain
          demo-only.
        </p>
        <p className="mt-2 rounded-lg bg-secondary p-3 text-xs text-muted-foreground">
          House-help providers are independent. Propatiz connects parties and does not employ
          providers or process wages.
        </p>
        <Link
          to="/house-help-provider"
          className="mt-3 inline-flex min-h-11 items-center rounded-full border border-primary/20 px-4 text-sm font-semibold text-primary-deep"
        >
          House-help provider portal
        </Link>
      </header>
      {houseHelpBookings.length > 0 && (
        <section
          className="surface space-y-3 p-4"
          aria-labelledby="tenant-house-help-bookings-title"
        >
          <div>
            <h2 id="tenant-house-help-bookings-title" className="font-bold text-primary-deep">
              Your house-help bookings
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Review the agreed tasks and rate before confirming. No payment is processed in
              Propatiz.
            </p>
          </div>
          <ul className="space-y-3">
            {houseHelpBookings.map((booking) => {
              const StatusIcon = houseHelpStatusIcon[booking.status];
              const provider = providers.find((item) => item.id === booking.providerId);
              const hasReview = houseHelpReviews.some((review) => review.bookingId === booking.id);
              const reviewDraft = reviewDrafts[booking.id] ?? { rating: "5", comment: "" };
              return (
                <li key={booking.id} className="space-y-3 rounded-lg border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        {booking.providerName} · {booking.scheduledDate}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {booking.recurringWeekly ? "Weekly recurring" : "One-time"} · Unit{" "}
                        {booking.unit}
                      </p>
                    </div>
                    <span
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${houseHelpBookingStatusClass[booking.status]}`}
                    >
                      <StatusIcon className="size-3.5" aria-hidden />
                      {booking.status}
                    </span>
                  </div>
                  <div className="rounded-lg bg-secondary p-3 text-sm">
                    <p>
                      <strong>Tasks:</strong> {booking.tasks}
                    </p>
                    <p className="mt-1">
                      <strong>Agreed rate:</strong> {formatUGX(booking.agreedRatePerDay)} per day
                    </p>
                  </div>
                  {booking.status === "Accepted" && (
                    <div className="space-y-2 rounded-lg border border-primary/20 p-3">
                      <p className="text-sm font-semibold">
                        The provider accepted. Confirm the date, tasks and rate above to finalize.
                      </p>
                      <Button
                        type="button"
                        className="min-h-11 w-full"
                        onClick={() => onConfirmHouseHelpBooking(booking)}
                      >
                        Confirm booking at {formatUGX(booking.agreedRatePerDay)} per day
                      </Button>
                    </div>
                  )}
                  {booking.status === "Confirmed" && (
                    <>
                      <p className="rounded-lg bg-primary-soft p-3 text-sm text-primary-deep">
                        Reminder for you and the provider: {booking.scheduledDate} · {booking.tasks}
                      </p>
                      {booking.entryApproval === "pending" && (
                        <p className="rounded-md bg-warning-soft p-2 text-sm text-warning-ink">
                          Compound entry approval is pending. The provider should not enter yet.
                        </p>
                      )}
                      {booking.entryApproval === "denied" && (
                        <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
                          The landlord did not approve compound entry. Contact your landlord to
                          resolve this.
                        </p>
                      )}
                    </>
                  )}
                  {canRevealHouseHelpPhone(booking) && provider?.houseHelpProfile && (
                    <p className="text-sm">
                      Provider phone:{" "}
                      <a
                        className="font-semibold text-primary underline"
                        href={`tel:${provider.houseHelpProfile.phone}`}
                      >
                        {provider.houseHelpProfile.phone}
                      </a>
                    </p>
                  )}
                  <ol className="space-y-1 text-xs text-muted-foreground">
                    {booking.timeline.map((event, index) => (
                      <li key={`${booking.id}-timeline-${index}`}>
                        {event.status} · {event.actor} ·{" "}
                        {new Date(event.createdAt).toLocaleString("en-UG")}
                        {event.note && ` · ${event.note}`}
                      </li>
                    ))}
                  </ol>
                  {booking.status === "Completed" && !hasReview && (
                    <form
                      className="space-y-2 border-t pt-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        onReviewHouseHelpBooking(
                          booking,
                          Number(reviewDraft.rating),
                          reviewDraft.comment,
                        );
                      }}
                    >
                      <h3 className="font-semibold">Rate this booking</h3>
                      <label className="grid gap-1 text-sm">
                        Rating
                        <select
                          className="min-h-11 rounded-md border border-input bg-background px-3"
                          value={reviewDraft.rating}
                          onChange={(event) =>
                            setReviewDrafts((current) => ({
                              ...current,
                              [booking.id]: { ...reviewDraft, rating: event.target.value },
                            }))
                          }
                        >
                          {[5, 4, 3, 2, 1].map((rating) => (
                            <option key={rating} value={rating}>
                              {rating} / 5
                            </option>
                          ))}
                        </select>
                      </label>
                      <Textarea
                        aria-label={`Review for ${booking.providerName}`}
                        value={reviewDraft.comment}
                        onChange={(event) =>
                          setReviewDrafts((current) => ({
                            ...current,
                            [booking.id]: { ...reviewDraft, comment: event.target.value },
                          }))
                        }
                        maxLength={500}
                        placeholder="Share a fair, respectful review (optional)."
                      />
                      <Button className="min-h-11">Submit review</Button>
                    </form>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {provider && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => setReportingProvider({ provider, bookingId: booking.id })}
                        >
                          Report provider
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => onBlockHouseHelpProvider(provider.id)}
                        >
                          Block provider
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {blockedHouseHelpProviderIds.length > 0 && (
        <section className="surface space-y-3 p-4" aria-labelledby="blocked-house-help-title">
          <h2 id="blocked-house-help-title" className="font-bold text-primary-deep">
            Blocked providers
          </h2>
          <ul className="space-y-2">
            {blockedHouseHelpProviderIds.map((providerId) => {
              const provider = providers.find((item) => item.id === providerId);
              return (
                <li
                  key={providerId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <span className="text-sm">{provider?.name ?? "House-help provider"}</span>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => onUnblockHouseHelpProvider(providerId)}
                  >
                    Unblock
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {serviceRequests.length > 0 && (
        <section className="surface space-y-3 p-4" aria-labelledby="tenant-service-requests-title">
          <div>
            <h2 id="tenant-service-requests-title" className="font-bold text-primary-deep">
              Your service requests
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Your landlord can update a request’s status.
            </p>
          </div>
          <ul className="divide-y divide-border">
            {serviceRequests.map((request) => {
              const StatusIcon = serviceRequestStatusIcon[request.status];
              return (
                <li
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{request.serviceLabel}</p>
                    <p className="text-sm text-muted-foreground">{request.providerName}</p>
                    {request.details && (
                      <p className="mt-1 break-words text-xs text-muted-foreground">
                        {request.details}
                      </p>
                    )}
                  </div>
                  <span
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${serviceRequestStatusClass[request.status]}`}
                  >
                    <StatusIcon className="size-3.5" aria-hidden />
                    {request.status}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="space-y-6">
        {homeServiceCategories.map((service) => {
          const Icon = serviceIconById[service.id];
          const providersForService = providers
            .filter(
              (provider) =>
                provider.serviceId === service.id &&
                (service.id !== "house-help" ||
                  (isHouseHelpProviderVisible(provider) &&
                    !blockedHouseHelpProviderIds.includes(provider.id))),
            )
            .sort(
              (left, right) =>
                Number(preferredProviderIds.includes(right.id)) -
                Number(preferredProviderIds.includes(left.id)),
            );
          return (
            <section key={service.id} className="space-y-3">
              <ServiceImageBanner
                icon={Icon}
                image={serviceImageById[service.id]}
                label={service.label}
                providerCount={providersForService.length}
              />
              <ul className="grid gap-3">
                {providersForService.map((provider) => {
                  const preferred = preferredProviderIds.includes(provider.id);
                  const houseHelpProfile = provider.houseHelpProfile;
                  const providerReviews = houseHelpReviews.filter(
                    (review) => review.providerId === provider.id,
                  );
                  const averageHouseHelpRating =
                    providerReviews.length > 0
                      ? providerReviews.reduce((sum, review) => sum + review.rating, 0) /
                        providerReviews.length
                      : null;
                  return (
                    <li key={provider.id} className="alive-card surface min-w-0 space-y-3 p-4">
                      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          {provider.imageDataUrl && (
                            <img
                              src={provider.imageDataUrl}
                              alt={provider.name}
                              loading="lazy"
                              className="size-14 shrink-0 rounded-lg border object-cover"
                            />
                          )}
                          <div className="min-w-0">
                            <h3 className="break-words font-bold">{provider.name}</h3>
                            <p className="mt-1 text-sm text-muted-foreground">{provider.area}</p>
                          </div>
                        </div>
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-[0.6875rem] font-semibold">
                          {provider.ratingCount > 0 ? "Demo provider" : "Listed provider"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="figure font-semibold text-primary-deep">
                          {formatUGX(provider.minimumPrice)}–{formatUGX(provider.maximumPrice)}
                        </span>
                        <span className="text-xs text-muted-foreground">{provider.priceUnit}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {service.id === "house-help"
                          ? averageHouseHelpRating === null
                            ? "No reviews yet"
                            : `${averageHouseHelpRating.toFixed(1)} / 5 · ${providerReviews.length} tenant review${providerReviews.length === 1 ? "" : "s"}`
                          : provider.ratingCount > 0
                            ? `Demo rating ${provider.rating.toFixed(1)} / 5 · ${provider.ratingCount} demo ratings`
                            : "No ratings yet"}
                      </p>
                      {service.id === "house-help" && houseHelpProfile && (
                        <>
                          <p className="text-sm">
                            {houseHelpProfile.services.join(" · ")} ·{" "}
                            {houseHelpProfile.yearsExperience} years experience
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Languages: {houseHelpProfile.languages.join(", ")}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Available:{" "}
                            {houseHelpProfile.weeklyAvailability.length
                              ? houseHelpProfile.weeklyAvailability
                                  .map((day) => weekdayNames[day])
                                  .join(", ")
                              : "See specific dates"}
                            {houseHelpProfile.availableDates.length > 0 &&
                              ` · ${houseHelpProfile.availableDates.join(", ")}`}
                          </p>
                          <ul
                            className="flex flex-wrap gap-2"
                            aria-label="Provider verification badges"
                          >
                            {houseHelpVerificationKeys
                              .filter((key) => houseHelpProfile.verification[key])
                              .map((key) => (
                                <li
                                  key={key}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-full bg-success-soft px-2.5 text-xs font-semibold text-success-ink"
                                >
                                  <BadgeCheck className="size-3.5" aria-hidden />
                                  {houseHelpVerificationLabels[key]}
                                </li>
                              ))}
                          </ul>
                          <p className="text-xs text-muted-foreground">
                            Contact details are shared only after a booking is confirmed.
                          </p>
                        </>
                      )}
                      {preferred && (
                        <p className="text-xs font-semibold text-success-ink">
                          Preferred by your landlord
                        </p>
                      )}
                      <div
                        className={
                          service.id === "house-help"
                            ? "grid grid-cols-1 gap-2"
                            : "grid grid-cols-[auto_auto_1fr] gap-2"
                        }
                      >
                        {service.id !== "house-help" && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11 min-w-0 gap-1 px-2 text-xs"
                              onClick={() => onContactProvider(provider.name, "Call")}
                            >
                              <Phone className="size-3.5 shrink-0" aria-hidden />
                              Call
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11 min-w-0 gap-1 px-2 text-xs"
                              onClick={() => onContactProvider(provider.name, "WhatsApp")}
                            >
                              <MessageCircle className="size-3.5 shrink-0" aria-hidden />
                              WhatsApp
                            </Button>
                          </>
                        )}
                        <Button
                          type="button"
                          className="min-h-11 min-w-0 gap-1 px-2 text-xs"
                          onClick={() => {
                            setRequestingProvider(provider);
                            setRequestDetails("");
                            setRequestDate("");
                            setRequestRecurring(false);
                            setRequestRate(String(provider.minimumPrice));
                          }}
                        >
                          Request service
                        </Button>
                      </div>
                      {service.id === "house-help" && (
                        <div className="flex flex-wrap gap-2 border-t pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            onClick={() => setReportingProvider({ provider, bookingId: "" })}
                          >
                            Report
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            onClick={() => onBlockHouseHelpProvider(provider.id)}
                          >
                            Block
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {service.id === "house-help" && providersForService.length === 0 && (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  No consented house-help profiles are listed yet. A provider can create a profile
                  in the provider portal.
                </p>
              )}
            </section>
          );
        })}
      </div>
      <Dialog
        open={requestingProvider !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRequestingProvider(null);
            setRequestDetails("");
            setRequestDate("");
            setRequestRecurring(false);
            setRequestRate("");
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>
            {requestingProvider?.serviceId === "house-help"
              ? "Request house-help booking"
              : `Request ${requestingProvider?.serviceId.replace(/-/g, " ")}`}
          </DialogTitle>
          <DialogDescription>
            {requestingProvider?.serviceId === "house-help"
              ? "Review this request before sending. The provider must accept, then you confirm the agreed plan. No payment is processed."
              : "This sample request will be saved in the demo only. A provider has not been contacted."}
          </DialogDescription>
          <form onSubmit={submitRequest} className="space-y-4">
            {requestingProvider?.serviceId === "house-help" && (
              <>
                <label className="grid gap-1.5 text-sm font-medium">
                  Requested date
                  <Input
                    type="date"
                    className="min-h-11"
                    min={localDateIso(new Date())}
                    value={requestDate}
                    onChange={(event) => setRequestDate(event.target.value)}
                    required
                  />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={requestRecurring}
                    onChange={(event) => setRequestRecurring(event.target.checked)}
                  />
                  Repeat weekly
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Agreed rate per day (UGX)
                  <Input
                    type="number"
                    min={requestingProvider.minimumPrice}
                    max={requestingProvider.maximumPrice}
                    step="1"
                    className="min-h-11"
                    value={requestRate}
                    onChange={(event) => setRequestRate(event.target.value)}
                    required
                  />
                </label>
              </>
            )}
            <div className="space-y-2">
              <Label htmlFor="tenant-service-request-details">
                {requestingProvider?.serviceId === "house-help"
                  ? "Tasks to be done"
                  : "What do you need?"}
              </Label>
              <Textarea
                id="tenant-service-request-details"
                value={requestDetails}
                onChange={(event) => setRequestDetails(event.target.value)}
                maxLength={500}
                required
                placeholder={
                  requestingProvider?.serviceId === "house-help"
                    ? "List the agreed tasks, such as cleaning, laundry or cooking."
                    : "Describe the job and a convenient time."
                }
                className="min-h-24"
              />
            </div>
            {requestingProvider && (
              <p className="text-sm text-muted-foreground">
                Provider: {requestingProvider.name} · {requestingProvider.area}
              </p>
            )}
            {requestingProvider?.serviceId === "house-help" && (
              <div className="rounded-lg border border-primary/20 bg-primary-soft/40 p-3 text-sm">
                <p className="font-semibold">Booking summary before sending</p>
                <p>
                  {requestingProvider.name} · {requestingProvider.area}
                </p>
                <p>
                  {requestDate || "Choose a date"} · {requestRecurring ? "Weekly" : "One-time"}
                </p>
                <p>{requestRate ? formatUGX(Number(requestRate)) : "Enter rate"} per day</p>
                <p>Tasks: {requestDetails.trim() || "Add task details"}</p>
              </div>
            )}
            <Button
              type="submit"
              className="min-h-11 w-full"
              disabled={
                !requestDetails.trim() ||
                (requestingProvider?.serviceId === "house-help" &&
                  (!requestDate || !Number.isSafeInteger(Number(requestRate))))
              }
            >
              {requestingProvider?.serviceId === "house-help"
                ? "Send booking request"
                : "Save sample request"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={reportingProvider !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReportingProvider(null);
            setReportReason("");
          }
        }}
      >
        <DialogContent>
          <DialogTitle>Report house-help provider</DialogTitle>
          <DialogDescription>
            Reports are sent to the Propatiz admin review queue. Do not include national ID numbers.
          </DialogDescription>
          <form onSubmit={submitReport} className="space-y-3">
            <Textarea
              aria-label="Reason for report"
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
              maxLength={500}
              required
              className="min-h-24"
              placeholder="Describe the safety or service concern."
            />
            <Button className="min-h-11 w-full" disabled={!reportReason.trim()}>
              Send report
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function TenantSettingsTab({
  settings,
  settingsLoaded,
  onPaymentPreferenceChange,
  onOpenNotifications,
}: {
  settings: { preferredPaymentMethod: TenantPaymentPreference };
  settingsLoaded: boolean;
  onPaymentPreferenceChange: (method: TenantPaymentPreference) => void;
  onOpenNotifications: () => void;
}) {
  const tenantProfile = dataSource.tenantProfile;
  return (
    <section className="space-y-5 p-4 pb-8 sm:p-5">
      <header>
        <p className="text-sm font-medium text-muted-foreground">Your account</p>
        <h1 className="mt-1 text-2xl font-bold text-primary-deep">Settings</h1>
      </header>
      <div className="surface p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Tenancy
        </p>
        <p className="mt-2 font-semibold">{tenantProfile.name}</p>
        <p className="text-sm text-muted-foreground">
          {tenantProfile.unit} · {tenantProfile.property}
        </p>
      </div>
      <div className="surface space-y-3 p-4">
        <div>
          <h2 className="font-semibold text-primary-deep">Payment preference</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Preselect a method when you open Pay rent. You can change it before each payment.
          </p>
        </div>
        <Select
          value={settings.preferredPaymentMethod}
          onValueChange={(value) => {
            if (value === "mobile" || value === "bank" || value === "visa") {
              onPaymentPreferenceChange(value);
            }
          }}
          disabled={!settingsLoaded}
        >
          <SelectTrigger className="min-h-11" aria-label="Preferred payment method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="mobile">Mobile money · MTN MoMo / Airtel Money</SelectItem>
            <SelectItem value="bank">Bank transfer</SelectItem>
            <SelectItem value="visa">Card</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold text-primary-deep">Notifications</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            In-app alerts are available now. SMS and WhatsApp are preferences for future delivery.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0"
          onClick={onOpenNotifications}
        >
          <BellRing className="mr-2 size-4" aria-hidden />
          Notification settings
        </Button>
      </div>
      <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs leading-relaxed text-muted-foreground">
        Demo only: preferences are stored in this browser. Your tenancy details are sample data;
        there is no live account or payment connection.
      </p>
    </section>
  );
}

function NotificationsTab({
  notifications,
  onBack,
  onRead,
  onMarkAllRead,
}: {
  notifications: TenantNotification[];
  onBack: () => void;
  onRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  return (
    <div className="space-y-4 px-4 pb-8 pt-5 sm:px-5 sm:pt-6">
      <NotificationCenter
        audience="tenant"
        notifications={notifications}
        onBack={onBack}
        onRead={onRead}
        onMarkAllRead={onMarkAllRead}
      />
    </div>
  );
}

function DepositTrackerTab({
  deposit,
  checklist,
  onChecklistUpdate,
}: {
  deposit: DepositLedgerEntry | null;
  checklist: TenantMoveInChecklistItem[];
  onChecklistUpdate: (
    id: string,
    update: Partial<Pick<TenantMoveInChecklistItem, "checked" | "note" | "photoDataUrl">>,
  ) => void;
}) {
  const tenantProfile = dataSource.tenantProfile;
  const statusStyles: Record<DepositLedgerEntry["status"], string> = {
    Held: "bg-purple-100 text-purple-900",
    "Refund pending": "bg-warning-soft text-warning-ink",
    "Partly refunded": "bg-warning-soft text-warning-ink",
    Refunded: "bg-success-soft text-success-ink",
    Disputed: "bg-destructive-soft text-destructive-ink",
  };
  const StatusIcon =
    deposit?.status === "Refunded"
      ? CircleCheck
      : deposit?.status === "Disputed"
        ? TriangleAlert
        : deposit?.status === "Partly refunded"
          ? ShieldCheck
          : Clock3;
  const amountReturned =
    deposit?.status === "Partly refunded" || deposit?.status === "Refunded"
      ? (deposit.refundAmount ?? 0)
      : 0;
  const amountHeld =
    !deposit || deposit.status === "Refunded"
      ? 0
      : deposit.status === "Partly refunded"
        ? Math.max(0, deposit.amount - amountReturned)
        : deposit.amount;
  const completed = checklist.filter((item) => item.checked).length;

  async function uploadPhoto(itemId: string, file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      toast.error("Choose a JPG or PNG move-in photo.");
      return;
    }
    if (file.size > 1_000_000) {
      toast.error("Move-in photos must be smaller than 1 MB.");
      return;
    }
    try {
      const photoDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Could not read the selected photo."));
        reader.onerror = () => reject(new Error("Could not read the selected photo."));
        reader.readAsDataURL(file);
      });
      onChecklistUpdate(itemId, { photoDataUrl });
    } catch (error) {
      toast.error("Move-in photo could not be saved.", {
        description: error instanceof Error ? error.message : "Try another photo.",
      });
    }
  }

  return (
    <section className="space-y-5 px-4 pb-8 pt-5 sm:px-5 sm:pt-6">
      <header>
        <p className="text-sm font-medium text-muted-foreground">Your tenancy</p>
        <h1 className="mt-1 text-2xl font-bold text-primary-deep">Deposit tracker</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Review your refundable security deposit and document your move-in condition.
        </p>
      </header>

      <section className="surface space-y-4 p-4" aria-labelledby="tenant-deposit-title">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-purple-100 text-purple-900">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="tenant-deposit-title" className="font-bold text-primary-deep">
              Security deposit
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {tenantProfile.property} · Unit {tenantProfile.unit.replace("Unit ", "")}
            </p>
          </div>
        </div>
        {deposit ? (
          <>
            <dl className="divide-y divide-border rounded-lg border border-border">
              <MetricRow label="Deposit paid" value={formatUGX(deposit.amount)} />
              <MetricRow label="Deposit held" value={formatUGX(amountHeld)} />
              {amountReturned > 0 && (
                <MetricRow label="Refunded" value={formatUGX(amountReturned)} />
              )}
              <MetricRow
                label="Received on"
                value={new Intl.DateTimeFormat("en-UG", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }).format(new Date(`${deposit.receivedAt}T00:00:00`))}
              />
            </dl>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-bold",
                  statusStyles[deposit.status],
                )}
              >
                <StatusIcon className="size-4" aria-hidden />
                {deposit.status}
              </span>
              {deposit.refundRequestedAt && (
                <span className="text-xs text-muted-foreground">
                  Refund requested{" "}
                  {new Intl.DateTimeFormat("en-UG", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  }).format(new Date(deposit.refundRequestedAt))}
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            No deposit has been recorded for this sample tenancy.
          </p>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Sample data only. Any refund or deduction should be agreed and recorded with your
          landlord.
        </p>
      </section>

      <section className="space-y-3" aria-labelledby="move-in-checklist-title">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="move-in-checklist-title" className="font-bold text-primary-deep">
              Move-in checklist
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tick completed checks and attach a photo if useful.
            </p>
          </div>
          <span className="figure shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-bold">
            {completed}/{checklist.length}
          </span>
        </div>
        {checklist.map((item) => (
          <article key={item.id} className="surface min-w-0 space-y-3 p-4">
            <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
              <Checkbox
                checked={item.checked}
                onCheckedChange={(checked) =>
                  onChecklistUpdate(item.id, { checked: checked === true })
                }
                aria-label={item.label}
              />
              <span className="min-w-0">{item.label}</span>
            </label>
            <Label
              htmlFor={`move-in-photo-${item.id}`}
              className="inline-flex min-h-11 items-center gap-2"
            >
              <Camera className="size-4" aria-hidden />
              Add photo (JPG/PNG, under 1 MB)
            </Label>
            <Input
              id={`move-in-photo-${item.id}`}
              type="file"
              accept="image/jpeg,image/png"
              className="min-h-11"
              onChange={(event) => {
                void uploadPhoto(item.id, event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
            {item.photoDataUrl && (
              <img
                src={item.photoDataUrl}
                alt={`Move-in condition: ${item.label}`}
                className="max-h-48 w-full rounded-lg border border-border object-contain"
              />
            )}
            <Textarea
              value={item.note}
              onChange={(event) => onChecklistUpdate(item.id, { note: event.target.value })}
              maxLength={300}
              placeholder="Optional note"
              aria-label={`Note for ${item.label}`}
              className="min-h-16"
            />
          </article>
        ))}
        <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs leading-relaxed text-warning-ink">
          Demo only: checklist entries and photos are stored in this browser, not shared with your
          landlord.
        </p>
      </section>
    </section>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-3 text-sm">
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className="figure shrink-0 text-right font-semibold">{value}</dd>
    </div>
  );
}

function NoticeCard({
  notice,
  onAcknowledge,
  onPay,
  onDispute,
}: {
  notice: TenantNotice;
  onAcknowledge: () => void;
  onPay: () => void;
  onDispute: (message: string) => void;
}) {
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [message, setMessage] = useState("");
  const labels: Record<TenantNotice["kind"], string> = {
    "friendly-reminder": "Friendly rent reminder",
    "formal-rent-demand": "Formal rent demand",
    "notice-of-default": "Notice of default",
    "notice-to-vacate": "Notice to vacate",
    "rent-increase": "Rent-increase notice",
    "end-of-tenancy": "End-of-tenancy notice",
    repair: "Repair notice",
  };
  const isEvictionNotice = notice.kind === "notice-to-vacate";

  return (
    <section
      className={cn(
        "rounded-xl border p-4",
        isEvictionNotice
          ? "border-warning/40 bg-warning-soft"
          : "border-primary/20 bg-primary-soft",
      )}
      aria-label={labels[notice.kind]}
    >
      <p className={cn("font-bold", isEvictionNotice ? "text-warning-ink" : "text-primary-deep")}>
        {labels[notice.kind]}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {notice.property} · Unit {notice.unit}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Issued by {notice.issuedBy ?? "the landlord"} · {notice.issuedOn}
      </p>
      {isEvictionNotice && (
        <p className="mt-3 rounded-lg border border-warning/40 bg-card p-3 text-sm font-semibold text-warning-ink">
          If the tenant stays after the notice, a court order is required. Do not remove a tenant
          yourself.
        </p>
      )}
      {notice.effectiveDate && (
        <p className="mt-2 text-sm">
          {isEvictionNotice ? "Requested move-out date" : "Effective date"}:{" "}
          <strong>{notice.effectiveDate}</strong>
        </p>
      )}
      {notice.reason && <p className="mt-2 text-sm">{notice.reason}</p>}
      {notice.details && <p className="mt-2 whitespace-pre-wrap text-sm">{notice.details}</p>}
      {notice.arrearsStatement && (
        <p className="mt-2 text-sm">
          Ledger arrears as of {notice.arrearsStatement.asOf}:{" "}
          <strong>{formatUGX(notice.arrearsStatement.total)}</strong>
        </p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Issued {notice.issuedOn}</p>
      {notice.response && (
        <p className="mt-2 rounded-md bg-card/70 p-2 text-xs font-medium">
          Your response: {notice.response.status.replace("-", " ")}
          {notice.response.message ? ` · ${notice.response.message}` : ""}
        </p>
      )}
      {notice.attachments.length > 0 && (
        <ul className="mt-3 space-y-1">
          {notice.attachments.map((attachment, index) => (
            <li key={`${attachment.name}-${index}`}>
              <a
                className="text-sm font-semibold text-primary underline"
                href={attachment.dataUrl}
                download={attachment.name}
              >
                View attachment: {attachment.name}
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 bg-card"
          onClick={onAcknowledge}
          disabled={notice.response?.status === "acknowledged"}
        >
          Acknowledge
        </Button>
        <Button type="button" className="min-h-11" onClick={onPay}>
          Pay rent
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 bg-card"
          onClick={() => setDisputeOpen((open) => !open)}
        >
          Dispute
        </Button>
      </div>
      {disputeOpen && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-medium" htmlFor={`notice-dispute-${notice.id}`}>
            Message to your landlord
          </label>
          <Textarea
            id={`notice-dispute-${notice.id}`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={1000}
            placeholder="Explain what you would like to dispute."
            className="min-h-20 bg-card"
          />
          <Button
            type="button"
            className="min-h-11"
            disabled={!message.trim()}
            onClick={() => {
              onDispute(message.trim());
              setMessage("");
              setDisputeOpen(false);
            }}
          >
            Send dispute
          </Button>
        </div>
      )}
    </section>
  );
}

function TenantFinalStatement({
  termination,
  onDispute,
}: {
  termination: TenantTermination;
  onDispute: (lineItemId: string, comment: string) => void;
}) {
  const [comments, setComments] = useState<Record<string, string>>({});
  return (
    <section className="surface space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold">Final tenancy statement</h2>
        <p className="text-sm text-muted-foreground">
          Reference {termination.statementReference} · Move-out{" "}
          {new Intl.DateTimeFormat("en-UG", { dateStyle: "long" }).format(
            new Date(`${termination.moveOutDate}T00:00:00`),
          )}
        </p>
      </div>
      {termination.lineItems.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input p-3 text-sm text-muted-foreground">
          No charges were recorded.
        </p>
      ) : (
        <ul className="space-y-3">
          {termination.lineItems.map((item) => (
            <li key={item.id} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{item.description || item.category}</strong>
                <span className="figure font-bold">{formatUGX(item.amount)}</span>
              </div>
              {item.note && <p className="mt-1 text-sm text-muted-foreground">{item.note}</p>}
              {item.photoDataUrl && (
                <img
                  src={item.photoDataUrl}
                  alt={`Evidence for ${item.description}`}
                  className="mt-2 max-h-40 rounded object-cover"
                />
              )}
              {termination.disputes
                .filter((dispute) => dispute.lineItemId === item.id)
                .map((dispute) => (
                  <p key={dispute.id} className="mt-2 rounded bg-warning-soft p-2 text-sm">
                    Your dispute: {dispute.comment}
                  </p>
                ))}
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  className="min-h-11"
                  value={comments[item.id] ?? ""}
                  onChange={(event) =>
                    setComments((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                  placeholder="Explain why you dispute this item"
                  aria-label={`Dispute ${item.description}`}
                />
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={!comments[item.id]?.trim()}
                  onClick={() => {
                    onDispute(item.id, comments[item.id]!.trim());
                    setComments((current) => ({ ...current, [item.id]: "" }));
                    toast.success("Your dispute was sent to the landlord.");
                  }}
                >
                  Dispute item
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        <OverviewStatementCell label="Deposit held" amount={termination.depositHeld} />
        <OverviewStatementCell label="Refund due" amount={termination.refundDue} />
        <OverviewStatementCell label="Amount owed" amount={termination.amountOwed} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => {
            try {
              printPdf("Final tenancy statement", [
                ["Statement reference", termination.statementReference],
                ...termination.lineItems.map(
                  (item) =>
                    [item.description || item.category, formatUGX(item.amount)] as [string, string],
                ),
                ["Deposit held", formatUGX(termination.depositHeld)],
                ["Refund due", formatUGX(termination.refundDue)],
                ["Amount owed", formatUGX(termination.amountOwed)],
              ]);
            } catch (error) {
              toast.error("The statement could not be opened.", {
                description: error instanceof Error ? error.message : "Allow pop-ups and retry.",
              });
            }
          }}
        >
          Download statement
        </Button>
        {termination.refundReceiptReference && (
          <ReceiptActions
            getBundle={() => {
              const bundle = getReceiptBundle(termination.refundReceiptReference!);
              if (!bundle) throw new Error("The deposit refund receipt could not be found.");
              return bundle;
            }}
          />
        )}
      </div>
    </section>
  );
}

function OverviewStatementCell({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="figure mt-1 font-bold">{formatUGX(amount)}</p>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-6 px-5 pt-6" aria-busy="true" aria-label="Loading your home">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-7 w-40" />
        </div>
        <Skeleton className="size-12 rounded-full" />
      </div>
      <Skeleton className="h-52 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
      </div>
      <Skeleton className="h-32 w-full rounded-lg" />
    </div>
  );
}

function QuickAction({
  icon,
  label,
  image,
  meta,
  onClick,
  delay,
}: {
  icon: LucideIcon;
  label: string;
  image: string;
  meta: string;
  onClick: () => void;
  delay?: number;
}) {
  return (
    <ImageActionCard
      icon={icon}
      label={label}
      image={image}
      meta={meta}
      onClick={onClick}
      delay={delay}
      className="min-h-32"
    />
  );
}

function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-base font-bold">{title}</h2>
      {action && (
        <button
          onClick={onAction}
          className="flex min-h-11 items-center gap-0.5 px-1 text-sm font-semibold text-primary"
        >
          {action}
          <ChevronRight className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

function PaymentRow({ payment }: { payment: Payment }) {
  return (
    <div className="alive-card surface flex min-w-0 items-start gap-3 p-3 sm:p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success-ink">
        <Receipt className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{payment.month}</p>
        <p className="mt-1 break-words text-sm text-muted-foreground">
          {payment.method} · {payment.date}
          {payment.status === "Pending" ? " · Pending confirmation" : ""}
        </p>
        <p className="figure mt-2 break-words text-base font-bold text-primary-deep">
          {formatUGX(payment.amount)}
        </p>
      </div>
    </div>
  );
}

function StageTracker({ stage }: { stage: Complaint["stage"] }) {
  const stageOrder = dataSource.stageOrder;
  const idx = stageOrder.indexOf(stage);
  return (
    <div>
      <div className="relative mt-4 flex min-w-0 justify-between">
        <div className="absolute inset-x-2 top-1.5 h-0.5 bg-muted" aria-hidden />
        <motion.div
          className="absolute left-2 top-1.5 h-0.5 origin-left bg-primary"
          style={{ right: "0.5rem" }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: idx / (stageOrder.length - 1) }}
          transition={{ duration: 0.8, ease: ease.outExpo, delay: 0.2 }}
          aria-hidden
        />
        {stageOrder.map((s, i) => (
          <div key={s} className="relative flex min-w-0 flex-1 flex-col items-center gap-2">
            <motion.span
              className={cn(
                "size-3.5 rounded-full border-2",
                i <= idx ? "border-primary bg-primary" : "border-input bg-card",
              )}
              initial={{ scale: 0.4 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2 + i * 0.12, type: "spring", stiffness: 400, damping: 20 }}
            />
            <span
              className={cn(
                "max-w-full break-words text-center text-[0.6875rem] leading-tight font-medium",
                i <= idx ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {dataSource.stageLabel[s]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RequestCard({ request }: { request: Complaint }) {
  const tone =
    request.stage === "resolved" ? "success" : request.stage === "submitted" ? "neutral" : "info";
  return (
    <div className="alive-card surface min-w-0 p-3 sm:p-4">
      <div className="flex min-w-0 flex-col items-start gap-2">
        <div className="min-w-0">
          <p className="break-words font-semibold">{request.title}</p>
          <p className="text-sm text-muted-foreground">
            {request.category} · Reported {request.reported}
          </p>
        </div>
        <Pill tone={tone} label={dataSource.stageLabel[request.stage]} />
      </div>
      <StageTracker stage={request.stage} />
    </div>
  );
}

/* ------------------------------- Payments tab ------------------------------ */

function PaymentsTab({
  payments,
  paid,
  balance,
  activeTenant,
  ledger,
  unit,
  onPay,
}: {
  payments: Payment[];
  paid: boolean;
  balance: number;
  activeTenant: boolean;
  ledger: LedgerEntry[];
  unit: Unit | null;
  onPay: () => void;
}) {
  const receiptColors = [
    "border-primary/20 bg-primary-soft/55",
    "border-accent/35 bg-accent-soft/70",
    "border-success/20 bg-success-soft/60",
    "border-chart-4/25 bg-chart-4/10",
  ];
  const year = String(new Date().getFullYear());
  const total = payments
    .filter(
      (payment) =>
        payment.status !== "Pending" &&
        payment.status !== "Failed" &&
        (payment.receivedAt ?? payment.date).includes(year),
    )
    .reduce((s, p) => s + p.amount, 0);
  return (
    <div className="min-w-0 px-4 pb-8 pt-5 sm:px-5 sm:pt-6">
      <h1 className="text-2xl font-bold">Payments</h1>
      <div className="alive-card surface mt-4 flex flex-wrap items-center justify-between gap-4 p-4 sm:mt-5 sm:p-5">
        <div>
          <p className="text-sm text-muted-foreground">Balance due</p>
          <p className="figure mt-1 text-2xl font-bold">
            {!activeTenant ? "UGX 0" : formatUGX(balance)}
          </p>
        </div>
        {!activeTenant ? (
          <Pill tone="neutral" label="No active tenancy" />
        ) : (
          <div className="flex items-center gap-2">
            {paid && <RentStatusPill status="paid" />}
            <Button onClick={onPay}>{paid ? "Pay more months" : "Pay now"}</Button>
          </div>
        )}
      </div>
      <h2 className="mb-3 mt-7 flex flex-col gap-1 text-base font-bold sm:mt-8 sm:flex-row sm:items-baseline sm:justify-between">
        Receipts
        <span className="figure text-sm font-medium text-muted-foreground">
          {formatUGX(total)} paid in {year}
        </span>
      </h2>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {payments.map((p, i) => (
            <motion.li
              key={p.id}
              layout
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.4, ease: ease.outExpo }}
            >
              <article
                className={cn(
                  "alive-card overflow-hidden rounded-xl border p-4 shadow-soft sm:p-5",
                  p.status === "Pending"
                    ? "border-warning/30 bg-warning-soft/70"
                    : p.status === "Failed"
                      ? "border-destructive/20 bg-destructive-soft/60"
                      : receiptColors[i % receiptColors.length],
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-xl",
                      p.status === "Pending"
                        ? "bg-warning text-warning-ink"
                        : p.status === "Failed"
                          ? "bg-destructive-soft text-destructive-ink"
                          : "bg-card/80 text-primary-deep",
                    )}
                  >
                    <Receipt className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <p className="font-bold">{p.month}</p>
                      <p className="figure font-bold">{formatUGX(p.amount)}</p>
                    </div>
                    <p className="mt-1 break-words text-sm text-muted-foreground">
                      {p.method} · {p.date}
                      {p.status === "Pending" ? " · Pending confirmation" : ""}
                      {p.status === "Failed" ? " · Failed" : ""}
                    </p>
                    <p className="figure mt-1 break-all text-xs text-muted-foreground">
                      Ref {p.reference}
                    </p>
                    {p.status !== "Pending" && p.status !== "Failed" && (
                      <p className="figure mt-1 break-all text-xs font-semibold text-primary-deep">
                        Receipt {getTenantPaymentReceipt(p, ledger, unit).receipt.receiptNumber}
                      </p>
                    )}
                  </div>
                </div>
                {p.status !== "Pending" && p.status !== "Failed" && (
                  <div className="mt-4 flex justify-end sm:mt-5">
                    <ReceiptActions getBundle={() => getTenantPaymentReceipt(p, ledger, unit)} />
                  </div>
                )}
              </article>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function getTenantPaymentReceipt(payment: Payment, ledger: LedgerEntry[], unit: Unit | null) {
  const entry =
    ledger.find((item) => item.reference === payment.reference) ??
    ({
      id: payment.id,
      date: payment.date,
      receivedAt: payment.receivedAt ?? localDateIso(),
      tenant: dataSource.tenantProfile.name,
      unitId: unit?.id ?? "u3",
      unit: unit?.unit ?? dataSource.tenantProfile.unit.replace("Unit ", ""),
      amount: payment.amount,
      method: payment.method,
      reference: payment.reference,
      status: "Confirmed",
      rentPeriod:
        payment.rentPeriod ?? format(parse(payment.month, "MMMM yyyy", new Date()), "yyyy-MM"),
      monthsCovered: payment.monthsCovered ?? 1,
    } satisfies LedgerEntry);
  const balanceAfter = unit
    ? Math.max(0, unit.rent - getUnitPeriodCredit(unit, ledger, entry.rentPeriod))
    : Math.max(0, dataSource.tenantProfile.rent - payment.amount);
  return issueTenantRentReceipt(
    entry,
    unit?.property ?? dataSource.tenantProfile.property,
    balanceAfter,
  );
}

/* ------------------------------ Complaints tab ----------------------------- */

function ComplaintsTab({
  requests,
  activeTenant,
  onReport,
}: {
  requests: Complaint[];
  activeTenant: boolean;
  onReport: () => void;
}) {
  return (
    <div className="px-5 pb-8 pt-6">
      <div className="flex flex-col items-start gap-3">
        <h1 className="text-2xl font-bold">Complaints</h1>
        <Button size="sm" className="w-full" onClick={onReport} disabled={!activeTenant}>
          <MessageSquare /> New complaint
        </Button>
      </div>
      {!activeTenant && (
        <p className="mt-3 text-sm text-muted-foreground">
          Your tenancy has ended. Existing complaints remain visible, but new complaints require an
          active unit.
        </p>
      )}
      {requests.length === 0 ? (
        <div className="mt-10 rounded-lg border-2 border-dashed border-input p-8 text-center">
          <p className="font-semibold">No complaints yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Send your landlord a complaint or report a property concern here.
          </p>
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          <AnimatePresence initial={false}>
            {requests.map((r) => (
              <motion.li
                key={r.id}
                layout
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4, ease: ease.outExpo }}
              >
                <RequestCard request={r} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function tenantCalendarEvents(
  payments: Payment[],
  complaints: Complaint[],
  notices: TenantNotice[],
  activeTenant: boolean,
) {
  const events: CalendarEvent[] = [
    ...(activeTenant
      ? [
          {
            id: "rent-due",
            title: "November rent due",
            date: new Date(2026, 10, 21),
            detail: `${formatUGX(dataSource.tenantProfile.rent)} · ${dataSource.tenantProfile.unit}`,
            kind: "rent" as const,
            amount: dataSource.tenantProfile.rent,
            coverage: "Due November 21 · 5 days left",
          },
        ]
      : []),
    ...payments.map((payment) => ({
      id: `payment-${payment.id}`,
      title:
        payment.status === "Pending"
          ? "Transfer awaiting confirmation"
          : payment.status === "Failed"
            ? "Payment failed"
            : `${payment.month} payment`,
      date: new Date(payment.receivedAt ?? payment.date),
      detail: `${formatUGX(payment.amount)} · ${payment.method}`,
      kind:
        payment.status === "Confirmed" || !payment.status
          ? ("payment" as const)
          : ("rent" as const),
      amount: payment.amount,
      coverage: `${payment.status === "Pending" ? "Payment pending for" : "Rent period"}: ${
        payment.rentPeriod && payment.monthsCovered
          ? formatRentPeriodRange(payment.rentPeriod, payment.monthsCovered)
          : paymentPeriod(payment.month)
      }`,
    })),
    ...complaints.map((complaint) => ({
      id: `complaint-${complaint.id}`,
      title: `Complaint: ${complaint.title}`,
      date:
        complaint.reported === "Today"
          ? new Date(2026, 10, 16)
          : new Date(`${complaint.reported} 2026`),
      detail: `${complaint.category} · ${dataSource.stageLabel[complaint.stage]}`,
      kind: "complaint" as const,
    })),
  ];
  events.push(
    ...notices.flatMap((notice) => [
      {
        id: `notice-received-${notice.id}`,
        title: "Notice received",
        date: new Date(`${notice.issuedOn}T00:00:00`),
        detail: notice.reason,
        kind: "notice" as const,
      },
      ...(notice.effectiveDate
        ? [
            {
              id: `notice-effective-${notice.id}`,
              title:
                notice.kind === "notice-to-vacate"
                  ? "Requested move-out date"
                  : "Notice effective date",
              date: new Date(`${notice.effectiveDate}T00:00:00`),
              detail: `${notice.property} · Unit ${notice.unit}`,
              kind: "notice" as const,
            },
          ]
        : []),
    ]),
  );
  return events;
}

function paymentPeriod(month: string) {
  const date = parse(month, "MMMM yyyy", new Date(2026, 0, 1));
  if (Number.isNaN(date.getTime())) return month;
  return `${format(date, "MMMM")} 1–${getDaysInMonth(date)}, ${format(date, "yyyy")}`;
}

/* --------------------------------- Homes tab ------------------------------- */

const budgets = [
  { value: "any", label: "Any budget", triggerLabel: "Any", max: Infinity },
  { value: "1000000", label: "Up to UGX 1,000,000", triggerLabel: "≤ 1M", max: 1_000_000 },
  { value: "1500000", label: "Up to UGX 1,500,000", triggerLabel: "≤ 1.5M", max: 1_500_000 },
];
const bedroomOptions = [
  { value: "any", label: "Any bedrooms", triggerLabel: "Any", min: 0 },
  { value: "1", label: "1+ bedroom", triggerLabel: "1+ bed", min: 1 },
  { value: "2", label: "2+ bedrooms", triggerLabel: "2+ beds", min: 2 },
  { value: "3", label: "3+ bedrooms", triggerLabel: "3+ beds", min: 3 },
];

function HomesTab({
  onRequestViewing,
}: {
  onRequestViewing: (listing: Listing, consentToShare: boolean) => void;
}) {
  const listings = dataSource.listings;
  const areas = [...new Set(listings.map((listing) => listing.area))];
  const [area, setArea] = useState("all");
  const [budget, setBudget] = useState("any");
  const [bedrooms, setBedrooms] = useState("any");
  const [seen, setSeen] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<{ item: Listing; requested: boolean }[]>([]);
  const [showFavorites, setShowFavorites] = useState(false);
  const [viewingListing, setViewingListing] = useState<Listing | null>(null);
  const [requestingListing, setRequestingListing] = useState<Listing | null>(null);
  const [shareRentScore, setShareRentScore] = useState(false);

  const selectedBudget = budgets.find((option) => option.value === budget);
  const selectedBedrooms = bedroomOptions.find((option) => option.value === bedrooms);
  const currentFavorite = favorites.find((favorite) => favorite.item.id === viewingListing?.id);
  const matches = listings.filter(
    (l) =>
      (area === "all" || l.area === area) &&
      l.rent <= (selectedBudget?.max ?? Infinity) &&
      l.bedrooms >= (selectedBedrooms?.min ?? 0) &&
      !seen.includes(l.id),
  );

  const saveFavorite = (item: Listing) => {
    setFavorites((current) =>
      current.some((favorite) => favorite.item.id === item.id)
        ? current
        : [{ item, requested: false }, ...current],
    );
  };

  const toggleFavorite = (item: Listing) => {
    setFavorites((current) =>
      current.some((favorite) => favorite.item.id === item.id)
        ? current.filter((favorite) => favorite.item.id !== item.id)
        : [{ item, requested: false }, ...current],
    );
  };

  const requestViewing = (item: Listing) => {
    setShareRentScore(false);
    setRequestingListing(item);
  };

  const confirmViewingRequest = (consentToShare: boolean) => {
    if (!requestingListing) return;
    setFavorites((current) =>
      current.some((favorite) => favorite.item.id === requestingListing.id)
        ? current.map((favorite) =>
            favorite.item.id === requestingListing.id ? { ...favorite, requested: true } : favorite,
          )
        : [{ item: requestingListing, requested: true }, ...current],
    );
    onRequestViewing(requestingListing, consentToShare);
    setRequestingListing(null);
  };

  return (
    <div className="px-5 pb-8 pt-6">
      <h1 className="text-2xl font-bold">Find a home</h1>
      <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Home views">
        <Button
          size="sm"
          variant={showFavorites ? "outline" : "default"}
          aria-pressed={!showFavorites}
          className="min-h-11 w-full"
          onClick={() => setShowFavorites(false)}
        >
          <Search className="size-4" aria-hidden />
          Browse
        </Button>
        <Button
          size="sm"
          variant={showFavorites ? "default" : "outline"}
          aria-pressed={showFavorites}
          className="min-h-11 w-full"
          onClick={() => setShowFavorites(true)}
        >
          <Heart className="size-4" aria-hidden />
          Favorites {favorites.length}
        </Button>
      </div>

      {showFavorites ? (
        <motion.section
          key="favorites"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-5"
          aria-label="Favorite homes"
        >
          {favorites.length === 0 ? (
            <div className="surface flex min-h-48 flex-col items-center justify-center px-5 text-center">
              <Heart className="size-8 text-primary" aria-hidden />
              <h2 className="mt-3 font-semibold">No favorites yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Save homes with the heart button and they’ll be waiting here.
              </p>
              <Button size="sm" className="mt-4 min-h-11" onClick={() => setShowFavorites(false)}>
                Browse homes
              </Button>
            </div>
          ) : (
            <>
              <h2 className="mb-3 text-base font-bold">Your favorites</h2>
              <ul className="space-y-3">
                <AnimatePresence initial={false}>
                  {favorites.map(({ item, requested }) => (
                    <motion.li
                      key={item.id}
                      layout
                      initial={{ opacity: 0, x: 30 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.35, ease: ease.outExpo }}
                      className="surface rounded-xl p-3"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <img
                          src={item.image}
                          alt=""
                          className="size-16 shrink-0 rounded-lg object-cover"
                          loading="lazy"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-1">
                            <p className="min-w-0 break-words text-sm leading-tight font-semibold">
                              {item.title}
                            </p>
                            <button
                              type="button"
                              aria-label={`Remove ${item.title} from favorites`}
                              onClick={() => toggleFavorite(item)}
                              className="press -mr-1 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-primary"
                            >
                              <Heart className="size-4 fill-current" aria-hidden />
                            </button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {item.area} · {item.bedrooms}{" "}
                            {item.bedrooms === 1 ? "bedroom" : "bedrooms"}
                          </p>
                          <p className="figure mt-1 text-sm font-semibold text-primary-deep">
                            {formatUGX(item.rent)} / month
                          </p>
                        </div>
                      </div>
                      {dataSource.landlords
                        .filter((landlord) => landlord.id === item.landlordId)
                        .map((landlord) => (
                          <div key={landlord.id} className="mt-3">
                            <LandlordReliabilityCard compact landlord={landlord} />
                          </div>
                        ))}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11 w-full"
                          onClick={() => setViewingListing(item)}
                        >
                          <Eye className="size-4" aria-hidden />
                          View
                        </Button>
                        <Button
                          size="sm"
                          className="min-h-11 w-full"
                          disabled={requested}
                          aria-label={`Request viewing for ${item.title}`}
                          onClick={() => requestViewing(item)}
                        >
                          {requested ? "Requested" : "Request"}
                        </Button>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </>
          )}
        </motion.section>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="col-span-2 min-w-0">
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">Location</p>
              <Select value={area} onValueChange={setArea}>
                <SelectTrigger
                  aria-label="Location"
                  className="h-11 rounded-xl bg-card [&>svg]:transition-transform [&>svg]:duration-200 data-[state=open]:[&>svg]:rotate-180"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-lift duration-200">
                  <SelectItem value="all">All locations</SelectItem>
                  {areas.map((location) => (
                    <SelectItem key={location} value={location}>
                      {location}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">Budget</p>
              <Select value={budget} onValueChange={setBudget}>
                <SelectTrigger
                  aria-label="Budget"
                  className="h-11 rounded-xl bg-card px-2 [&>svg]:transition-transform [&>svg]:duration-200 data-[state=open]:[&>svg]:rotate-180"
                >
                  <SelectValue>{selectedBudget?.triggerLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-lift duration-200">
                  {budgets.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">Bedrooms</p>
              <Select value={bedrooms} onValueChange={setBedrooms}>
                <SelectTrigger
                  aria-label="Bedrooms"
                  className="h-11 rounded-xl bg-card px-2 [&>svg]:transition-transform [&>svg]:duration-200 data-[state=open]:[&>svg]:rotate-180"
                >
                  <SelectValue>{selectedBedrooms?.triggerLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-lift duration-200">
                  {bedroomOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-5">
            <SwipeDeck
              items={matches}
              onReset={() => {
                setSeen([]);
                setArea("all");
                setBudget("any");
                setBedrooms("any");
              }}
              onView={setViewingListing}
              onDecide={(item, interested) => {
                setSeen((current) => [...current, item.id]);
                if (interested) saveFavorite(item);
              }}
            />
          </div>
        </>
      )}

      <Dialog
        open={viewingListing !== null}
        onOpenChange={(open) => {
          if (!open) setViewingListing(null);
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-sm overflow-y-auto rounded-2xl bg-background p-4">
          {viewingListing && (
            <>
              <img
                src={viewingListing.image}
                alt=""
                className="aspect-[4/3] w-full rounded-xl object-cover"
              />
              <div>
                <DialogTitle className="pr-6 text-xl">{viewingListing.title}</DialogTitle>
                <DialogDescription className="mt-2">
                  {viewingListing.area} · {viewingListing.bedrooms}{" "}
                  {viewingListing.bedrooms === 1 ? "bedroom" : "bedrooms"}
                </DialogDescription>
                <p className="figure mt-2 text-lg font-bold text-primary-deep">
                  {formatUGX(viewingListing.rent)} / month
                </p>
              </div>
              <ul className="flex flex-wrap gap-2">
                {viewingListing.features.map((feature) => (
                  <li
                    key={feature}
                    className="rounded-full bg-secondary px-3 py-1 text-xs font-medium"
                  >
                    {feature}
                  </li>
                ))}
              </ul>
              {dataSource.landlords
                .filter((landlord) => landlord.id === viewingListing.landlordId)
                .map((landlord) => (
                  <LandlordReliabilityCard key={landlord.id} landlord={landlord} />
                ))}
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={() => toggleFavorite(viewingListing)}
                  className="w-full"
                >
                  <Heart
                    className={cn("size-4", currentFavorite && "fill-current text-primary")}
                    aria-hidden
                  />
                  {currentFavorite ? "Saved" : "Favorite"}
                </Button>
                <Button
                  onClick={() => requestViewing(viewingListing)}
                  disabled={currentFavorite?.requested}
                  className="w-full"
                >
                  {currentFavorite?.requested ? "Requested" : "Request viewing"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={requestingListing !== null}
        onOpenChange={(open) => {
          if (!open) setRequestingListing(null);
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-sm overflow-y-auto rounded-2xl bg-background p-4">
          <DialogTitle>Request a viewing</DialogTitle>
          <DialogDescription>
            Your request is sent to the listing landlord. Rent Score sharing is optional and is off
            unless you choose it here.
          </DialogDescription>
          {requestingListing && (
            <p className="text-sm font-medium">
              {requestingListing.title} ·{" "}
              {dataSource.landlords.find((landlord) => landlord.id === requestingListing.landlordId)
                ?.name ?? "Landlord"}
            </p>
          )}
          <div className="flex items-start gap-3 rounded-lg border border-border p-3">
            <Checkbox
              id="share-rent-score"
              checked={shareRentScore}
              onCheckedChange={(checked) => setShareRentScore(checked === true)}
              className="mt-0.5"
            />
            <Label htmlFor="share-rent-score" className="cursor-pointer text-sm leading-5">
              I consent to share my Rent Score, band, history length and reasons with this landlord.
              Individual payment records will not be shared.
            </Label>
          </div>
          <p className="text-xs text-muted-foreground">
            You can revoke access later from Your Rent Score. An application without consent does
            not let the landlord view your score.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => confirmViewingRequest(false)}
            >
              Request without sharing
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={!shareRentScore}
              onClick={() => confirmViewingRequest(true)}
            >
              Share and request
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground hover:bg-secondary",
      )}
    >
      {children}
    </button>
  );
}
