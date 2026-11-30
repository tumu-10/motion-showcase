import * as XLSX from "@e965/xlsx";
import type { Unit } from "@/lib/sample-data";
import { normalizeUgPhone } from "@/lib/rent";

export const MAX_TENANT_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_TENANT_IMPORT_ROWS = 1_000;
const MAX_TENANT_IMPORT_COLUMNS = 64;

export const tenantImportFields = [
  { key: "propertyName", label: "Property name", required: true },
  { key: "unit", label: "Unit", required: true },
  { key: "tenantName", label: "Tenant full name", required: true },
  { key: "phone", label: "Phone", required: true },
  { key: "nationalId", label: "National ID", required: false },
  { key: "monthlyRent", label: "Monthly rent (UGX)", required: true },
  { key: "dueDay", label: "Rent due day", required: true },
  { key: "moveInDate", label: "Move-in date", required: true },
  { key: "monthsPaidInAdvance", label: "Months paid in advance", required: false },
  { key: "securityDepositHeld", label: "Security deposit held (UGX)", required: false },
  { key: "currentBalanceOwed", label: "Current balance owed (UGX)", required: false },
  { key: "lastPaymentDate", label: "Last payment date", required: false },
  { key: "lastPaymentAmount", label: "Last payment amount (UGX)", required: false },
  { key: "notes", label: "Notes", required: false },
] as const;

export type TenantImportField = (typeof tenantImportFields)[number]["key"];
export type TenantImportInput = Record<TenantImportField, string>;

export type TenantImportRecord = Omit<
  TenantImportInput,
  | "monthlyRent"
  | "dueDay"
  | "moveInDate"
  | "monthsPaidInAdvance"
  | "securityDepositHeld"
  | "currentBalanceOwed"
  | "lastPaymentDate"
  | "lastPaymentAmount"
> & {
  monthlyRent: number;
  dueDay: number;
  moveInDate: string;
  monthsPaidInAdvance: number;
  securityDepositHeld: number;
  currentBalanceOwed: number;
  lastPaymentDate: string;
  lastPaymentAmount: number;
};

export type TenantImportPreviewRow = {
  rowNumber: number;
  input: TenantImportInput;
  value: TenantImportRecord;
  errors: string[];
  warnings: string[];
  unitFound: boolean;
  status: "ready" | "warning" | "error";
};

export type TenantImportValidationSummary = {
  ready: number;
  warnings: number;
  errors: number;
};

export type TenantImportParseResult = {
  headers: string[];
  rows: string[][];
  format: "csv" | "xlsx";
};

const aliases: Record<TenantImportField, string[]> = {
  propertyName: ["property", "building", "estate", "property name", "building name"],
  unit: ["unit name", "unit number", "house no", "house number", "flat", "apartment"],
  tenantName: ["tenant", "tenant name", "full name", "tenant full name", "resident"],
  phone: ["mobile", "mobile number", "phone number", "telephone", "contact number"],
  nationalId: ["national id", "national id number", "nin", "id number", "nin number"],
  monthlyRent: ["rent", "monthly rent", "rent amount", "monthly rent ugx"],
  dueDay: ["due day", "rent due day", "rent due date day", "payment due day"],
  moveInDate: ["move in", "move-in", "move in date", "move-in date", "start date"],
  monthsPaidInAdvance: ["advance months", "months in advance", "months paid in advance"],
  securityDepositHeld: ["deposit", "deposit held", "security deposit", "security deposit held"],
  currentBalanceOwed: ["balance", "arrears", "balance owed", "current balance owed"],
  lastPaymentDate: ["last payment", "last paid date", "last payment date"],
  lastPaymentAmount: ["last payment amount", "last paid amount", "payment amount"],
  notes: ["note", "comments", "remarks"],
};

const blankInput = (): TenantImportInput => ({
  propertyName: "",
  unit: "",
  tenantName: "",
  phone: "",
  nationalId: "",
  monthlyRent: "",
  dueDay: "",
  moveInDate: "",
  monthsPaidInAdvance: "",
  securityDepositHeld: "",
  currentBalanceOwed: "",
  lastPaymentDate: "",
  lastPaymentAmount: "",
  notes: "",
});

export function normalizeTenantImportHeader(header: string) {
  return header.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
}

export function autoMapTenantImportHeaders(
  headers: string[],
): Record<TenantImportField, number | null> {
  const normalizedHeaders = headers.map(normalizeTenantImportHeader);
  return Object.fromEntries(
    tenantImportFields.map(({ key, label }) => {
      const candidates = [label, key, ...aliases[key]].map(normalizeTenantImportHeader);
      const index = normalizedHeaders.findIndex((header) => candidates.includes(header));
      return [key, index < 0 ? null : index];
    }),
  ) as Record<TenantImportField, number | null>;
}

