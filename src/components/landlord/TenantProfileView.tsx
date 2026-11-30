import {
  ArrowLeft,
  CalendarDays,
  Check,
  CircleAlert,
  Clock3,
  Download,
  FileText,
  KeyRound,
  MessageCircle,
  Phone,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { toast } from "sonner";
import { ReceiptActions } from "@/components/shared/ReceiptActions";
import { Pill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { evictionNoticeEarliestDate } from "@/lib/compliance";
import { dataSource } from "@/lib/data-source";
import { formatUGX, normalizeUgPhone } from "@/lib/rent";
import { currentRentPeriod, getUnitPeriodCredit, localDateIso } from "@/lib/rent-accounting";
import { buildRentScoreHistoryFromLedger, computeRentScore } from "@/lib/rent-score";
import { escapeHtml, printPdf } from "@/lib/documents";
import { getReceiptBranding, getReceiptBundle } from "@/lib/receipt-branding";
import { readTenantMoveInChecklist, readTenantNotices } from "@/lib/tenant-demo";
import { buildReceiptPdf } from "@/lib/receipt-pdf";
import { issueRentReceipt } from "@/lib/receipt-helpers";
import type { Complaint, LedgerEntry, Unit } from "@/lib/sample-data";
import type {
  DepositLedgerEntry,
  Tenancy,
  TenantTermination,
  TerminationChecklistItem,
  TerminationLineItem,
} from "@/lib/tenancy";
import type { RentAuditLogEntry, RentScoreDispute } from "@/lib/rent-demo";
import {
  calculateFinalStatement,
  getEarliestTerminationDate,
  isTerminationLineItemItemized,
} from "@/lib/termination";
import type { TenantNotice } from "@/lib/tenant-demo";

type ProfileStatus = "Active" | "Notice given" | "Moving out" | "Former";
type TerminationReason = TenantTermination["reason"];

const checklistLabels = [
  "Keys and access cards returned",
  "Water and electricity meters recorded",
  "Walls, floors, doors and windows inspected",
  "Plumbing and electrical fixtures checked",
  "Existing damage documented",
  "Move-out photos added",
];
const checklistIds = ["keys", "meters", "walls", "fixtures", "existing-damage", "photos"];

export function TenantProfileView({
  unit,
  tenancy,
  ledger,
  deposits,
  complaints,
  audits,
  termination,
  scoreDisputes,
  canViewRentScore,
  accessCode,
  accessCodeExpiresAt,
  onBack,
  onGenerateAccessCode,
  onRegenerateAccessCode,
  onSendAccessCode,
  onUnlinkPhone,
  onSaveAgreement,
  onRevealNationalId,
  onStartTermination,
  onDispute,
  onRentScoreView,
}: {
  unit: Unit;
  tenancy: Tenancy;
  ledger: LedgerEntry[];
  deposits: DepositLedgerEntry[];
  complaints: Complaint[];
  audits: RentAuditLogEntry[];
  termination: TenantTermination | null;
  scoreDisputes: RentScoreDispute[];
  canViewRentScore: boolean;
  accessCode: string | null;
  accessCodeExpiresAt: string | null;
  onBack: () => void;
  onGenerateAccessCode: () => void;
  onRegenerateAccessCode: () => void;
  onSendAccessCode: (channel: "sms" | "whatsapp") => void;
  onUnlinkPhone: () => void;
  onSaveAgreement: (fileName: string, dataUrl: string) => void;
  onRevealNationalId: (pin: string) => boolean;
  onStartTermination: (
    termination: Omit<TenantTermination, "id" | "createdAt" | "createdBy">,
  ) => void;
  onDispute: (terminationId: string, lineItemId: string, comment: string) => void;
  onRentScoreView: () => void;
}) {
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [showNationalId, setShowNationalId] = useState(false);
  const [pin, setPin] = useState("");
  const [terminationOpen, setTerminationOpen] = useState(false);
  const scoreViewed = useRef(false);
  const [notices, setNotices] = useState<TenantNotice[]>(() => {
    try {
      return readTenantNotices();
    } catch (error) {
      console.error("Could not read tenant notices.", error);
      return [];
    }
  });
  const currentPeriod = currentRentPeriod();
  const scoreLedger = useMemo(() => {
    const recorded = ledger.filter(
      (entry) =>
        entry.unitId === unit.id &&
        entry.tenant === tenancy.tenantName &&
        entry.status === "Confirmed",
    );
    const recordedIds = new Set(recorded.map((entry) => entry.id));
    const isSampleTenant =
      tenancy.tenantName === dataSource.tenantProfile.name &&
      unit.property === dataSource.tenantProfile.property &&
      `Unit ${unit.unit}` === dataSource.tenantProfile.unit;
    const sample = (isSampleTenant ? dataSource.tenantPayments : [])
      .filter(
        (payment) =>
          payment.rentPeriod &&
          payment.receivedAt &&
          !recordedIds.has(payment.id) &&
          !recorded.some((entry) => entry.rentPeriod === payment.rentPeriod),
      )
      .map((payment): LedgerEntry => ({
        id: payment.id,
        date: payment.date,
        receivedAt: payment.receivedAt ?? payment.date,
        tenant: tenancy.tenantName,
        unitId: unit.id,
        unit: unit.unit,
        amount: payment.amount,
        method: payment.method,
        reference: payment.reference,
        status: "Confirmed",
        rentPeriod: payment.rentPeriod ?? tenancy.startDate.slice(0, 7),
        monthsCovered: payment.monthsCovered ?? 1,
      }));
    return [...recorded, ...sample];
  }, [ledger, tenancy.startDate, tenancy.tenantName, unit.id, unit.property, unit.unit]);
  const firstScorePeriod = scoreLedger.map((entry) => entry.rentPeriod).sort()[0];
  const scoreStartDate = firstScorePeriod ? `${firstScorePeriod}-01` : tenancy.startDate;
  const scoreDisputePeriods = scoreDisputes
    .filter((dispute) => dispute.status === "pending" || dispute.status === "upheld")
    .map((dispute) => dispute.recordId);
  const rentScoreHistory = useMemo(
    () =>
      buildRentScoreHistoryFromLedger({
        ledger: scoreLedger,
        unitId: unit.id,
        tenantName: tenancy.tenantName,
        monthlyRent: tenancy.monthlyRent,
        dueDay: tenancy.dueDay,
        startDate: scoreStartDate,
        asOfDate: localDateIso(),
        disputedPeriods: scoreDisputePeriods,
        complaints: [],
        tenancyCompletedCleanly:
          termination?.status === "completed"
            ? termination.amountOwed === 0 && termination.disputes.length === 0
            : null,
      }),
    [
      scoreDisputePeriods,
      scoreStartDate,
      scoreLedger,
      tenancy.dueDay,
      tenancy.monthlyRent,
      tenancy.tenantName,
      termination,
      unit.id,
    ],
  );
  const rentScore = useMemo(() => computeRentScore(rentScoreHistory), [rentScoreHistory]);
  const tenantLedger = ledger
    .filter((entry) => entry.unitId === unit.id && entry.tenant === tenancy.tenantName)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const depositHeld = deposits
    .filter((entry) => entry.unitId === unit.id && entry.tenant === tenancy.tenantName)
    .filter((entry) => entry.status === "Held" || entry.status === "Partly refunded")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const balanceOwed =
    (tenancy.openingBalanceOwed ?? 0) +
    Math.max(0, unit.rent - getUnitPeriodCredit(unit, ledger, currentPeriod));
  const historyYears = [...new Set(tenantLedger.map((entry) => entry.receivedAt.slice(0, 4)))].sort(
    (a, b) => b.localeCompare(a),
  );
  const yearLedger = tenantLedger.filter((entry) => entry.receivedAt.startsWith(selectedYear));
  const paymentEntries = yearLedger.filter(
    (entry) => entry.entryType !== "opening-balance" && entry.amount > 0,
  );
  const paidOnTime = paymentEntries.filter((entry) => getDaysLate(entry, tenancy.dueDay) === 0);
  const lateDays = paymentEntries.map((entry) => getDaysLate(entry, tenancy.dueDay));
  const gaps = paymentEntries.slice(1).map((entry, index) => {
    const previous = paymentEntries[index];
    return previous
      ? Math.max(
          0,
          Math.round(
            (new Date(`${entry.receivedAt}T00:00:00`).getTime() -
              new Date(`${previous.receivedAt}T00:00:00`).getTime()) /
              86_400_000,
          ),
        )
      : 0;
  });
  const monthlyBars = useMemo(() => getMonthlyPaymentTotals(tenantLedger), [tenantLedger]);
  const noticeRows = notices.filter(
    (notice) =>
      notice.property === unit.property &&
      notice.unit === unit.unit &&
      notice.tenant === tenancy.tenantName,
  );
  const complaintRows = complaints.filter(
    (complaint) =>
      complaint.property === unit.property &&
      complaint.unit === unit.unit &&
      complaint.tenant === tenancy.tenantName,
  );
  const status = getProfileStatus(tenancy, termination);
  const onTimePct = paymentEntries.length
    ? Math.round((paidOnTime.length / paymentEntries.length) * 100)
    : 0;
  useEffect(() => {
    if (!canViewRentScore || scoreViewed.current) return;
    scoreViewed.current = true;
    onRentScoreView();
  }, [canViewRentScore, onRentScoreView]);

  function verifyNationalId() {
    if (!pin.trim()) {
      toast.error("Re-enter your account PIN to view the full national ID.");
      return;
    }
    if (!onRevealNationalId(pin)) {
      toast.error("PIN verification failed.");
      return;
    }
    setShowNationalId(true);
    setPin("");
  }

  async function downloadReceipt(entry: LedgerEntry) {
    const bundle = issueRentReceipt(entry, unit.property, 0);
    const bytes = await buildReceiptPdf(bundle);
    downloadBlob(bytes, `propatiz-receipt-${bundle.receipt.receiptNumber}.pdf`, "application/pdf");
  }

  function handleAgreement(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      toast.error("Agreement files must be 2 MB or smaller.");
      event.target.value = "";
      return;
    }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      toast.error("Choose a PDF, JPG or PNG agreement.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast.error("The agreement could not be read.");
        return;
      }
      onSaveAgreement(file.name, reader.result);
      toast.success("Tenancy agreement saved");
    };
    reader.onerror = () => toast.error("The agreement could not be read.");
    reader.readAsDataURL(file);
  }

  const nationalId = tenancy.tenantIdNumber;
  const localPhone = normalizeUgPhone(tenancy.phone);
  const internationalPhone = localPhone ? `+256${localPhone.slice(1)}` : tenancy.phone;
  const whatsappPhone = localPhone ? `256${localPhone.slice(1)}` : tenancy.phone.replace(/\D/g, "");

  return (
    <main className="space-y-5">
      <Button variant="ghost" className="min-h-11" onClick={onBack}>
        <ArrowLeft aria-hidden /> Back to units
      </Button>

      <header className="surface flex flex-col gap-5 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-deep">
            <UserRound size={28} aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">
              {unit.property} · Unit {unit.unit}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-primary-deep">{tenancy.tenantName}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={status} />
              <RentScoreBadge result={rentScore} canView={canViewRentScore} />
            </div>
            <p className="mt-2 figure font-semibold">{tenancy.phone || "Phone not linked"}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {tenancy.phone && (
            <>
              <Button variant="outline" className="min-h-11" asChild>
                <a href={`tel:${internationalPhone.replace(/\s/g, "")}`}>
                  <Phone aria-hidden /> Call
                </a>
              </Button>
              <Button variant="outline" className="min-h-11" asChild>
                <a href={`https://wa.me/${whatsappPhone}`} target="_blank" rel="noreferrer">
                  <MessageCircle aria-hidden /> WhatsApp
                </a>
              </Button>
            </>
          )}
          {status !== "Former" && (
            <Button
              variant="destructive"
              className="col-span-2 min-h-11 sm:col-span-1"
              onClick={() => setTerminationOpen(true)}
            >
              End tenancy
            </Button>
          )}
        </div>
      </header>

      <RentScoreDetails result={rentScore} canView={canViewRentScore} />

      <AccessCodeCard
        code={accessCode}
        expiresAt={accessCodeExpiresAt}
        linkedAt={tenancy.accessCodeLinkedAt}
        revealed={showAccessCode}
        onReveal={() => setShowAccessCode((value) => !value)}
        onGenerate={onGenerateAccessCode}
        onRegenerate={onRegenerateAccessCode}
        onSend={onSendAccessCode}
        onUnlink={onUnlinkPhone}
      />

      <section className="surface p-4 sm:p-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 bg-muted p-1 sm:grid-cols-3 lg:grid-cols-5">
            {(
              [
                ["overview", "Overview"],
                ["payments", "Payment history"],
                ["documents", "Documents & notices"],
                ["complaints", "Complaints"],
                ["activity", "Activity"],
              ] as const
            ).map(([value, label]) => (
              <TabsTrigger key={value} value={value} className="min-h-11 px-2 text-xs sm:text-sm">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="overview" className="mt-5 space-y-5">
            <section>
              <h2 className="text-lg font-bold">Tenancy overview</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <OverviewCell label="Monthly rent" value={formatUGX(tenancy.monthlyRent)} />
                <OverviewCell label="Rent due day" value={`Day ${tenancy.dueDay} of each month`} />
                <OverviewCell label="Current balance" value={formatUGX(balanceOwed)} />
                <OverviewCell
                  label="Months paid ahead"
                  value={`${getMonthsAhead(tenancy, tenantLedger)} months`}
                />
                <OverviewCell
                  label="Covered until"
                  value={formatCoveredUntil(tenantLedger, tenancy, unit)}
                />
                <OverviewCell label="Security deposit held" value={formatUGX(depositHeld)} />
                <OverviewCell
                  label="Move-in date"
                  value={tenancy.startDate ? formatDate(tenancy.startDate) : "Not recorded"}
                />
                <OverviewCell
                  label="Lease end date"
                  value={tenancy.leaseEndDate ? formatDate(tenancy.leaseEndDate) : unit.leaseEnds}
                />
                <OverviewCell label="Notes" value={tenancy.notes || "No notes recorded"} />
              </dl>
            </section>
            <section className="rounded-xl border border-border p-4">
              <h2 className="font-bold">National identification</h2>
              {nationalId ? (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <p className="figure text-sm font-semibold">
                    {showNationalId ? nationalId : maskNationalId(nationalId)}
                  </p>
                  {!showNationalId ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="password"
                        autoComplete="current-password"
                        className="h-11 max-w-48"
                        value={pin}
                        onChange={(event) => setPin(event.target.value)}
                        aria-label="Re-enter account PIN"
                        placeholder="Re-enter PIN"
                      />
                      <Button className="min-h-11" onClick={verifyNationalId}>
                        <ShieldCheck aria-hidden /> Verify and show
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      className="min-h-11"
                      onClick={() => setShowNationalId(false)}
                    >
                      Hide ID
                    </Button>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">National ID not provided.</p>
              )}
            </section>
          </TabsContent>

          <TabsContent value="payments" className="mt-5 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Payment history</h2>
                <p className="text-sm text-muted-foreground">
                  Payments and charges for this tenancy
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="tenant-history-year">Year</Label>
                <select
                  id="tenant-history-year"
                  className="min-h-11 rounded-md border border-input bg-card px-3"
                  value={selectedYear}
                  onChange={(event) => setSelectedYear(event.target.value)}
                >
                  {[...new Set([String(new Date().getFullYear()), ...historyYears])].map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => exportTenantStatement(unit, tenancy, yearLedger, selectedYear)}
                >
                  <Download aria-hidden /> Export PDF
                </Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <OverviewCell
                label="Paid on time"
                value={`${onTimePct}% (${paidOnTime.length}/${paymentEntries.length})`}
              />
              <OverviewCell
                label="Average days late"
                value={
                  lateDays.length
                    ? `${Math.round(lateDays.reduce((sum, days) => sum + days, 0) / lateDays.length)} days`
                    : "0 days"
                }
              />
              <OverviewCell label="Longest payment gap" value={`${Math.max(0, ...gaps)} days`} />
              <OverviewCell
                label={`Total paid in ${selectedYear}`}
                value={formatUGX(paymentEntries.reduce((sum, entry) => sum + entry.amount, 0))}
              />
            </div>
            <section className="rounded-xl border border-border p-4">
              <h3 className="font-semibold">Last 12 months</h3>
              <PaymentChart data={monthlyBars} />
            </section>
            <div className="space-y-3 md:hidden">
              {yearLedger.map((entry) => (
                <PaymentCard
                  key={entry.id}
                  entry={entry}
                  unit={unit}
                  ledger={ledger}
                  tenancy={tenancy}
                  onDownload={() => void downloadReceipt(entry)}
                />
              ))}
            </div>
            <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="bg-muted text-xs uppercase text-muted-foreground">
                  <tr>
                    {["Date", "Type", "Amount", "Method", "Reference", "Timing", "Receipt"].map(
                      (heading) => (
                        <th key={heading} className="px-4 py-3">
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {yearLedger.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-3">{formatDate(entry.receivedAt)}</td>
                      <td className="px-4 py-3">
                        {entry.entryType === "opening-balance" ? "Opening balance" : "Payment"}
                      </td>
                      <td className="figure px-4 py-3 font-semibold">{formatUGX(entry.amount)}</td>
                      <td className="px-4 py-3">{entry.method}</td>
                      <td className="figure px-4 py-3">{entry.reference}</td>
                      <td className="px-4 py-3">{formatTimeliness(entry, tenancy.dueDay)}</td>
                      <td className="px-4 py-3">
                        {entry.entryType === "opening-balance" ? (
                          "—"
                        ) : (
                          <ReceiptActions
                            getBundle={() => issueRentReceipt(entry, unit.property, 0)}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {yearLedger.length === 0 && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No payments or charges in {selectedYear}.
                </p>
              )}
            </div>
          </TabsContent>

          <TabsContent value="documents" className="mt-5 space-y-5">
            <section className="rounded-xl border border-border p-4">
              <h2 className="font-bold">Tenancy agreement</h2>
              {tenancy.agreementFileName && tenancy.agreementDataUrl ? (
                <a
                  className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline"
                  href={tenancy.agreementDataUrl}
                  download={tenancy.agreementFileName}
                >
                  <FileText size={18} aria-hidden /> {tenancy.agreementFileName}
                </a>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">No agreement uploaded.</p>
              )}
              <Label htmlFor="tenant-agreement" className="mt-3 block">
                Upload agreement (PDF, JPG or PNG; max 2 MB)
              </Label>
              <Input
                id="tenant-agreement"
                className="mt-2 min-h-11"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={handleAgreement}
              />
            </section>
            <section>
              <h2 className="font-bold">Notices sent</h2>
              {noticeRows.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">No notices on record.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {noticeRows.map((notice) => (
                    <li key={notice.id} className="rounded-lg border border-border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>{noticeTitle(notice.kind)}</strong>
                        <Pill
                          tone={notice.response ? "success" : notice.service ? "info" : "warning"}
                          label={
                            notice.response
                              ? "Acknowledged"
                              : notice.service
                                ? "Served"
                                : "Pending delivery"
                          }
                        />
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Issued {formatDate(notice.issuedOn)} ·{" "}
                        {notice.service?.method ?? "No delivery method recorded"}
                      </p>
                      <p className="mt-1 text-sm">{notice.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h2 className="font-bold">Move-in checklist and photos</h2>
              <MoveInChecklist />
            </section>
          </TabsContent>

          <TabsContent value="complaints" className="mt-5">
            <h2 className="text-lg font-bold">Complaints history</h2>
            {complaintRows.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No complaints recorded for this tenancy.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {complaintRows.map((complaint) => (
                  <li key={complaint.id} className="rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{complaint.title}</strong>
                      <Pill
                        tone={complaint.stage === "resolved" ? "success" : "warning"}
                        label={dataSource.stageLabel[complaint.stage]}
                      />
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {complaint.category} · Reported {complaint.reported}
                    </p>
                    <p className="mt-2 text-sm">{complaint.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>

          <TabsContent value="activity" className="mt-5">
            <h2 className="text-lg font-bold">Tenant activity</h2>
            {audits.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No audit activity for this tenant.
              </p>
            ) : (
              <ol className="mt-3 space-y-3">
                {audits
                  .filter((entry) => entry.unitId === unit.id)
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((entry) => (
                    <li key={entry.id} className="rounded-lg border border-border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>{entry.action}</strong>
                        <time className="text-xs text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleString("en-UG")}
                        </time>
                      </div>
                      <p className="mt-1 text-sm">{entry.changes}</p>
                      <p className="mt-1 text-xs text-muted-foreground">By {entry.actor}</p>
                    </li>
                  ))}
              </ol>
            )}
          </TabsContent>
        </Tabs>
      </section>

      {termination && (
        <TenantDisputePanel
          termination={termination}
          unit={unit}
          tenantName={tenancy.tenantName}
          onDispute={(lineItemId, comment) => onDispute(termination.id, lineItemId, comment)}
        />
      )}

      <TerminationWizard
        open={terminationOpen}
        onOpenChange={setTerminationOpen}
        unit={unit}
        tenancy={tenancy}
        depositHeld={depositHeld}
        outstandingRent={balanceOwed}
        onSubmit={(record) => {
          onStartTermination(record);
          setTerminationOpen(false);
        }}
      />
    </main>
  );
}

function RentScoreBadge({
  result,
  canView,
}: {
  result: ReturnType<typeof computeRentScore>;
  canView: boolean;
}) {
  return (
    <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-primary-soft px-2.5 text-xs font-semibold text-primary-deep">
      <ShieldCheck size={14} aria-hidden />
      {!canView
        ? "Rent Score · Private"
        : result.band === "Not enough history"
          ? "Rent Score · Not enough history"
          : `Rent Score · ${result.score} · ${result.band}`}
    </span>
  );
}

function RentScoreDetails({
  result,
  canView,
}: {
  result: ReturnType<typeof computeRentScore>;
  canView: boolean;
}) {
  return (
    <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="tenant-rent-score-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tenant-rent-score-title" className="font-bold">
          Rent Score
        </h2>
        {canView && (
          <span className="text-sm font-semibold">
            {result.band === "Not enough history"
              ? "Not enough history"
              : `${result.score} · ${result.band}`}
          </span>
        )}
      </div>
      {canView ? (
        <>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {result.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Rent Score is based on payments recorded in Propatiz. It is not a bank credit score.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          This former tenant has not opted in to sharing their Rent Score with your account.
        </p>
      )}
    </section>
  );
}

function StatusBadge({ status }: { status: ProfileStatus }) {
  const tone = status === "Active" ? "success" : status === "Former" ? "neutral" : "warning";
  return <Pill tone={tone} label={status} />;
}

function AccessCodeCard({
  code,
  expiresAt,
  linkedAt,
  revealed,
  onReveal,
  onGenerate,
  onRegenerate,
  onSend,
  onUnlink,
}: {
  code: string | null;
  expiresAt: string | null;
  linkedAt?: string | undefined;
  revealed: boolean;
  onReveal: () => void;
  onGenerate: () => void;
  onRegenerate: () => void;
  onSend: (channel: "sms" | "whatsapp") => void;
  onUnlink: () => void;
}) {
  const isExpired = !!expiresAt && new Date(expiresAt).getTime() <= Date.now();
  return (
    <section className="surface flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div>
        <h2 className="flex items-center gap-2 font-bold">
          <KeyRound size={18} aria-hidden /> Tenant access code
        </h2>
        {code && !isExpired ? (
          <>
            <button
              type="button"
              className="figure mt-1 min-h-11 rounded-md px-2 text-xl font-bold tracking-[0.3em] hover:bg-muted"
              onClick={onReveal}
              aria-label={revealed ? "Hide join code" : "Reveal join code"}
            >
              {revealed ? code : "••••••••"}
            </button>
            <p className="text-sm text-muted-foreground">
              {linkedAt ? `Linked ${formatDate(linkedAt)}` : "Not used"} · Expires{" "}
              {expiresAt ? formatDate(expiresAt) : "in 14 days"}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            {isExpired ? "This code has expired." : "No active join code."}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {!code || isExpired ? (
          <Button className="min-h-11" onClick={onGenerate}>
            Generate code
          </Button>
        ) : (
          <>
            <Button variant="outline" className="min-h-11" onClick={() => onSend("sms")}>
              SMS
            </Button>
            <Button variant="outline" className="min-h-11" onClick={() => onSend("whatsapp")}>
              WhatsApp
            </Button>
            <Button variant="outline" className="min-h-11" onClick={onRegenerate}>
              Regenerate
            </Button>
            {linkedAt && (
              <Button variant="destructive" className="min-h-11" onClick={onUnlink}>
                Unlink phone
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function OverviewCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap text-sm font-semibold">{value}</dd>
    </div>
  );
}

function PaymentChart({ data }: { data: Array<{ label: string; amount: number }> }) {
  const max = Math.max(1, ...data.map((item) => item.amount));
  return (
    <div
      className="mt-3 flex h-36 items-end gap-1 overflow-x-auto"
      aria-label="Monthly payment chart"
    >
      {data.map((item) => (
        <div
          key={item.label}
          className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-1"
        >
          <span className="figure text-[9px] text-muted-foreground">
            {item.amount ? `${Math.round(item.amount / 1000)}k` : ""}
          </span>
          <div
            className="w-full min-w-2 rounded-t-sm bg-primary"
            style={{ height: `${Math.max(2, (item.amount / max) * 90)}%` }}
            title={`${item.label}: ${formatUGX(item.amount)}`}
          />
          <span className="text-[9px] text-muted-foreground">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

function PaymentCard({
  entry,
  unit,
  ledger,
  tenancy,
  onDownload,
}: {
  entry: LedgerEntry;
  unit: Unit;
  ledger: LedgerEntry[];
  tenancy: Tenancy;
  onDownload: () => void;
}) {
  const opening = entry.entryType === "opening-balance";
  return (
    <article className="rounded-xl border border-border p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{opening ? "Opening balance charge" : "Rent payment"}</p>
          <p className="text-xs text-muted-foreground">{formatDate(entry.receivedAt)}</p>
        </div>
        <span className="figure font-bold">{formatUGX(entry.amount)}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <p>
          <span className="text-muted-foreground">Method:</span> {entry.method}
        </p>
        <p>
          <span className="text-muted-foreground">Timing:</span>{" "}
          {formatTimeliness(entry, tenancy.dueDay)}
        </p>
        <p className="col-span-2 break-all">
          <span className="text-muted-foreground">Reference:</span> {entry.reference}
        </p>
      </div>
      {!opening && (
        <div className="mt-2">
          <ReceiptActions getBundle={() => issueRentReceipt(entry, unit.property, 0)} />
          <button
            type="button"
            className="ml-2 min-h-10 text-sm font-semibold text-primary underline"
            onClick={onDownload}
          >
            Download PDF
          </button>
        </div>
      )}
    </article>
  );
}

function MoveInChecklist() {
  let items: ReturnType<typeof readTenantMoveInChecklist> = [];
  try {
    items = readTenantMoveInChecklist();
  } catch (error) {
    console.error("Could not read tenant move-in checklist.", error);
  }
  return (
    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <li key={item.id} className="rounded-lg border border-border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            {item.checked ? <Check size={16} aria-hidden /> : <CircleAlert size={16} aria-hidden />}
            {item.label}
          </p>
          {item.note && <p className="mt-1 text-xs text-muted-foreground">{item.note}</p>}
          {item.photoDataUrl && (
            <img
              className="mt-2 max-h-40 w-full rounded-md object-cover"
              src={item.photoDataUrl}
              alt={`Move-in evidence: ${item.label}`}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function TerminationWizard({
  open,
  onOpenChange,
  unit,
  tenancy,
  depositHeld,
  outstandingRent,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unit: Unit;
  tenancy: Tenancy;
  depositHeld: number;
  outstandingRent: number;
  onSubmit: (record: Omit<TenantTermination, "id" | "createdAt" | "createdBy">) => void;
}) {
  const [step, setStep] = useState(0);
  const [reason, setReason] = useState<TerminationReason>("tenant-leaving");
  const [reasonText, setReasonText] = useState("");
  const [noticeDate, setNoticeDate] = useState(localDate());
  const [moveOutDate, setMoveOutDate] = useState(localDate());
  const [lineItems, setLineItems] = useState<TerminationLineItem[]>([]);
  const [checklist, setChecklist] = useState<TerminationChecklistItem[]>(() =>
    checklistLabels.map((label, index) => ({
      id: checklistIds[index] ?? `moveout-${index}`,
      label,
      checked: false,
      note: "",
      photoDataUrl: null,
      photoName: null,
    })),
  );
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setReason("tenant-leaving");
    setReasonText("");
    setNoticeDate(localDate());
    setMoveOutDate(localDate());
    setError("");
    setLineItems(
      outstandingRent > 0
        ? [
            {
              id: `termination-rent-${tenancy.id}`,
              category: "rent",
              description: "Outstanding rent",
              amount: outstandingRent,
              note: "",
              photoDataUrl: null,
              photoName: null,
            },
          ]
        : [],
    );
  }, [open, outstandingRent, tenancy.id]);
  const earliest = (() => {
    if (reason !== "non-payment" && reason !== "breach") return noticeDate;
    try {
      return evictionNoticeEarliestDate(noticeDate, reasonText);
    } catch {
      return null;
    }
  })();
  const statement = calculateFinalStatement(lineItems, depositHeld);
  const lineItemized = lineItems.every(isTerminationLineItemItemized);

  function addLineItem() {
    const id = `termination-line-${crypto.randomUUID()}`;
    setLineItems((items) => [
      ...items,
      {
        id,
        category: items.length === 0 ? "rent" : "other",
        description: "",
        amount: 0,
        note: "",
        photoDataUrl: null,
        photoName: null,
      },
    ]);
  }

  function updateLineItem(id: string, patch: Partial<TerminationLineItem>) {
    setLineItems((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function attachPhoto(
    event: ChangeEvent<HTMLInputElement>,
    callback: (dataUrl: string, fileName: string) => void,
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 1_000_000) {
      toast.error("Choose a JPG or PNG photo smaller than 1 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast.error("The photo could not be read.");
        return;
      }
      callback(reader.result, file.name);
    };
    reader.onerror = () => toast.error("The photo could not be read.");
    reader.readAsDataURL(file);
  }

  function finish() {
    if ((reason === "non-payment" || reason === "breach") && !reasonText.trim()) {
      setError("Enter the specific reason for ending this tenancy.");
      setStep(0);
      return;
    }
    if (reason === "lease-expired" && tenancy.leaseEndDate && moveOutDate < tenancy.leaseEndDate) {
      setError(
        `Move-out date cannot be earlier than the lease end date (${formatDate(tenancy.leaseEndDate)}).`,
      );
      setStep(0);
      return;
    }
    if (moveOutDate < noticeDate) {
      setError("Move-out date cannot be earlier than the notice date.");
      setStep(0);
      return;
    }
    try {
      getEarliestTerminationDate(reason, noticeDate, reasonText);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Enter a valid notice date.");
      setStep(0);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(moveOutDate) || (earliest && moveOutDate < earliest)) {
      setError(
        earliest
          ? `Move-out date cannot be earlier than ${formatDate(earliest)}.`
          : "Enter a valid move-out date.",
      );
      setStep(0);
      return;
    }
    if (lineItems.some((item) => !Number.isSafeInteger(item.amount) || item.amount < 0)) {
      setError("Enter non-negative whole-UGX amounts for each final charge.");
      setStep(1);
      return;
    }
    let moveIn: TerminationChecklistItem[] = [];
    try {
      moveIn = readTenantMoveInChecklist().map((item) => ({
        ...item,
        photoName: null,
      }));
    } catch (caught) {
      console.error("Could not load the move-in checklist for the final inspection.", caught);
      setError("Move-in checklist could not be loaded. Please retry.");
      setStep(2);
      return;
    }
    const report = calculateFinalStatement(lineItems, depositHeld);
    const now = new Date();
    onSubmit({
      unitId: unit.id,
      tenancyId: tenancy.id,
      reason,
      reasonText: reasonText.trim(),
      noticeDate,
      moveOutDate,
      status: moveOutDate <= localDate() ? "completed" : "scheduled",
      lineItems,
      depositHeld,
      ...report,
      moveInChecklist: moveIn,
      moveOutChecklist: checklist,
      statementViewedAt: null,
      disputes: [],
      statementReference: `FINAL-${unit.id}-${now.getTime()}`,
      refundReceiptReference: report.refundDue > 0 ? `REFUND-${unit.id}-${now.getTime()}` : null,
      completionNoticeSentAt: null,
    });
    onOpenChange(false);
  }

  const safetyMessage =
    "If the tenant stays after the notice, a court order is required. Do not remove a tenant yourself.";

  return (
    <div>
      <div className="sr-only" aria-live="polite">
        {open ? `End tenancy, step ${step + 1} of 4` : ""}
      </div>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="termination-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-2 sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
        >
          <section className="flex max-h-[calc(100dvh-1rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-background shadow-xl">
            <header className="flex items-start justify-between gap-3 border-b border-border p-4 sm:p-5">
              <div className="min-w-0 flex-1">
                <h2 id="termination-title" className="text-xl font-bold">
                  End tenancy
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Step {step + 1} of 4 ·{" "}
                  {["Reason and dates", "Final statement", "Move-out checklist", "Confirm"][step]}
                </p>
                <div className="mt-3 grid grid-cols-4 gap-1" aria-hidden>
                  {["Reason", "Statement", "Checklist", "Confirm"].map((label, index) => (
                    <div key={label} className="h-1.5 rounded bg-muted">
                      <div
                        className={`h-full rounded bg-primary transition-[width] duration-200 ${index <= step ? "w-full" : "w-0"}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Close termination wizard"
                onClick={() => onOpenChange(false)}
              >
                <X size={20} aria-hidden />
              </Button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              {step === 0 && (
                <>
                  <Label htmlFor="termination-reason">Reason for termination</Label>
                  <select
                    id="termination-reason"
                    className="min-h-11 w-full rounded-md border border-input bg-card px-3"
                    value={reason}
                    onChange={(event) => setReason(event.target.value as TerminationReason)}
                  >
                    <option value="tenant-leaving">Tenant is leaving</option>
                    <option value="non-payment">Landlord ends tenancy for non-payment</option>
                    <option value="breach">Landlord ends tenancy for breach</option>
                    <option value="lease-expired">Lease expired</option>
                  </select>
                  {(reason === "non-payment" || reason === "breach") && (
                    <>
                      <Label htmlFor="termination-reason-text">Specific reason</Label>
                      <Textarea
                        id="termination-reason-text"
                        value={reasonText}
                        onChange={(event) => setReasonText(event.target.value)}
                        placeholder="Describe the rent arrears or tenancy breach."
                      />
                      <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm font-semibold text-destructive-ink">
                        {safetyMessage}
                      </p>
                    </>
                  )}
                  {reason === "lease-expired" && (
                    <p className="text-sm text-muted-foreground">
                      Lease end date:{" "}
                      {tenancy.leaseEndDate ? formatDate(tenancy.leaseEndDate) : unit.leaseEnds}
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm font-medium">
                      Notice date
                      <Input
                        type="date"
                        className="min-h-11"
                        value={noticeDate}
                        onChange={(event) => setNoticeDate(event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm font-medium">
                      Move-out date
                      <Input
                        type="date"
                        className="min-h-11"
                        value={moveOutDate}
                        min={earliest ?? undefined}
                        onChange={(event) => setMoveOutDate(event.target.value)}
                      />
                    </label>
                  </div>
                  {earliest && (reason === "non-payment" || reason === "breach") && (
                    <p className="text-sm font-semibold text-primary">
                      Earliest legal move-out date: {formatDate(earliest)} (30 days’ notice)
                    </p>
                  )}
                </>
              )}
              {step === 1 && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <OverviewCell
                      label="Outstanding rent (UGX)"
                      value={formatUGX(outstandingRent)}
                    />
                    <OverviewCell label="Deposit held (UGX)" value={formatUGX(depositHeld)} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold">Final charges and deductions</h3>
                    <Button variant="outline" className="min-h-11" onClick={addLineItem}>
                      Add line item
                    </Button>
                  </div>
                  {lineItems.map((item) => (
                    <div
                      key={item.id}
                      className="space-y-3 rounded-xl border border-border p-3 sm:p-4"
                    >
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="grid gap-1 text-sm font-medium">
                          Category
                          <select
                            className="min-h-11 rounded-md border border-input bg-card px-2"
                            value={item.category}
                            onChange={(event) =>
                              updateLineItem(item.id, {
                                category: event.target.value as TerminationLineItem["category"],
                              })
                            }
                          >
                            <option value="rent">Outstanding rent</option>
                            <option value="utilities">Utilities</option>
                            <option value="damages">Damages</option>
                            <option value="other">Other</option>
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-medium sm:col-span-2">
                          Description
                          <Input
                            className="min-h-11"
                            value={item.description}
                            onChange={(event) =>
                              updateLineItem(item.id, { description: event.target.value })
                            }
                          />
                        </label>
                      </div>
                      <label className="grid gap-1 text-sm font-medium">
                        Amount (UGX)
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          className="min-h-11"
                          value={item.amount}
                          onChange={(event) =>
                            updateLineItem(item.id, { amount: Number(event.target.value) })
                          }
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-medium">
                        Notes / itemisation
                        <Textarea
                          value={item.note}
                          onChange={(event) =>
                            updateLineItem(item.id, { note: event.target.value })
                          }
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-medium">
                        Photo evidence (optional)
                        <Input
                          type="file"
                          accept="image/jpeg,image/png"
                          className="min-h-11"
                          onChange={(event) =>
                            void attachPhoto(event, (photoDataUrl, photoName) =>
                              updateLineItem(item.id, { photoDataUrl, photoName }),
                            )
                          }
                        />
                      </label>
                      {item.photoName && (
                        <p className="text-xs text-muted-foreground">Attached: {item.photoName}</p>
                      )}
                      {item.category === "damages" && !isTerminationLineItemItemized(item) && (
                        <p className="flex items-center gap-2 text-sm font-semibold text-warning">
                          <CircleAlert size={16} aria-hidden /> Itemise this damage with a
                          description and note.
                        </p>
                      )}
                      <Button
                        variant="ghost"
                        className="min-h-10 text-destructive"
                        onClick={() =>
                          setLineItems((items) => items.filter((row) => row.id !== item.id))
                        }
                      >
                        Remove line item
                      </Button>
                    </div>
                  ))}
                  {lineItems.length === 0 && (
                    <p className="rounded-lg border border-dashed border-input p-4 text-sm text-muted-foreground">
                      No charges or deductions entered. If there are damages, itemise each deduction
                      and attach evidence where available.
                    </p>
                  )}
                  {!lineItemized && (
                    <p className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm font-semibold text-warning-ink">
                      Warning: all damage deductions should be itemised before confirming.
                    </p>
                  )}
                  <div className="rounded-xl bg-primary-soft p-4 text-sm">
                    <p>
                      Total charges: <strong>{formatUGX(statement.totalCharges)}</strong>
                    </p>
                    <p>
                      Refund due: <strong>{formatUGX(statement.refundDue)}</strong>
                    </p>
                    <p>
                      Amount owed after deposit: <strong>{formatUGX(statement.amountOwed)}</strong>
                    </p>
                  </div>
                </>
              )}
              {step === 2 && (
                <>
                  <h3 className="font-bold">Compare move-in and move-out condition</h3>
                  <div className="space-y-3">
                    {checklist.map((item) => {
                      const moveInItem = safeMoveInChecklist().find(
                        (previous) => previous.id === item.id,
                      );
                      return (
                        <div
                          key={item.id}
                          className="grid gap-3 rounded-xl border border-border p-3 md:grid-cols-2"
                        >
                          <div>
                            <p className="text-xs font-bold uppercase text-muted-foreground">
                              Move-in
                            </p>
                            <p className="mt-1 text-sm font-semibold">
                              {moveInItem?.label ?? item.label}
                            </p>
                            {moveInItem?.note && <p className="mt-1 text-xs">{moveInItem.note}</p>}
                            {moveInItem?.photoDataUrl ? (
                              <img
                                src={moveInItem.photoDataUrl}
                                alt={`Move-in: ${item.label}`}
                                className="mt-2 max-h-32 w-full rounded object-cover"
                              />
                            ) : (
                              <p className="mt-2 text-xs text-muted-foreground">No move-in photo</p>
                            )}
                          </div>
                          <div>
                            <p className="text-xs font-bold uppercase text-muted-foreground">
                              Move-out
                            </p>
                            <label className="mt-1 flex min-h-10 items-center gap-2 text-sm font-semibold">
                              <input
                                type="checkbox"
                                checked={item.checked}
                                onChange={(event) =>
                                  setChecklist((current) =>
                                    current.map((row) =>
                                      row.id === item.id
                                        ? { ...row, checked: event.target.checked }
                                        : row,
                                    ),
                                  )
                                }
                              />
                              {item.label}
                            </label>
                            <Input
                              className="min-h-11"
                              value={item.note}
                              placeholder="Condition notes"
                              onChange={(event) =>
                                setChecklist((current) =>
                                  current.map((row) =>
                                    row.id === item.id ? { ...row, note: event.target.value } : row,
                                  ),
                                )
                              }
                            />
                            <Input
                              type="file"
                              accept="image/jpeg,image/png"
                              className="mt-2 min-h-11"
                              onChange={(event) =>
                                void attachPhoto(event, (photoDataUrl, photoName) =>
                                  setChecklist((current) =>
                                    current.map((row) =>
                                      row.id === item.id
                                        ? { ...row, photoDataUrl, photoName }
                                        : row,
                                    ),
                                  ),
                                )
                              }
                            />
                            {item.photoDataUrl && (
                              <img
                                src={item.photoDataUrl}
                                alt={`Move-out evidence: ${item.label}`}
                                className="mt-2 max-h-32 w-full rounded object-cover"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              {step === 3 && (
                <>
                  <h3 className="font-bold">Confirm end of tenancy</h3>
                  <dl className="grid gap-2 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
                    <OverviewCell label="Tenant" value={tenancy.tenantName} />
                    <OverviewCell label="Reason" value={reasonLabel(reason)} />
                    <OverviewCell label="Notice date" value={formatDate(noticeDate)} />
                    <OverviewCell label="Move-out date" value={formatDate(moveOutDate)} />
                    <OverviewCell label="Refund due" value={formatUGX(statement.refundDue)} />
                    <OverviewCell label="Amount owed" value={formatUGX(statement.amountOwed)} />
                  </dl>
                  <p className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
                    App and access-code access will be revoked on {formatDate(moveOutDate)}, not
                    before. The tenancy record and payment history will be archived, not deleted.
                  </p>
                  <p className="text-sm text-muted-foreground">
                    A final statement and deposit refund receipt will be recorded and made available
                    to the tenant. Any charge can be disputed with a comment.
                  </p>
                </>
              )}
              {error && (
                <p role="alert" className="text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
            </div>
            <footer className="flex items-center justify-between gap-2 border-t border-border p-3 sm:p-4">
              <Button
                variant="ghost"
                className="min-h-11"
                disabled={step === 0}
                onClick={() => setStep((value) => value - 1)}
              >
                <ArrowLeft aria-hidden /> Back
              </Button>
              {step < 3 ? (
                <Button
                  className="min-h-11"
                  onClick={() => {
                    setError("");
                    setStep((value) => value + 1);
                  }}
                >
                  Continue
                </Button>
              ) : (
                <Button variant="destructive" className="min-h-11" onClick={finish}>
                  Confirm end tenancy
                </Button>
              )}
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}

function TenantDisputePanel({
  termination,
  unit,
  tenantName,
  onDispute,
}: {
  termination: TenantTermination;
  unit: Unit;
  tenantName: string;
  onDispute: (lineItemId: string, comment: string) => void;
}) {
  const [comments, setComments] = useState<Record<string, string>>({});
  return (
    <section className="surface p-4 sm:p-6">
      <h2 className="text-lg font-bold">Final statement and tenant disputes</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Reference {termination.statementReference} · Move-out {formatDate(termination.moveOutDate)}
      </p>
      <ul className="mt-3 space-y-3">
        {termination.lineItems.map((item) => (
          <li key={item.id} className="rounded-lg border border-border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{item.description || reasonLabel(item.category)}</strong>
              <span className="figure font-bold">{formatUGX(item.amount)}</span>
            </div>
            {item.note && <p className="mt-1 text-sm text-muted-foreground">{item.note}</p>}
            {termination.disputes
              .filter((dispute) => dispute.lineItemId === item.id)
              .map((dispute) => (
                <p key={dispute.id} className="mt-2 rounded bg-warning-soft p-2 text-sm">
                  Disputed: {dispute.comment}
                </p>
              ))}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                className="min-h-11"
                value={comments[item.id] ?? ""}
                onChange={(event) =>
                  setComments((current) => ({ ...current, [item.id]: event.target.value }))
                }
                placeholder="Comment on this line item"
                aria-label={`Dispute ${item.description}`}
              />
              <Button
                variant="outline"
                className="min-h-11"
                disabled={!comments[item.id]?.trim()}
                onClick={() => {
                  onDispute(item.id, comments[item.id]!.trim());
                  setComments((current) => ({ ...current, [item.id]: "" }));
                }}
              >
                Dispute
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <OverviewCell label="Deposit held" value={formatUGX(termination.depositHeld)} />
        <OverviewCell label="Refund due" value={formatUGX(termination.refundDue)} />
        <OverviewCell label="Amount owed" value={formatUGX(termination.amountOwed)} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => {
            try {
              printPdf(
                "Final tenancy statement",
                [
                  ["Tenant", tenantName],
                  ["Property", unit.property],
                  ["Unit", unit.unit],
                  ["Statement reference", termination.statementReference],
                  ...termination.lineItems.map(
                    (item) =>
                      [item.description || reasonLabel(item.category), formatUGX(item.amount)] as [
                        string,
                        string,
                      ],
                  ),
                  ["Deposit held", formatUGX(termination.depositHeld)],
                  ["Refund due", formatUGX(termination.refundDue)],
                  ["Amount owed", formatUGX(termination.amountOwed)],
                ],
                `Move-out date: ${formatDate(termination.moveOutDate)}`,
              );
            } catch (error) {
              toast.error("The statement could not be opened.", {
                description: error instanceof Error ? error.message : "Allow pop-ups and retry.",
              });
            }
          }}
        >
          <Download size={16} aria-hidden /> Download final statement
        </Button>
        {termination.refundReceiptReference && (
          <ReceiptActions
            getBundle={() => {
              const bundle = getReceiptBundle(termination.refundReceiptReference!);
              if (!bundle) throw new Error("The deposit refund receipt could not be found.");
              return bundle;
            }}
          />
        )}
      </div>
    </section>
  );
}

function getProfileStatus(tenancy: Tenancy, termination: TenantTermination | null): ProfileStatus {
  if (tenancy.status === "Ended" || termination?.status === "completed") return "Former";
  if (termination) {
    return termination.reason === "tenant-leaving" ? "Moving out" : "Notice given";
  }
  return "Active";
}

function getDaysLate(entry: LedgerEntry, dueDay: number) {
  if (entry.entryType === "opening-balance") return 0;
  const dueDate = `${entry.rentPeriod}-${String(dueDay).padStart(2, "0")}`;
  if (entry.receivedAt <= dueDate) return 0;
  return Math.round(
    (new Date(`${entry.receivedAt}T00:00:00`).getTime() -
      new Date(`${dueDate}T00:00:00`).getTime()) /
      86_400_000,
  );
}

function formatTimeliness(entry: LedgerEntry, dueDay: number) {
  if (entry.entryType === "opening-balance") return "Opening charge";
  const lateBy = getDaysLate(entry, dueDay);
  return lateBy ? `Late by ${lateBy} days` : "On time";
}

function getMonthlyPaymentTotals(entries: LedgerEntry[]) {
  const now = new Date();
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return {
      label: new Intl.DateTimeFormat("en-UG", { month: "short" }).format(date),
      amount: entries
        .filter(
          (entry) =>
            entry.entryType !== "opening-balance" &&
            entry.receivedAt.slice(0, 7) === month &&
            entry.status === "Confirmed",
        )
        .reduce((sum, entry) => sum + entry.amount, 0),
    };
  });
}

function getMonthsAhead(tenancy: Tenancy, entries: LedgerEntry[]) {
  const ahead = entries
    .filter((entry) => entry.entryType !== "opening-balance" && entry.status === "Confirmed")
    .reduce((total, entry) => total + Math.max(0, entry.monthsCovered - 1), 0);
  return Math.max(tenancy.advanceMonths, ahead);
}

function formatCoveredUntil(entries: LedgerEntry[], tenancy: Tenancy, unit: Unit) {
  const advance = entries
    .filter((entry) => entry.entryType !== "opening-balance" && entry.status === "Confirmed")
    .reduce(
      (max, entry) => {
        const month = Number(entry.rentPeriod.slice(5, 7)) + entry.monthsCovered;
        const year = Number(entry.rentPeriod.slice(0, 4)) + Math.floor((month - 1) / 12);
        const normalizedMonth = ((month - 1) % 12) + 1;
        const through = `${year}-${String(normalizedMonth).padStart(2, "0")}`;
        return through > max ? through : max;
      },
      tenancy.startDate.slice(0, 7),
    );
  const date = new Date(`${advance}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return unit.paid ? "Current month paid" : "Not prepaid";
  date.setDate(0);
  return date.toLocaleDateString("en-UG", { day: "numeric", month: "long", year: "numeric" });
}

function maskNationalId(value: string) {
  return value.length <= 3 ? value : `${"•".repeat(value.length - 3)}${value.slice(-3)}`;
}

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
}

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function reasonLabel(reason: string) {
  const labels: Record<string, string> = {
    "tenant-leaving": "Tenant is leaving",
    "non-payment": "Non-payment",
    breach: "Breach of tenancy",
    "lease-expired": "Lease expired",
    rent: "Outstanding rent",
    utilities: "Utilities",
    damages: "Damages",
    other: "Other",
  };
  return labels[reason] ?? reason;
}

function noticeTitle(kind: TenantNotice["kind"]) {
  return kind.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

function safeMoveInChecklist() {
  try {
    return readTenantMoveInChecklist();
  } catch {
    return [];
  }
}

function downloadBlob(data: Uint8Array, filename: string, type: string) {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function exportTenantStatement(unit: Unit, tenancy: Tenancy, entries: LedgerEntry[], year: string) {
  const branding = getReceiptBranding();
  const popup = window.open("", "_blank", "width=800,height=850");
  if (!popup) throw new Error("Allow pop-ups to export the tenant statement.");
  const lines = entries
    .map(
      (entry) =>
        `<tr><td>${escapeHtml(formatDate(entry.receivedAt))}</td><td>${escapeHtml(entry.entryType === "opening-balance" ? "Opening balance" : entry.method)}</td><td>${escapeHtml(formatUGX(entry.amount))}</td><td>${escapeHtml(entry.reference)}</td><td>${escapeHtml(formatTimeliness(entry, tenancy.dueDay))}</td></tr>`,
    )
    .join("");
  const logo =
    branding.logoChoice === "custom" && branding.customLogoDataUrl
      ? `<img src="${escapeHtml(branding.customLogoDataUrl)}" alt="" style="max-width:180px;max-height:60px">`
      : `<strong style="font-size:20px">Propatiz</strong>`;
  popup.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>Tenant statement ${escapeHtml(year)}</title><style>body{font:14px Arial,sans-serif;color:#1f2937;margin:32px;color:#213b30}header{border-bottom:3px solid ${branding.brandColor};padding:8px 0 16px}h1{margin:12px 0 4px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{text-align:left;padding:9px;border-bottom:1px solid #dfe7e1}th{background:#f3f6f2;color:#43524a}.brand{color:${branding.brandColor}}@media print{body{margin:0}}</style></head><body><header>${logo}<div>${escapeHtml(branding.landlordName)} · ${escapeHtml(branding.landlordAddress)}</div></header><h1>Tenant payment statement</h1><p>${escapeHtml(tenancy.tenantName)} · ${escapeHtml(unit.property)} · Unit ${escapeHtml(unit.unit)} · ${escapeHtml(year)}</p><table><thead><tr><th>Date</th><th>Method / type</th><th>Amount</th><th>Reference</th><th>Timing</th></tr></thead><tbody>${lines}</tbody></table><p class="brand">Generated by Propatiz · ${new Date().toLocaleDateString("en-UG")}</p></body></html>`,
  );
  popup.document.close();
  popup.focus();
  popup.print();
}
