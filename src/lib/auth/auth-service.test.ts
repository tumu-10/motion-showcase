import { afterEach, describe, expect, it, vi } from "vitest";
import { authService, AuthServiceError, normalizeAuthPhone } from "@/lib/auth/auth-service";

describe("mock authentication service", () => {
  afterEach(async () => {
    vi.useRealTimers();
    await authService.logout();
  });

  it("normalizes Ugandan mobile numbers with 07xx and 7xx prefixes", () => {
    expect(normalizeAuthPhone("0772 123 456")).toBe("+256772123456");
    expect(normalizeAuthPhone("772123456")).toBe("+256772123456");
    expect(normalizeAuthPhone("+256 772 123 456")).toBe("+256772123456");
    expect(normalizeAuthPhone("0712 123 456")).toBeNull();
  });

  it("requires a tenant invite and verifies the demo code before setting a PIN", async () => {
    const phone = "+256772654321";
    await expect(authService.prepareSignup(phone, "tenant")).rejects.toMatchObject({
      code: "inviteRequired",
    });

    await authService.prepareSignup(phone, "tenant", "KOL-101");
    await authService.requestCode(phone);
    await authService.verifyCode(phone, "123456");
    await expect(authService.setPin("1234")).rejects.toMatchObject({ code: "weakPin" });
    await expect(authService.setPin("7777")).rejects.toMatchObject({ code: "weakPin" });

    const session = await authService.setPin("5728");
    expect(session).toMatchObject({ phone, role: "tenant" });
  });

  it("locks a code challenge after five failed attempts", async () => {
    const phone = "+256773111222";
    await authService.requestCode(phone);

    for (let attempt = 1; attempt < 5; attempt += 1) {
      await expect(authService.verifyCode(phone, "000000")).rejects.toMatchObject({
        code: "wrongCode",
      });
    }

    await expect(authService.verifyCode(phone, "000000")).rejects.toMatchObject({
      code: "codeLocked",
    });
    await expect(authService.requestCode(phone)).rejects.toMatchObject({
      code: "codeLocked",
    });
  });

  it("locks a returning account after five wrong PINs", async () => {
    const phone = "+256774111222";
    await authService.prepareSignup(phone, "landlord");
    await authService.requestCode(phone);
    await authService.verifyCode(phone, "123456");
    await authService.setPin("5729");

    for (let attempt = 1; attempt < 5; attempt += 1) {
      await expect(authService.loginWithPin(phone, "0000")).rejects.toMatchObject({
        code: "wrongPin",
      });
    }

    await expect(authService.loginWithPin(phone, "0000")).rejects.toMatchObject({
      code: "pinLocked",
    });
    await expect(authService.loginWithPin(phone, "5729")).rejects.toMatchObject({
      code: "pinLocked",
    });
  });

  it("releases a PIN lock after 15 minutes", async () => {
    const phone = "+256774111223";
    await authService.prepareSignup(phone, "landlord");
    await authService.requestCode(phone);
    await authService.verifyCode(phone, "123456");
    await authService.setPin("5729");

    vi.useFakeTimers();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(authService.loginWithPin(phone, "0000")).rejects.toBeInstanceOf(
        AuthServiceError,
      );
    }

    await expect(authService.loginWithPin(phone, "5729")).rejects.toMatchObject({
      code: "pinLocked",
    });
    vi.advanceTimersByTime(15 * 60 * 1000);
    await expect(authService.loginWithPin(phone, "5729")).resolves.toMatchObject({
      phone,
      role: "landlord",
    });
  });

  it("requests and accepts a code before changing a phone number", async () => {
    await authService.loginWithPin("+256700000002", "2468");
    const newPhone = "+256775222333";
    await authService.requestCode(newPhone);
    await authService.verifyCode(newPhone, "123456");
    const updated = await authService.updatePhone(newPhone);
    expect(updated.phone).toBe(newPhone);
  });

  it("creates an eight-character, single-unit invite that expires after 14 days", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-01T10:00:00.000Z"));
    const code = authService.createInvite({
      landlordName: "Patricia Auma",
      propertyName: "Kololo Heights",
      unitName: "Flat 3B",
      tenancyId: "tenancy-test",
    });

    expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
    expect(authService.getInvite(code)).toMatchObject({
      tenancyId: "tenancy-test",
      expiresAt: "2026-03-15T10:00:00.000Z",
    });
    vi.advanceTimersByTime(14 * 24 * 60 * 60 * 1000);
    expect(authService.getInvite(code)).toBeNull();
  });

  it("locks a tenant invite after five invalid attempts for one hour", () => {
    vi.useFakeTimers();
    const code = authService.createInvite({
      landlordName: "Patricia Auma",
      propertyName: "Kololo Heights",
      unitName: "Flat 3C",
      tenancyId: "tenancy-lock-test",
    });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      authService.recordInvalidInviteAttempt(code);
    }
    expect(authService.getInvite(code)).toBeNull();
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(authService.getInvite(code)).not.toBeNull();
  });

  it("binds a redeemed invite to its tenancy and prevents using it again", async () => {
    const code = authService.createInvite({
      landlordName: "Patricia Auma",
      propertyName: "Kololo Heights",
      unitName: "Flat 3D",
      tenancyId: "tenancy-single-use",
    });
    const phone = "+256775123456";
    await authService.prepareSignup(phone, "tenant", code);
    await authService.requestCode(phone);
    await authService.verifyCode(phone, "123456");
    const session = await authService.setPin("5728");

    expect(session.linkedInvite).toMatchObject({ tenancyId: "tenancy-single-use", code });
    expect(authService.getInvite(code)).toBeNull();
  });

  it("joins a caretaker through a role-specific invite and immediately revokes the session", async () => {
    const caretakerId = "caretaker-auth-revoke-test";
    const code = authService.createInvite({
      landlordName: "Patricia Auma",
      propertyName: "Kololo Heights",
      unitName: "Caretaker access",
      role: "caretaker",
      caretakerId,
    });
    const phone = "+256775987654";
    await authService.prepareSignup(phone, "caretaker", code);
    await authService.requestCode(phone);
    await authService.verifyCode(phone, "123456");
    const session = await authService.setPin("5728");

    expect(session).toMatchObject({ role: "caretaker", caretakerId });
    authService.revokeCaretakerAccess(caretakerId);
    expect(authService.getSession()).toBeNull();
    await expect(authService.loginWithPin(phone, "5728")).rejects.toMatchObject({
      code: "wrongPin",
    });
  });
});
