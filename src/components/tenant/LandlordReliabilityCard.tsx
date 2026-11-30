import { BadgeCheck, CircleAlert, Clock3, ShieldCheck } from "lucide-react";
import type { Landlord } from "@/lib/sample-data";

export function LandlordReliabilityCard({
  landlord,
  compact = false,
}: {
  landlord: Landlord;
  compact?: boolean;
}) {
  const verified = landlord.verification === "Verified";
  const suspended = landlord.verification === "Suspended";
  const verificationLabel = verified
    ? "Verified landlord"
    : suspended
      ? "Landlord suspended"
      : "Verification pending";

  return (
    <section
      className={`rounded-xl border border-border bg-card ${compact ? "p-3" : "p-4"}`}
      aria-label={`Reliability details for ${landlord.name}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${
            verified
              ? "bg-success-soft text-success-ink"
              : suspended
                ? "bg-destructive-soft text-destructive-ink"
                : "bg-warning-soft text-warning-ink"
          }`}
        >
          {verified ? <BadgeCheck size={16} aria-hidden /> : <CircleAlert size={16} aria-hidden />}
          {verificationLabel}
        </span>
        <span className="text-xs text-muted-foreground">Sample indicators</span>
      </div>
      <ul
        className={`grid gap-2 text-sm text-muted-foreground ${compact ? "mt-2" : "mt-3 sm:grid-cols-3"}`}
      >
        <li className="flex items-center gap-2">
          <ShieldCheck size={16} aria-hidden />
          {landlord.idVerified ? "ID verified" : "ID not verified"}
        </li>
        <li className="flex items-center gap-2">
          <BadgeCheck size={16} aria-hidden />
          {landlord.depositReturnsCompleted ?? 0} deposit returns completed
        </li>
        <li className="flex items-center gap-2">
          <Clock3 size={16} aria-hidden />
          {landlord.averageComplaintResponseHours === null ||
          landlord.averageComplaintResponseHours === undefined
            ? "Complaint response time not recorded"
            : `Average complaint response: ${landlord.averageComplaintResponseHours} hours`}
        </li>
      </ul>
    </section>
  );
}
