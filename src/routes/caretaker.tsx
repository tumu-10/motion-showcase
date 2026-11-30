import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BadgeCheck,
  BellRing,
  Building2,
  Camera,
  CircleAlert,
  Clock3,
  Receipt,
  Users,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeading } from "@/components/shared/DashShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SessionActivityGuard } from "@/components/auth/SessionActivityGuard";
import { authService } from "@/lib/auth/auth-service";
import { requireRole } from "@/lib/auth/route-guards";
import { useRentDemoData } from "@/lib/useRentDemoData";
import { createNotification } from "@/lib/notifications";
import { formatUGX } from "@/lib/rent";
import { dataSource } from "@/lib/data-source";
import type { Complaint, Unit } from "@/lib/sample-data";
import type { DemoHomeServiceProvider } from "@/lib/home-services";
import { readHomeServiceProviders } from "@/lib/home-service-providers";
import {
  approvedCaretakerNoticeTemplates,
  assertCaretakerAccess,
  CARETAKER_RESOLUTION_SLA_HOURS,
  caretakerExpenseCategories,
  caretakerPropertyId,
  CaretakerAccessError,
  getCaretakerComplaintSlaBreach,
  readCaretakerComplaints,
  readCaretakerTenantRecords,
  readCaretakerVacancies,
  type Caretaker,
  type CaretakerComplaintUpdate,
  type CaretakerExpenseCategory,
} from "@/lib/caretaker";

export const Route = createFileRoute("/caretaker")({
  beforeLoad: () => requireRole("caretaker"),
  head: () => ({
    meta: [
      { title: "Caretaker workspace | Propatiz" },
      { name: "description", content: "Assigned property tasks for Propatiz caretakers." },
    ],
  }),
  component: CaretakerPage,
});

type ComplaintDraft = {
  status: "acknowledged" | "in-progress" | "resolved";
  vendor: string;
  note: string;
  photo: File | null;
};

function CaretakerPage() {
  return (
    <SessionActivityGuard>
      <CaretakerWorkspace />
    </SessionActivityGuard>
  );
}