export function validateTenantImportFileSize(size: number) {
  if (!Number.isFinite(size) || size <= 0) return "Choose a non-empty spreadsheet file.";
  if (size > MAX_TENANT_IMPORT_BYTES) return "The file must be 5 MB or smaller.";
  return null;
}

export function parseTenantImportBytes(bytes: Uint8Array): TenantImportParseResult {
  const sizeError = validateTenantImportFileSize(bytes.byteLength);
  if (sizeError) throw new Error(sizeError);

  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(bytes, {
        type: "array",
        cellFormula: true,
        sheetRows: MAX_TENANT_IMPORT_ROWS + 2,
      });
    } catch {
      throw new Error("This file is not a readable Excel workbook.");
    }
    const sheetName =
      workbook.SheetNames.find((name) => name !== "Instructions") ?? workbook.SheetNames[0];
    const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
    if (!sheet) throw new Error("The Excel workbook does not contain a data sheet.");
    const rows = worksheetToTextRows(sheet);
    return makeParseResult(rows, "xlsx");
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    throw new Error("The file content is not a valid CSV or XLSX file.");
  }
  if (text.includes("\0") || !/[,\t;]/.test(text)) {
    throw new Error("The file content is not a valid CSV or XLSX file.");
  }
  return makeParseResult(parseCsvRows(text), "csv");
}

export function parseTenantImportDate(input: string | number) {
  if (typeof input === "number" && Number.isFinite(input)) {
    if (input < 1 || input > 2_958_465) return null;
    return isoDateFromUtcMilliseconds(Date.UTC(1899, 11, 30) + Math.floor(input) * 86_400_000);
  }
  if (typeof input !== "string") return null;

  const value = input.trim();
  if (!value) return null;
  if (/^\d{1,6}(?:\.\d+)?$/.test(value)) return parseTenantImportDate(Number(value));

  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (dmy) return makeIsoDate(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) return makeIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  return null;
}

export function validateTenantImportRows(
  inputs: Array<{ rowNumber: number; input: TenantImportInput }>,
  units: Unit[],
): TenantImportPreviewRow[] {
  const seenPhones = new Set<string>();
  const seenUnits = new Set<string>();

  return inputs.map(({ rowNumber, input }) => {
    const value = parseInput(input);
    const errors: string[] = [];
    const warnings: string[] = [];

    for (const { key, label, required } of tenantImportFields) {
      if (required && !input[key].trim()) errors.push(`${label} is required.`);
    }
    if (input.phone.trim()) {
      const normalizedPhone = normalizePhone(input.phone);
      if (!normalizedPhone) errors.push("Enter a valid Uganda mobile number.");
      else if (seenPhones.has(normalizedPhone)) errors.push("Phone is duplicated in this file.");
      else seenPhones.add(normalizedPhone);
    }

    const unitKey = makeUnitKey(input.propertyName, input.unit);
    if (input.propertyName.trim() && input.unit.trim()) {
      if (seenUnits.has(unitKey)) errors.push("Unit is duplicated in this file.");
      else seenUnits.add(unitKey);
    }

    if (
      input.monthlyRent.trim() &&
      (!Number.isSafeInteger(value.monthlyRent) || value.monthlyRent <= 0)
    ) {
      errors.push("Monthly rent must be a positive whole-UGX amount.");
    }
    if (
      input.dueDay.trim() &&
      (!Number.isInteger(value.dueDay) || value.dueDay < 1 || value.dueDay > 28)
    ) {
      errors.push("Rent due day must be between 1 and 28.");
    }
    if (input.moveInDate.trim() && !value.moveInDate) {
      errors.push("Enter a valid date (DD/MM/YYYY or an Excel date).");
    }
    if (input.monthsPaidInAdvance.trim() && !isNonNegativeInteger(value.monthsPaidInAdvance)) {
      errors.push("Months paid in advance must be a non-negative whole number.");
    }
    if (input.securityDepositHeld.trim() && !isNonNegativeInteger(value.securityDepositHeld)) {
      errors.push("Security deposit must be a non-negative whole-UGX amount.");
    }
    if (input.currentBalanceOwed.trim() && !isNonNegativeInteger(value.currentBalanceOwed)) {
      errors.push("Current balance owed must be a non-negative whole-UGX amount.");
    }
    if (input.lastPaymentAmount.trim() && !isNonNegativeInteger(value.lastPaymentAmount)) {
      errors.push("Last payment amount must be a non-negative whole-UGX amount.");
    }
    if (value.lastPaymentAmount > 0 && !value.lastPaymentDate) {
      errors.push("Add a last payment date when a last payment amount is provided.");
    } else if (input.lastPaymentDate.trim() && !value.lastPaymentDate) {
      errors.push("Enter a valid last payment date.");
    }

    const matchingUnit = units.find((unit) => makeUnitKey(unit.property, unit.unit) === unitKey);
    if (matchingUnit?.tenant) errors.push("This unit already has a tenant.");
    if (input.propertyName.trim() && input.unit.trim() && !matchingUnit) {
      warnings.push("Unit not found. You can create it during import.");
    }
    if (value.monthlyRent > 0 && value.securityDepositHeld > value.monthlyRent) {
      warnings.push("Deposit is above one month's rent (Landlord and Tenant Act 2022).");
    }
    if (value.monthlyRent > 0 && value.currentBalanceOwed > value.monthlyRent * 3) {
      warnings.push("Balance owed is above three months of rent.");
    }

    return {
      rowNumber,
      input,
      value,
      errors,
      warnings,
      unitFound: !!matchingUnit,
      status: errors.length ? "error" : warnings.length ? "warning" : "ready",
    };
  });
}

