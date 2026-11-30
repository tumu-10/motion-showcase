import { BadgeCheck, CircleAlert, Download, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { downloadCsv, printPdf } from "@/lib/documents";
import type { RentScoreHistory, RentScoreResult } from "@/lib/rent-score";

type RentScoreConsentView = {
  id: string;
  landlordName: string;
  consentedAt: string;
  revokedAt: string | null;
};

type RentScoreViewRecord = {
  landlordName: string;
  viewedAt: string;
};

type RentScoreDisputeRecord = {
  recordId: string;
  status: "pending" | "upheld" | "rejected";
  reason: string;
};

export function RentScorePanel({
  tenantName,
  result,
  history,
  consents,
  views,
  disputes,
  onRevokeConsent,
  onDispute,
}: {
  tenantName: string;
  result: RentScoreResult;
  history: RentScoreHistory;
  consents: RentScoreConsentView[];
  views: RentScoreViewRecord[];
  disputes: RentScoreDisputeRecord[];
  onRevokeConsent: (consentId: string) => void;
  onDispute: (recordId: string, recordLabel: string, reason: string) => void;
}) {
  const [disputeRecordId, setDisputeRecordId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const recentPayments = [...history.payments].reverse().slice(0, 12);
  const activeConsents = consents.filter((consent) => !consent.revokedAt);
  const tips =
    result.band === "Not enough history"
      ? ["Keep recording rent payments in Propatiz to build at least 3 months of history."]
      : [
          ...(result.metrics.onTimeRate !== null && result.metrics.onTimeRate < 1
            ? ["Paying at least 3 days before the due date can help improve your on-time record."]
            : []),
          ...(result.metrics.averageDaysLate !== null && result.metrics.averageDaysLate > 0
            ? ["Set a reminder a few days before rent is due to reduce late payments."]
            : []),
          ...(result.metrics.monthsOfHistory < 12
            ? ["A longer recorded rent history helps make the score more representative."]
            : []),
        ];

  function downloadPassport() {
    try {
      printPdf(
        "Rent Passport",
        [
          ["Tenant", tenantName],
          [
            "Rent Score",
            result.band === "Not enough history" ? "Not issued yet" : String(result.score),
          ],
          ["Band", result.band],
          ["Months of history", String(result.metrics.monthsOfHistory)],
          [
            "On-time rate",
            result.metrics.onTimeRate === null
              ? "No recorded due payments"
              : `${Math.round(result.metrics.onTimeRate * 100)}%`,
          ],
        ],
        "This passport shows score summary information only; it contains no individual payment details. Rent Score is based on payments recorded in Propatiz. It is not a bank credit score.",
      );
    } catch (error) {
      toast.error("Rent Passport could not be opened.", {
        description: error instanceof Error ? error.message : "Allow pop-ups and try again.",
      });
    }
  }

  function downloadRentData() {
    const rows: (string | number)[][] = [
      [
        "Rent period",
        "Due date",
        "Amount due (UGX)",
        "Paid date",
        "Amount paid (UGX)",
        "Record status",
      ],
      ...history.payments.map((payment) => [
        payment.id ?? "",
        payment.dueDate,
        payment.amountDue ?? "",
        payment.paidDate ?? "",
        payment.amountPaid ?? "",
        payment.disputed
          ? "Disputed; excluded pending review"
          : payment.paidDate
            ? "Paid"
            : "Unpaid",
      ]),
    ];
    downloadCsv("my-propatiz-rent-score-data.csv", rows);
  }

  function submitDispute(recordId: string, recordLabel: string) {
    if (!disputeReason.trim()) {
      toast.error("Add a short reason for the dispute.");
      return;
    }
    onDispute(recordId, recordLabel, disputeReason.trim());
    setDisputeRecordId(null);
    setDisputeReason("");
  }

  return (
    <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="rent-score-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="rent-score-title" className="flex items-center gap-2 font-bold">
            <ShieldCheck size={18} aria-hidden /> Your Rent Score
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Based only on your rent records in Propatiz.
          </p>
        </div>
        {result.band === "Not enough history" ? (
          <span className="inline-flex min-h-9 items-center rounded-full bg-muted px-3 text-sm font-semibold">
            Not enough history
          </span>
        ) : (
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-sm font-bold text-primary-deep">
            <BadgeCheck size={16} aria-hidden /> {result.score} · {result.band}
          </span>
        )}
      </header>

      <ul className="space-y-2 text-sm">
        {result.reasons.map((reason) => (
          <li key={reason} className="flex gap-2">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      {tips.length > 0 && (
        <div className="rounded-lg bg-secondary/60 p-3">
          <p className="text-sm font-semibold">Tips to improve</p>
          <ul className="mt-1 list-inside list-disc text-sm text-muted-foreground">
            {tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Rent Score is based on payments recorded in Propatiz. It is not a bank credit score.
      </p>
      <p className="text-xs text-muted-foreground">
        Privacy and consent requirements under Uganda&apos;s Data Protection and Privacy Act 2019
        should be confirmed with a lawyer before production use.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={downloadPassport}>
          <Download size={16} aria-hidden /> Download Rent Passport PDF
        </Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={downloadRentData}>
          <Download size={16} aria-hidden /> Download my Rent Score data
        </Button>
      </div>

      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer py-1 text-sm font-semibold">
          Payment records used for this score
        </summary>
        <div className="mt-3 space-y-3">
          {recentPayments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No due rent records are available.</p>
          ) : (
            <ul className="space-y-2">
              {recentPayments.map((payment) => {
                const id = payment.id ?? payment.dueDate;
                const dispute = disputes.find((item) => item.recordId === id);
                return (
                  <li key={id} className="rounded-lg bg-muted/50 p-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p>
                        Due {payment.dueDate}
                        {payment.paidDate ? ` · Paid ${payment.paidDate}` : " · Not recorded paid"}
                      </p>
                      {dispute ? (
                        <span className="text-xs font-semibold">
                          {dispute.status === "pending"
                            ? "Under admin review · excluded"
                            : dispute.status === "upheld"
                              ? "Dispute upheld · excluded"
                              : "Dispute rejected · included"}
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => {
                            setDisputeRecordId(id);
                            setDisputeReason("");
                          }}
                        >
                          Dispute record
                        </Button>
                      )}
                    </div>
                    {dispute && (
                      <p className="mt-1 text-xs text-muted-foreground">{dispute.reason}</p>
                    )}
                    {disputeRecordId === id && (
                      <div className="mt-2 space-y-2">
                        <Textarea
                          aria-label={`Reason for disputing ${payment.dueDate}`}
                          value={disputeReason}
                          onChange={(event) => setDisputeReason(event.target.value)}
                          placeholder="Tell us what is wrong with this record."
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            className="min-h-11"
                            onClick={() => submitDispute(id, payment.dueDate)}
                          >
                            Send for admin review
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            className="min-h-11"
                            onClick={() => setDisputeRecordId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </details>

      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer py-1 text-sm font-semibold">
          Sharing and access history
        </summary>
        <div className="mt-3 space-y-3">
          <section aria-label="Score sharing consent">
            <h3 className="text-sm font-semibold">Landlords you allowed to view your score</h3>
            {consents.length ? (
              <ul className="mt-2 space-y-2">
                {consents.map((consent) => (
                  <li
                    key={consent.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <span>
                      {consent.landlordName} · consented{" "}
                      {new Date(consent.consentedAt).toLocaleDateString("en-UG")}
                      {consent.revokedAt ? " · revoked" : ""}
                    </span>
                    {!consent.revokedAt && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => onRevokeConsent(consent.id)}
                      >
                        Revoke access
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                You have not opted in to sharing with a new landlord.
              </p>
            )}
          </section>
          <section aria-label="Score access log">
            <h3 className="text-sm font-semibold">Who viewed your score</h3>
            {views.length ? (
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {views
                  .slice()
                  .sort((a, b) => b.viewedAt.localeCompare(a.viewedAt))
                  .map((view, index) => (
                    <li key={`${view.landlordName}-${view.viewedAt}-${index}`}>
                      {view.landlordName} · {new Date(view.viewedAt).toLocaleString("en-UG")}
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">No landlord views recorded.</p>
            )}
          </section>
          <p className="text-xs text-muted-foreground">
            An application alone does not grant access. A new landlord can view your score only
            after you opt in for that application.
          </p>
        </div>
      </details>
      <p className="sr-only" aria-live="polite">
        {activeConsents.length} active Rent Score sharing consents.
      </p>
    </section>
  );
}
