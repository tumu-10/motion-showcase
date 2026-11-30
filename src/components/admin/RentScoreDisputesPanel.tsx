import { BadgeCheck, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RentScoreDispute } from "@/lib/rent-demo";

export function RentScoreDisputesPanel({
  disputes,
  onResolve,
}: {
  disputes: RentScoreDispute[];
  onResolve: (id: string, outcome: "upheld" | "rejected") => void;
}) {
  const pending = disputes.filter((dispute) => dispute.status === "pending");
  const resolved = disputes.filter((dispute) => dispute.status !== "pending");

  return (
    <main className="space-y-5">
      <header>
        <p className="text-sm text-muted-foreground">Admin review queue</p>
        <h1 className="text-2xl font-bold text-primary-deep">Rent Score disputes</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Records under review are excluded from Rent Scores until resolved. Uphold a dispute to
          keep the record excluded, or reject it to restore the record to scoring.
        </p>
      </header>
      {pending.length === 0 ? (
        <section className="surface p-5 text-sm text-muted-foreground">
          No Rent Score disputes are waiting for review.
        </section>
      ) : (
        <ul className="space-y-3">
          {pending.map((dispute) => (
            <li key={dispute.id} className="surface space-y-3 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <CircleAlert className="mt-0.5 size-5 shrink-0 text-warning-ink" aria-hidden />
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{dispute.tenantName}</h2>
                  <p className="text-sm text-muted-foreground">
                    Rent period {dispute.recordLabel} · submitted{" "}
                    {new Date(dispute.createdAt).toLocaleString("en-UG")}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{dispute.reason}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="min-h-11"
                  onClick={() => onResolve(dispute.id, "upheld")}
                >
                  <BadgeCheck size={16} aria-hidden /> Uphold dispute
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => onResolve(dispute.id, "rejected")}
                >
                  Reject dispute
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {resolved.length > 0 && (
        <section className="surface p-4">
          <h2 className="font-semibold">Resolved disputes</h2>
          <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
            {resolved.map((dispute) => (
              <li key={dispute.id}>
                {dispute.tenantName} · {dispute.recordLabel} ·{" "}
                {dispute.status === "upheld" ? "Upheld; remains excluded" : "Rejected; included"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