export function summarizeTenantImportRows(
  rows: TenantImportPreviewRow[],
): TenantImportValidationSummary {
  return rows.reduce(
    (summary, row) => {
      if (row.status === "error") summary.errors += 1;
      else if (row.status === "warning") summary.warnings += 1;
      else summary.ready += 1;
      return summary;
    },
    { ready: 0, warnings: 0, errors: 0 },
  );
}

export function createTenantImportTemplate(today = new Date()) {
  const date = formatIsoDate(today);
  const header = tenantImportFields.map((field) => field.label);
  const examples = [
    [
      "Kololo Heights",
      "B4",
      "Amina Nakato",
      "0772 123 456",
      "",
      "1200000",
      "5",
      date,
      "0",
      "500000",
      "1200000",
      "",
      "",
      "Existing tenant; opening balance captured",
    ],
    [
      "Ntinda Court",
      "C2",
      "Grace Achieng",
      "+256 752 555 010",
      "",
      "850000",
      "10",
      date,
      "1",
      "850000",
      "0",
      date,
      "850000",
      "Paid last rent by mobile money",
    ],
  ];
  const workbook = XLSX.utils.book_new();
  const instructions = XLSX.utils.aoa_to_sheet([
    ["Propatiz tenant import"],
    ["Fill the Tenants sheet. Keep one tenant per row and do not rename the column headers."],
    [
      "Required: Property name, Unit, Tenant full name, Phone, Monthly rent, Rent due day, Move-in date.",
    ],
    ["Phone numbers must be Ugandan mobile numbers. Rent due day must be 1 to 28."],
    ["Dates may be DD/MM/YYYY or Excel dates. Money values are whole UGX amounts."],
    ["Months paid in advance defaults to 0. Security deposit and balance owed default to 0."],
    ["Existing tenants are imported as records; move-in advance/deposit rules are not applied."],
    ["Do not enter spreadsheet formulas. Formula cells are treated as plain text."],
  ]);
  const tenants = XLSX.utils.aoa_to_sheet([header, ...examples]);
  XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
  XLSX.utils.book_append_sheet(workbook, tenants, "Tenants");
  return XLSX.write(workbook, { bookType: "xlsx", type: "array" });
}

