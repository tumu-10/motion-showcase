import { detectNetwork, normalizeUgPhone } from "@/lib/rent";
import { isDemoMode } from "@/lib/demo-mode";
import type { AuthErrorCode } from "./strings";

export type AuthRole = "tenant" | "landlord" | "admin" | "caretaker";
export type LandlordRole = "owner" | "manager";

export type AuthSession = {
  userId: string;
  phone: string;
  role: AuthRole;
  landlordStatus?: "in_progress" | "under_review" | "verified";
  adminStepVerified: boolean;
  lastActivityAt: number;
  linkedInvite?: InviteSummary | undefined;
  caretakerId?: string | undefined;
};

export type InviteSummary = {
  code: string;
  landlordName: string;
  propertyName: string;
  unitName: string;
  tenancyId?: string | undefined;
  role?: "tenant" | "caretaker" | undefined;
  caretakerId?: string | undefined;
  createdAt?: string | undefined;
  expiresAt?: string | undefined;
};

export type LandlordOnboarding = {
  currentStep: number;
  name: string;
  role: LandlordRole | "";
  propertyName: string;
  unitCount: string;
  idFileName: string;
  proofFileName: string;
  payoutMethod: "mobile-money" | "bank" | "";
  payoutName: string;
  payoutPhone: string;
  bankName: string;
  bankAccountNumber: string;
  status: "in_progress" | "under_review";
};

export type LandlordOnboardingFiles = {
  idFile: File | null;
  proofFile: File | null;
};

type MockUser = {
  id: string;
  phone: string;
  role: AuthRole;
  pin: string;
  landlordStatus?: AuthSession["landlordStatus"];
  linkedInvite?: InviteSummary | undefined;
  caretakerId?: string | undefined;
  disabled?: boolean | undefined;
};

export type AuthService = {
  requestCode(phone: string): Promise<{ returningUser: boolean }>;
  verifyCode(phone: string, code: string): Promise<{ returningUser: boolean }>;
  setPin(pin: string): Promise<AuthSession>;
  loginWithPin(phone: string, pin: string): Promise<AuthSession>;
  logout(): Promise<void>;
  getSession(): AuthSession | null;
  resetPin(phone: string): Promise<void>;
  hasAccount(phone: string): boolean;
  prepareSignup(phone: string, role: AuthRole, inviteCode?: string): Promise<void>;
  getInvite(code: string): InviteSummary | null;
  recordInvalidInviteAttempt(code: string): void;
  createInvite(invite: Omit<InviteSummary, "code" | "createdAt" | "expiresAt">): string;
  revokeInvite(code: string): void;
  unlinkTenant(tenancyId: string): void;
  revokeCaretakerAccess(caretakerId: string): void;
  verifyCurrentPin(pin: string): boolean;
  saveOnboarding(patch: Partial<LandlordOnboarding>): LandlordOnboarding;
  getOnboarding(): LandlordOnboarding;
  saveOnboardingFiles(patch: Partial<LandlordOnboardingFiles>): LandlordOnboardingFiles;
  getOnboardingFiles(): LandlordOnboardingFiles;
  finishOnboarding(): AuthSession;
  touchSession(): void;
  completeAdminVerification(): AuthSession;
  updatePhone(phone: string): Promise<AuthSession>;
  requestAccountDeletion(): Promise<void>;
};

export class AuthServiceError extends Error {
  constructor(public readonly code: AuthErrorCode) {
    super(code);
    this.name = "AuthServiceError";
  }
}

function readInviteAttempts() {
  if (typeof localStorage === "undefined") return {};
  const stored = localStorage.getItem(tenantInviteAttemptsKey);
  if (!stored) return {};
  const value: unknown = JSON.parse(stored);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Saved invite attempt limits have an invalid shape.");
  }
  const attempts = value as Record<string, unknown>;
  const result: Record<string, { count: number; lockedUntil: number }> = {};
  for (const [code, attempt] of Object.entries(attempts)) {
    const record = attempt as Record<string, unknown> | null;
    if (
      typeof record !== "object" ||
      record === null ||
      typeof record["count"] !== "number" ||
      typeof record["lockedUntil"] !== "number"
    ) {
      throw new Error("Saved invite attempt limits have an invalid shape.");
    }
    result[code] = { count: record["count"], lockedUntil: record["lockedUntil"] };
  }
  return result;
}

