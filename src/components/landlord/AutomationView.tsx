import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  CircleAlert,
  Clock3,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatUGX } from "@/lib/rent";
import { sendNotification } from "@/lib/notifications";
import { isDemoMode } from "@/lib/demo-mode";
import { currentRentPeriod, formatRentPeriod, getUnitPeriodCredit } from "@/lib/rent-accounting";
import { addRentPeriodMonths } from "@/lib/rent-accounting";
import { caretakerPropertyId } from "@/lib/caretaker";
import type { Caretaker } from "@/lib/caretaker";
import type { Complaint, LedgerEntry, TenantNotification, Unit } from "@/lib/sample-data";
import type { RentDemoState } from "@/lib/rent-demo";
import {
  approveAutomationJob,
  automationRuleForJob,
  automationOutcome,
  buildDueJobs,
  defaultTenantPreference,
  enqueueJobs,
  getAutomationMode,
  getAutomationTemplate,
  initialAutopilotState,
  jobDefinitions,
  processDueJobs,
  setAutomationMode,
  setAutomationTemplate,
  shouldSendToTenant,
  type AutopilotState,
  type AutomationContext,
  type AutomationKind,
  type AutomationMode,
  type AutomationUnit,
  type JobExecution,
  type ScheduledJob,
  type TaskRun,
} from "@/lib/jobs";
import { readAutopilotState, writeAutopilotState } from "@/lib/jobs-store";
import {
  automationTemplateStrings,
  type AutomationLocale,
  type AutomationTemplateKey,
} from "@/lib/automation-strings";
import {
  AUTOPILOT_TIME_SAVED_MINUTES,
  createDemoPendingApprovals,
  createDemoTaskRuns,
  getAutomationCoverage,
  getAutopilotMonthSummary,
  getRentOutcomeMetrics,
} from "@/lib/autopilot-insights";

type AutomationViewProps = {
  landlordId: string;
  landlordName: string;
  rentData: RentDemoState;
  units: Unit[];
  complaints: Complaint[];
  caretakers: Caretaker[];
  onAudit: (run: TaskRun) => void;
  onPaymentMatched: (paymentId: string) => void;
  onNotification: (notification: TenantNotification) => void;
  onComplaintAcknowledged: (complaintId: string, finishedAt: string) => void;
  onExpenseDecision: (expenseId: string, decision: "approved" | "rejected") => void;
  onExpenseEdit: (expenseId: string, patch: { amount: number; note: string }) => void;
};

const modeOptions: AutomationMode[] = ["Auto", "Ask me first", "Off"];
const templateKeys = Object.keys(automationTemplateStrings.en) as AutomationTemplateKey[];

