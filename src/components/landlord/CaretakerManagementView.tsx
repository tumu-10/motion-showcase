import { useMemo, useState } from "react";
import * as XLSX from "@e965/xlsx";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PageHeading } from "@/components/shared/DashShell";
import { printPdf } from "@/lib/documents";
import { formatUGX } from "@/lib/rent";
import {
  caretakerPermissionLabels,
  defaultCaretakerPermissions,
  type Caretaker,
  type CaretakerActivity,
  type CaretakerCashPayment,
  CaretakerComplaintUpdate,
  type CaretakerExpense,
  type CaretakerPermissions,
} from "@/lib/caretaker";

type PropertyOption = { id: string; name: string };
type ReviewDecision = "approved" | "rejected";

export function CaretakerManagementView({
  caretakers,
  properties,
  expenses,
  cashPayments,
  activity,
  complaintUpdates,
  onInvite,
  onSaveControls,
  onChangeStatus,
  onReviewExpense,
  onReviewCashPayment,
}: {
  caretakers: Caretaker[];
  properties: PropertyOption[];
  expenses: CaretakerExpense[];
  cashPayments: CaretakerCashPayment[];
  activity: CaretakerActivity[];
  complaintUpdates: CaretakerComplaintUpdate[];
  onInvite: (input: {
    name: string;
    phone: string;
    propertyIds: string[];
    permissions: CaretakerPermissions;
    expenseApprovalLimit: number;
  }) => string;
  onSaveControls: (
    caretakerId: string,
    permissions: CaretakerPermissions,
    expenseApprovalLimit: number,
  ) => void;
  onChangeStatus: (caretaker: Caretaker, status: "suspended" | "removed") => void;
  onReviewExpense: (expenseId: string, decision: ReviewDecision) => void;
  onReviewCashPayment: (paymentId: string, decision: ReviewDecision) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [propertyIds, setPropertyIds] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<CaretakerPermissions>({
    ...defaultCaretakerPermissions,
  });
  const [limit, setLimit] = useState("100000");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [reportPropertyId, setReportPropertyId] = useState("all");
  const [editing, setEditing] = useState<Record<string, CaretakerPermissions>>({});
  const [limits, setLimits] = useState<Record<string, string>>({});

  const awaitingExpenses = expenses.filter((entry) => entry.status === "awaiting-approval");
  const awaitingCash = cashPayments.filter((entry) => entry.status === "awaiting-approval");
  const weeklyActivity = activity.filter(
    (entry) => Date.now() - new Date(entry.createdAt).getTime() <= 7 * 24 * 60 * 60 * 1000,
  );
  const weeklyAutoApprovedExpenses = expenses.filter(
    (entry) =>
      entry.status === "approved" &&
      entry.reviewedBy === "Auto-approved under caretaker limit" &&
      Date.now() - new Date(entry.createdAt).getTime() <= 7 * 24 * 60 * 60 * 1000,
  );
  const reportRows = useMemo(
    () =>
      expenses.filter(
        (entry) =>
          entry.status === "approved" &&
          entry.createdAt.startsWith(month) &&
          (reportPropertyId === "all" || entry.propertyId === reportPropertyId),
      ),
    [expenses, month, reportPropertyId],
  );
  const totalThisMonth = reportRows.reduce((total, entry) => total + entry.amount, 0);
  const propertyTotals = properties
    .filter((property) => reportPropertyId === "all" || property.id === reportPropertyId)
    .map((property) => ({
      ...property,
      total: reportRows
        .filter((entry) => entry.propertyId === property.id)
        .reduce((sum, entry) => sum + entry.amount, 0),
    }));

  function submitInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedLimit = Number(limit);
    if (!name.trim() || !phone.trim() || propertyIds.length === 0) {
      toast.error("Add the caretaker's name, phone and at least one property.");
      return;
    }
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 0) {
      toast.error("Enter a non-negative whole-number expense limit in UGX.");
      return;
    }
    try {
      setIssuedCode(
        onInvite({
          name: name.trim(),
          phone: phone.trim(),
          propertyIds,
          permissions,
          expenseApprovalLimit: parsedLimit,
        }),
      );
      setName("");
      setPhone("");
      setPropertyIds([]);
      setPermissions({ ...defaultCaretakerPermissions });
      setLimit("100000");
      toast.success("Caretaker invite created.");
    } catch (error) {
      toast.error("Caretaker invite could not be created.", {
        description: error instanceof Error ? error.message : "Check the details and try again.",
      });
    }
  }

  function exportExcel() {
    const rows = [
      ["Property", "Date", "Category", "Caretaker", "UGX", "Status", "Notes"],
      ...reportRows.map((entry) => [
        properties.find((property) => property.id === entry.propertyId)?.name ?? entry.propertyId,
        entry.createdAt.slice(0, 10),
        entry.category,
        caretakers.find((caretaker) => caretaker.id === entry.caretakerId)?.name ?? "Caretaker",
        entry.amount,
        entry.status,
        entry.note,
      ]),
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Expenses");
    const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `propatiz-expenses-${month}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf() {
    try {
      printPdf(
        `Caretaker expenses · ${month}`,
        [
          ["Month", month],
          ["Approved expenses", String(reportRows.length)],
          ["Total approved", formatUGX(totalThisMonth)],
          ...propertyTotals.map(
            (property) => [property.name, formatUGX(property.total)] as [string, string],
          ),
        ],
        "Expenses are based on approved caretaker submissions recorded in this demo.",
      );
    } catch (error) {
      toast.error("Expense report could not be opened.", {
        description: error instanceof Error ? error.message : "Allow pop-ups and try again.",
      });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PROPERTY TEAM" title="Caretakers">
        <p className="max-w-xl text-sm text-muted-foreground">
          Grant access only to selected properties. Every permission starts off disabled.
        </p>
      </PageHeading>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Weekly caretaker summary">
        <SummaryCard
          label="Caretakers"
          value={String(caretakers.filter((item) => item.status !== "removed").length)}
        />
        <SummaryCard label="Activity this week" value={String(weeklyActivity.length)} />
        <SummaryCard
          label="Awaiting review"
          value={String(awaitingExpenses.length + awaitingCash.length)}
        />
      </section>

      <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="invite-caretaker-title">
        <div>
          <h2 id="invite-caretaker-title" className="text-lg font-bold">
            Invite a caretaker
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            They join using the invite code, phone verification and a PIN.
          </p>
        </div>
        <form className="space-y-4" onSubmit={submitInvite}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="caretaker-name">Full name</Label>
              <Input
                id="caretaker-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="caretaker-phone">Ugandan phone</Label>
              <Input
                id="caretaker-phone"
                type="tel"
                inputMode="tel"
                placeholder="0772 123 456"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
              />
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Assigned properties</legend>
            <p className="text-xs text-muted-foreground">Nothing is selected by default.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {properties.map((property) => (
                <label
                  key={property.id}
                  className="flex min-h-11 items-center gap-3 rounded-lg border p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={propertyIds.includes(property.id)}
                    onChange={(event) =>
                      setPropertyIds((current) =>
                        event.target.checked
                          ? [...current, property.id]
                          : current.filter((id) => id !== property.id),
                      )
                    }
                    className="size-4 accent-primary"
                  />
                  {property.name}
                </label>
              ))}
            </div>
          </fieldset>
          <PermissionSwitches
            permissions={permissions}
            onChange={(key, checked) =>
              setPermissions((current) => ({ ...current, [key]: checked }))
            }
          />
          <div className="max-w-xs space-y-2">
            <Label htmlFor="caretaker-limit">Expense approval limit (UGX)</Label>
            <Input
              id="caretaker-limit"
              type="number"
              min="0"
              step="1"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Default UGX 100,000. Expenses above this amount wait for your approval.
            </p>
          </div>
          <Button type="submit" className="min-h-11">
            Create invite code
          </Button>
        </form>
        {issuedCode && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4" role="status">
            <p className="font-semibold">Share this single-use caretaker invite</p>
            <p className="mt-1 break-all font-mono text-lg tracking-widest">{issuedCode}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Open /join/{issuedCode}. Invite expires in 14 days.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11"
              onClick={() =>
                void navigator.clipboard.writeText(`${window.location.origin}/join/${issuedCode}`)
              }
            >
              Copy invite link
            </Button>
          </div>
        )}
      </section>

      <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="caretaker-list-title">
        <h2 id="caretaker-list-title" className="text-lg font-bold">
          Access and controls
        </h2>
        {caretakers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No caretakers have been invited.</p>
        ) : (
          <ul className="space-y-3">
            {caretakers.map((caretaker) => {
              const currentPermissions = editing[caretaker.id] ?? caretaker.permissions;
              return (
                <li key={caretaker.id} className="rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{caretaker.name}</h3>
                      <p className="text-sm text-muted-foreground">{caretaker.phone}</p>
                      <p className="mt-1 text-xs">
                        {caretaker.status} ·{" "}
                        {caretaker.propertyIds
                          .map(
                            (id) => properties.find((property) => property.id === id)?.name ?? id,
                          )
                          .join(", ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {caretaker.status === "active" || caretaker.status === "invited" ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => onChangeStatus(caretaker, "suspended")}
                        >
                          Suspend access
                        </Button>
                      ) : null}
                      {caretaker.status !== "removed" && (
                        <Button
                          type="button"
                          variant="destructive"
                          className="min-h-11"
                          onClick={() => onChangeStatus(caretaker, "removed")}
                        >
                          Remove caretaker
                        </Button>
                      )}
                    </div>
                  </div>
                  <details className="mt-3">
                    <summary className="cursor-pointer py-2 text-sm font-semibold">
                      Edit permissions and expense limit
                    </summary>
                    <div className="mt-3 space-y-4">
                      <PermissionSwitches
                        permissions={currentPermissions}
                        onChange={(key, checked) =>
                          setEditing((current) => ({
                            ...current,
                            [caretaker.id]: { ...currentPermissions, [key]: checked },
                          }))
                        }
                      />
                      <div className="max-w-xs space-y-2">
                        <Label htmlFor={`limit-${caretaker.id}`}>
                          Expense approval limit (UGX)
                        </Label>
                        <Input
                          id={`limit-${caretaker.id}`}
                          type="number"
                          min="0"
                          step="1"
                          value={limits[caretaker.id] ?? String(caretaker.expenseApprovalLimit)}
                          onChange={(event) =>
                            setLimits((current) => ({
                              ...current,
                              [caretaker.id]: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        className="min-h-11"
                        onClick={() => {
                          const newLimit = Number(
                            limits[caretaker.id] ?? caretaker.expenseApprovalLimit,
                          );
                          if (!Number.isSafeInteger(newLimit) || newLimit < 0) {
                            toast.error("Enter a non-negative whole-number limit.");
                            return;
                          }
                          onSaveControls(caretaker.id, currentPermissions, newLimit);
                          toast.success("Caretaker controls saved.");
                        }}
                      >
                        Save controls
                      </Button>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ReviewQueue
        expenses={awaitingExpenses}
        cashPayments={awaitingCash}
        properties={properties}
        caretakers={caretakers}
        onReviewExpense={onReviewExpense}
        onReviewCashPayment={onReviewCashPayment}
      />

      <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="expense-report-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="expense-report-title" className="text-lg font-bold">
              Monthly expenses by property
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Approved expenses only.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Report month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="min-h-11 w-40"
            />
            <select
              aria-label="Report property"
              value={reportPropertyId}
              onChange={(event) => setReportPropertyId(event.target.value)}
              className="min-h-11 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="all">All properties</option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </select>
            <Button type="button" variant="outline" className="min-h-11" onClick={exportExcel}>
              Export Excel
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={exportPdf}>
              Export PDF
            </Button>
          </div>
        </div>
        <p className="font-semibold">Total: {formatUGX(totalThisMonth)}</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {propertyTotals.map((property) => (
            <li
              key={property.id}
              className="flex justify-between rounded-lg bg-muted/50 p-3 text-sm"
            >
              <span>{property.name}</span>
              <strong>{formatUGX(property.total)}</strong>
            </li>
          ))}
        </ul>
      </section>

      <section
        className="surface space-y-3 p-4 sm:p-5"
        aria-labelledby="weekly-caretaker-summary-title"
      >
        <h2 id="weekly-caretaker-summary-title" className="text-lg font-bold">
          Weekly caretaker summary
        </h2>
        <p className="text-sm text-muted-foreground">
          {weeklyActivity.length} actions · {weeklyAutoApprovedExpenses.length} auto-approved
          expenses ·{" "}
          {formatUGX(weeklyAutoApprovedExpenses.reduce((sum, entry) => sum + entry.amount, 0))}{" "}
          reviewed spend
        </p>
        {weeklyAutoApprovedExpenses.length > 0 && (
          <ul className="space-y-2">
            {weeklyAutoApprovedExpenses.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted/50 p-3 text-sm"
              >
                <span>
                  {properties.find((property) => property.id === entry.propertyId)?.name} ·{" "}
                  {caretakers.find((item) => item.id === entry.caretakerId)?.name} ·{" "}
                  {entry.category}
                </span>
                <strong>{formatUGX(entry.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
        {complaintUpdates.length > 0 && (
          <div>
            <h3 className="font-semibold">Recent complaint updates</h3>
            <ul className="mt-2 space-y-2">
              {[...complaintUpdates]
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .slice(0, 10)
                .map((update) => (
                  <li key={update.id} className="rounded-lg border p-3 text-sm">
                    <p className="font-medium">
                      {caretakers.find((item) => item.id === update.caretakerId)?.name} ·{" "}
                      {properties.find((item) => item.id === update.propertyId)?.name} ·{" "}
                      {update.status}
                    </p>
                    {update.vendor && <p>Vendor: {update.vendor}</p>}
                    {update.note && <p>{update.note}</p>}
                    {update.photoDataUrl && (
                      <img
                        src={update.photoDataUrl}
                        alt="Caretaker complaint evidence"
                        className="mt-2 max-h-40 rounded-md object-contain"
                      />
                    )}
                    <time className="text-xs text-muted-foreground">
                      {new Date(update.createdAt).toLocaleString("en-UG")}
                    </time>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>

      <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="caretaker-activity-title">
        <h2 id="caretaker-activity-title" className="text-lg font-bold">
          Caretaker activity log
        </h2>
        {activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">No caretaker actions have been recorded.</p>
        ) : (
          <ul className="divide-y divide-border">
            {[...activity]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 50)
              .map((entry) => (
                <li key={entry.id} className="py-3 text-sm">
                  <p className="font-medium">
                    {caretakers.find((item) => item.id === entry.caretakerId)?.name ?? "Caretaker"}{" "}
                    ·{" "}
                    {properties.find((item) => item.id === entry.propertyId)?.name ??
                      entry.propertyId}
                  </p>
                  <p>
                    {entry.action}
                    {entry.details ? ` · ${entry.details}` : ""}
                  </p>
                  <time className="text-xs text-muted-foreground">
                    {new Date(entry.createdAt).toLocaleString("en-UG")}
                  </time>
                </li>
              ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PermissionSwitches({
  permissions,
  onChange,
}: {
  permissions: CaretakerPermissions;
  onChange: (permission: keyof CaretakerPermissions, checked: boolean) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Permissions</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(caretakerPermissionLabels) as (keyof CaretakerPermissions)[]).map((key) => (
          <label
            key={key}
            className="flex min-h-12 items-center justify-between gap-3 rounded-lg border p-3 text-sm"
          >
            <span>{caretakerPermissionLabels[key]}</span>
            <Switch
              checked={permissions[key]}
              onCheckedChange={(checked) => onChange(key, checked)}
              aria-label={caretakerPermissionLabels[key]}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ReviewQueue({
  expenses,
  cashPayments,
  properties,
  caretakers,
  onReviewExpense,
  onReviewCashPayment,
}: {
  expenses: CaretakerExpense[];
  cashPayments: CaretakerCashPayment[];
  properties: PropertyOption[];
  caretakers: Caretaker[];
  onReviewExpense: (id: string, decision: ReviewDecision) => void;
  onReviewCashPayment: (id: string, decision: ReviewDecision) => void;
}) {
  return (
    <section className="surface space-y-4 p-4 sm:p-5" aria-labelledby="caretaker-review-title">
      <h2 id="caretaker-review-title" className="text-lg font-bold">
        Approval queue
      </h2>
      {expenses.length + cashPayments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing is waiting for approval.</p>
      ) : (
        <ul className="space-y-3">
          {expenses.map((expense) => (
            <li key={expense.id} className="rounded-lg border p-3">
              <p className="font-semibold">
                {formatUGX(expense.amount)} · {expense.category}
              </p>
              <p className="text-sm">
                {properties.find((item) => item.id === expense.propertyId)?.name} ·{" "}
                {caretakers.find((item) => item.id === expense.caretakerId)?.name}
              </p>
              <p className="text-sm text-muted-foreground">{expense.note}</p>
              <img
                src={expense.receiptDataUrl}
                alt="Caretaker expense receipt"
                className="mt-2 max-h-48 rounded-md object-contain"
              />
              <DecisionButtons onDecision={(decision) => onReviewExpense(expense.id, decision)} />
            </li>
          ))}
          {cashPayments.map((payment) => (
            <li key={payment.id} className="rounded-lg border p-3">
              <p className="font-semibold">Cash payment · {formatUGX(payment.amount)}</p>
              <p className="text-sm">
                {payment.tenantName} · Unit {payment.unitId} ·{" "}
                {properties.find((item) => item.id === payment.propertyId)?.name}
              </p>
              <p className="text-sm text-muted-foreground">{payment.note}</p>
              <DecisionButtons
                onDecision={(decision) => onReviewCashPayment(payment.id, decision)}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Under-limit auto-approved expenses remain visible here in the weekly activity review.
      </p>
    </section>
  );
}

function DecisionButtons({ onDecision }: { onDecision: (decision: ReviewDecision) => void }) {
  return (
    <div className="mt-3 flex gap-2">
      <Button type="button" className="min-h-11" onClick={() => onDecision("approved")}>
        Approve
      </Button>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={() => onDecision("rejected")}
      >
        Reject
      </Button>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="surface p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
    </article>
  );
}