const LOCKOUT_MS = 15 * 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;
const RESEND_DELAY_MS = 30 * 1000;
const DEMO_CODE = "123456";
const EMPTY_ONBOARDING: LandlordOnboarding = {
  currentStep: 1,
  name: "",
  role: "",
  propertyName: "",
  unitCount: "",
  idFileName: "",
  proofFileName: "",
  payoutMethod: "",
  payoutName: "",
  payoutPhone: "",
  bankName: "",
  bankAccountNumber: "",
  status: "in_progress",
};

const demoInvites: Record<string, InviteSummary> = {
  "KOL-101": {
    code: "KOL-101",
    landlordName: "Patricia Auma",
    propertyName: "Kololo Heights",
    unitName: "Flat 3B",
  },
  "NTI-204": {
    code: "NTI-204",
    landlordName: "David Ssemanda",
    propertyName: "Ntinda Court",
    unitName: "Unit 204",
  },
};
const tenantInvitesStorageKey = "propatiz-demo-tenant-import-invites";
const tenantInviteAttemptsKey = "propatiz-demo-tenant-invite-attempts";
const caretakerRevocationsKey = "propatiz-demo-caretaker-revocations";
const registeredInvites = new Map<string, InviteSummary>();
const usedInviteCodes = new Set<string>();

function canonicalPhone(phone: string) {
  const digits = phone.replace(/[\s()-]/g, "");
  const input = /^7\d{8}$/.test(digits) ? `0${digits}` : digits;
  const local = normalizeUgPhone(input);
  if (!local || !detectNetwork(local)) throw new AuthServiceError("invalidPhone");
  return `+256${local.slice(1)}`;
}

function validatePin(pin: string) {
  if (!/^\d{4,6}$/.test(pin)) throw new AuthServiceError("invalidPin");
  if (/^(\d)\1+$/.test(pin) || ["1234", "12345", "123456", "4321", "654321"].includes(pin)) {
    throw new AuthServiceError("weakPin");
  }
}

function copySession(session: AuthSession | null) {
  return session ? { ...session } : null;
}

const demoUsers: MockUser[] = isDemoMode
  ? [
      {
        id: "demo-landlord",
        phone: "+256700000001",
        role: "landlord",
        pin: "2468",
        landlordStatus: "under_review",
      },
      { id: "demo-tenant", phone: "+256700000002", role: "tenant", pin: "2468" },
      { id: "demo-admin", phone: "+256700000003", role: "admin", pin: "2468" },
    ]
  : [];

export const authDemoAccounts = demoUsers.flatMap((user) => {
  if (user.role === "admin") return [];
  return [
    {
      phone: user.phone,
      role: user.role,
      pin: user.pin,
    },
  ];
});

