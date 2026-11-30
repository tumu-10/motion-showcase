import { automationTemplateStrings, type AutomationLocale } from "@/lib/automation-strings";
import {
  MAX_ANNUAL_RENT_INCREASE_PCT,
  RENT_INCREASE_INTERVAL_MONTHS,
  RENT_INCREASE_NOTICE_DAYS,
} from "@/lib/legal";
import { CARETAKER_RESOLUTION_SLA_HOURS } from "@/lib/caretaker";

export type AutomationMode = "Auto" | "Ask me first" | "Off";
export type AutomationKind =
  | "rent-invoice"
  | "rent-reminder"
  | "payment-receipt"
  | "tenant-statement"
  | "owner-report"
  | "payment-reconciliation"
  | "overdue-notice-draft"
  | "lease-ending-alert"
  | "rent-review-draft"
  | "vacancy-listing"
  | "vacancy-waitlist-notice"
  | "maintenance-acknowledgement"
  | "maintenance-sla-nudge"
  | "maintenance-resolution-check"
  | "deposit-refund-reminder"
  | "daily-digest";

export type JobDefinition = {
  kind: AutomationKind;
  label: string;
  description: string;
  defaultMode: AutomationMode;
  legalOrFinancial: boolean;
};

export const jobDefinitions: JobDefinition[] = [
  {
    kind: "rent-invoice",
    label: "Monthly rent invoices",
    description: "Generate rent invoices with utilities and carried balances.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "rent-reminder",
    label: "Rent reminders",
    description: "Send staged rent reminders and stop when payment is matched.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "payment-receipt",
    label: "Payment receipts",
    description: "Prepare and send a receipt after a confirmed payment.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "tenant-statement",
    label: "Tenant statements",
    description: "Prepare monthly tenant statements.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "owner-report",
    label: "Owner reports",
    description: "Prepare the monthly collection, expense, occupancy and arrears report.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "payment-reconciliation",
    label: "Payment reconciliation",
    description: "Match incoming payments to invoices; unmatched items need review.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "overdue-notice-draft",
    label: "14-day overdue notice drafts",
    description:
      "Draft a notice for landlord approval; never send an eviction notice automatically.",
    defaultMode: "Ask me first",
    legalOrFinancial: true,
  },
  {
    kind: "lease-ending-alert",
    label: "Lease ending alerts",
    description: "Alert the landlord when a lease is 60 days from ending.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "rent-review-draft",
    label: "Rent review drafts",
    description: "Prepare a capped rent-review notice for approval after the eligible period.",
    defaultMode: "Ask me first",
    legalOrFinancial: true,
  },
  {
    kind: "vacancy-listing",
    label: "Vacancy listing drafts",
    description: "Prepare a listing when a unit becomes vacant.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "vacancy-waitlist-notice",
    label: "Vacancy notifications",
    description: "Notify recent applicants and the waitlist about a vacancy.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "maintenance-acknowledgement",
    label: "Complaint acknowledgement",
    description: "Acknowledge new complaints and route them to the assigned caretaker.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "maintenance-sla-nudge",
    label: "Maintenance SLA nudges",
    description:
      "Nudge the caretaker and landlord before a response or resolution target is missed.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "maintenance-resolution-check",
    label: "Resolution confirmation",
    description: "Ask the tenant to confirm a reported repair is resolved.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
  {
    kind: "deposit-refund-reminder",
    label: "Deposit refund reminders",
    description: "Remind the landlord to review a held deposit after move-out.",
    defaultMode: "Ask me first",
    legalOrFinancial: true,
  },
  {
    kind: "daily-digest",
    label: "Daily digest",
    description: "Summarize reminders, payment matches, and items awaiting approval.",
    defaultMode: "Auto",
    legalOrFinancial: false,
  },
];

export type ScheduledJob = {
  id: string;
  kind: AutomationKind;
  landlordId: string;
  property: string;
  unitId?: string;
  tenantId?: string;
  tenantName?: string;
  runAt: string;
  idempotencyKey: string;
  payload: Record<string, string | number | boolean | null>;
  automationMode?: AutomationMode;
  demoSample?: boolean;
  status: "queued" | "awaiting-approval" | "completed" | "failed" | "skipped";
  attempts: number;
  maxAttempts: number;
};

export type TaskRun = {
  id: string;
  jobId: string;
  idempotencyKey: string;
  kind: AutomationKind;
  actor: "Propatiz Autopilot";
  landlordId: string;
  property: string;
  unitId?: string;
  tenantName?: string;
  startedAt: string;
  finishedAt: string;
  attempt: number;
  result: string;
  outcome: string;
  automationMode?: AutomationMode;
  rule?: string;
  demoSample?: boolean;
  status: "succeeded" | "skipped" | "failed";
  nextAttemptAt?: string;
};

export type DeadLetterJob = {
  job: ScheduledJob;
  failedAt: string;
  reason: string;
};

export type AutomationApproval = {
  id: string;
  jobId: string;
  kind: AutomationKind;
  property: string;
  tenantName?: string;
  summary: string;
  createdAt: string;
  demoSample?: boolean;
  status: "pending" | "approved" | "rejected";
  decidedAt?: string;
};

export type TenantAutomationPreference = {
  unitId: string;
  inApp: boolean;
  sms: boolean;
  whatsapp: boolean;
  optedOut: boolean;
};

export type AutopilotState = {
  paused: boolean;
  landlordId: string;
  modes: Record<string, Partial<Record<AutomationKind, AutomationMode>>>;
  queue: ScheduledJob[];
  taskRuns: TaskRun[];
  deadLetters: DeadLetterJob[];
  approvals: AutomationApproval[];
  invoices: Array<{
    id: string;
    unitId: string;
    period: string;
    rent: number;
    carryForward: number;
    utilities: number;
    total: number;
    createdAt: string;
  }>;
  preferences: TenantAutomationPreference[];
  templates: Record<string, string>;
  locale: AutomationLocale;
  utilityCharges: Record<string, number>;
  lastTickAt: string | null;
  tourCompleted?: boolean;
};

export type AutomationUnit = {
  id: string;
  property: string;
  unit: string;
  tenant: string | null;
  tenantId?: string;
  phone?: string;
  rent: number;
  dueDay?: number;
  carryForwardBalance: number;
  balanceOwed: number;
  utilities: number;
  currentPeriodPaid: boolean;
  leaseEndDate?: string;
  lastRentIncreaseDate?: string;
  vacantSince?: string;
  depositRefundDueAt?: string;
  expenseTotal?: number;
  occupancyCount?: number;
  unitCount?: number;
};

export type AutomationPayment = {
  id: string;
  unitId: string;
  tenant: string;
  amount: number;
  status: "Confirmed" | "Pending" | "Failed";
  receivedAt: string;
  period: string;
  reference: string;
  matched?: boolean;
};

export type AutomationComplaint = {
  id: string;
  unitId: string;
  property: string;
  tenant: string;
  title: string;
  urgency: "Low" | "Normal" | "Urgent";
  stage: "submitted" | "assigned" | "in-progress" | "resolved";
  reportedAt: string;
  resolvedAt?: string;
  firstResponseAt?: string;
  tenantConfirmed?: boolean;
};

export type AutomationContext = {
  landlordId: string;
  landlordName: string;
  units: AutomationUnit[];
  payments: AutomationPayment[];
  complaints: AutomationComplaint[];
  caretakerByProperty?: Record<string, string>;
  now: Date;
};

export type JobExecution = {
  result: string;
  outcome: string;
};

export type JobExecutor = (job: ScheduledJob) => JobExecution;

export const initialAutopilotState = (landlordId = "ll1"): AutopilotState => ({
  paused: false,
  landlordId,
  modes: {},
  queue: [],
  taskRuns: [],
  deadLetters: [],
  approvals: [],
  invoices: [],
  preferences: [],
  templates: {},
  locale: "en",
  utilityCharges: {},
  lastTickAt: null,
  tourCompleted: false,
});

export function getAutomationTemplate(state: AutopilotState, key: string, locale = state.locale) {
  const saved = state.templates[`${locale}.${key}`];
  if (saved !== undefined) return saved;
  const localized = automationTemplateStrings[locale] as Record<string, string>;
  const english = automationTemplateStrings.en as Record<string, string>;
  return localized[key] ?? english[key] ?? "";
}

export function setAutomationTemplate(
  state: AutopilotState,
  key: string,
  value: string,
  locale = state.locale,
): AutopilotState {
  if (!Object.hasOwn(automationTemplateStrings.en, key)) {
    throw new Error("Choose a supported message template.");
  }
  if (value.trim().length === 0 || value.length > 500) {
    throw new Error("Templates must contain 1 to 500 characters.");
  }
  return {
    ...state,
    templates: { ...state.templates, [`${locale}.${key}`]: value },
  };
}

export function getAutomationMode(
  state: AutopilotState,
  kind: AutomationKind,
  property = "*",
): AutomationMode {
  const definition = jobDefinitions.find((item) => item.kind === kind);
  if (!definition) throw new Error(`Unknown automation kind: ${kind}`);
  return state.modes[property]?.[kind] ?? state.modes["*"]?.[kind] ?? definition.defaultMode;
}

export function setAutomationMode(
  state: AutopilotState,
  scope: string,
  kind: AutomationKind,
  mode: AutomationMode,
): AutopilotState {
  if (!jobDefinitions.some((item) => item.kind === kind)) {
    throw new Error(`Unknown automation kind: ${kind}`);
  }
  if (!["Auto", "Ask me first", "Off"].includes(mode)) {
    throw new Error("Choose Auto, Ask me first, or Off.");
  }
  return {
    ...state,
    modes: {
      ...state.modes,
      [scope]: { ...state.modes[scope], [kind]: mode },
    },
  };
}

export function enqueueJobs(
  state: AutopilotState,
  candidates: ScheduledJob[],
  now = new Date(),
): AutopilotState {
  let next = state;
  const knownKeys = new Set([
    ...state.queue.map((job) => job.idempotencyKey),
    ...state.taskRuns.map((run) => run.idempotencyKey),
    ...state.deadLetters.map((entry) => entry.job.idempotencyKey),
  ]);
  for (const candidate of candidates) {
    if (knownKeys.has(candidate.idempotencyKey)) continue;
    knownKeys.add(candidate.idempotencyKey);
    const mode =
      candidate.kind === "payment-reconciliation" && candidate.payload["suggestedUnitId"] === null
        ? "Ask me first"
        : getAutomationMode(next, candidate.kind, candidate.property);
    if (mode === "Off") continue;
    const candidateWithMode = { ...candidate, automationMode: mode };
    if (mode === "Ask me first") {
      const approval: AutomationApproval = {
        id: `approval:${candidateWithMode.idempotencyKey}`,
        jobId: candidateWithMode.id,
        kind: candidateWithMode.kind,
        property: candidateWithMode.property,
        ...(candidateWithMode.tenantName ? { tenantName: candidateWithMode.tenantName } : {}),
        summary: summarizeJob(candidateWithMode),
        createdAt: now.toISOString(),
        status: "pending",
      };
      next = {
        ...next,
        approvals: [approval, ...next.approvals],
        queue: [{ ...candidateWithMode, status: "awaiting-approval" }, ...next.queue],
      };
      continue;
    }
    next = { ...next, queue: [{ ...candidateWithMode, status: "queued" }, ...next.queue] };
  }
  return next;
}

export function approveAutomationJob(
  state: AutopilotState,
  approvalId: string,
  approved: boolean,
  now = new Date(),
): AutopilotState {
  const approval = state.approvals.find((item) => item.id === approvalId);
  if (!approval || approval.status !== "pending") {
    throw new Error("This approval is no longer waiting for a decision.");
  }
  const job = state.queue.find((item) => item.id === approval.jobId);
  if (!job || job.status !== "awaiting-approval") {
    throw new Error("The approval task is no longer available.");
  }
  return {
    ...state,
    queue: state.queue.map((item) =>
      item.id === job.id ? { ...item, status: approved ? "queued" : "skipped" } : item,
    ),
    approvals: state.approvals.map((item) =>
      item.id === approvalId
        ? {
            ...item,
            status: approved ? "approved" : "rejected",
            decidedAt: now.toISOString(),
          }
        : item,
    ),
  };
}

export function isQuietHours(now: Date) {
  const localHour = new Date(now.getTime() + 3 * 60 * 60 * 1000).getUTCHours();
  return localHour >= 21 || localHour < 7;
}

export function nextAllowedMessageTime(now: Date) {
  const kampala = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (kampala.getUTCHours() >= 21) kampala.setUTCDate(kampala.getUTCDate() + 1);
  kampala.setUTCHours(7, 0, 0, 0);
  return new Date(kampala.getTime() - 3 * 60 * 60 * 1000);
}

export function processDueJobs(
  state: AutopilotState,
  now: Date,
  execute: JobExecutor,
  shouldStop: (job: ScheduledJob) => boolean = () => false,
): AutopilotState {
  if (state.paused) return { ...state, lastTickAt: now.toISOString() };
  let next = {
    ...state,
    queue: [...state.queue],
    taskRuns: [...state.taskRuns],
    deadLetters: [...state.deadLetters],
  };
  const dueJobs = next.queue
    .filter((job) => job.status === "queued" && new Date(job.runAt).getTime() <= now.getTime())
    .sort((left, right) => jobPriority(left.kind) - jobPriority(right.kind));

  for (const job of dueJobs) {
    if (job.kind === "rent-reminder" && shouldStop(job)) {
      next = completeJob(
        next,
        job,
        now,
        "Payment was matched before the reminder was sent.",
        "reminder stopped",
        "skipped",
      );
      continue;
    }
    if (isMessageJob(job.kind) && isQuietHours(now)) {
      next.queue = next.queue.map((item) =>
        item.id === job.id ? { ...item, runAt: nextAllowedMessageTime(now).toISOString() } : item,
      );
      continue;
    }
    try {
      const result = execute(job);
      next = completeJob(next, job, now, result.result, result.outcome, "succeeded");
    } catch (error) {
      const attempts = job.attempts + 1;
      const reason = error instanceof Error ? error.message : "The automation task failed.";
      if (attempts >= job.maxAttempts) {
        const deadLetterJob = { ...job, attempts, status: "failed" as const };
        next.queue = next.queue.filter((item) => item.id !== job.id);
        next.deadLetters.unshift({ job: deadLetterJob, failedAt: now.toISOString(), reason });
        next.taskRuns.unshift(
          makeRun(deadLetterJob, now, attempts, reason, "needs attention", "failed"),
        );
      } else {
        const retryAt = new Date(now.getTime() + retryDelayMs(attempts));
        const retryJob = { ...job, attempts, runAt: retryAt.toISOString() };
        next.queue = next.queue.map((item) => (item.id === job.id ? retryJob : item));
        next.taskRuns.unshift({
          ...makeRun(retryJob, now, attempts, reason, "retry scheduled", "failed"),
          nextAttemptAt: retryAt.toISOString(),
        });
      }
    }
  }
  next.lastTickAt = now.toISOString();
  return next;
}

function completeJob(
  state: AutopilotState,
  job: ScheduledJob,
  now: Date,
  result: string,
  outcome: string,
  status: TaskRun["status"],
): AutopilotState {
  return {
    ...state,
    queue: state.queue.map((item) =>
      item.id === job.id
        ? { ...item, status: status === "succeeded" ? "completed" : status }
        : item,
    ),
    taskRuns: [makeRun(job, now, job.attempts + 1, result, outcome, status), ...state.taskRuns],
  };
}

function makeRun(
  job: ScheduledJob,
  now: Date,
  attempt: number,
  result: string,
  outcome: string,
  status: TaskRun["status"],
): TaskRun {
  return {
    id: `run:${job.id}:${attempt}`,
    jobId: job.id,
    idempotencyKey: job.idempotencyKey,
    kind: job.kind,
    actor: "Propatiz Autopilot",
    landlordId: job.landlordId,
    property: job.property,
    ...(job.unitId ? { unitId: job.unitId } : {}),
    ...(job.tenantName ? { tenantName: job.tenantName } : {}),
    startedAt: now.toISOString(),
    finishedAt: now.toISOString(),
    attempt,
    result,
    outcome,
    automationMode: job.automationMode ?? "Auto",
    rule: automationRuleForJob(job),
    status,
  };
}

export function automationRuleForJob(job: Pick<ScheduledJob, "kind" | "payload">) {
  const stage = String(job.payload["stage"] ?? "");
  switch (job.kind) {
    case "rent-invoice":
      return "Monthly rent schedule; include utilities and carried-forward balance.";
    case "rent-reminder":
      if (stage === "due-today")
        return "Rent is due today and the current period is not fully paid.";
      if (stage.startsWith("due-")) {
        return `Rent reminder scheduled for ${stage.replace("due-", "")} days before the rent due date.`;
      }
      if (stage.startsWith("overdue-")) {
        return `Rent reminder scheduled ${stage.replace("overdue-", "")} days after the rent due date while rent remains unpaid.`;
      }
      return "The current rent period is not fully paid.";
    case "payment-receipt":
      return "A confirmed rent payment was recorded; prepare its receipt.";
    case "tenant-statement":
      return "Monthly statement schedule for the prior rent period.";
    case "owner-report":
      return "Monthly owner report schedule for the prior rent period.";
    case "payment-reconciliation":
      return typeof job.payload["suggestedUnitId"] === "string"
        ? "A pending payment had one matching tenant and unit by the recorded tenant name and amount."
        : "A pending payment had no unique tenant-and-unit match, so it was placed in the landlord review queue.";
    case "overdue-notice-draft":
      return "Rent remained unpaid 14 days after the due date; prepare a draft for landlord review only.";
    case "lease-ending-alert":
      return "The recorded lease end date is 60 days away.";
    case "rent-review-draft":
      return `The recorded rent increase date reached the ${RENT_INCREASE_INTERVAL_MONTHS}-month review interval; prepare a capped draft with ${RENT_INCREASE_NOTICE_DAYS} days' notice.`;
    case "vacancy-listing":
      return "A unit is marked vacant; prepare a listing draft.";
    case "vacancy-waitlist-notice":
      return "A unit is marked vacant; notify eligible recent applicants or the waitlist.";
    case "maintenance-acknowledgement":
      return "A new complaint was submitted; acknowledge it and route it to the assigned caretaker.";
    case "maintenance-sla-nudge":
      return `The complaint is approaching its ${String(job.payload["target"] ?? "response or resolution")} service target.`;
    case "maintenance-resolution-check":
      return "A complaint was marked resolved but tenant confirmation is still missing.";
    case "deposit-refund-reminder":
      return "A tenancy has moved out and the deposit refund review deadline is due.";
    case "daily-digest":
      return "Daily landlord digest schedule after 6pm Kampala time.";
  }
}

function retryDelayMs(attempt: number) {
  const delays = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
  return delays[Math.min(attempt - 1, delays.length - 1)]!;
}

function jobPriority(kind: AutomationKind) {
  if (kind === "payment-reconciliation") return 0;
  if (kind === "rent-reminder") return 1;
  if (kind === "daily-digest") return 100;
  return 10;
}

function isMessageJob(kind: AutomationKind) {
  return [
    "rent-reminder",
    "payment-receipt",
    "tenant-statement",
    "owner-report",
    "vacancy-waitlist-notice",
    "maintenance-acknowledgement",
    "maintenance-sla-nudge",
    "maintenance-resolution-check",
    "deposit-refund-reminder",
    "daily-digest",
  ].includes(kind);
}

function summarizeJob(job: ScheduledJob) {
  const unit = job.payload["unit"] ?? job.property;
  const type = jobDefinitions.find((definition) => definition.kind === job.kind)?.label ?? job.kind;
  return `${type} · ${job.property}${job.unitId ? ` · ${String(unit)}` : ""}${job.tenantName ? ` · ${job.tenantName}` : ""}`;
}

export function buildDueJobs(context: AutomationContext): ScheduledJob[] {
  const { now } = context;
  const today = localDate(now);
  const period = `${today.slice(0, 7)}`;
  const jobs: ScheduledJob[] = [];
  const add = (
    kind: AutomationKind,
    key: string,
    property: string,
    payload: ScheduledJob["payload"],
    unit?: AutomationUnit,
    runAt = now,
  ) => {
    jobs.push({
      id: `job:${key}`,
      kind,
      landlordId: context.landlordId,
      property,
      ...(unit
        ? {
            unitId: unit.id,
            ...(unit.tenant ? { tenantName: unit.tenant } : {}),
          }
        : {}),
      ...(unit?.tenantId ? { tenantId: unit.tenantId } : {}),
      runAt: runAt.toISOString(),
      idempotencyKey: key,
      payload,
      status: "queued",
      attempts: 0,
      maxAttempts: 5,
    });
  };

  for (const unit of context.units) {
    if (unit.tenant) {
      const dueDate = dueDateFor(now, unit.dueDay ?? 1);
      const daysUntilDue = Math.round((dueDate.getTime() - midnight(now).getTime()) / 86_400_000);
      const daysOverdue = -daysUntilDue;
      const currentPeriodPaid = unit.currentPeriodPaid;

      if (Number(today.slice(8)) === 1) {
        add(
          "rent-invoice",
          `invoice:${unit.id}:${period}`,
          unit.property,
          {
            period,
            rent: unit.rent,
            carryForward: Math.max(0, unit.carryForwardBalance),
            utilities: Math.max(0, unit.utilities),
          },
          unit,
        );
      }
      if (!currentPeriodPaid && [7, 2, 0].includes(daysUntilDue)) {
        add(
          "rent-reminder",
          `reminder:${unit.id}:${period}:due-${daysUntilDue}`,
          unit.property,
          {
            unit: unit.unit,
            period,
            stage: daysUntilDue === 0 ? "due-today" : `due-${daysUntilDue}`,
            amount: Math.max(unit.rent, unit.balanceOwed),
            days: daysUntilDue,
          },
          unit,
        );
      }
      if (!currentPeriodPaid && [1, 3, 7, 14].includes(daysOverdue)) {
        add(
          "rent-reminder",
          `reminder:${unit.id}:${period}:overdue-${daysOverdue}`,
          unit.property,
          {
            unit: unit.unit,
            period,
            stage: `overdue-${daysOverdue}`,
            amount: Math.max(unit.rent, unit.balanceOwed),
            days: daysOverdue,
          },
          unit,
        );
      }
      if (!currentPeriodPaid && daysOverdue === 14) {
        add(
          "overdue-notice-draft",
          `overdue-notice:${unit.id}:${period}`,
          unit.property,
          {
            unit: unit.unit,
            period,
            balance: unit.balanceOwed,
            action: "draft-only",
            draftText: `Draft for landlord review only (not an eviction notice): ${unit.tenant} at ${unit.property}, unit ${unit.unit}, has a recorded outstanding balance of UGX ${unit.balanceOwed.toLocaleString("en-UG")} for ${period}. Please review the balance and contact the tenant to discuss payment or correct any records before deciding what to send.`,
          },
          unit,
        );
      }
      if (unit.leaseEndDate && daysBetween(today, unit.leaseEndDate) === 60) {
        add(
          "lease-ending-alert",
          `lease-ending:${unit.id}:${unit.leaseEndDate}`,
          unit.property,
          {
            unit: unit.unit,
            leaseEndDate: unit.leaseEndDate,
            days: 60,
          },
          unit,
        );
      }
      if (unit.lastRentIncreaseDate) {
        const eligibleAt = addMonths(unit.lastRentIncreaseDate, RENT_INCREASE_INTERVAL_MONTHS);
        const noticeDraftAt = addDays(eligibleAt, -RENT_INCREASE_NOTICE_DAYS);
        if (today === noticeDraftAt) {
          add(
            "rent-review-draft",
            `rent-review:${unit.id}:${eligibleAt}`,
            unit.property,
            {
              unit: unit.unit,
              eligibleAt,
              capPercent: MAX_ANNUAL_RENT_INCREASE_PCT,
              maxRent: Math.round(unit.rent * (1 + MAX_ANNUAL_RENT_INCREASE_PCT / 100)),
              action: "draft-only",
              draftText: `Draft for landlord review only: rent for ${unit.property}, unit ${unit.unit}, may be reviewed from ${eligibleAt}. The demo cap is ${MAX_ANNUAL_RENT_INCREASE_PCT}% (up to UGX ${Math.round(unit.rent * (1 + MAX_ANNUAL_RENT_INCREASE_PCT / 100)).toLocaleString("en-UG")}). Confirm the tenancy terms and applicable notice requirements before sending.`,
            },
            unit,
          );
        }
      }
      if (Number(today.slice(8)) === 1) {
        add(
          "tenant-statement",
          `statement:${unit.id}:${previousPeriod(period)}`,
          unit.property,
          {
            unit: unit.unit,
            period: previousPeriod(period),
            paid: context.payments
              .filter(
                (payment) =>
                  payment.unitId === unit.id &&
                  payment.status === "Confirmed" &&
                  payment.period === previousPeriod(period),
              )
              .reduce((sum, payment) => sum + payment.amount, 0),
            outstanding: unit.carryForwardBalance,
          },
          unit,
        );
      }
      if (unit.depositRefundDueAt && daysBetween(unit.depositRefundDueAt, today) >= 0) {
        add(
          "deposit-refund-reminder",
          `deposit-refund:${unit.id}:${unit.depositRefundDueAt}`,
          unit.property,
          {
            unit: unit.unit,
            dueAt: unit.depositRefundDueAt,
            action: "remind-only",
            draftText: `Reminder for landlord review: the deposit refund for ${unit.property}, unit ${unit.unit}, is due for review. Review the final statement and any agreed deductions; no refund will be issued automatically.`,
          },
          unit,
        );
      }
    } else if (unit.vacantSince && unit.vacantSince <= today) {
      add(
        "vacancy-listing",
        `vacancy-listing:${unit.id}:${today}`,
        unit.property,
        {
          unit: unit.unit,
          action: "draft-listing",
        },
        unit,
      );
      add(
        "vacancy-waitlist-notice",
        `vacancy-notice:${unit.id}:${today}`,
        unit.property,
        {
          unit: unit.unit,
          action: "notify-waitlist",
        },
        unit,
      );
    }
  }

  for (const payment of context.payments) {
    if (payment.status === "Confirmed") {
      add(
        "payment-receipt",
        `receipt:${payment.id}`,
        propertyForUnit(context, payment.unitId),
        {
          paymentId: payment.id,
          amount: payment.amount,
          reference: payment.reference,
          period: payment.period,
        },
        context.units.find((unit) => unit.id === payment.unitId),
      );
    } else if (payment.status === "Pending") {
      const possibleMatches = context.units.filter(
        (unit) =>
          unit.tenant === payment.tenant && payment.amount > 0 && payment.amount <= unit.rent,
      );
      const suggestedUnitId = possibleMatches.length === 1 ? possibleMatches[0]!.id : null;
      add(
        "payment-reconciliation",
        `reconcile:${payment.id}`,
        propertyForUnit(context, payment.unitId),
        {
          paymentId: payment.id,
          amount: payment.amount,
          reference: payment.reference,
          period: payment.period,
          suggestedUnitId,
          action: "suggest-match",
        },
        context.units.find((unit) => unit.id === payment.unitId),
      );
    }
  }

  const prev = previousPeriod(period);
  if (Number(today.slice(8)) === 1) {
    const properties = [...new Set(context.units.map((unit) => unit.property))];
    for (const property of properties) {
      const propertyUnits = context.units.filter((unit) => unit.property === property);
      add("owner-report", `owner-report:${property}:${prev}`, property, {
        period: prev,
        collected: context.payments
          .filter(
            (payment) =>
              payment.status === "Confirmed" &&
              payment.period === prev &&
              propertyForUnit(context, payment.unitId) === property,
          )
          .reduce((sum, payment) => sum + payment.amount, 0),
        outstanding: propertyUnits.reduce((sum, unit) => sum + unit.carryForwardBalance, 0),
        expenses: propertyUnits.reduce((sum, unit) => sum + (unit.expenseTotal ?? 0), 0),
        occupied: propertyUnits.filter((unit) => !!unit.tenant).length,
        totalUnits: propertyUnits.length,
      });
    }
  }

  for (const complaint of context.complaints) {
    if (complaint.stage === "submitted") {
      add(
        "maintenance-acknowledgement",
        `complaint-ack:${complaint.id}`,
        complaint.property,
        {
          complaintId: complaint.id,
          complaint: complaint.title,
          caretaker: context.caretakerByProperty?.[complaint.property] ?? "",
        },
        context.units.find((unit) => unit.id === complaint.unitId),
      );
    }
    const reportedAt = new Date(complaint.reportedAt);
    if (!complaint.firstResponseAt && now.getTime() >= reportedAt.getTime() + 20 * 60 * 60_000) {
      add(
        "maintenance-sla-nudge",
        `complaint-first-response-nudge:${complaint.id}`,
        complaint.property,
        {
          complaintId: complaint.id,
          complaint: complaint.title,
          target: "first response within 24 hours",
          caretaker: context.caretakerByProperty?.[complaint.property] ?? "",
        },
        context.units.find((unit) => unit.id === complaint.unitId),
        new Date(reportedAt.getTime() + 20 * 60 * 60_000),
      );
    }
    const priority = complaint.urgency.toLowerCase() as keyof typeof CARETAKER_RESOLUTION_SLA_HOURS;
    const resolutionHours = CARETAKER_RESOLUTION_SLA_HOURS[priority];
    if (
      complaint.stage !== "resolved" &&
      resolutionHours &&
      now.getTime() >= reportedAt.getTime() + Math.max(0, resolutionHours - 4) * 60 * 60_000
    ) {
      add(
        "maintenance-sla-nudge",
        `complaint-resolution-nudge:${complaint.id}`,
        complaint.property,
        {
          complaintId: complaint.id,
          complaint: complaint.title,
          target: `${resolutionHours}-hour ${priority} resolution target`,
          caretaker: context.caretakerByProperty?.[complaint.property] ?? "",
        },
        context.units.find((unit) => unit.id === complaint.unitId),
        new Date(reportedAt.getTime() + Math.max(0, resolutionHours - 4) * 60 * 60_000),
      );
    }
    if (complaint.stage === "resolved" && complaint.resolvedAt && !complaint.tenantConfirmed) {
      add(
        "maintenance-resolution-check",
        `complaint-resolution-check:${complaint.id}`,
        complaint.property,
        {
          complaintId: complaint.id,
          complaint: complaint.title,
        },
        context.units.find((unit) => unit.id === complaint.unitId),
      );
    }
  }

  const kampalaHour = new Date(now.getTime() + 3 * 60 * 60 * 1000).getUTCHours();
  if (kampalaHour >= 18) {
    add("daily-digest", `daily-digest:${context.landlordId}:${today}`, "*", {
      reminders: 0,
      matches: 0,
      approvals: 0,
    });
  }
  return jobs;
}

export function defaultTenantPreference(unitId: string): TenantAutomationPreference {
  return { unitId, inApp: true, sms: false, whatsapp: false, optedOut: false };
}

export function shouldSendToTenant(
  preference: TenantAutomationPreference,
  channel: "inApp" | "sms" | "whatsapp",
) {
  return !preference.optedOut && preference[channel];
}

function propertyForUnit(context: AutomationContext, unitId: string) {
  return context.units.find((unit) => unit.id === unitId)?.property ?? "Unassigned";
}

function localDate(date: Date) {
  const kampala = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return `${kampala.getUTCFullYear()}-${String(kampala.getUTCMonth() + 1).padStart(2, "0")}-${String(kampala.getUTCDate()).padStart(2, "0")}`;
}

function midnight(date: Date) {
  const kampala = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(kampala.getUTCFullYear(), kampala.getUTCMonth(), kampala.getUTCDate()));
}