export function AutomationView({
  landlordId,
  landlordName,
  rentData,
  units,
  complaints,
  caretakers,
  onAudit,
  onPaymentMatched,
  onNotification,
  onComplaintAcknowledged,
  onExpenseDecision,
  onExpenseEdit,
}: AutomationViewProps) {
  const [state, setState] = useState<AutopilotState>(() => initialAutopilotState(landlordId));
  const [loaded, setLoaded] = useState(false);
  const [scope, setScope] = useState("*");
  const [templateKey, setTemplateKey] = useState<AutomationTemplateKey>("rentDue7");
  const [templateDraft, setTemplateDraft] = useState("");
  const [simulationTime, setSimulationTime] = useState(() => new Date());
  const [running, setRunning] = useState(false);
  const [activityProperty, setActivityProperty] = useState("*");
  const [activityKind, setActivityKind] = useState("*");
  const [editingApprovalId, setEditingApprovalId] = useState<string | null>(null);
  const [approvalDrafts, setApprovalDrafts] = useState<Record<string, string>>({});
  const [expenseDrafts, setExpenseDrafts] = useState<
    Record<string, { amount: string; note: string }>
  >({});
  const hasLoadedState = useRef(false);
  const properties = useMemo(() => [...new Set(units.map((unit) => unit.property))], [units]);
  const demoApprovalSeed = useMemo(
    () => createDemoPendingApprovals(new Date(), landlordId, units, rentData.ledger),
    [landlordId, rentData.ledger, units],
  );

  useEffect(() => {
    if (hasLoadedState.current) return;
    hasLoadedState.current = true;
    try {
      const saved = readAutopilotState(landlordId);
      const shouldSeedDemo =
        isDemoMode &&
        saved.lastTickAt === null &&
        saved.taskRuns.length === 0 &&
        saved.queue.length === 0 &&
        saved.approvals.length === 0;
      const initialState = shouldSeedDemo
        ? {
            ...saved,
            queue: demoApprovalSeed.queue,
            approvals: demoApprovalSeed.approvals,
          }
        : saved;
      setState(initialState);
      setSimulationTime(initialState.lastTickAt ? new Date(initialState.lastTickAt) : new Date());
      setLoaded(true);
    } catch (error) {
      toast.error("Automation settings could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
      setLoaded(true);
    }
  }, [demoApprovalSeed, landlordId]);

  useEffect(() => {
    if (!loaded) return;
    try {
      writeAutopilotState(state);
    } catch (error) {
      toast.error("Automation settings could not be saved.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  }, [loaded, state]);

  const pendingApprovals = state.approvals.filter((item) => item.status === "pending");
  const caretakerIds = new Set(caretakers.map((caretaker) => caretaker.id));
  const pendingExpenses = rentData.caretakerExpenses.filter(
    (expense) => expense.status === "awaiting-approval" && caretakerIds.has(expense.caretakerId),
  );
  const showingDemoSample =
    isDemoMode &&
    state.taskRuns.length === 0 &&
    state.lastTickAt === null &&
    state.queue.every((job) => job.demoSample === true);
  const displayState = showingDemoSample
    ? { ...state, taskRuns: createDemoTaskRuns(simulationTime, landlordId) }
    : state;
  const monthSummary = getAutopilotMonthSummary(
    displayState,
    simulationTime,
    pendingExpenses.length,
  );
  const coverage = getAutomationCoverage(displayState, simulationTime);
  const rentOutcomes = getRentOutcomeMetrics(units, rentData.ledger, simulationTime);
  const activityRuns = displayState.taskRuns.filter(
    (run) =>
      (activityProperty === "*" || run.property === activityProperty) &&
      (activityKind === "*" || run.kind === activityKind),
  );
  const preferences = state.preferences;
  const selectedTemplateText = getAutomationTemplate(state, templateKey);

  useEffect(() => {
    setTemplateDraft(selectedTemplateText);
  }, [selectedTemplateText]);

  function updatePreference(unitId: string, patch: Partial<AutopilotState["preferences"][number]>) {
    const current =
      preferences.find((item) => item.unitId === unitId) ?? defaultTenantPreference(unitId);
    const updated = { ...current, ...patch };
    setState((value) => ({
      ...value,
      preferences: [updated, ...value.preferences.filter((item) => item.unitId !== unitId)],
    }));
  }

  function buildContext(now: Date): AutomationContext {
    const currentPeriod = currentRentPeriod(now);
    const automatedUnits: AutomationUnit[] = units.map((unit) => {
      const tenancy = rentData.tenancies.find(
        (item) => item.unitId === unit.id && item.status !== "Ended",
      );
      const propertyExpenses = rentData.caretakerExpenses
        .filter(
          (expense) =>
            expense.status === "approved" &&
            expense.propertyId === caretakerPropertyId(unit.property),
        )
        .reduce((sum, expense) => sum + expense.amount, 0);
      const termination = rentData.terminations.find(
        (item) => item.unitId === unit.id && item.refundDue > 0,
      );
      const deposit = rentData.depositLedger.find(
        (item) =>
          item.unitId === unit.id && item.status !== "Refunded" && item.status !== "Disputed",
      );
      const credit = getUnitPeriodCredit(unit, rentData.ledger, currentPeriod);
      const carryForwardBalance = computeCarryForward(
        unit,
        tenancy?.startDate,
        tenancy?.openingBalanceOwed ?? 0,
        rentData.ledger,
        currentPeriod,
      );
      const currentBalance = Math.max(0, unit.rent - credit);
      const dueDay = tenancy?.dueDay ?? unit.dueDay;
      return {
        id: unit.id,
        property: unit.property,
        unit: unit.unit,
        tenant: unit.tenant,
        rent: unit.rent,
        ...(unit.phone ? { phone: unit.phone } : {}),
        ...(tenancy ? { tenantId: tenancy.id } : {}),
        ...(dueDay !== undefined ? { dueDay } : {}),
        carryForwardBalance,
        balanceOwed: carryForwardBalance + currentBalance,
        utilities: state.utilityCharges[unit.property] ?? 0,
        currentPeriodPaid: credit >= unit.rent,
        ...(tenancy?.leaseEndDate
          ? { leaseEndDate: tenancy.leaseEndDate }
          : parseLeaseEnd(unit.leaseEnds)),
        ...(tenancy?.startDate ? { lastRentIncreaseDate: tenancy.startDate } : {}),
        ...(unit.vacantSince ? { vacantSince: unit.vacantSince } : {}),
        ...(termination && deposit ? { depositRefundDueAt: termination.moveOutDate } : {}),
        expenseTotal:
          units.find((candidate) => candidate.property === unit.property)?.id === unit.id
            ? propertyExpenses
            : 0,
      };
    });
    const caretakerByProperty: Record<string, string> = {};
    for (const caretaker of caretakers) {
      if (caretaker.status !== "active" || !caretaker.permissions.manageComplaints) continue;
      const assigned = units
        .filter((unit) => caretaker.propertyIds.includes(caretakerPropertyId(unit.property)))
        .map((unit) => unit.property);
      for (const property of assigned) caretakerByProperty[property] = caretaker.name;
    }
    return {
      landlordId,
      landlordName,
      now,
      units: automatedUnits,
      payments: rentData.ledger.map((payment) => ({
        id: payment.id,
        unitId: payment.unitId,
        tenant: payment.tenant,
        amount: payment.amount,
        status: payment.status,
        receivedAt: payment.receivedAt,
        period: payment.rentPeriod,
        reference: payment.reference,
        matched: payment.status === "Confirmed",
      })),
      complaints: complaints.map((complaint) => ({
        id: complaint.id,
        unitId:
          units.find((unit) => unit.unit === complaint.unit && unit.property === complaint.property)
            ?.id ?? "",
        property: complaint.property,
        tenant: complaint.tenant,
        title: complaint.title,
        urgency: complaint.urgency,
        stage: complaint.stage,
        reportedAt: complaint.reportedAt ?? new Date(`${currentPeriod}-01`).toISOString(),
        ...(complaint.firstResponseAt ? { firstResponseAt: complaint.firstResponseAt } : {}),
        ...(complaint.resolvedAt ? { resolvedAt: complaint.resolvedAt } : {}),
      })),
      caretakerByProperty,
    };
  }

  function executeJob(job: ScheduledJob, executionState: AutopilotState, now: Date): JobExecution {
    if (job.kind === "vacancy-waitlist-notice") {
      const recentApplicants = rentData.rentScoreApplications.filter(
        (application) =>
          application.landlordId === landlordId &&
          now.getTime() - new Date(application.createdAt).getTime() <= 90 * 86_400_000,
      );
      let notified = 0;
      for (const applicant of recentApplicants) {
        const preference =
          executionState.preferences.find((item) => item.unitId === applicant.unitId) ??
          defaultTenantPreference(applicant.unitId ?? "");
        if (!shouldSendToTenant(preference, "inApp")) continue;
        const data = {
          id: `autopilot:${job.idempotencyKey}:${applicant.id}`,
          audience: "tenant" as const,
          eventType: "notice-response" as const,
          unit: String(job.payload["unit"] ?? job.property),
          ...(job.unitId ? { unitId: job.unitId } : {}),
          kind: "update" as const,
          title: "A rental may be available",
          message: interpolate(getAutomationTemplate(executionState, "vacancyNotice"), {
            property: job.property,
            unit: String(job.payload["unit"] ?? ""),
            amount: "",
            days: "",
            period: "",
            collected: "",
            outstanding: "",
            reminders: "",
            matches: "",
            approvals: "",
            expenses: "",
            occupancy: "",
            paid: "",
            complaint: "",
          }),
          createdAt: now.toISOString(),
          read: false,
        };
        const delivery = sendNotification(
          applicant.id,
          "in-app",
          "autopilot:vacancy-waitlist-notice",
          data,
        );
        if (delivery.status === "mocked") {
          notified += 1;
          onNotification({ ...data, delivery: [delivery] });
        }
      }
      if (notified > 0) {
        return {
          result: `Sent an in-app vacancy notice to ${notified} recent applicant${notified === 1 ? "" : "s"} for ${job.property}.`,
          outcome: "applicants notified",
        };
      }
      const landlordData = {
        id: `autopilot:${job.idempotencyKey}:landlord`,
        audience: "landlord" as const,
        eventType: "notice-response" as const,
        unit: String(job.payload["unit"] ?? job.property),
        ...(job.unitId ? { unitId: job.unitId } : {}),
        kind: "update" as const,
        title: "Vacancy listing ready",
        message: `A draft listing is ready for ${job.property} · Unit ${String(job.payload["unit"] ?? "")}. No recent applicants were available to notify.`,
        createdAt: now.toISOString(),
        read: false,
      };
      const delivery = sendNotification(
        landlordId,
        "in-app",
        "autopilot:vacancy-listing-ready",
        landlordData,
      );
      if (delivery.status === "mocked") {
        onNotification({ ...landlordData, delivery: [delivery] });
      }
      return {
        result:
          "Drafted the vacancy notification. No recent applicants were available; landlord was alerted to review the waitlist.",
        outcome: "listing draft ready",
      };
    }

    const landlordMessage =
      job.kind === "owner-report" ||
      job.kind === "daily-digest" ||
      job.kind === "maintenance-sla-nudge";
    const preference = landlordMessage
      ? defaultTenantPreference("")
      : (executionState.preferences.find((item) => item.unitId === job.unitId) ??
        defaultTenantPreference(job.unitId ?? ""));
    if (
      (job.tenantName || landlordMessage) &&
      !(job.tenantName && !landlordMessage && preference.optedOut)
    ) {
      const messageKey = templateForJob(job);
      if (messageKey) {
        const channels: Array<"inApp" | "sms" | "whatsapp"> = ["inApp", "sms", "whatsapp"];
        const sentChannels = channels.filter((channel) => shouldSendToTenant(preference, channel));
        if (sentChannels.length === 0) {
          return {
            result: "No message was sent because the tenant has no enabled channels.",
            outcome: "message suppressed by preferences",
          };
        }
        const draftText = job.payload["draftText"];
        const message =
          typeof draftText === "string"
            ? draftText
            : interpolate(getAutomationTemplate(executionState, messageKey), {
                property: job.property,
                unit: String(job.payload["unit"] ?? ""),
                amount: formatUGX(Number(job.payload["amount"] ?? job.payload["rent"] ?? 0)),
                days: String(job.payload["days"] ?? ""),
                period: String(job.payload["period"] ?? ""),
                collected: formatUGX(Number(job.payload["collected"] ?? 0)),
                outstanding: formatUGX(Number(job.payload["outstanding"] ?? 0)),
                reminders: String(
                  executionState.taskRuns.filter((run) => run.kind === "rent-reminder").length,
                ),
                matches: String(
                  executionState.taskRuns.filter((run) => run.kind === "payment-reconciliation")
                    .length,
                ),
                approvals: String(
                  executionState.approvals.filter((item) => item.status === "pending").length,
                ),
                expenses: formatUGX(Number(job.payload["expenses"] ?? 0)),
                occupancy: `${Number(job.payload["occupied"] ?? 0)}/${Number(job.payload["totalUnits"] ?? 0)}`,
                paid: formatUGX(Number(job.payload["paid"] ?? 0)),
                complaint: String(job.payload["complaint"] ?? ""),
              });
        const data = {
          id: `autopilot:${job.idempotencyKey}`,
          audience: landlordMessage ? ("landlord" as const) : ("tenant" as const),
          eventType: notificationEventFor(job),
          unit: String(job.payload["unit"] ?? job.property),
          ...(job.unitId ? { unitId: job.unitId } : {}),
          kind:
            job.kind === "payment-receipt"
              ? ("payment" as const)
              : job.kind === "rent-reminder"
                ? ("rent" as const)
                : ("update" as const),
          title:
            jobDefinitions.find((definition) => definition.kind === job.kind)?.label ??
            "Propatiz update",
          message,
          createdAt: now.toISOString(),
          read: false,
        };
        for (const channel of sentChannels) {
          const delivery = sendNotification(
            landlordMessage ? landlordId : (job.tenantId ?? job.tenantName ?? landlordId),
            channel === "inApp" ? "in-app" : channel,
            `autopilot:${job.kind}:${messageKey}`,
            data,
          );
          if (channel === "inApp" && delivery.status === "mocked") {
            onNotification({ ...data, delivery: [delivery] });
          }
        }
      }
    } else if (job.tenantName && !landlordMessage && preference.optedOut) {
      return {
        result: "No message was sent because the tenant opted out.",
        outcome: "message suppressed by opt-out",
      };
    }
    if (
      job.kind === "payment-reconciliation" &&
      typeof job.payload["suggestedUnitId"] === "string"
    ) {
      const matchedUnit = units.find((unit) => unit.id === job.payload["suggestedUnitId"]);
      const landlordApproved = executionState.approvals.some(
        (approval) => approval.jobId === job.id && approval.status === "approved",
      );
      return {
        result: `${landlordApproved ? "Matched after landlord approval" : "Automatically matched"} payment ${String(job.payload["reference"] ?? "")}${matchedUnit ? ` to ${matchedUnit.tenant ?? "a tenant"} · ${matchedUnit.property} · ${matchedUnit.unit}` : ""}.`,
        outcome: landlordApproved
          ? "payment matched after landlord approval"
          : "payment matched automatically",
      };
    }
    return automationOutcome(job);
  }

  function runAt(now: Date, baseState: AutopilotState): { state: AutopilotState; count: number } {
    const context = buildContext(now);
    const dateKey = new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const plannedJobs = buildDueJobs(context);
    const candidates = plannedJobs.map((job) =>
      job.kind === "daily-digest"
        ? {
            ...job,
            payload: {
              ...job.payload,
              reminders:
                baseState.taskRuns.filter(
                  (run) => run.kind === "rent-reminder" && run.startedAt.slice(0, 10) === dateKey,
                ).length + plannedJobs.filter((task) => task.kind === "rent-reminder").length,
              matches:
                baseState.taskRuns.filter(
                  (run) =>
                    run.kind === "payment-reconciliation" && run.startedAt.slice(0, 10) === dateKey,
                ).length +
                plannedJobs.filter(
                  (task) =>
                    task.kind === "payment-reconciliation" &&
                    typeof task.payload["suggestedUnitId"] === "string",
                ).length,
              approvals:
                baseState.approvals.filter((item) => item.status === "pending").length +
                plannedJobs.filter(
                  (task) =>
                    getAutomationMode(baseState, task.kind, task.property) === "Ask me first",
                ).length,
            },
          }
        : job,
    );
    let updated = enqueueJobs(baseState, candidates, now);
    const beforeRunIds = new Set(updated.taskRuns.map((run) => run.id));
    const period = currentRentPeriod(now);
    const newlyMatchedPeriods = new Set<string>();
    updated = processDueJobs(
      updated,
      now,
      (job) => {
        const result = executeJob(job, baseState, now);
        const suggestedUnitId = job.payload["suggestedUnitId"];
        const matchedPeriod = job.payload["period"];
        if (
          job.kind === "payment-reconciliation" &&
          result.outcome.startsWith("payment matched") &&
          typeof suggestedUnitId === "string" &&
          typeof matchedPeriod === "string"
        ) {
          newlyMatchedPeriods.add(`${suggestedUnitId}:${matchedPeriod}`);
        }
        return result;
      },
      (job) =>
        job.kind === "rent-reminder" &&
        (newlyMatchedPeriods.has(`${job.unitId}:${String(job.payload["period"] ?? period)}`) ||
          rentData.ledger.some(
            (entry) =>
              entry.unitId === job.unitId &&
              entry.status === "Confirmed" &&
              entry.rentPeriod === String(job.payload["period"] ?? period),
          )),
    );
    const newRuns = updated.taskRuns.filter((run) => !beforeRunIds.has(run.id));
    for (const run of newRuns) {
      onAudit(run);
      if (run.kind === "payment-reconciliation" && run.status === "succeeded") {
        const job = updated.queue.find((item) => item.id === run.jobId);
        const paymentId = job?.payload["paymentId"];
        if (typeof paymentId === "string" && job?.payload["suggestedUnitId"] !== null) {
          onPaymentMatched(paymentId);
        }
      }
      if (run.kind === "maintenance-acknowledgement" && run.status === "succeeded") {
        const job = updated.queue.find((item) => item.id === run.jobId);
        const complaintId = job?.payload["complaintId"];
        if (typeof complaintId === "string") {
          onComplaintAcknowledged(complaintId, run.finishedAt);
        }
      }
    }
    updated = addGeneratedInvoices(updated, newRuns, now);
    return { state: updated, count: newRuns.length };
  }

  function runNow() {
    if (state.paused) {
      toast.info("Automation is paused. Resume it before running jobs.");
      return;
    }
    setRunning(true);
    try {
      const result = runAt(new Date(), state);
      setState(result.state);
      setSimulationTime(new Date());
      toast.success(
        `${result.count} automation task${result.count === 1 ? "" : "s"} completed or recorded.`,
      );
    } catch (error) {
      toast.error("Automation run failed.", {
        description: error instanceof Error ? error.message : "Check the task queue and retry.",
      });
    } finally {
      setRunning(false);
    }
  }

  function fastForward(days: number) {
    if (state.paused) {
      toast.info("Resume automation before using fast-forward.");
      return;
    }
    setRunning(true);
    try {
      let cursor = state.lastTickAt ? new Date(state.lastTickAt) : new Date();
      let runningState = state;
      let totalRuns = 0;
      for (let index = 0; index < days; index += 1) {
        cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
        cursor = atSafeDemoHour(cursor);
        const result = runAt(cursor, runningState);
        runningState = result.state;
        totalRuns += result.count;
      }
      setState(runningState);
      setSimulationTime(cursor);
      toast.success(
        `Advanced ${days} day${days === 1 ? "" : "s"} and recorded ${totalRuns} task result${totalRuns === 1 ? "" : "s"}.`,
      );
    } catch (error) {
      toast.error("Fast-forward stopped before all tasks ran.", {
        description: error instanceof Error ? error.message : "Check the current task results.",
      });
    } finally {
      setRunning(false);
    }
  }

  function decideApproval(approvalId: string, approved: boolean) {
    try {
      const decisionTime = new Date();
      const updated = approveAutomationJob(state, approvalId, approved, decisionTime);
      if (approved) {
        const result = runAt(decisionTime, updated);
        setState(result.state);
        toast.success(`Approved and ran ${result.count} task${result.count === 1 ? "" : "s"}.`);
      } else {
        setState(updated);
        toast.success("Approval declined. No message or payment action was made.");
      }
    } catch (error) {
      toast.error("Approval could not be recorded.", {
        description: error instanceof Error ? error.message : "Refresh and try again.",
      });
    }
  }

  function chooseSuggestedUnit(jobId: string, suggestedUnitId: string) {
    setState((current) => ({
      ...current,
      queue: current.queue.map((job) =>
        job.id === jobId
          ? {
              ...job,
              payload: {
                ...job.payload,
                suggestedUnitId,
              },
            }
          : job,
      ),
    }));
  }

  function startApprovalEdit(approval: AutopilotState["approvals"][number], job?: ScheduledJob) {
    setEditingApprovalId(approval.id);
    setApprovalDrafts((current) => ({
      ...current,
      [approval.id]: String(job?.payload["draftText"] ?? approval.summary),
    }));
  }

  function saveApprovalEdit(approvalId: string) {
    const approval = pendingApprovals.find((item) => item.id === approvalId);
    const job = state.queue.find((item) => item.id === approval?.jobId);
    if (!approval || !job) {
      toast.error("This approval is no longer available to edit.");
      return;
    }
    if (approval.kind !== "payment-reconciliation") {
      const draftText = (approvalDrafts[approvalId] ?? "").trim();
      if (!draftText) {
        toast.error("Add draft text before saving your edit.");
        return;
      }
      setState((current) => ({
        ...current,
        queue: current.queue.map((item) =>
          item.id === job.id ? { ...item, payload: { ...item.payload, draftText } } : item,
        ),
      }));
    }
    setEditingApprovalId(null);
    toast.success("Changes saved. Review them before approving.");
  }

  function saveExpenseEdit(expenseId: string) {
    const draft = expenseDrafts[expenseId];
    if (!draft) {
      toast.error("Expense edit is no longer available.");
      return;
    }
    const amount = Number(draft.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || !draft.note.trim()) {
      toast.error("Enter a positive whole-UGX amount and a note.");
      return;
    }
    onExpenseEdit(expenseId, { amount, note: draft.note });
    setEditingApprovalId(null);
  }

  function saveTemplate() {
    try {
      setState((current) => setAutomationTemplate(current, templateKey, templateDraft));
      toast.success("Message template saved.");
    } catch (error) {
      toast.error("Message template could not be saved.", {
        description: error instanceof Error ? error.message : "Check the template text.",
      });
    }
  }

  function setPropertyUtilities(property: string, value: string) {
    const amount = Number(value);
    if (!Number.isSafeInteger(amount) || amount < 0) {
      toast.error("Monthly utilities must be a non-negative whole-UGX amount.");
      return;
    }
    setState((current) => ({
      ...current,
      utilityCharges: { ...current.utilityCharges, [property]: amount },
    }));
  }

  function resetDeadLetter(jobId: string) {
    setState((current) => ({
      ...current,
      deadLetters: current.deadLetters.filter((item) => item.job.id !== jobId),
      queue: [
        ...(current.deadLetters.find((item) => item.job.id === jobId)
          ? [
              {
                ...current.deadLetters.find((item) => item.job.id === jobId)!.job,
                status: "queued" as const,
                attempts: 0,
                runAt: new Date().toISOString(),
              },
            ]
          : []),
        ...current.queue,
      ],
    }));
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-eyebrow text-primary">Landlord dashboard</p>
          <h1 className="mt-1 text-2xl font-bold text-primary-deep">Propatiz Autopilot</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Every task is recorded with its result. Browser simulation only: no SMS, WhatsApp,
            payments, refunds or legal notices are sent.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="#autopilot-settings"
            className="inline-flex min-h-11 items-center justify-center rounded-md border px-4 text-sm font-semibold text-primary-deep transition-colors hover:bg-muted"
          >
            Settings
          </a>
          <Button
            variant={state.paused ? "default" : "destructive"}
            className="min-h-11"
            onClick={() => setState((current) => ({ ...current, paused: !current.paused }))}
          >
            {state.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            {state.paused ? "Resume automation" : "Pause all automation"}
          </Button>
        </div>
      </header>

      {loaded && !state.tourCompleted && (
        <section
          className="surface space-y-3 border-primary/20 p-4 sm:p-5"
          aria-labelledby="autopilot-tour-title"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-eyebrow text-primary">First-time tour</p>
              <h2 id="autopilot-tour-title" className="font-bold text-primary-deep">
                See what Propatiz handles for you
              </h2>
            </div>
            <Button
              className="min-h-11"
              onClick={() => setState((current) => ({ ...current, tourCompleted: true }))}
            >
              Got it
            </Button>
          </div>
          <ol className="grid gap-2 text-sm sm:grid-cols-3">
            <li className="rounded-lg bg-muted/50 p-3">
              <strong>1. See results.</strong> Monthly activity and rent outcomes use recorded demo
              data.
            </li>
            <li className="rounded-lg bg-muted/50 p-3">
              <strong>2. Review decisions.</strong> Approve, edit or reject items that need you.
            </li>
            <li className="rounded-lg bg-muted/50 p-3">
              <strong>3. Stay in control.</strong> Change automation modes or pause everything in
              Settings.
            </li>
          </ol>
        </section>
      )}

      <section id="this-month" className="surface space-y-4 p-4 sm:p-5">
        <div>
          <p className="text-eyebrow text-primary">{formatRentPeriod(monthSummary.month)}</p>
          <h2 className="font-bold text-primary-deep">This month Propatiz did for you</h2>
          <p className="text-sm text-muted-foreground">
            {showingDemoSample
              ? "Illustrative demo results only—not real deliveries. Run or advance tasks to replace these examples with your own simulation history."
              : "Counts include successful task outcomes recorded for this landlord."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {[
            ["Reminders sent", monthSummary.remindersSent],
            ["Payments matched automatically", monthSummary.paymentsMatchedAutomatically],
            ["Receipts issued", monthSummary.receiptsIssued],
            ["Statements sent", monthSummary.statementsSent],
            ["Complaints triaged", monthSummary.complaintsTriaged],
            ["Approvals waiting", monthSummary.approvalsWaiting],
          ].map(([label, count]) => (
            <article key={label} className="rounded-xl border p-3">
              <p className="figure text-2xl font-bold text-primary-deep">{count}</p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">{label}</p>
            </article>
          ))}
          <article className="rounded-xl border border-primary/30 bg-primary/5 p-3">
            <p className="figure text-2xl font-bold text-primary-deep">
              {(monthSummary.estimatedMinutesSaved / 60).toFixed(1)} hours
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">Estimated time saved</p>
          </article>
        </div>
        <details className="rounded-lg bg-muted/40 p-3 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            How estimated hours saved are calculated
          </summary>
          <p className="text-muted-foreground">
            Automatic successful tasks × configured minutes per task, summed and divided by 60.
            Human-approved tasks are excluded. These editable assumptions are estimates, not
            measured time.
          </p>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {Object.entries(monthSummary.taskCountsByKind).map(([kind, count]) => (
              <li key={kind}>
                {jobDefinitions.find((definition) => definition.kind === kind)?.label ?? kind}:{" "}
                {count} × {AUTOPILOT_TIME_SAVED_MINUTES[kind as AutomationKind]} min ={" "}
                {(count ?? 0) * AUTOPILOT_TIME_SAVED_MINUTES[kind as AutomationKind]} min
              </li>
            ))}
            {Object.keys(monthSummary.taskCountsByKind).length === 0 && (
              <li>No automatic successful tasks recorded for this month.</li>
            )}
          </ul>
        </details>
      </section>

      <section id="outcome-metrics" className="surface space-y-4 p-4 sm:p-5">
        <div>
          <h2 className="font-bold text-primary-deep">Rent outcomes</h2>
          <p className="text-sm text-muted-foreground">
            Based on confirmed ledger entries and the current occupied units. Advance credits are
            applied to the months they cover.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl border p-3">
            <p className="text-xs font-medium text-muted-foreground">Rent collected on time</p>
            <p className="figure mt-1 text-2xl font-bold text-primary-deep">
              {rentOutcomes.currentOnTimePercent === null
                ? "—"
                : `${rentOutcomes.currentOnTimePercent}%`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {!rentOutcomes.firstRecordedPeriod
                ? "No payment history to compare yet."
                : rentOutcomes.firstMonthOnTimePercent === null
                  ? "Only one rent period is recorded; add earlier history for a first-month comparison."
                  : `First recorded month (${formatRentPeriod(rentOutcomes.firstRecordedPeriod)}): ${rentOutcomes.firstMonthOnTimePercent}%`}
            </p>
          </article>
          <article className="rounded-xl border p-3">
            <p className="text-xs font-medium text-muted-foreground">Average days after due date</p>
            <p className="figure mt-1 text-2xl font-bold text-primary-deep">
              {rentOutcomes.averageDaysAfterDue === null
                ? "—"
                : `${rentOutcomes.averageDaysAfterDue} days`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Across fully paid recorded months</p>
          </article>
          <article className="rounded-xl border p-3">
            <p className="text-xs font-medium text-muted-foreground">Current-period rent overdue</p>
            <p className="figure mt-1 text-2xl font-bold text-primary-deep">
              {formatUGX(rentOutcomes.currentPeriodOverdue)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {rentOutcomes.currentPeriodOverdue === rentOutcomes.previousPeriodOverdue
                ? "No change vs the same day last month."
                : `${formatUGX(Math.abs(rentOutcomes.currentPeriodOverdue - rentOutcomes.previousPeriodOverdue))} ${rentOutcomes.currentPeriodOverdue > rentOutcomes.previousPeriodOverdue ? "more" : "less"} than the same day last month.`}
            </p>
          </article>
          <article className="rounded-xl border p-3">
            <p className="text-xs font-medium text-muted-foreground">Automation coverage</p>
            <p className="figure mt-1 text-2xl font-bold text-primary-deep">
              {coverage.percentage === null ? "—" : `${coverage.percentage}%`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {coverage.automatedTasks} of {coverage.totalTasks} tracked tasks completed
              automatically.
            </p>
          </article>
        </div>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          On-time rate is rent recorded by each unit&apos;s due day divided by rent due for that
          month. First month means the earliest rent period in the available ledger.
        </p>
      </section>

      <section className="surface grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
        <div>
          <h2 className="font-bold text-primary-deep">Demo controls</h2>
          <p className="text-sm text-muted-foreground">
            Simulation clock:{" "}
            {simulationTime.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })} · All actions
            are local demo results.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" onClick={runNow} disabled={running || state.paused}>
            <Play aria-hidden /> Run due tasks
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => fastForward(1)}
            disabled={running || state.paused}
          >
            +1 day
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => fastForward(7)}
            disabled={running || state.paused}
          >
            +7 days
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => fastForward(30)}
            disabled={running || state.paused}
          >
            +30 days
          </Button>
        </div>
      </section>

      <section id="autopilot-settings" className="surface space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Settings2 className="size-5 text-primary" aria-hidden />
            <div>
              <h2 className="font-bold text-primary-deep">Automation settings</h2>
              <p className="text-sm text-muted-foreground">
                Modes default safely; legal and financial actions stay approval-gated.
              </p>
            </div>
          </div>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger aria-label="Automation settings scope" className="h-11 w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="*">All properties</SelectItem>
              {properties.map((property) => (
                <SelectItem key={property} value={property}>
                  {property}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {jobDefinitions.map((definition) => (
            <article key={definition.kind} className="rounded-xl border p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-xl">
                  <h3 className="font-semibold">{definition.label}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{definition.description}</p>
                  {definition.legalOrFinancial && (
                    <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-amber-800">
                      <ShieldAlert className="size-4" aria-hidden /> Human approval required by
                      default
                    </p>
                  )}
                </div>
                <Select
                  value={getAutomationMode(state, definition.kind, scope)}
                  onValueChange={(value) =>
                    setState((current) =>
                      setAutomationMode(current, scope, definition.kind, value as AutomationMode),
                    )
                  }
                >
                  <SelectTrigger
                    aria-label={`${definition.label} mode`}
                    className="h-11 w-full sm:w-40"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {modeOptions.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {mode}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="surface space-y-4 p-4 sm:p-5">
        <div>
          <h2 className="font-bold text-primary-deep">Monthly utility charges</h2>
          <p className="text-sm text-muted-foreground">
            Demo invoice totals include these configured utility amounts for each occupied unit.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {properties.map((property) => (
            <label key={property} className="grid gap-1 text-sm font-medium">
              {property} · UGX per month
              <Input
                type="number"
                min={0}
                step={1}
                value={state.utilityCharges[property] ?? 0}
                onChange={(event) => setPropertyUtilities(property, event.target.value)}
                aria-label={`${property} monthly utilities in UGX`}
                className="h-11"
              />
            </label>
          ))}
        </div>
      </section>

      <section className="surface space-y-4 p-4 sm:p-5">
        <div>
          <h2 className="font-bold text-primary-deep">Tenant message preferences</h2>
          <p className="text-sm text-muted-foreground">
            In-app is enabled by default; SMS and WhatsApp require a tenant preference. Opt-out
            blocks every channel.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="p-2">Tenant · property · unit</th>
                <th className="p-2">In-app</th>
                <th className="p-2">SMS</th>
                <th className="p-2">WhatsApp</th>
                <th className="p-2">Opt-out</th>
              </tr>
            </thead>
            <tbody>
              {units
                .filter((unit) => unit.tenant)
                .map((unit) => {
                  const preference =
                    preferences.find((item) => item.unitId === unit.id) ??
                    defaultTenantPreference(unit.id);
                  return (
                    <tr key={unit.id} className="border-b last:border-0">
                      <th scope="row" className="p-2 font-medium">
                        {unit.tenant}
                        <span className="block text-xs text-muted-foreground">
                          {unit.property} · {unit.unit}
                        </span>
                      </th>
                      {(["inApp", "sms", "whatsapp", "optedOut"] as const).map((key) => (
                        <td key={key} className="p-2">
                          <input
                            type="checkbox"
                            aria-label={`${key === "optedOut" ? "Opt out" : key} preference for ${unit.tenant}`}
                            checked={preference[key]}
                            onChange={(event) =>
                              updatePreference(unit.id, { [key]: event.target.checked })
                            }
                            className="size-5 accent-primary"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="surface space-y-4 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Clock3 className="size-5 text-primary" aria-hidden />
          <div>
            <h2 className="font-bold text-primary-deep">Scheduled and queued tasks</h2>
            <p className="text-sm text-muted-foreground">
              {state.queue.filter((job) => job.status === "queued").length} queued task
              {state.queue.filter((job) => job.status === "queued").length === 1 ? "" : "s"} ·
              quiet-hour messages wait until 7am Kampala time.
            </p>
          </div>
        </div>
        {state.queue.filter((job) => job.status === "queued").length === 0 ? (
          <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
            No tasks are waiting in the queue.
          </p>
        ) : (
          <ul className="divide-y">
            {state.queue
              .filter((job) => job.status === "queued")
              .slice(0, 20)
              .map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="font-medium">
                    {jobDefinitions.find((item) => item.kind === job.kind)?.label} · {job.property}
                    {job.tenantName ? ` · ${job.tenantName}` : ""}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Due{" "}
                    {new Date(job.runAt).toLocaleString("en-UG", { timeZone: "Africa/Kampala" })} ·
                    attempt {job.attempts + 1}/{job.maxAttempts}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      <section id="approval-inbox" className="surface space-y-4 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-5 text-amber-700" aria-hidden />
          <div>
            <h2 className="font-bold text-primary-deep">Approval inbox</h2>
            <p className="text-sm text-muted-foreground">
              {monthSummary.approvalsWaiting} item{monthSummary.approvalsWaiting === 1 ? "" : "s"}{" "}
              waiting for your decision.
            </p>
          </div>
        </div>
        {pendingApprovals.length === 0 && pendingExpenses.length === 0 ? (
          <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
            Nothing needs approval.
          </p>
        ) : (
          <ul className="space-y-3">
            {pendingApprovals.map((approval) => {
              const job = state.queue.find((item) => item.id === approval.jobId);
              const suggestedUnitId = job?.payload["suggestedUnitId"];
              const canConfirmMatch =
                approval.kind !== "payment-reconciliation" || typeof suggestedUnitId === "string";
              const isEditing = editingApprovalId === approval.id;
              const draftText = job?.payload["draftText"];
              return (
                <li key={approval.id} className="space-y-3 rounded-xl border p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        {approval.summary}
                        {approval.demoSample && (
                          <span className="ml-2 rounded-full bg-blue-100 px-2 py-1 text-[0.65rem] font-semibold text-blue-800">
                            Sample
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {approval.kind === "overdue-notice-draft"
                          ? "Draft only. This will never send an eviction notice."
                          : approval.kind === "rent-review-draft"
                            ? "Review the rent-increase draft; no notice is sent."
                            : approval.kind === "payment-reconciliation"
                              ? "Suggested payment match; confirm to update the demo ledger."
                              : "Review the deposit reminder; no refund will be made automatically."}
                      </p>
                    </div>
                    {job && (
                      <details className="text-sm">
                        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">
                          Why is this waiting?
                        </summary>
                        <p className="max-w-2xl text-muted-foreground">
                          {automationRuleForJob(job)}
                        </p>
                      </details>
                    )}
                  </div>
                  {job && isEditing && approval.kind === "payment-reconciliation" && (
                    <Select
                      value={typeof suggestedUnitId === "string" ? suggestedUnitId : ""}
                      onValueChange={(value) => chooseSuggestedUnit(job.id, value)}
                    >
                      <SelectTrigger
                        aria-label="Suggested unit for incoming payment"
                        className="h-11 w-full sm:max-w-sm"
                      >
                        <SelectValue placeholder="Choose a matching unit" />
                      </SelectTrigger>
                      <SelectContent>
                        {units
                          .filter((unit) => unit.tenant)
                          .map((unit) => (
                            <SelectItem key={unit.id} value={unit.id}>
                              {unit.tenant} · {unit.property} · {unit.unit}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                  {job &&
                    approval.kind !== "payment-reconciliation" &&
                    (isEditing ? (
                      <Textarea
                        aria-label={`Edit ${jobDefinitions.find((definition) => definition.kind === approval.kind)?.label ?? "approval"} draft`}
                        value={approvalDrafts[approval.id] ?? String(draftText ?? "")}
                        onChange={(event) =>
                          setApprovalDrafts((current) => ({
                            ...current,
                            [approval.id]: event.target.value,
                          }))
                        }
                        maxLength={1000}
                        className="min-h-24"
                      />
                    ) : (
                      <details className="rounded-lg bg-muted/40 p-3 text-sm">
                        <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                          Review draft text
                        </summary>
                        <p className="whitespace-pre-wrap text-muted-foreground">
                          {String(draftText ?? "No editable draft text is attached to this item.")}
                        </p>
                      </details>
                    ))}
                  <div className="flex flex-wrap gap-2">
                    {isEditing ? (
                      <>
                        <Button className="min-h-11" onClick={() => saveApprovalEdit(approval.id)}>
                          Save edit
                        </Button>
                        <Button
                          variant="outline"
                          className="min-h-11"
                          onClick={() => setEditingApprovalId(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        className="min-h-11"
                        disabled={!job}
                        onClick={() => startApprovalEdit(approval, job)}
                      >
                        Edit
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="min-h-11"
                      disabled={isEditing}
                      onClick={() => decideApproval(approval.id, false)}
                    >
                      Reject
                    </Button>
                    <Button
                      className="min-h-11"
                      disabled={!job || !canConfirmMatch || isEditing}
                      onClick={() => decideApproval(approval.id, true)}
                    >
                      <Check aria-hidden />
                      Approve
                    </Button>
                  </div>
                </li>
              );
            })}
            {pendingExpenses.map((expense) => {
              const expenseEditorOpen = editingApprovalId === expense.id;
              const caretaker = caretakers.find((item) => item.id === expense.caretakerId);
              const property = units.find(
                (unit) => caretakerPropertyId(unit.property) === expense.propertyId,
              )?.property;
              const draft = expenseDrafts[expense.id] ?? {
                amount: String(expense.amount),
                note: expense.note,
              };
              return (
                <li key={expense.id} className="space-y-3 rounded-xl border p-3 sm:p-4">
                  <div>
                    <p className="font-semibold">
                      Large expense · {property ?? expense.propertyId} · {expense.category}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {caretaker?.name ?? "Caretaker"} · {formatUGX(expense.amount)} ·{" "}
                      {expense.note}
                    </p>
                  </div>
                  {expenseEditorOpen && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1 text-sm font-medium">
                        Amount (UGX)
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          value={draft.amount}
                          onChange={(event) =>
                            setExpenseDrafts((current) => ({
                              ...current,
                              [expense.id]: { ...draft, amount: event.target.value },
                            }))
                          }
                          className="h-11"
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-medium sm:col-span-2">
                        Expense note
                        <Textarea
                          value={draft.note}
                          maxLength={500}
                          onChange={(event) =>
                            setExpenseDrafts((current) => ({
                              ...current,
                              [expense.id]: { ...draft, note: event.target.value },
                            }))
                          }
                          className="min-h-20"
                        />
                      </label>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {expenseEditorOpen ? (
                      <>
                        <Button className="min-h-11" onClick={() => saveExpenseEdit(expense.id)}>
                          Save edit
                        </Button>
                        <Button
                          variant="outline"
                          className="min-h-11"
                          onClick={() => setEditingApprovalId(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={() => {
                          setExpenseDrafts((current) => ({
                            ...current,
                            [expense.id]: { amount: String(expense.amount), note: expense.note },
                          }));
                          setEditingApprovalId(expense.id);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="min-h-11"
                      disabled={expenseEditorOpen}
                      onClick={() => onExpenseDecision(expense.id, "rejected")}
                    >
                      Reject
                    </Button>
                    <Button
                      className="min-h-11"
                      disabled={expenseEditorOpen}
                      onClick={() => onExpenseDecision(expense.id, "approved")}
                    >
                      <Check aria-hidden /> Approve
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="surface space-y-4 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Bot className="size-5 text-primary" aria-hidden />
          <div>
            <h2 className="font-bold text-primary-deep">Editable message templates</h2>
            <p className="text-sm text-muted-foreground">
              English is active. Luganda templates are ready and selectable; edits are saved in this
              demo browser.
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-sm font-medium">
            <Label>Language</Label>
            <Select
              value={state.locale}
              onValueChange={(value) =>
                setState((current) => ({ ...current, locale: value as AutomationLocale }))
              }
            >
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="lg">Luganda</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            <Label>Template</Label>
            <Select
              value={templateKey}
              onValueChange={(value) => setTemplateKey(value as AutomationTemplateKey)}
            >
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {templateKeys.map((key) => (
                  <SelectItem key={key} value={key}>
                    {key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <Button className="min-h-11" onClick={saveTemplate}>
            Save template
          </Button>
        </div>
        <Textarea
          value={templateDraft}
          maxLength={500}
          onChange={(event) => setTemplateDraft(event.target.value)}
          aria-label="Message template text"
          className="min-h-24"
        />
        <p className="text-xs text-muted-foreground">
          Available placeholders include {"{property}"}, {"{unit}"}, {"{amount}"}, {"{days}"}, and{" "}
          {"{period}"}.
        </p>
      </section>

      <section className="surface space-y-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Bot className="size-5 text-primary" aria-hidden />
          <div>
            <h2 className="font-bold text-primary-deep">Generated invoices</h2>
            <p className="text-sm text-muted-foreground">
              {state.invoices.length} monthly invoice{state.invoices.length === 1 ? "" : "s"}{" "}
              prepared.
            </p>
          </div>
        </div>
        {state.invoices.length === 0 ? (
          <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
            Invoices will appear when the demo clock reaches the first day of a month.
          </p>
        ) : (
          <ul className="divide-y">
            {state.invoices.slice(0, 12).map((invoice) => {
              const unit = units.find((item) => item.id === invoice.unitId);
              return (
                <li
                  key={invoice.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <span className="font-medium">
                    {unit?.tenant ?? "Tenant"} · {unit?.property} · {unit?.unit} · {invoice.period}
                  </span>
                  <span className="figure font-semibold">
                    {formatUGX(invoice.total)}
                    <span className="block text-right text-xs font-normal text-muted-foreground">
                      {formatUGX(invoice.rent)} rent + {formatUGX(invoice.carryForward)} carried +{" "}
                      {formatUGX(invoice.utilities)} utilities
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="surface space-y-4 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Clock3 className="size-5 text-primary" aria-hidden />
          <div>
            <h2 className="font-bold text-primary-deep">Autopilot activity</h2>
            <p className="text-sm text-muted-foreground">
              {state.taskRuns.length} automated action{state.taskRuns.length === 1 ? "" : "s"}{" "}
              recorded · last tick{" "}
              {state.lastTickAt
                ? new Date(state.lastTickAt).toLocaleString("en-UG", { timeZone: "Africa/Kampala" })
                : "not run yet"}
              .
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">
            Property
            <Select value={activityProperty} onValueChange={setActivityProperty}>
              <SelectTrigger aria-label="Filter activity by property" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="*">All properties</SelectItem>
                {properties.map((property) => (
                  <SelectItem key={property} value={property}>
                    {property}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Task type
            <Select value={activityKind} onValueChange={setActivityKind}>
              <SelectTrigger aria-label="Filter activity by task type" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="*">All task types</SelectItem>
                {jobDefinitions.map((definition) => (
                  <SelectItem key={definition.kind} value={definition.kind}>
                    {definition.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
        {activityRuns.length === 0 ? (
          <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
            No automated actions match these filters yet. Run due tasks or advance the demo clock.
          </p>
        ) : (
          <ul className="divide-y">
            {activityRuns.map((run) => {
              const statusLabel =
                run.status === "succeeded"
                  ? "Completed"
                  : run.status === "failed"
                    ? "Failed"
                    : "Skipped";
              return (
                <li key={run.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        {jobDefinitions.find((item) => item.kind === run.kind)?.label} ·{" "}
                        {run.property}
                        {run.tenantName ? ` · ${run.tenantName}` : ""}
                        {run.demoSample && (
                          <span className="ml-2 rounded-full bg-blue-100 px-2 py-1 text-[0.65rem] font-semibold text-blue-800">
                            Sample
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(run.finishedAt).toLocaleString("en-UG", {
                          timeZone: "Africa/Kampala",
                        })}
                      </p>
                    </div>
                    <span
                      className={`inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold ${run.status === "succeeded" ? "bg-green-100 text-green-800" : run.status === "failed" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}
                    >
                      {run.status === "succeeded" ? (
                        <Check aria-hidden className="size-4" />
                      ) : run.status === "failed" ? (
                        <AlertTriangle aria-hidden className="size-4" />
                      ) : (
                        <Clock3 aria-hidden className="size-4" />
                      )}
                      {statusLabel}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{run.result}</p>
                  <p className="text-xs font-medium text-muted-foreground">
                    Outcome: {run.outcome}
                  </p>
                  <details className="text-sm">
                    <summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">
                      Why did this happen?
                    </summary>
                    <p className="max-w-3xl pb-2 text-muted-foreground">
                      {run.rule ?? automationRuleForJob({ kind: run.kind, payload: {} })}
                    </p>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {state.deadLetters.length > 0 && (
        <section className="surface space-y-3 p-4 sm:p-5">
          <h2 className="font-bold text-destructive">
            Dead-letter tasks · {state.deadLetters.length}
          </h2>
          {state.deadLetters.map((entry) => (
            <div
              key={entry.job.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 p-3"
            >
              <div>
                <p className="font-semibold">
                  {entry.job.kind} · {entry.job.property}
                </p>
                <p className="text-sm text-muted-foreground">{entry.reason}</p>
              </div>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => resetDeadLetter(entry.job.id)}
              >
                <RotateCcw aria-hidden /> Retry task
              </Button>
            </div>
          ))}
        </section>
      )}
      <div className="sr-only" aria-live="polite">
        {running ? "Automation tasks are running." : "Automation is idle."}
      </div>
    </div>
  );
}

function templateForJob(job: ScheduledJob): AutomationTemplateKey | null {
  if (job.kind === "rent-reminder") {
    const stage = String(job.payload["stage"] ?? "");
    if (stage === "due-2") return "rentDue2";
    if (stage === "due-today") return "rentDueToday";
    if (stage.startsWith("overdue-")) return "rentOverdue";
    return "rentDue7";
  }
  const kind = job.kind;
  const keys: Partial<Record<AutomationKind, AutomationTemplateKey>> = {
    "rent-reminder": "rentDue7",
    "payment-receipt": "receiptReady",
    "tenant-statement": "monthlyStatement",
    "owner-report": "ownerReport",
    "lease-ending-alert": "leaseEnding",
    "rent-review-draft": "rentReview",
    "vacancy-waitlist-notice": "vacancyNotice",
    "maintenance-acknowledgement": "maintenanceAcknowledged",
    "maintenance-sla-nudge": "maintenanceNudge",
    "maintenance-resolution-check": "resolutionCheck",
    "deposit-refund-reminder": "depositRefund",
    "daily-digest": "dailyDigest",
  };
  return keys[kind] ?? null;
}

function notificationEventFor(job: ScheduledJob) {
  const kind = job.kind;
  if (kind === "rent-reminder" && String(job.payload["stage"] ?? "").startsWith("overdue-")) {
    return "rent-overdue" as const;
  }
  if (kind === "rent-reminder") return "rent-due-soon" as const;
  if (kind === "payment-receipt") return "payment-received" as const;
  if (kind.startsWith("maintenance")) return "repair-update" as const;
  if (kind === "deposit-refund-reminder") return "refund-update" as const;
  if (kind === "lease-ending-alert" || kind === "tenant-statement")
    return "tenancy-ending" as const;
  return "notice-response" as const;
}

function computeCarryForward(
  unit: Unit,
  startDate: string | undefined,
  openingBalance: number,
  ledger: LedgerEntry[],
  currentPeriod: string,
) {
  if (!startDate) return openingBalance;
  let total = openingBalance;
  let period = startDate.slice(0, 7);
  let months = 0;
  while (period < currentPeriod && months < 36) {
    total += Math.max(0, unit.rent - getUnitPeriodCredit(unit, ledger, period));
    period = addRentPeriodMonths(period, 1);
    months += 1;
  }
  return total;
}

function interpolate(template: string, values: Record<string, string>) {
  return template.replace(
    /\{([a-zA-Z]+)\}/g,
    (placeholder, key: string) => values[key] ?? placeholder,
  );
}

function parseLeaseEnd(
  label: string,
): Pick<AutomationUnit, "leaseEndDate"> | Record<string, never> {
  const match = /^([A-Za-z]{3})\s+(\d{4})$/.exec(label.trim());
  if (!match) return {};
  const month = new Date(`${match[1]} 1, ${match[2]}`).getMonth();
  const year = Number(match[2]);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return {
    leaseEndDate: `${year}-${String(month + 1).padStart(2, "0")}-${String(last).padStart(2, "0")}`,
  };
}

function addGeneratedInvoices(state: AutopilotState, runs: TaskRun[], now: Date) {
  const runIds = new Set(
    runs
      .filter((run) => run.kind === "rent-invoice" && run.status === "succeeded")
      .map((run) => run.jobId),
  );
  const generated = state.queue
    .filter((job) => runIds.has(job.id))
    .flatMap((job) => {
      const existing = state.invoices.some((invoice) => invoice.id === job.id);
      if (existing || !job.unitId) return [];
      const rent = Number(job.payload["rent"] ?? 0);
      const carryForward = Number(job.payload["carryForward"] ?? 0);
      const utilities = Number(job.payload["utilities"] ?? 0);
      return [
        {
          id: job.id,
          unitId: job.unitId,
          period: String(job.payload["period"] ?? ""),
          rent,
          carryForward,
          utilities,
          total: rent + carryForward + utilities,
          createdAt: now.toISOString(),
        },
      ];
    });
  return { ...state, invoices: [...generated, ...state.invoices] };
}

function atSafeDemoHour(date: Date) {
  const localHour = new Date(date.getTime() + 3 * 60 * 60 * 1000).getUTCHours();
  if (localHour >= 21 || localHour < 7) {
    const localDate = new Date(date.getTime() + 3 * 60 * 60 * 1000);
    if (localHour >= 21) localDate.setUTCDate(localDate.getUTCDate() + 1);
    localDate.setUTCHours(7, 0, 0, 0);
    return new Date(localDate.getTime() - 3 * 60 * 60 * 1000);
  }
  return date;
}