function createMockAuthService(): AuthService {
  const users = new Map<string, MockUser>();
  const requests = new Map<string, { sentAt: number; expiresAt: number; attempts: number }>();
  const codeLocks = new Map<string, number>();
  const pinAttempts = new Map<string, number>();
  const pinLocks = new Map<string, number>();
  const pendingSignup = new Map<string, { role: AuthRole; invite?: InviteSummary }>();
  let verifiedPhone: string | null = null;
  let pinResetPhone: string | null = null;
  let session: AuthSession | null = null;
  let onboarding = { ...EMPTY_ONBOARDING };
  let onboardingFiles: LandlordOnboardingFiles = { idFile: null, proofFile: null };
  let accountDeletionRequested = false;

  for (const user of demoUsers) {
    users.set(user.phone, user);
  }
  for (const invite of readRegisteredInvites()) registeredInvites.set(invite.code, invite);

  function getLock(locks: Map<string, number>, phone: string, error: "codeLocked" | "pinLocked") {
    const until = locks.get(phone);
    if (!until) return;
    if (Date.now() >= until) {
      locks.delete(phone);
      return;
    }
    throw new AuthServiceError(error);
  }

  function createSession(user: MockUser): AuthSession {
    session = {
      userId: user.id,
      phone: user.phone,
      role: user.role,
      ...(user.role === "landlord" ? { landlordStatus: user.landlordStatus ?? "in_progress" } : {}),
      adminStepVerified: user.role !== "admin",
      lastActivityAt: Date.now(),
      ...(user.linkedInvite ? { linkedInvite: user.linkedInvite } : {}),
      ...(user.caretakerId ? { caretakerId: user.caretakerId } : {}),
    };
    return copySession(session)!;
  }

  async function requestCode(input: string) {
    const phone = canonicalPhone(input);
    getLock(codeLocks, phone, "codeLocked");
    const previous = requests.get(phone);
    if (previous && Date.now() - previous.sentAt < RESEND_DELAY_MS) {
      throw new AuthServiceError("waitToResend");
    }
    requests.set(phone, {
      sentAt: Date.now(),
      expiresAt: Date.now() + CODE_TTL_MS,
      attempts: previous?.attempts ?? 0,
    });
    return { returningUser: users.has(phone) };
  }

  return {
    requestCode,

    async verifyCode(input, code) {
      const phone = canonicalPhone(input);
      getLock(codeLocks, phone, "codeLocked");
      const request = requests.get(phone);
      if (!request || Date.now() > request.expiresAt) {
        throw new AuthServiceError("codeExpired");
      }
      if (!/^\d{6}$/.test(code) || code !== DEMO_CODE) {
        request.attempts += 1;
        if (request.attempts >= 5) {
          codeLocks.set(phone, Date.now() + LOCKOUT_MS);
          requests.delete(phone);
          throw new AuthServiceError("codeLocked");
        }
        throw new AuthServiceError("wrongCode");
      }
      verifiedPhone = phone;
      requests.delete(phone);
      return { returningUser: users.has(phone) };
    },

    async setPin(pin) {
      if (!verifiedPhone) throw new AuthServiceError("codeExpired");
      validatePin(pin);
      const phone = verifiedPhone;
      const user = users.get(phone);
      if (user && pinResetPhone === phone) {
        user.pin = pin;
        pinAttempts.delete(phone);
        pinLocks.delete(phone);
        pinResetPhone = null;
        pendingSignup.delete(phone);
        verifiedPhone = null;
        return createSession(user);
      }
      const signup = pendingSignup.get(phone);
      if (!signup) throw new AuthServiceError("inviteRequired");
      if (signup.role === "tenant" && !signup.invite) throw new AuthServiceError("inviteRequired");
      const created: MockUser = {
        id: `mock-${Date.now().toString(36)}`,
        phone,
        role: signup.role,
        pin,
        disabled: false,
        ...(signup.role === "landlord" ? { landlordStatus: "in_progress" as const } : {}),
        ...(signup.invite ? { linkedInvite: signup.invite } : {}),
        ...(signup.role === "caretaker" && signup.invite?.caretakerId
          ? { caretakerId: signup.invite.caretakerId }
          : {}),
      };
      users.set(phone, created);
      if (signup.invite) {
        usedInviteCodes.add(signup.invite.code);
        registeredInvites.delete(signup.invite.code);
        persistRegisteredInvites();
      }
      pendingSignup.delete(phone);
      verifiedPhone = null;
      onboarding = { ...EMPTY_ONBOARDING };
      return createSession(created);
    },

    async loginWithPin(input, pin) {
      const phone = canonicalPhone(input);
      getLock(pinLocks, phone, "pinLocked");
      const user = users.get(phone);
      if (!user || user.disabled || isCaretakerRevoked(user.caretakerId) || user.pin !== pin) {
        const attempts = (pinAttempts.get(phone) ?? 0) + 1;
        pinAttempts.set(phone, attempts);
        if (attempts >= 5) {
          pinLocks.set(phone, Date.now() + LOCKOUT_MS);
          pinAttempts.delete(phone);
          throw new AuthServiceError("pinLocked");
        }
        throw new AuthServiceError("wrongPin");
      }
      pinAttempts.delete(phone);
      pendingSignup.delete(phone);
      return createSession(user);
    },

    async logout() {
      session = null;
      verifiedPhone = null;
      pinResetPhone = null;
    },

    getSession() {
      if (
        session?.role === "caretaker" &&
        (session.caretakerId === undefined || isCaretakerRevoked(session.caretakerId))
      ) {
        session = null;
      }
      if (
        session &&
        (session.role === "landlord" || session.role === "admin") &&
        Date.now() - session.lastActivityAt >= 30 * 60 * 1000
      ) {
        session = null;
      }
      return copySession(session);
    },

    async resetPin(input) {
      const phone = canonicalPhone(input);
      if (!users.has(phone)) throw new AuthServiceError("noAccount");
      pinResetPhone = phone;
      await requestCode(phone);
    },

    hasAccount(input) {
      try {
        return users.has(canonicalPhone(input));
      } catch {
        return false;
      }
    },

    async prepareSignup(input, role, inviteCode) {
      const phone = canonicalPhone(input);
      if (role === "tenant" || role === "caretaker") {
        const invite = inviteCode ? this.getInvite(inviteCode) : null;
        if (!invite || (invite.role !== undefined && invite.role !== role)) {
          throw new AuthServiceError("inviteRequired");
        }
        pendingSignup.set(phone, { role, invite });
        return;
      }
      pendingSignup.set(phone, { role });
    },

    getInvite(code) {
      if (!isDemoMode) return null;
      const normalizedCode = code.trim().toUpperCase();
      if (usedInviteCodes.has(normalizedCode)) return null;
      const attempts = readInviteAttempts();
      if ((attempts[normalizedCode]?.lockedUntil ?? 0) > Date.now()) return null;
      const invite = registeredInvites.get(normalizedCode) ?? demoInvites[normalizedCode] ?? null;
      if (invite?.expiresAt && new Date(invite.expiresAt).getTime() <= Date.now()) return null;
      return invite;
    },

    recordInvalidInviteAttempt(code) {
      if (!isDemoMode) return;
      const normalizedCode = code.trim().toUpperCase();
      if (!normalizedCode) return;
      const attempts = readInviteAttempts();
      const current = attempts[normalizedCode] ?? { count: 0, lockedUntil: 0 };
      if (current.lockedUntil > Date.now()) return;
      const count = current.count + 1;
      attempts[normalizedCode] = {
        count: count >= 5 ? 0 : count,
        lockedUntil: count >= 5 ? Date.now() + 60 * 60 * 1000 : 0,
      };
      localStorage.setItem(tenantInviteAttemptsKey, JSON.stringify(attempts));
    },

    createInvite(invite) {
      if (!isDemoMode)
        throw new Error("Tenant invites are not available until the app is connected.");
      const code = createUniqueInviteCode();
      const saved: InviteSummary = {
        ...invite,
        code,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      };
      registeredInvites.set(code, saved);
      persistRegisteredInvites();
      return code;
    },

    revokeInvite(code) {
      const normalizedCode = code.trim().toUpperCase();
      if (!registeredInvites.delete(normalizedCode)) return;
      persistRegisteredInvites();
    },

    unlinkTenant(tenancyId) {
      for (const user of users.values()) {
        if (user.linkedInvite?.tenancyId === tenancyId) user.linkedInvite = undefined;
      }
      if (session?.linkedInvite?.tenancyId === tenancyId) session.linkedInvite = undefined;
    },

    revokeCaretakerAccess(caretakerId) {
      const revoked = readCaretakerRevocations();
      revoked.add(caretakerId);
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(caretakerRevocationsKey, JSON.stringify([...revoked]));
      }
      for (const user of users.values()) {
        if (user.caretakerId === caretakerId) user.disabled = true;
      }
      if (session?.caretakerId === caretakerId) session = null;
    },

    verifyCurrentPin(pin) {
      const current = this.getSession();
      if (!current) return false;
      return users.get(current.phone)?.pin === pin;
    },

    saveOnboarding(patch) {
      onboarding = { ...onboarding, ...patch };
      return { ...onboarding };
    },

    getOnboarding() {
      return { ...onboarding };
    },

    saveOnboardingFiles(patch) {
      onboardingFiles = { ...onboardingFiles, ...patch };
      return { ...onboardingFiles };
    },

    getOnboardingFiles() {
      return { ...onboardingFiles };
    },

    finishOnboarding() {
      if (!session || session.role !== "landlord") throw new AuthServiceError("sessionRequired");
      onboarding = { ...onboarding, status: "under_review", currentStep: 5 };
      session.landlordStatus = "under_review";
      return copySession(session)!;
    },

    touchSession() {
      if (session) session.lastActivityAt = Date.now();
    },

    completeAdminVerification() {
      if (!session || session.role !== "admin") throw new AuthServiceError("notAdmin");
      session.adminStepVerified = true;
      session.lastActivityAt = Date.now();
      return copySession(session)!;
    },

    async updatePhone(input) {
      const phone = canonicalPhone(input);
      if (!session || !verifiedPhone || verifiedPhone !== phone) {
        throw new AuthServiceError("codeExpired");
      }
      if (users.has(phone)) throw new AuthServiceError("phoneInUse");
      const user = users.get(session.phone);
      if (!user) throw new AuthServiceError("sessionRequired");
      users.delete(session.phone);
      user.phone = phone;
      users.set(phone, user);
      session.phone = phone;
      verifiedPhone = null;
      return copySession(session)!;
    },

    async requestAccountDeletion() {
      if (!session) throw new AuthServiceError("sessionRequired");
      accountDeletionRequested = true;
    },
  };
}

