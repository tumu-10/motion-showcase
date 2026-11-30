import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Undo2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  autoMapTenantImportHeaders,
  createTenantImportCsvTemplate,
  createTenantImportErrorsCsv,
  createTenantImportTemplate,
  parseTenantImportBytes,
  summarizeTenantImportRows,
  tenantImportFields,
  validateTenantImportFileSize,
  validateTenantImportRows,
  type TenantImportField,
  type TenantImportInput,
  type TenantImportPreviewRow,
} from "@/lib/tenant-import";
import type { TenantImportBatch } from "@/lib/rent-demo";
import type { Tenancy } from "@/lib/tenancy";
import type { Unit } from "@/lib/sample-data";

type InviteChannel = "sms" | "whatsapp";
type ImportResult = { ok: boolean; reason?: string };
type InviteResult = { sent: number; queued: number; skipped: number; message?: string };

const steps = ["Template & upload", "Map columns", "Review", "Results"];

export function TenantImportWizard({
  open,
  onOpenChange,
  units,
  tenancies,
  batches,
  onImport,
  onUndo,
  onSendInvites,
  onToggleOptOut,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: Unit[];
  tenancies: Tenancy[];
  batches: TenantImportBatch[];
  onImport: (
    rows: TenantImportPreviewRow[],
    fileName: string,
    createMissingUnits: boolean,
    onProgress: (progress: number) => void,
  ) => Promise<TenantImportBatch>;
  onUndo: (batchId: string) => ImportResult;
  onSendInvites: (batchId: string, channel: InviteChannel) => InviteResult;
  onToggleOptOut: (batchId: string, tenancyId: string, optedOut: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [sourceRows, setSourceRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<TenantImportField, number | null>>(() =>
    autoMapTenantImportHeaders([]),
  );
  const [inputs, setInputs] = useState<Array<{ rowNumber: number; input: TenantImportInput }>>([]);
  const [fileError, setFileError] = useState("");
  const [createMissingUnits, setCreateMissingUnits] = useState(false);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activeBatch, setActiveBatch] = useState<TenantImportBatch | null>(null);
  const [inviteChannel, setInviteChannel] = useState<InviteChannel>("sms");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validation = useMemo(() => validateTenantImportRows(inputs, units), [inputs, units]);
  const counts = useMemo(() => summarizeTenantImportRows(validation), [validation]);
  const currentBatch = batches.find((batch) => batch.id === activeBatch?.id) ?? activeBatch;
  const requiredFieldsMapped = tenantImportFields.every(
    (field) => !field.required || mapping[field.key] !== null,
  );
  const duplicateColumns = Object.entries(mapping).some(([field, index], position, entries) => {
    if (index === null) return false;
    return entries.slice(position + 1).some(([otherField, otherIndex]) => {
      const currentRequired = tenantImportFields.find((item) => item.key === field)?.required;
      const otherRequired = tenantImportFields.find((item) => item.key === otherField)?.required;
      return otherIndex === index && !!currentRequired && !!otherRequired;
    });
  });

  const wasOpen = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!justOpened) return;
    setStep(0);
    setFileName("");
    setHeaders([]);
    setSourceRows([]);
    setMapping(autoMapTenantImportHeaders([]));
    setInputs([]);
    setFileError("");
    setCreateMissingUnits(false);
    setExpandedRow(null);
    setProgress(0);
    setActiveBatch(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open]);

  async function handleFileChange(file?: File) {
    if (!file) return;
    const sizeError = validateTenantImportFileSize(file.size);
    if (sizeError) {
      setFileError(sizeError);
      return;
    }
    setFileError("");
    try {
      const parsed = parseTenantImportBytes(new Uint8Array(await file.arrayBuffer()));
      const nextMapping = autoMapTenantImportHeaders(parsed.headers);
      const nextInputs = parsed.rows.map((row, index) => ({
        rowNumber: index + 2,
        input: Object.fromEntries(
          tenantImportFields.map(({ key }) => [
            key,
            nextMapping[key] === null ? "" : (row[nextMapping[key]!] ?? ""),
          ]),
        ) as TenantImportInput,
      }));
      setFileName(file.name);
      setHeaders(parsed.headers);
      setSourceRows(parsed.rows);
      setMapping(nextMapping);
      setInputs(nextInputs);
      setStep(1);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "The file could not be read.");
    }
  }

  function updateMapping(field: TenantImportField, value: string) {
    const index = value === "none" ? null : Number(value);
    const nextMapping = { ...mapping, [field]: index };
    setMapping(nextMapping);
    setInputs((current) =>
      current.map((row, rowIndex) => ({
        ...row,
        input: {
          ...row.input,
          [field]: index === null ? "" : (sourceRows[rowIndex]?.[index] ?? ""),
        },
      })),
    );
  }

  function updateCell(rowNumber: number, field: TenantImportField, value: string) {
    setInputs((current) =>
      current.map((row) =>
        row.rowNumber === rowNumber ? { ...row, input: { ...row.input, [field]: value } } : row,
      ),
    );
  }

  async function runImport() {
    if (!requiredFieldsMapped || duplicateColumns) {
      setFileError("Map each required field to its own source column before continuing.");
      return;
    }
    setIsImporting(true);
    setProgress(0);
    setFileError("");
    try {
      const batch = await onImport(validation, fileName, createMissingUnits, setProgress);
      setActiveBatch(batch);
      setStep(3);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "The import could not be completed.");
    } finally {
      setIsImporting(false);
    }
  }

  function downloadXlsxTemplate() {
    const data = createTenantImportTemplate();
    downloadFile(
      new Blob([data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "propatiz-tenant-import-template.xlsx",
    );
  }

  function downloadCsvTemplate() {
    downloadFile(
      new Blob([createTenantImportCsvTemplate()], { type: "text/csv;charset=utf-8" }),
      "propatiz-tenant-import-template.csv",
    );
  }

  function downloadErrors() {
    const errors = validation.filter((row) => row.errors.length > 0);
    if (errors.length === 0) return;
    downloadFile(
      new Blob([createTenantImportErrorsCsv(errors)], { type: "text/csv;charset=utf-8" }),
      "propatiz-tenant-import-errors.csv",
    );
  }

  function undoBatch(batchId: string) {
    const result = onUndo(batchId);
    if (!result.ok) {
      toast.error("Import could not be undone", { description: result.reason });
      return;
    }
    setActiveBatch((batch) =>
      batch?.id === batchId ? { ...batch, undoneAt: new Date().toISOString() } : batch,
    );
    toast.success("Import undone");
  }

  function sendInvites(batchId: string) {
    const result = onSendInvites(batchId, inviteChannel);
    toast[result.message ? "warning" : "success"](result.message ?? "Invite queue updated", {
      description: `${result.sent} sent · ${result.queued} queued · ${result.skipped} skipped`,
    });
  }

  const canUndo = (batch: TenantImportBatch) =>
    !batch.undoneAt && Date.now() - new Date(batch.createdAt).getTime() <= 24 * 60 * 60 * 1000;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-6xl flex-col gap-0 overflow-hidden rounded-2xl bg-background p-0">
        <div className="shrink-0 border-b border-primary/10 bg-primary-soft px-4 pb-4 pt-5 sm:px-6 sm:pb-5">
          <DialogTitle className="text-xl font-bold">Import existing tenants</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">
            {step < 3 ? `Step ${step + 1} of 4: ${steps[step]}` : "Review the import result"}
          </DialogDescription>
          <div className="mt-4 grid grid-cols-4 gap-1.5" aria-hidden>
            {steps.map((label, index) => (
              <div key={label} className="h-1.5 rounded-full bg-muted">
                <div
                  className={`h-full rounded-full bg-primary transition-[width] duration-200 ease-out ${
                    index <= step ? "w-full" : "w-0"
                  }`}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {step === 0 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-bold">1. Download a template</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  The Excel workbook includes instructions and two Kampala example rows.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Button
                    variant="outline"
                    className="min-h-12 justify-start"
                    onClick={downloadXlsxTemplate}
                  >
                    <FileSpreadsheet aria-hidden /> Download Excel template
                    <Download className="ml-auto" aria-hidden />
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-12 justify-start"
                    onClick={downloadCsvTemplate}
                  >
                    <FileText aria-hidden /> Download CSV template
                    <Download className="ml-auto" aria-hidden />
                  </Button>
                </div>
              </div>
              <div className="rounded-xl border border-border p-4 sm:p-5">
                <h2 className="font-bold">2. Upload your tenant list</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  CSV or Excel (.xlsx), up to 5 MB and 1,000 tenant rows. Formula cells are treated
                  as text.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="sr-only"
                  aria-label="Choose CSV or XLSX file"
                  onChange={(event) => void handleFileChange(event.target.files?.[0])}
                />
                <Button
                  className="mt-4 min-h-12"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload aria-hidden /> Choose file
                </Button>
                {fileName && <p className="mt-3 text-sm font-medium">{fileName}</p>}
                {fileError && (
                  <p className="mt-3 text-sm font-semibold text-destructive">{fileError}</p>
                )}
              </div>
              {batches.filter((batch) => canUndo(batch)).length > 0 && (
                <section
                  className="rounded-xl border border-border p-4"
                  aria-label="Recent imports"
                >
                  <h2 className="font-bold">Recent imports</h2>
                  <ul className="mt-2 space-y-2">
                    {batches
                      .filter((batch) => canUndo(batch))
                      .slice(0, 3)
                      .map((batch) => (
                        <li
                          key={batch.id}
                          className="flex flex-wrap items-center justify-between gap-3 text-sm"
                        >
                          <span>
                            {batch.fileName} · {batch.importedCount} created ·{" "}
                            {new Date(batch.createdAt).toLocaleString("en-UG")}
                          </span>
                          <Button variant="outline" size="sm" onClick={() => undoBatch(batch.id)}>
                            <Undo2 aria-hidden /> Undo import
                          </Button>
                        </li>
                      ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-bold">Match your spreadsheet columns</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  We matched common header names automatically. Choose the correct source column for
                  any field that needs fixing.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{fileName}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {tenantImportFields.map((field) => (
                  <label key={field.key} className="grid gap-1.5 text-sm font-medium">
                    {field.label} {field.required && <span className="text-destructive">*</span>}
                    <Select
                      value={mapping[field.key] === null ? "none" : String(mapping[field.key])}
                      onValueChange={(value) => updateMapping(field.key, value)}
                    >
                      <SelectTrigger className="min-h-11 bg-card">
                        <SelectValue placeholder="Choose a column" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not provided</SelectItem>
                        {headers.map((header, index) => (
                          <SelectItem key={`${index}-${header}`} value={String(index)}>
                            {header || `Column ${index + 1}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                ))}
              </div>
              {(!requiredFieldsMapped || duplicateColumns) && (
                <p className="text-sm font-semibold text-destructive">
                  {duplicateColumns
                    ? "Required fields must use different source columns."
                    : "Map every required field before continuing."}
                </p>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-bold">Review before importing</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Select a row to edit its cells. Only rows without errors can be imported.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-sm" aria-live="polite">
                <Count label="Ready" count={counts.ready} tone="success" />
                <Count label="Warnings" count={counts.warnings} tone="warning" />
                <Count label="Errors" count={counts.errors} tone="danger" />
              </div>
              {validation.some((row) => row.errors.length > 0) && (
                <Button variant="outline" onClick={downloadErrors} className="min-h-11">
                  <Download aria-hidden /> Download errors only
                </Button>
              )}
              {validation.some((row) => !row.unitFound && row.errors.length === 0) && (
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-border p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={createMissingUnits}
                    onChange={(event) => setCreateMissingUnits(event.target.checked)}
                    className="size-4 accent-primary"
                  />
                  Create units that are not found in this property list
                </label>
              )}
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[54rem] text-left text-sm">
                  <thead className="bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-3">Row</th>
                      <th className="px-3 py-3">Tenant</th>
                      <th className="px-3 py-3">Phone</th>
                      <th className="px-3 py-3">Property · unit</th>
                      <th className="px-3 py-3 text-right">Rent</th>
                      <th className="px-3 py-3">Due day</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {validation.map((row) => (
                      <ReviewRow
                        key={row.rowNumber}
                        row={row}
                        expanded={expandedRow === row.rowNumber}
                        onToggle={() =>
                          setExpandedRow((current) =>
                            current === row.rowNumber ? null : row.rowNumber,
                          )
                        }
                        onChange={(field, value) => updateCell(row.rowNumber, field, value)}
                      />
                    ))}
                    {validation.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-muted-foreground">
                          Upload a file to see its rows here.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {fileError && <p className="text-sm font-semibold text-destructive">{fileError}</p>}
              {isImporting && (
                <div className="space-y-2" aria-live="polite">
                  <div className="flex justify-between text-sm">
                    <span>Importing rows…</span>
                    <span>{progress}%</span>
                  </div>
                  <Progress value={progress} aria-label="Tenant import progress" />
                </div>
              )}
            </div>
          )}

          {step === 3 && currentBatch && (
            <ImportResults
              batch={currentBatch}
              tenancies={tenancies}
              inviteChannel={inviteChannel}
              onInviteChannelChange={setInviteChannel}
              onSendInvites={() => sendInvites(currentBatch.id)}
              onToggleOptOut={(tenancyId, optedOut) =>
                onToggleOptOut(currentBatch.id, tenancyId, optedOut)
              }
              onUndo={() => undoBatch(currentBatch.id)}
              canUndo={canUndo(currentBatch)}
            />
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background p-3 sm:p-4">
          {step < 3 ? (
            <>
              <Button
                variant="ghost"
                className="min-h-11"
                onClick={() => setStep((current) => Math.max(0, current - 1))}
                disabled={step === 0 || isImporting}
              >
                <ArrowLeft aria-hidden /> Back
              </Button>
              {step === 0 ? (
                <span className="text-xs text-muted-foreground">Up to 5 MB · 1,000 rows</span>
              ) : step === 1 ? (
                <Button
                  className="min-h-11"
                  disabled={!requiredFieldsMapped || duplicateColumns}
                  onClick={() => setStep(2)}
                >
                  Review rows <ArrowRight aria-hidden />
                </Button>
              ) : (
                <Button
                  className="min-h-11"
                  disabled={isImporting || validation.every((row) => row.errors.length > 0)}
                  onClick={() => void runImport()}
                >
                  {isImporting ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden /> Importing…
                    </>
                  ) : (
                    <>
                      Import valid rows <ArrowRight aria-hidden />
                    </>
                  )}
                </Button>
              )}
            </>
          ) : (
            <>
              <Button variant="ghost" className="min-h-11" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button
                className="min-h-11"
                onClick={() => {
                  setStep(0);
                  setActiveBatch(null);
                  setFileName("");
                  setHeaders([]);
                  setSourceRows([]);
                  setInputs([]);
                  setMapping(autoMapTenantImportHeaders([]));
                  setFileError("");
                  setExpandedRow(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
              >
                Import another file
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Count({ label, count, tone }: { label: string; count: number; tone: string }) {
  const classes =
    tone === "success"
      ? "border-success/30 bg-success-soft text-success"
      : tone === "warning"
        ? "border-warning/30 bg-warning-soft text-warning"
        : "border-destructive/30 bg-destructive-soft text-destructive";
  return (
    <div className={`rounded-lg border p-3 text-center ${classes}`}>
      <span className="block figure text-xl font-bold">{count}</span>
      <span className="font-semibold">{label}</span>
    </div>
  );
}

function ReviewRow({
  row,
  expanded,
  onToggle,
  onChange,
}: {
  row: TenantImportPreviewRow;
  expanded: boolean;
  onToggle: () => void;
  onChange: (field: TenantImportField, value: string) => void;
}) {
  const status =
    row.status === "error"
      ? { icon: CircleAlert, label: "Error", className: "text-destructive" }
      : row.status === "warning"
        ? { icon: CircleAlert, label: "Warning", className: "text-warning" }
        : { icon: CircleCheck, label: "Ready", className: "text-success" };
  const StatusIcon = status.icon;
  return (
    <>
      <tr className="align-top">
        <td className="px-3 py-3">{row.rowNumber}</td>
        <td className="px-3 py-3 font-semibold">{row.input.tenantName || "—"}</td>
        <td className="px-3 py-3">{row.value.phone || row.input.phone || "—"}</td>
        <td className="px-3 py-3">
          {row.input.propertyName || "—"} · {row.input.unit || "—"}
        </td>
        <td className="figure px-3 py-3 text-right">
          {Number.isFinite(row.value.monthlyRent)
            ? row.value.monthlyRent.toLocaleString("en-UG")
            : "—"}
        </td>
        <td className="px-3 py-3">{row.input.dueDay || "—"}</td>
        <td className={`px-3 py-3 ${status.className}`}>
          <span className="inline-flex items-center gap-1 font-semibold">
            <StatusIcon size={16} aria-hidden /> {status.label}
          </span>
          {[...row.errors, ...row.warnings].length > 0 && (
            <ul className="mt-1 max-w-xs space-y-1 text-xs">
              {row.errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
              {row.warnings.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </td>
        <td className="px-3 py-2">
          <Button size="sm" variant="outline" className="min-h-10" onClick={onToggle}>
            {expanded ? "Done" : "Edit"}
          </Button>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={8} className="bg-muted/40 p-3 sm:p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {tenantImportFields.map((field) => (
                <label key={field.key} className="grid gap-1 text-xs font-semibold">
                  {field.label}
                  <Input
                    value={row.input[field.key]}
                    onChange={(event) => onChange(field.key, event.target.value)}
                    aria-label={`${field.label}, row ${row.rowNumber}`}
                    className="h-11 bg-card text-sm"
                  />
                </label>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ImportResults({
  batch,
  tenancies,
  inviteChannel,
  onInviteChannelChange,
  onSendInvites,
  onToggleOptOut,
  onUndo,
  canUndo,
}: {
  batch: TenantImportBatch;
  tenancies: Tenancy[];
  inviteChannel: InviteChannel;
  onInviteChannelChange: (channel: InviteChannel) => void;
  onSendInvites: () => void;
  onToggleOptOut: (tenancyId: string, optedOut: boolean) => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const created = batch.results.filter((result) => result.outcome === "created");
  const skipped = batch.results.filter((result) => result.outcome === "skipped");
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold">Import complete</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {batch.importedCount} created · {batch.skippedCount} skipped
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-success/30 bg-success-soft/40 p-4">
          <h3 className="font-bold text-success">Created ({created.length})</h3>
          {created.length === 0 ? (
            <p className="mt-2 text-sm">No tenants were created.</p>
          ) : (
            <ul className="mt-2 max-h-56 space-y-3 overflow-y-auto text-sm">
              {created.map((result) => {
                const tenancyId = result.tenancyId;
                const tenancy = tenancies.find((item) => item.id === tenancyId);
                const invite = batch.invites.find((item) => item.tenancyId === tenancyId);
                return (
                  <li
                    key={`${result.rowNumber}-${result.tenantName}`}
                    className="border-t border-success/15 pt-2"
                  >
                    <div className="font-semibold">{result.tenantName}</div>
                    <div className="text-muted-foreground">{result.unitLabel}</div>
                    <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                      <CircleCheck size={14} aria-hidden />
                      {tenancy?.inviteStatus ?? "Imported, not yet invited"}
                    </div>
                    {invite?.status === "queued" && invite.queuedUntil && (
                      <p className="text-xs text-warning">
                        Queued for {new Date(invite.queuedUntil).toLocaleString("en-UG")}
                      </p>
                    )}
                    {invite?.status !== "sent" && invite && (
                      <label className="mt-2 flex min-h-10 items-center gap-2 text-xs">
                        {tenancyId && (
                          <input
                            type="checkbox"
                            checked={tenancy?.inviteOptOut ?? false}
                            onChange={(event) => onToggleOptOut(tenancyId, event.target.checked)}
                            className="size-4 accent-primary"
                          />
                        )}
                        Do not invite this tenant (opted out)
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-warning/30 bg-warning-soft/40 p-4">
          <h3 className="font-bold text-warning">Skipped ({skipped.length})</h3>
          {skipped.length === 0 ? (
            <p className="mt-2 text-sm">No rows were skipped.</p>
          ) : (
            <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto text-sm">
              {skipped.map((result) => (
                <li
                  key={`${result.rowNumber}-${result.tenantName}`}
                  className="border-t border-warning/15 pt-2"
                >
                  <span className="font-semibold">
                    Row {result.rowNumber}: {result.tenantName || "Unnamed tenant"}
                  </span>
                  <span className="block text-muted-foreground">{result.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {created.length > 0 && (
        <section className="rounded-xl border border-border p-4">
          <h3 className="font-bold">Send tenant invitations</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Invites are sent through the configured notification adapter. Opted-out tenants and
            quiet hours (9pm–7am Kampala time) are respected.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Select
              value={inviteChannel}
              onValueChange={(value) => onInviteChannelChange(value as InviteChannel)}
            >
              <SelectTrigger className="h-11 w-40 bg-card" aria-label="Invite channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sms">SMS</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
              </SelectContent>
            </Select>
            <Button className="min-h-11" onClick={onSendInvites}>
              Send invites
            </Button>
            {canUndo && (
              <Button variant="outline" className="min-h-11" onClick={onUndo}>
                <Undo2 aria-hidden /> Undo import
              </Button>
            )}
          </div>
        </section>
      )}
      {batch.undoneAt && (
        <p className="rounded-lg border border-muted p-3 text-sm font-semibold">
          This import was undone.
        </p>
      )}
    </div>
  );
}

function downloadFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