function dueDateFor(date: Date, dueDay: number) {
  const local = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const day = Math.min(
    dueDay,
    new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate(),
  );
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), day));
}

function daysBetween(from: string, to: string) {
  return Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

function addDays(date: string, days: number) {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function addMonths(date: string, months: number) {
  const parsed = new Date(`${date}T00:00:00Z`);
  const day = parsed.getUTCDate();
  parsed.setUTCDate(1);
  parsed.setUTCMonth(parsed.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, 0),
  ).getUTCDate();
  parsed.setUTCDate(Math.min(day, lastDay));
  return parsed.toISOString().slice(0, 10);
}

function previousPeriod(period: string) {
  const date = new Date(`${period}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

export function automationOutcome(job: ScheduledJob): JobExecution {
  const unit = String(job.payload["unit"] ?? "");
  const label =
    jobDefinitions.find((definition) => definition.kind === job.kind)?.label ?? job.kind;
  switch (job.kind) {
    case "rent-invoice":
      return {
        result: `Generated invoice for UGX ${Number(job.payload["rent"] ?? 0).toLocaleString("en-UG")} rent, UGX ${Number(job.payload["carryForward"] ?? 0).toLocaleString("en-UG")} carried forward, and UGX ${Number(job.payload["utilities"] ?? 0).toLocaleString("en-UG")} utilities.`,
        outcome: "invoice generated",
      };
    case "rent-reminder":
      return {
        result: `Queued the ${String(job.payload["stage"] ?? "rent")} reminder for ${unit}.`,
        outcome: "reminder delivered",
      };
    case "payment-receipt":
      return {
        result: `Prepared payment receipt ${String(job.payload["reference"] ?? "")}.`,
        outcome: "receipt sent",
      };
    case "tenant-statement":
      return {
        result: `Prepared the ${String(job.payload["period"] ?? "")} statement for ${unit}: UGX ${Number(job.payload["paid"] ?? 0).toLocaleString("en-UG")} paid, UGX ${Number(job.payload["outstanding"] ?? 0).toLocaleString("en-UG")} outstanding.`,
        outcome: "statement delivered",
      };
    case "owner-report":
      return {
        result: `Prepared owner report: UGX ${Number(job.payload["collected"] ?? 0).toLocaleString("en-UG")} collected, UGX ${Number(job.payload["outstanding"] ?? 0).toLocaleString("en-UG")} outstanding, UGX ${Number(job.payload["expenses"] ?? 0).toLocaleString("en-UG")} expenses, ${Number(job.payload["occupied"] ?? 0)}/${Number(job.payload["totalUnits"] ?? 0)} occupied.`,
        outcome: "owner report delivered",
      };
    case "payment-reconciliation":
      return {
        result: `Suggested a match for payment ${String(job.payload["reference"] ?? "")}; confirm the match in the review queue.`,
        outcome: "match suggested",
      };
    case "overdue-notice-draft":
      return {
        result: `Drafted an overdue rent notice for landlord review only. It was not sent.\n${String(job.payload["draftText"] ?? "")}`,
        outcome: "approval required",
      };
    case "lease-ending-alert":
      return {
        result: `Lease ending alert prepared for ${unit}.`,
        outcome: "lease alert delivered",
      };
    case "rent-review-draft":
      return {
        result: `Prepared a rent review draft capped at ${Number(job.payload["capPercent"] ?? MAX_ANNUAL_RENT_INCREASE_PCT)}%. It was not sent.\n${String(job.payload["draftText"] ?? "")}`,
        outcome: "approval required",
      };
    case "vacancy-listing":
      return {
        result: `Prepared a draft listing for vacant unit ${unit}.`,
        outcome: "listing drafted",
      };
    case "vacancy-waitlist-notice":
      return {
        result: `Queued a vacancy notification for recent applicants and the waitlist at ${job.property}.`,
        outcome: "vacancy notice delivered",
      };
    case "maintenance-acknowledgement":
      return {
        result: `Acknowledged "${String(job.payload["complaint"] ?? "maintenance request")}" and routed it to ${String(job.payload["caretaker"] || "the property manager")}.`,
        outcome: "complaint acknowledged",
      };
    case "maintenance-sla-nudge":
      return {
        result: `Sent an SLA nudge for "${String(job.payload["complaint"] ?? "maintenance request")}".`,
        outcome: "SLA nudge delivered",
      };
    case "maintenance-resolution-check":
      return {
        result: `Asked the tenant to confirm resolution of "${String(job.payload["complaint"] ?? "maintenance request")}".`,
        outcome: "resolution confirmation requested",
      };
    case "deposit-refund-reminder":
      return {
        result: `Reminded the landlord to review the deposit for ${unit}. No refund was made.`,
        outcome: "refund review reminder delivered",
      };
    case "daily-digest":
      return {
        result: `Daily summary: ${Number(job.payload["reminders"] ?? 0)} reminders, ${Number(job.payload["matches"] ?? 0)} matches, ${Number(job.payload["approvals"] ?? 0)} approvals needed.`,
        outcome: "daily digest delivered",
      };
    default: {
      const exhaustive: never = job.kind;
      throw new Error(`No executor for ${String(exhaustive)} (${label}).`);
    }
  }
}