function CaretakerWorkspace() {
  const session = authService.getSession();
  const { data, setData, loaded } = useRentDemoData();
  const caretaker = data.caretakers.find(
    (item) => item.id === session?.caretakerId && item.status !== "removed",
  );
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [expensePropertyId, setExpensePropertyId] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<CaretakerExpenseCategory>("repairs");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseNote, setExpenseNote] = useState("");
  const [expenseReceipt, setExpenseReceipt] = useState<File | null>(null);
  const [cashUnitId, setCashUnitId] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cashNote, setCashNote] = useState("");
  const [noticeTemplateId, setNoticeTemplateId] = useState<string>(
    approvedCaretakerNoticeTemplates[0].id,
  );
  const [viewingUnitId, setViewingUnitId] = useState("");
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [viewingAt, setViewingAt] = useState("");
  const [complaintDrafts, setComplaintDrafts] = useState<Record<string, ComplaintDraft>>({});
  const [houseHelpProviders, setHouseHelpProviders] = useState<DemoHomeServiceProvider[]>(
    () => dataSource.demoHomeServiceProviders,
  );

  useEffect(() => {
    try {
      setHouseHelpProviders(readHomeServiceProviders());
    } catch (error) {
      toast.error("House-help providers could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  }, []);

  const assignedProperties = useMemo(() => {
    if (!caretaker) return [];
    return Array.from(
      new Map(
        data.units
          .filter((unit) => caretaker.propertyIds.includes(caretakerPropertyId(unit.property)))
          .map((unit) => [caretakerPropertyId(unit.property), unit.property]),
      ),
    ).map(([id, name]) => ({ id, name }));
  }, [caretaker, data.units]);
  const activePropertyId = selectedPropertyId || assignedProperties[0]?.id || "";
  const selectedPropertyName =
    assignedProperties.find((property) => property.id === activePropertyId)?.name ?? "";
  const selectedPropertySettings = data.propertyHomeServiceSettings.find(
    (setting) => setting.property === selectedPropertyName,
  );
  const approvedHouseHelpProviders = houseHelpProviders.filter(
    (provider) =>
      provider.serviceId === "house-help" &&
      provider.houseHelpProfile?.directoryConsent === true &&
      selectedPropertySettings?.approvedHouseHelpProviderIds?.includes(provider.id),
  );
  const pendingHouseHelpEntries = data.houseHelpBookings.filter(
    (booking) =>
      caretaker?.propertyIds.includes(caretakerPropertyId(booking.property)) &&
      booking.entryApproval === "pending",
  );
  const assignedUnits = data.units.filter((unit) =>
    caretaker?.propertyIds.includes(caretakerPropertyId(unit.property)),
  );
  const vacantUnits = useMemo((): Unit[] => {
    if (!caretaker?.permissions.viewVacancies) return [];
    try {
      return readCaretakerVacancies(caretaker, data.units, activePropertyId);
    } catch {
      return [];
    }
  }, [activePropertyId, caretaker, data.units]);
  const [tenantRecords, tenantAccessError] = useMemo(() => {
    if (!caretaker?.permissions.viewTenants) return [[], ""];
    try {
      return [readCaretakerTenantRecords(caretaker, data.units, activePropertyId), ""];
    } catch (error) {
      return [[], error instanceof Error ? error.message : "Tenant records are unavailable."];
    }
  }, [activePropertyId, caretaker, data.units]);
  const assignedComplaints = useMemo((): Complaint[] => {
    if (!caretaker?.permissions.manageComplaints) return [];
    try {
      return readCaretakerComplaints(caretaker, dataSource.complaints, activePropertyId);
    } catch {
      return [];
    }
  }, [activePropertyId, caretaker]);
  const latestComplaintUpdates = useMemo(() => {
    const latest = new Map<string, CaretakerComplaintUpdate>();
    for (const update of data.caretakerComplaintUpdates) {
      const current = latest.get(update.complaintId);
      if (!current || current.createdAt < update.createdAt) latest.set(update.complaintId, update);
    }
    return latest;
  }, [data.caretakerComplaintUpdates]);
  const overdueComplaints = assignedComplaints.filter((complaint) => {
    const updates = data.caretakerComplaintUpdates.filter(
      (update) => update.complaintId === complaint.id,
    );
    return Boolean(
      getCaretakerComplaintSlaBreach(
        complaint.reportedAt,
        complaint.urgency,
        updates,
        Date.now(),
        complaint.stage === "resolved",
      ),
    );
  });

  useEffect(() => {
    if (!caretaker || caretaker.status !== "invited") return;
    const joinedAt = new Date().toISOString();
    setData((current) => ({
      ...current,
      caretakers: current.caretakers.map((item) =>
        item.id === caretaker.id ? { ...item, status: "active", joinedAt } : item,
      ),
    }));
  }, [caretaker, setData]);

  useEffect(() => {
    if (!caretaker || overdueComplaints.length === 0) return;
    const newEscalations = overdueComplaints.filter(
      (complaint) =>
        !data.notifications.some(
          (notification) => notification.id === `caretaker-sla:${complaint.id}`,
        ),
    );
    if (newEscalations.length === 0) return;
    const now = new Date().toISOString();
    const escalationNotifications = newEscalations.map((complaint) => {
      const propertyId = caretakerPropertyId(complaint.property);
      const slaBreach = getCaretakerComplaintSlaBreach(
        complaint.reportedAt,
        complaint.urgency,
        data.caretakerComplaintUpdates.filter((update) => update.complaintId === complaint.id),
        Date.now(),
        complaint.stage === "resolved",
      );
      const notification = createNotification({
        id: `caretaker-sla:${complaint.id}`,
        audience: "landlord",
        unit: complaint.unit,
        kind: "update",
        title: "Caretaker complaint SLA missed",
        message: `${complaint.title} · ${complaint.property} · Unit ${complaint.unit}: ${slaBreach ?? "SLA missed"}.`,
        createdAt: now,
        read: false,
      });
      return { notification, propertyId, complaint };
    });
    setData((current) => ({
      ...current,
      notifications: [
        ...escalationNotifications.map((entry) => entry.notification),
        ...current.notifications,
      ],
      caretakerActivity: [
        ...escalationNotifications.map(({ complaint, propertyId }) => ({
          id: `caretaker-sla-activity:${complaint.id}`,
          caretakerId: caretaker.id,
          propertyId,
          action: "Complaint SLA escalation sent",
          createdAt: now,
          details: `${complaint.title} · ${complaint.urgency}`,
        })),
        ...current.caretakerActivity,
      ],
    }));
  }, [caretaker, data.caretakerComplaintUpdates, data.notifications, overdueComplaints, setData]);

  if (!loaded || !session) {
    return (
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <p>Loading assigned workspace…</p>
      </main>
    );
  }
  if (!caretaker || caretaker.status === "suspended" || caretaker.status === "removed") {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <section className="surface p-5">
          <h1 className="text-xl font-bold">Caretaker access unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your access was suspended or removed. Contact the property owner or manager.
          </p>
        </section>
      </main>
    );
  }

  const activeCaretaker: Caretaker = caretaker;
  const logAction = (propertyId: string, action: string, details: string) => ({
    id: `caretaker-activity-${crypto.randomUUID()}`,
    caretakerId: activeCaretaker.id,
    propertyId,
    action,
    createdAt: new Date().toISOString(),
    details,
  });

  function requirePermission(
    permission: Parameters<typeof assertCaretakerAccess>[1],
    propertyId: string,
  ) {
    try {
      assertCaretakerAccess(activeCaretaker, permission, propertyId);
      return true;
    } catch (error) {
      toast.error(error instanceof CaretakerAccessError ? error.message : "Access denied.");
      return false;
    }
  }

  function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(expenseAmount);
    const resolvedExpensePropertyId = expensePropertyId || activePropertyId;
    if (!requirePermission("logExpenses", resolvedExpensePropertyId)) return;
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      toast.error("Enter a positive whole-number UGX amount.");
      return;
    }
    if (
      !expenseReceipt ||
      !expenseReceipt.type.startsWith("image/") ||
      expenseReceipt.size > 5 * 1024 * 1024
    ) {
      toast.error("Add an image receipt smaller than 5 MB.");
      return;
    }
    void fileToDataUrl(expenseReceipt)
      .then((receiptDataUrl) => {
        const now = new Date().toISOString();
        const status =
          amount > activeCaretaker.expenseApprovalLimit ? "awaiting-approval" : "approved";
        const expense = {
          id: `caretaker-expense-${crypto.randomUUID()}`,
          caretakerId: activeCaretaker.id,
          propertyId: resolvedExpensePropertyId,
          category: expenseCategory,
          amount,
          note: expenseNote.trim(),
          receiptDataUrl,
          createdAt: now,
          status,
          reviewedAt: status === "approved" ? now : null,
          reviewedBy: status === "approved" ? "Auto-approved under caretaker limit" : null,
        } as const;
        setData((current) => ({
          ...current,
          caretakerExpenses: [expense, ...current.caretakerExpenses],
          caretakerActivity: [
            logAction(
              resolvedExpensePropertyId,
              status === "approved" ? "Expense auto-approved" : "Expense submitted for approval",
              `${formatUGX(amount)} · ${expenseCategory}`,
            ),
            ...current.caretakerActivity,
          ],
        }));
        setExpenseAmount("");
        setExpenseNote("");
        setExpenseReceipt(null);
        toast.success(
          status === "approved"
            ? "Expense logged and auto-approved; it will appear in the weekly review."
            : "Expense sent to your landlord for approval.",
        );
      })
      .catch((error: unknown) => {
        toast.error("Receipt photo could not be read.", {
          description: error instanceof Error ? error.message : "Choose the photo again.",
        });
      });
  }

  function submitCashPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const unit = assignedUnits.find((item) => item.id === cashUnitId);
    if (!unit || !requirePermission("recordCashPayments", caretakerPropertyId(unit.property)))
      return;
    const amount = Number(cashAmount);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      toast.error("Enter a positive whole-number UGX amount.");
      return;
    }
    const now = new Date().toISOString();
    const payment = {
      id: `caretaker-cash-${crypto.randomUUID()}`,
      caretakerId: activeCaretaker.id,
      propertyId: caretakerPropertyId(unit.property),
      unitId: unit.id,
      tenantName: unit.tenant ?? "Tenant",
      amount,
      receivedAt: now.slice(0, 10),
      note: cashNote.trim(),
      status: "awaiting-approval" as const,
      reviewedAt: null,
      reviewedBy: null,
    };
    setData((current) => ({
      ...current,
      caretakerCashPayments: [payment, ...current.caretakerCashPayments],
      caretakerActivity: [
        logAction(
          payment.propertyId,
          "Cash payment sent for landlord approval",
          `${payment.tenantName} · Unit ${unit.unit} · ${formatUGX(amount)}`,
        ),
        ...current.caretakerActivity,
      ],
    }));
    setCashAmount("");
    setCashNote("");
    toast.success(
      "Payment recorded as pending; it will not count until your landlord approves it.",
    );
  }

  function saveComplaintUpdate(complaintId: string) {
    const complaint = assignedComplaints.find((item) => item.id === complaintId);
    if (!complaint) return;
    const propertyId = caretakerPropertyId(complaint.property);
    if (!requirePermission("manageComplaints", propertyId)) return;
    const draft = complaintDrafts[complaintId] ?? {
      status: "acknowledged" as const,
      vendor: "",
      note: "",
      photo: null,
    };
    const save = (photoDataUrl: string | null) => {
      const update: CaretakerComplaintUpdate = {
        id: `caretaker-complaint-update-${crypto.randomUUID()}`,
        caretakerId: activeCaretaker.id,
        propertyId,
        complaintId,
        status: draft.status,
        vendor: draft.vendor.trim(),
        note: draft.note.trim(),
        photoDataUrl,
        createdAt: new Date().toISOString(),
      };
      setData((current) => ({
        ...current,
        caretakerComplaintUpdates: [update, ...current.caretakerComplaintUpdates],
        caretakerActivity: [
          logAction(propertyId, "Complaint updated", `${complaint.title} · ${update.status}`),
          ...current.caretakerActivity,
        ],
      }));
      setComplaintDrafts((current) => ({ ...current, [complaintId]: { ...draft, photo: null } }));
      toast.success("Complaint update saved.");
    };
    if (draft.photo) {
      if (!draft.photo.type.startsWith("image/") || draft.photo.size > 5 * 1024 * 1024) {
        toast.error("Choose an image smaller than 5 MB.");
        return;
      }
      void fileToDataUrl(draft.photo)
        .then(save)
        .catch((error: unknown) => {
          toast.error("Complaint photo could not be read.", {
            description: error instanceof Error ? error.message : "Choose the photo again.",
          });
        });
    } else {
      save(null);
    }
  }

  function postNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requirePermission("postNotices", activePropertyId)) return;
    const template = approvedCaretakerNoticeTemplates.find((item) => item.id === noticeTemplateId);
    if (!template) return;
    const now = new Date().toISOString();
    const units = assignedUnits.filter(
      (unit) => caretakerPropertyId(unit.property) === activePropertyId && unit.tenant,
    );
    if (units.length === 0) {
      toast.error("No occupied units are available for this notice.");
      return;
    }
    const notices = units.map((unit) => {
      const notification = createNotification({
        id: `caretaker-notice:${activeCaretaker.id}:${unit.id}:${now}`,
        audience: "tenant",
        unitId: unit.id,
        unit: unit.unit,
        kind: "update",
        title: template.label,
        message: `${template.text} at ${unit.property}. Contact your caretaker for details.`,
        createdAt: now,
        read: false,
      });
      return {
        notice: {
          id: `caretaker-notice-${crypto.randomUUID()}`,
          caretakerId: activeCaretaker.id,
          propertyId: activePropertyId,
          templateId: template.id,
          message: template.text,
          createdAt: now,
        },
        notification,
      };
    });
    setData((current) => ({
      ...current,
      caretakerNotices: [...notices.map((item) => item.notice), ...current.caretakerNotices],
      notifications: [...notices.map((item) => item.notification), ...current.notifications],
      caretakerActivity: [
        logAction(activePropertyId, "Approved notice posted", template.label),
        ...current.caretakerActivity,
      ],
    }));
    toast.success(
      `Notice posted to ${units.length} occupied unit${units.length === 1 ? "" : "s"}.`,
    );
  }

  function scheduleViewing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const unit = vacantUnits.find((item) => item.id === viewingUnitId);
    if (
      !unit ||
      !requirePermission("viewVacancies", caretakerPropertyId(unit.property)) ||
      !requirePermission("scheduleViewings", caretakerPropertyId(unit.property))
    )
      return;
    if (!visitorName.trim() || !visitorPhone.trim() || !viewingAt) {
      toast.error("Complete the visitor's name, phone and viewing time.");
      return;
    }
    const now = new Date().toISOString();
    const viewing = {
      id: `caretaker-viewing-${crypto.randomUUID()}`,
      caretakerId: activeCaretaker.id,
      propertyId: caretakerPropertyId(unit.property),
      unitId: unit.id,
      visitorName: visitorName.trim(),
      visitorPhone: visitorPhone.trim(),
      scheduledAt: new Date(viewingAt).toISOString(),
      createdAt: now,
    };
    setData((current) => ({
      ...current,
      caretakerViewings: [viewing, ...current.caretakerViewings],
      caretakerActivity: [
        logAction(
          viewing.propertyId,
          "Viewing scheduled",
          `${unit.property} · ${unit.unit} · ${visitorName.trim()}`,
        ),
        ...current.caretakerActivity,
      ],
    }));
    setVisitorName("");
    setVisitorPhone("");
    setViewingAt("");
    toast.success("Viewing scheduled.");
  }

  const allowedInProperty = (
    permission: Parameters<typeof assertCaretakerAccess>[1],
    propertyId: string,
  ) => {
    try {
      assertCaretakerAccess(caretaker, permission, propertyId);
      return true;
    } catch {
      return false;
    }
  };
  const ownExpenses = data.caretakerExpenses
    .filter((expense) => expense.caretakerId === activeCaretaker.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ownCashPayments = data.caretakerCashPayments
    .filter((payment) => payment.caretakerId === activeCaretaker.id)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 pb-24 sm:p-6">
      <PageHeading eyebrow="ASSIGNED PROPERTY WORKSPACE" title={`Hello, ${activeCaretaker.name}`}>
        <p className="text-sm text-muted-foreground">
          You can access only properties assigned to you. This demo stores records on this device.
        </p>
      </PageHeading>

      {assignedProperties.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor="caretaker-property">Property</Label>
          <select
            id="caretaker-property"
            className="min-h-11 w-full rounded-md border border-input bg-background px-3 sm:max-w-sm"
            value={activePropertyId}
            onChange={(event) => setSelectedPropertyId(event.target.value)}
          >
            {assignedProperties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <section className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Assigned properties"
          value={String(assignedProperties.length)}
          icon={<Building2 size={18} aria-hidden />}
        />
        <SummaryCard
          label="Complaints needing attention"
          value={String(overdueComplaints.length)}
          icon={<Clock3 size={18} aria-hidden />}
        />
        <SummaryCard
          label="Expense approval limit"
          value={formatUGX(activeCaretaker.expenseApprovalLimit)}
          icon={<Receipt size={18} aria-hidden />}
        />
      </section>

      {activeCaretaker.permissions.viewTenants && (
        <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="caretaker-tenants-title">
          <h2 id="caretaker-tenants-title" className="flex items-center gap-2 text-lg font-bold">
            <Users size={18} aria-hidden /> Tenant contacts and rent status
          </h2>
          {tenantAccessError && (
            <p role="alert" className="text-sm text-destructive">
              {tenantAccessError}
            </p>
          )}
          <div className="space-y-2">
            {tenantRecords.map((record) => (
              <article
                key={record.unitId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div>
                  <p className="font-semibold">
                    {record.tenantName} · Unit {record.unit}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {record.propertyName} · {record.phone || "No tenant phone"}
                  </p>
                </div>
                <StatusLabel label={record.rentStatus} />
                {record.monthlyRent !== undefined && (
                  <p className="text-sm font-semibold">
                    {formatUGX(record.monthlyRent)} · {record.paid ? "Paid" : "Not paid"}
                  </p>
                )}
              </article>
            ))}
            {tenantRecords.length === 0 && !tenantAccessError && (
              <p className="text-sm text-muted-foreground">No tenant records in this property.</p>
            )}
          </div>
          {!activeCaretaker.permissions.viewPaymentAmounts && (
            <p className="text-xs text-muted-foreground">
              Payment amounts are hidden because that permission is off.
            </p>
          )}
        </section>
      )}

      {activeCaretaker.permissions.manageComplaints && (
        <section
          className="surface space-y-3 p-4 sm:p-5"
          aria-labelledby="caretaker-complaints-title"
        >
          <h2 id="caretaker-complaints-title" className="flex items-center gap-2 text-lg font-bold">
            <Wrench size={18} aria-hidden /> Assigned-property complaints
          </h2>
          <p className="text-xs text-muted-foreground">
            First response target: 24 hours. Resolution target: urgent 24h, normal 72h, low 7 days.
          </p>
          {assignedComplaints.length === 0 && (
            <p className="text-sm text-muted-foreground">No complaints for assigned properties.</p>
          )}
          <ul className="space-y-3">
            {assignedComplaints.map((complaint) => {
              const propertyId = caretakerPropertyId(complaint.property);
              const latest = latestComplaintUpdates.get(complaint.id);
              const draft = complaintDrafts[complaint.id] ?? {
                status: latest?.status ?? "acknowledged",
                vendor: latest?.vendor ?? "",
                note: "",
                photo: null,
              };
              const reportedAt = new Date(complaint.reportedAt ?? Date.now());
              const slaHours =
                CARETAKER_RESOLUTION_SLA_HOURS[
                  complaint.urgency.toLowerCase() as "urgent" | "normal" | "low"
                ];
              const isOverdue = overdueComplaints.some((item) => item.id === complaint.id);
              return (
                <li key={complaint.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{complaint.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {complaint.property} · Unit {complaint.unit} · {complaint.urgency}
                      </p>
                    </div>
                    <StatusLabel
                      label={isOverdue ? "SLA missed" : (latest?.status ?? complaint.stage)}
                      warning={isOverdue}
                    />
                  </div>
                  <p className="mt-2 text-sm">{complaint.description}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Reported {reportedAt.toLocaleString("en-UG")} · Resolution target {slaHours}{" "}
                    hours
                  </p>
                  {latest?.note && <p className="mt-2 text-sm">{latest.note}</p>}
                  {latest?.photoDataUrl && (
                    <img
                      src={latest.photoDataUrl}
                      alt="Complaint update evidence"
                      className="mt-2 max-h-40 rounded-md object-contain"
                    />
                  )}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <select
                      aria-label={`Complaint status for ${complaint.title}`}
                      className="min-h-11 rounded-md border border-input bg-background px-3"
                      value={draft.status}
                      onChange={(event) =>
                        setComplaintDrafts((current) => ({
                          ...current,
                          [complaint.id]: {
                            ...draft,
                            status: event.target.value as ComplaintDraft["status"],
                          },
                        }))
                      }
                    >
                      <option value="acknowledged">Acknowledged</option>
                      <option value="in-progress">In progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                    <select
                      aria-label={`Assign vendor for ${complaint.title}`}
                      className="min-h-11 rounded-md border border-input bg-background px-3"
                      value={draft.vendor}
                      onChange={(event) =>
                        setComplaintDrafts((current) => ({
                          ...current,
                          [complaint.id]: { ...draft, vendor: event.target.value },
                        }))
                      }
                    >
                      <option value="">No vendor assigned</option>
                      {dataSource.demoHomeServiceProviders.map((provider) => (
                        <option key={provider.id} value={provider.name}>
                          {provider.name}
                        </option>
                      ))}
                    </select>
                    <Textarea
                      aria-label={`Complaint notes for ${complaint.title}`}
                      className="sm:col-span-2"
                      placeholder="Add an update for the landlord"
                      value={draft.note}
                      onChange={(event) =>
                        setComplaintDrafts((current) => ({
                          ...current,
                          [complaint.id]: { ...draft, note: event.target.value },
                        }))
                      }
                    />
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <Camera size={16} aria-hidden />
                      Add photo
                      <input
                        type="file"
                        accept="image/*"
                        className="max-w-[13rem] text-xs"
                        onChange={(event) =>
                          setComplaintDrafts((current) => ({
                            ...current,
                            [complaint.id]: { ...draft, photo: event.target.files?.[0] ?? null },
                          }))
                        }
                      />
                    </label>
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={!allowedInProperty("manageComplaints", propertyId)}
                      onClick={() => saveComplaintUpdate(complaint.id)}
                    >
                      Save update
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {activeCaretaker.permissions.logExpenses && (
        <section
          className="surface space-y-4 p-4 sm:p-5"
          aria-labelledby="caretaker-expenses-title"
        >
          <h2 id="caretaker-expenses-title" className="flex items-center gap-2 text-lg font-bold">
            <Receipt size={18} aria-hidden /> Log an expense
          </h2>
          <form onSubmit={submitExpense} className="grid gap-3 sm:grid-cols-2">
            <Field label="Property">
              <PropertySelect
                properties={assignedProperties}
                value={expensePropertyId || activePropertyId}
                onChange={setExpensePropertyId}
              />
            </Field>
            <Field label="Category">
              <select
                className="min-h-11 rounded-md border border-input bg-background px-3"
                value={expenseCategory}
                onChange={(event) =>
                  setExpenseCategory(event.target.value as CaretakerExpenseCategory)
                }
              >
                {caretakerExpenseCategories.map((category) => (
                  <option key={category} value={category}>
                    {capitalize(category)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (UGX)">
              <Input
                type="number"
                min="1"
                step="1"
                value={expenseAmount}
                onChange={(event) => setExpenseAmount(event.target.value)}
                required
              />
            </Field>
            <Field label="Receipt photo">
              <Input
                type="file"
                accept="image/*"
                onChange={(event) => setExpenseReceipt(event.target.files?.[0] ?? null)}
                required
              />
            </Field>
            <Field label="Notes">
              <Input
                value={expenseNote}
                onChange={(event) => setExpenseNote(event.target.value)}
                placeholder="What was purchased or repaired?"
              />
            </Field>
            <div className="flex items-end">
              <Button className="min-h-11 w-full" type="submit">
                Submit expense
              </Button>
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              Above {formatUGX(activeCaretaker.expenseApprovalLimit)} waits for landlord approval.
              Smaller expenses are auto-approved and included in weekly review.
            </p>
          </form>
          <ExpenseHistory expenses={ownExpenses} properties={assignedProperties} />
        </section>
      )}

      {activeCaretaker.permissions.recordCashPayments && (
        <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="caretaker-cash-title">
          <h2 id="caretaker-cash-title" className="text-lg font-bold">
            Record cash payment
          </h2>
          <p className="text-sm text-muted-foreground">
            A landlord must approve it before it enters the rent ledger.
          </p>
          <form onSubmit={submitCashPayment} className="grid gap-3 sm:grid-cols-2">
            <Field label="Assigned occupied unit">
              <select
                className="min-h-11 rounded-md border border-input bg-background px-3"
                value={cashUnitId}
                onChange={(event) => setCashUnitId(event.target.value)}
                required
              >
                <option value="">Choose unit</option>
                {assignedUnits
                  .filter((unit) => unit.tenant)
                  .map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.property} · {unit.unit} · {unit.tenant}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Amount received (UGX)">
              <Input
                type="number"
                min="1"
                step="1"
                value={cashAmount}
                onChange={(event) => setCashAmount(event.target.value)}
                required
              />
            </Field>
            <Field label="Note">
              <Input value={cashNote} onChange={(event) => setCashNote(event.target.value)} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" className="min-h-11 w-full">
                Send for approval
              </Button>
            </div>
          </form>
          <ul className="space-y-2">
            {ownCashPayments.slice(0, 10).map((payment) => (
              <li
                key={payment.id}
                className="flex justify-between rounded-lg bg-muted/50 p-3 text-sm"
              >
                <span>
                  {payment.tenantName} · {new Date(payment.receivedAt).toLocaleDateString("en-UG")}
                </span>
                <span>
                  {formatUGX(payment.amount)} · {payment.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {activeCaretaker.permissions.postNotices && (
        <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="caretaker-notices-title">
          <h2 id="caretaker-notices-title" className="flex items-center gap-2 text-lg font-bold">
            <BellRing size={18} aria-hidden /> Post an approved notice
          </h2>
          <form onSubmit={postNotice} className="flex flex-wrap items-end gap-3">
            <Field label="Approved template">
              <select
                className="min-h-11 rounded-md border border-input bg-background px-3"
                value={noticeTemplateId}
                onChange={(event) => setNoticeTemplateId(event.target.value)}
              >
                {approvedCaretakerNoticeTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.label}
                  </option>
                ))}
              </select>
            </Field>
            <Button className="min-h-11" type="submit">
              Post to {selectedPropertyName || "property"}
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            Text only; sent to occupied units in the selected property.
          </p>
        </section>
      )}

      {(activeCaretaker.permissions.viewVacancies ||
        activeCaretaker.permissions.scheduleViewings) && (
        <section
          className="surface space-y-4 p-4 sm:p-5"
          aria-labelledby="caretaker-vacancies-title"
        >
          <h2 id="caretaker-vacancies-title" className="text-lg font-bold">
            Vacancies and viewings
          </h2>
          {activeCaretaker.permissions.viewVacancies ? (
            <ul className="space-y-2">
              {vacantUnits.map((unit) => (
                <li
                  key={unit.id}
                  className="flex items-center justify-between rounded-lg border p-3 text-sm"
                >
                  <span>
                    {unit.property} · Unit {unit.unit}
                  </span>
                  <StatusLabel label="Vacant" />
                </li>
              ))}
              {vacantUnits.length === 0 && (
                <li className="text-sm text-muted-foreground">
                  No vacancies in your assigned properties.
                </li>
              )}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Vacancy list access is disabled.</p>
          )}
          {activeCaretaker.permissions.scheduleViewings &&
            activeCaretaker.permissions.viewVacancies && (
              <form onSubmit={scheduleViewing} className="grid gap-3 sm:grid-cols-2">
                <Field label="Vacant unit">
                  <select
                    className="min-h-11 rounded-md border border-input bg-background px-3"
                    value={viewingUnitId}
                    onChange={(event) => setViewingUnitId(event.target.value)}
                    required
                  >
                    <option value="">Choose unit</option>
                    {vacantUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.property} · {unit.unit}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Visitor name">
                  <Input
                    value={visitorName}
                    onChange={(event) => setVisitorName(event.target.value)}
                    required
                  />
                </Field>
                <Field label="Visitor phone">
                  <Input
                    type="tel"
                    value={visitorPhone}
                    onChange={(event) => setVisitorPhone(event.target.value)}
                    required
                  />
                </Field>
                <Field label="Date and time">
                  <Input
                    type="datetime-local"
                    value={viewingAt}
                    onChange={(event) => setViewingAt(event.target.value)}
                    required
                  />
                </Field>
                <Button className="min-h-11 sm:col-span-2" type="submit">
                  Schedule viewing
                </Button>
              </form>
            )}
          {data.caretakerViewings
            .filter((item) => item.caretakerId === activeCaretaker.id)
            .slice(0, 5)
            .map((viewing) => (
              <p key={viewing.id} className="text-sm">
                {viewing.visitorName} · Unit{" "}
                {data.units.find((unit) => unit.id === viewing.unitId)?.unit} ·{" "}
                {new Date(viewing.scheduledAt).toLocaleString("en-UG")}
              </p>
            ))}
        </section>
      )}

      <section
        className="surface space-y-3 p-4 sm:p-5"
        aria-labelledby="caretaker-house-help-title"
      >
        <h2 id="caretaker-house-help-title" className="text-lg font-bold">
          House-help compound access
        </h2>
        <p className="text-sm text-muted-foreground">
          {selectedPropertySettings?.requireHouseHelpEntryApproval
            ? "Unapproved providers need landlord approval before entry."
            : "No additional house-help entry approval is required by this property."}
        </p>
        <div>
          <h3 className="font-semibold">Approved vendors · {selectedPropertyName}</h3>
          {approvedHouseHelpProviders.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">No approved house-help vendors.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {approvedHouseHelpProviders.map((provider) => (
                <li
                  key={provider.id}
                  className="flex items-center gap-3 rounded-lg border p-3 text-sm"
                >
                  {provider.imageDataUrl && (
                    <img
                      src={provider.imageDataUrl}
                      alt=""
                      className="size-10 rounded-lg object-cover"
                    />
                  )}
                  <span className="font-semibold">{provider.name}</span>
                  <span className="ml-auto text-muted-foreground">{provider.area}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {pendingHouseHelpEntries.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <h3 className="font-semibold">Entry approvals awaiting landlord</h3>
            <ul className="space-y-2">
              {pendingHouseHelpEntries.map((booking) => (
                <li key={booking.id} className="rounded-lg border p-3 text-sm">
                  {booking.providerName} · {booking.property} · Unit {booking.unit} ·{" "}
                  {booking.scheduledDate}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Do not admit this provider until the landlord approves entry.
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="surface space-y-3 p-4 sm:p-5">
        <h2 className="text-lg font-bold">Recent activity</h2>
        <ul className="space-y-2">
          {data.caretakerActivity
            .filter((item) => item.caretakerId === activeCaretaker.id)
            .slice(0, 20)
            .map((item) => (
              <li key={item.id} className="rounded-lg bg-muted/50 p-3 text-sm">
                <p className="font-semibold">{item.action}</p>
                <p>
                  {assignedProperties.find((property) => property.id === item.propertyId)?.name ??
                    "Assigned property"}{" "}
                  · {item.details}
                </p>
                <time className="text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleString("en-UG")}
                </time>
              </li>
            ))}
          {data.caretakerActivity.filter((item) => item.caretakerId === activeCaretaker.id)
            .length === 0 && (
            <li className="text-sm text-muted-foreground">No activity recorded yet.</li>
          )}
        </ul>
      </section>
    </main>
  );
}

function ExpenseHistory({
  expenses,
  properties,
}: {
  expenses: ReturnType<typeof useRentDemoData>["data"]["caretakerExpenses"];
  properties: Array<{ id: string; name: string }>;
}) {
  return (
    <div>
      <h3 className="font-semibold">Recent expenses</h3>
      <ul className="mt-2 space-y-2">
        {expenses.slice(0, 10).map((expense) => (
          <li
            key={expense.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
          >
            <span>
              {properties.find((property) => property.id === expense.propertyId)?.name} ·{" "}
              {capitalize(expense.category)} · {formatUGX(expense.amount)}
            </span>
            <StatusLabel label={expense.status} warning={expense.status === "awaiting-approval"} />
            <img
              src={expense.receiptDataUrl}
              alt="Expense receipt"
              className="max-h-12 max-w-20 rounded object-cover"
            />
          </li>
        ))}
        {expenses.length === 0 && (
          <li className="text-sm text-muted-foreground">No expenses submitted.</li>
        )}
      </ul>
    </div>
  );
}

function PropertySelect({
  properties,
  value,
  onChange,
}: {
  properties: Array<{ id: string; name: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select
      className="min-h-11 w-full rounded-md border border-input bg-background px-3"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required
    >
      {properties.map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
        </option>
      ))}
    </select>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <article className="surface flex items-center gap-3 p-4">
      <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary-deep">
        {icon}
      </span>
      <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-bold">{value}</p>
      </div>
    </article>
  );
}

function StatusLabel({ label, warning = false }: { label: string; warning?: boolean }) {
  return (
    <span
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${warning ? "bg-warning-soft text-warning-ink" : "bg-success-soft text-success-ink"}`}
    >
      {warning ? <CircleAlert size={14} aria-hidden /> : <BadgeCheck size={14} aria-hidden />}
      {label}
    </span>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Photo could not be read."));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Photo could not be read."));
    reader.readAsDataURL(file);
  });
}
