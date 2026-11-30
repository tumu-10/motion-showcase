import {
  initialAutopilotState,
  jobDefinitions,
  type AutopilotState,
  type AutomationApproval,
  type AutomationKind,
  type AutomationMode,
  type DeadLetterJob,
  type ScheduledJob,
  type TaskRun,
  type TenantAutomationPreference,
} from "@/lib/jobs";

const storageKey = "propatiz-demo-autopilot-state";
const automationKinds = new Set(jobDefinitions.map((definition) => definition.kind));
const modes = new Set<AutomationMode>(["Auto", "Ask me first", "Off"]);

export function readAutopilotState(landlordId = "ll1"): AutopilotState {
  if (typeof localStorage === "undefined") return initialAutopilotState(landlordId);
  const saved = localStorage.getItem(`${storageKey}:${landlordId}`);
  if (!saved) return initialAutopilotState(landlordId);
  let value: unknown;
  try {
    value = JSON.parse(saved) as unknown;
  } catch {
    throw new Error("Saved automation data is damaged. Clear it before running tasks.");
  }
  if (!isAutopilotState(value)) throw new Error("Saved automation data has an invalid shape.");
  return { ...value, landlordId, tourCompleted: value.tourCompleted === true };
}

export function writeAutopilotState(state: AutopilotState) {
  if (typeof localStorage === "undefined") {
    throw new Error("Automation state can only be saved in the browser demo.");
  }
  localStorage.setItem(`${storageKey}:${state.landlordId}`, JSON.stringify(state));
}

function isAutopilotState(value: unknown): value is AutopilotState {
  if (!isRecord(value)) return false;
  return (
    typeof value["paused"] === "boolean" &&
    isRecord(value["modes"]) &&
    Object.values(value["modes"]).every(
      (settings) =>
        isRecord(settings) &&
        Object.entries(settings).every(
          ([kind, mode]) =>
            automationKinds.has(kind as AutomationKind) && modes.has(mode as AutomationMode),
        ),
    ) &&
    Array.isArray(value["queue"]) &&
    value["queue"].every(isScheduledJob) &&
    Array.isArray(value["taskRuns"]) &&
    value["taskRuns"].every(isTaskRun) &&
    Array.isArray(value["deadLetters"]) &&
    value["deadLetters"].every(isDeadLetter) &&
    Array.isArray(value["approvals"]) &&
    value["approvals"].every(isApproval) &&
    Array.isArray(value["invoices"]) &&
    value["invoices"].every(isInvoice) &&
    Array.isArray(value["preferences"]) &&
    value["preferences"].every(isPreference) &&
    isRecord(value["templates"]) &&
    Object.values(value["templates"]).every((template) => typeof template === "string") &&
    (value["locale"] === "en" || value["locale"] === "lg") &&
    isRecord(value["utilityCharges"]) &&
    Object.values(value["utilityCharges"]).every(
      (amount) => typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0,
    ) &&
    (value["lastTickAt"] === null || typeof value["lastTickAt"] === "string") &&
    (value["tourCompleted"] === undefined || typeof value["tourCompleted"] === "boolean")
  );
}

function isScheduledJob(value: unknown): value is ScheduledJob {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    isAutomationKind(value["kind"]) &&
    typeof value["landlordId"] === "string" &&
    typeof value["property"] === "string" &&
    typeof value["runAt"] === "string" &&
    typeof value["idempotencyKey"] === "string" &&
    isRecord(value["payload"]) &&
    (value["automationMode"] === undefined ||
      modes.has(value["automationMode"] as AutomationMode)) &&
    (value["demoSample"] === undefined || typeof value["demoSample"] === "boolean") &&
    Object.values(value["payload"]).every(
      (item) => item === null || ["string", "number", "boolean"].includes(typeof item),
    ) &&
    ["queued", "awaiting-approval", "completed", "failed", "skipped"].includes(
      String(value["status"]),
    ) &&
    Number.isInteger(value["attempts"]) &&
    Number.isInteger(value["maxAttempts"])
  );
}

function isTaskRun(value: unknown): value is TaskRun {
  return (
    isRecord(value) &&
    typeof value["id"] === "string" &&
    typeof value["jobId"] === "string" &&
    typeof value["idempotencyKey"] === "string" &&
    isAutomationKind(value["kind"]) &&
    value["actor"] === "Propatiz Autopilot" &&
    typeof value["landlordId"] === "string" &&
    typeof value["property"] === "string" &&
    typeof value["startedAt"] === "string" &&
    typeof value["finishedAt"] === "string" &&
    Number.isInteger(value["attempt"]) &&
    typeof value["result"] === "string" &&
    typeof value["outcome"] === "string" &&
    (value["automationMode"] === undefined ||
      modes.has(value["automationMode"] as AutomationMode)) &&
    (value["rule"] === undefined || typeof value["rule"] === "string") &&
    (value["demoSample"] === undefined || typeof value["demoSample"] === "boolean") &&
    ["succeeded", "skipped", "failed"].includes(String(value["status"]))
  );
}

function isDeadLetter(value: unknown): value is DeadLetterJob {
  return (
    isRecord(value) &&
    isScheduledJob(value["job"]) &&
    typeof value["failedAt"] === "string" &&
    typeof value["reason"] === "string"
  );
}

function isApproval(value: unknown): value is AutomationApproval {
  return (
    isRecord(value) &&
    typeof value["id"] === "string" &&
    typeof value["jobId"] === "string" &&
    isAutomationKind(value["kind"]) &&
    typeof value["property"] === "string" &&
    typeof value["summary"] === "string" &&
    typeof value["createdAt"] === "string" &&
    (value["demoSample"] === undefined || typeof value["demoSample"] === "boolean") &&
    ["pending", "approved", "rejected"].includes(String(value["status"]))
  );
}

function isInvoice(value: unknown) {
  return (
    isRecord(value) &&
    typeof value["id"] === "string" &&
    typeof value["unitId"] === "string" &&
    typeof value["period"] === "string" &&
    ["rent", "carryForward", "utilities", "total"].every(
      (key) => typeof value[key] === "number" && Number.isSafeInteger(value[key]),
    ) &&
    typeof value["createdAt"] === "string"
  );
}

function isPreference(value: unknown): value is TenantAutomationPreference {
  return (
    isRecord(value) &&
    typeof value["unitId"] === "string" &&
    typeof value["inApp"] === "boolean" &&
    typeof value["sms"] === "boolean" &&
    typeof value["whatsapp"] === "boolean" &&
    typeof value["optedOut"] === "boolean"
  );
}

function isAutomationKind(value: unknown): value is AutomationKind {
  return typeof value === "string" && automationKinds.has(value as AutomationKind);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
