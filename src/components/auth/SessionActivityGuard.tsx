import { useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { authService } from "@/lib/auth/auth-service";

const SESSION_IDLE_MS = 30 * 60 * 1000;

export function SessionActivityGuard({ children }: { children: ReactNode }) {
  const navigate = useNavigate();

  useEffect(() => {
    const initial = authService.getSession();
    if (
      !initial ||
      (initial.role !== "landlord" && initial.role !== "admin" && initial.role !== "caretaker")
    )
      return;

    let timer: number;
    const expire = () => {
      void authService.logout().then(() =>
        navigate({
          to: "/login",
          search: { mode: "login", expired: true },
          state: (previous) => ({ ...previous, expiredPhone: initial.phone }),
          replace: true,
        }),
      );
    };
    const checkSession = () => {
      if (!authService.getSession()) expire();
    };
    const refresh = () => {
      if (!authService.getSession()) {
        expire();
        return;
      }
      authService.touchSession();
      window.clearTimeout(timer);
      timer = window.setTimeout(
        expire,
        Math.max(SESSION_IDLE_MS - (Date.now() - initial.lastActivityAt), 0),
      );
    };
    const activityEvents = ["pointerdown", "keydown", "touchstart", "mousemove", "wheel"];
    activityEvents.forEach((event) => window.addEventListener(event, refresh, { passive: true }));
    window.addEventListener("storage", checkSession);
    const sessionCheck = window.setInterval(checkSession, 2_000);
    timer = window.setTimeout(expire, SESSION_IDLE_MS);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(sessionCheck);
      window.removeEventListener("storage", checkSession);
      activityEvents.forEach((event) => window.removeEventListener(event, refresh));
    };
  }, [navigate]);

  return children;
}