function createUniqueInviteCode() {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let code = "";
  do {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    code = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  } while (registeredInvites.has(code) || demoInvites[code] || usedInviteCodes.has(code));
  return code;
}

function readRegisteredInvites() {
  if (typeof localStorage === "undefined") return [];
  const stored = localStorage.getItem(tenantInvitesStorageKey);
  if (!stored) return [];
  const value: unknown = JSON.parse(stored);
  if (
    !Array.isArray(value) ||
    !value.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof item.code === "string" &&
        typeof item.landlordName === "string" &&
        typeof item.propertyName === "string" &&
        typeof item.unitName === "string",
    )
  ) {
    throw new Error("Saved tenant invites have an invalid shape.");
  }
  return value as InviteSummary[];
}

function persistRegisteredInvites() {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(tenantInvitesStorageKey, JSON.stringify([...registeredInvites.values()]));
}

function readCaretakerRevocations() {
  if (typeof localStorage === "undefined") return new Set<string>();
  const stored = localStorage.getItem(caretakerRevocationsKey);
  if (!stored) return new Set<string>();
  const value: unknown = JSON.parse(stored);
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error("Saved caretaker revocations have an invalid shape.");
  }
  return new Set(value);
}

function isCaretakerRevoked(caretakerId?: string) {
  return caretakerId ? readCaretakerRevocations().has(caretakerId) : false;
}

export const authService = createMockAuthService();

export function normalizeAuthPhone(phone: string) {
  try {
    return canonicalPhone(phone);
  } catch {
    return null;
  }
}

export function formatAuthPhone(phone: string) {
  const canonical = canonicalPhone(phone);
  return `+256 ${canonical.slice(4, 7)} ${canonical.slice(7, 10)} ${canonical.slice(10)}`;
}

export const authDemoCode = isDemoMode ? DEMO_CODE : null;