export function createTenantImportCsvTemplate(today = new Date()) {
  const header = tenantImportFields.map((field) => field.label);
  const rows = [
    [
      "Kololo Heights",
      "B4",
      "Amina Nakato",
      "0772 123 456",
      "",
      "1200000",
      "5",
      formatIsoDate(today),
      "0",
      "500000",
      "1200000",
      "",
      "",
      "Existing tenant; opening balance captured",
    ],
    [
      "Ntinda Court",
      "C2",
      "Grace Achieng",
      "+256 752 555 010",
      "",
      "850000",
      "10",
      formatIsoDate(today),
      "1",
      "850000",
      "0",
      formatIsoDate(today),
      "850000",
      "Paid last rent by mobile money",
    ],
  ];
  return [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");
}

export function createTenantImportErrorsCsv(rows: TenantImportPreviewRow[]) {
  const header = [...tenantImportFields.map((field) => field.label), "Import errors", "Warnings"];
  const output = rows
    .filter((row) => row.errors.length > 0)
    .map((row) => [
      ...tenantImportFields.map(({ key }) => row.input[key]),
      row.errors.join("; "),
      row.warnings.join("; "),
    ]);
  return [header, ...output].map((row) => row.map(csvEscape).join(",")).join("\r\n");
}

function parseInput(input: TenantImportInput): TenantImportRecord {
  const phone = normalizePhone(input.phone) ?? input.phone.trim();
  return {
    ...input,
    phone,
    monthlyRent: parseAmount(input.monthlyRent),
    dueDay: parseNumber(input.dueDay),
    moveInDate: parseTenantImportDate(input.moveInDate) ?? "",
    monthsPaidInAdvance: parseNumber(input.monthsPaidInAdvance),
    securityDepositHeld: parseAmount(input.securityDepositHeld),
    currentBalanceOwed: parseAmount(input.currentBalanceOwed),
    lastPaymentDate: parseTenantImportDate(input.lastPaymentDate) ?? "",
    lastPaymentAmount: parseAmount(input.lastPaymentAmount),
  };
}

function normalizePhone(phone: string) {
  const trimmed = phone.trim().replace(/[\s()-]/g, "");
  const phoneForNormalizer = /^7\d{8}$/.test(trimmed) ? `0${trimmed}` : trimmed;
  const local = normalizeUgPhone(phoneForNormalizer);
  return local ? `+256${local.slice(1)}` : null;
}

function parseAmount(value: string) {
  const normalized = value
    .trim()
    .replace(/^(?:UGX|USh)\s*/i, "")
    .replace(/,/g, "");
  if (!normalized) return 0;
  const number = Number(normalized);
  return Number.isSafeInteger(number) ? number : Number.NaN;
}

function parseNumber(value: string) {
  const normalized = value.trim().replace(/,/g, "");
  if (!normalized) return 0;
  const number = Number(normalized);
  return Number.isSafeInteger(number) ? number : Number.NaN;
}

function isNonNegativeInteger(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

function makeUnitKey(property: string, unit: string) {
  return `${property.trim().toLocaleLowerCase()}::${unit.trim().toLocaleLowerCase()}`;
}

function makeParseResult(rows: string[][], format: "csv" | "xlsx"): TenantImportParseResult {
  if (rows.length === 0) throw new Error("The file does not contain a header row.");
  const headers = rows[0]!.map((cell) => cell.trim());
  if (
    headers.length > MAX_TENANT_IMPORT_COLUMNS ||
    rows.some((row) => row.length > MAX_TENANT_IMPORT_COLUMNS)
  ) {
    throw new Error(`The file can contain at most ${MAX_TENANT_IMPORT_COLUMNS} columns.`);
  }
  const dataRows = rows.slice(1).filter((row) => row.some((cell) => cell.trim() !== ""));
  if (dataRows.length > MAX_TENANT_IMPORT_ROWS) {
    throw new Error(
      `The file can contain at most ${MAX_TENANT_IMPORT_ROWS.toLocaleString()} tenant rows.`,
    );
  }
  if (dataRows.length === 0) throw new Error("Add at least one tenant row below the header.");
  return { headers, rows: dataRows, format };
}

function worksheetToTextRows(sheet: XLSX.WorkSheet) {
  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
  if (range.e.c - range.s.c + 1 > MAX_TENANT_IMPORT_COLUMNS) {
    throw new Error(`The file can contain at most ${MAX_TENANT_IMPORT_COLUMNS} columns.`);
  }
  const rows: string[][] = [];
  for (let row = range.s.r; row <= Math.min(range.e.r, MAX_TENANT_IMPORT_ROWS + 1); row += 1) {
    const cells: string[] = [];
    for (let column = range.s.c; column <= range.e.c; column += 1) {
      const address = XLSX.utils.encode_cell({ r: row, c: column });
      const cell = sheet[address];
      cells.push(cell?.f ? `=${cell.f}` : cell?.v == null ? "" : String(cell.v));
    }
    rows.push(cells);
  }
  return rows;
}

function parseCsvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!;
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"' && cell.length === 0) quoted = true;
    else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (character === "\r" && text[index + 1] === "\n") index += 1;
    } else cell += character;
  }
  if (quoted) throw new Error("The CSV file contains an unclosed quoted field.");
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function csvEscape(value: string) {
  const safe = /^[=+\-@]/.test(value.trim()) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function makeIsoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return isoDateFromUtcMilliseconds(date.getTime());
}

function isoDateFromUtcMilliseconds(milliseconds: number) {
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

function formatIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}
