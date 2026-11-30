import { BadgeCheck, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { RentScoreApplication, RentScoreConsent } from "@/lib/rent-demo";

export function RentScoreApplicantsView({
  landlordName,
  applications,
  consents,
  onViewScore,
}: {
  landlordName: string;
  applications: RentScoreApplication[];
  consents: RentScoreConsent[];
  onViewScore: (application: RentScoreApplication) => void;
}) {
  const [openApplicationId, setOpenApplicationId] = useState<string | null>(null);

  return (
    <main className="space-y-5">
      <header>
        <p className="text-sm text-muted-foreground">Applicant privacy</p>
        <h1 className="text-2xl font-bold text-primary-deep">Rent Score applications</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Only applicants who explicitly opted in can share their score summary. Application
          requests without consent do not reveal scores or payment records.
        </p>
      </header>
      {applications.length === 0 ? (
        <section className="surface p-5 text-sm text-muted-foreground">
          No viewing applications have been received.
        </section>
      ) : (
        <ul className="space-y-3">
          {applications.map((application) => {
            const consent = consents.find(
              (item) =>
                item.applicationId === application.id &&
                item.tenancyId === application.tenancyId &&
                !item.revokedAt,
            );
            const shared = !!consent && !!application.scoreSnapshot;
            const expanded = openApplicationId === application.id && shared;
            return (
              <li key={application.id} className="surface space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold">{application.tenantName}</h2>
                    <p className="text-sm text-muted-foreground">
                      {application.listingId} ·{" "}
                      {new Date(application.createdAt).toLocaleDateString("en-UG")}
                    </p>
                    <p className="mt-1 text-sm">
                      {shared ? "Tenant consent recorded" : "Rent Score not shared"}
                    </p>
                  </div>
                  {shared ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      aria-expanded={expanded}
                      onClick={() => {
                        if (!expanded) onViewScore(application);
                        setOpenApplicationId(expanded ? null : application.id);
                      }}
                    >
                      <ShieldCheck size={16} aria-hidden />
                      {expanded ? "Hide Rent Score" : "View Rent Score"}
                    </Button>
                  ) : (
                    <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-sm text-muted-foreground">
                      <ShieldCheck size={16} aria-hidden /> Private
                    </span>
                  )}
                </div>
                {expanded && application.scoreSnapshot && (
                  <section
                    className="rounded-lg border border-border p-3"
                    aria-label="Shared Rent Score"
                  >
                    <p className="flex items-center gap-2 font-semibold">
                      <BadgeCheck size={16} aria-hidden />
                      {application.scoreSnapshot.band === "Not enough history"
                        ? "Not enough history"
                        : `${application.scoreSnapshot.score} · ${application.scoreSnapshot.band}`}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {application.scoreSnapshot.monthsOfHistory} months of history ·{" "}
                      {application.scoreSnapshot.onTimeRate === null
                        ? "No recorded due payments"
                        : `${Math.round(application.scoreSnapshot.onTimeRate * 100)}% on time`}
                    </p>
                    <ul className="mt-2 list-inside list-disc space-y-1 text-sm">
                      {application.scoreSnapshot.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Rent Score is based on payments recorded in Propatiz. It is not a bank credit
                      score.
                    </p>
                  </section>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        You are viewing as {landlordName}. Score access should only be used to assess a current
        tenancy or an application made to you.
      </p>
    </main>
  );
}
