import * as XLSX from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import {
  autoMapTenantImportHeaders,
  createTenantImportErrorsCsv,
  MAX_TENANT_IMPORT_BYTES,
  parseTenantImportBytes,
  parseTenantImportDate,
  tenantImportFields,
  validateTenantImportFileSize,
  validateTenantImportRows,
  type TenantImportInput,
} from "@/lib/tenant-import";
import type { Unit } from "@/lib/sample-data";

const vacantUnit: Unit = {
  id: "unit-1",
  property: "Kololo Heights",
  unit: "B4",
  tenant: null,
  phone: "",
  rent: 1_200_000,
  dueDay: 5,
  daysUntilDue: 0,
  paid: false,
  leaseEnds: "-",
};

function row(overrides: Partial<TenantImportInput> = {}): TenantImportInput {
  return {
    propertyName: "Kololo Heights",
    unit: "B4",
    tenantName: "Amina Nakato",
    phone: "0772 123 456",
    nationalId: "",
    monthlyRent: "1200000",
    dueDay: "5",
    moveInDate: "15/01/2025",
    monthsPaidInAdvance: "",
    securityDepositHeld: "",
    currentBalanceOwed: "",
    lastPaymentDate: "",
    lastPaymentAmount: "",
    notes: "",
    ...overrides,
  };
}

describe("tenant import parsing and validation", () => {
  it("maps common headers and validates a ready tenant row", () => {
    const mapping = autoMapTenantImportHeaders(["Property", "House No", "Mobile", "Rent"]);
    expect(mapping).toMatchObject({
      propertyName: 0,
      unit: 1,
      phone: 2,
      monthlyRent: 3,
      tenantName: null,
    });

    const [preview] = validateTenantImportRows([{ rowNumber: 2, input: row() }], [vacantUnit]);
    expect(preview).toMatchObject({
      status: "ready",
      value: { phone: "+256772123456", moveInDate: "2025-01-15", monthsPaidInAdvance: 0 },
      errors: [],
    });
  });

  it("rejects malformed Uganda phone numbers", () => {
    const [preview] = validateTenantImportRows(
      [{ rowNumber: 2, input: row({ phone: "12345" }) }],
      [vacantUnit],
    );
    expect(preview?.errors).toContain("Enter a valid Uganda mobile number.");
  });

  it("finds duplicate phones and property-unit pairs in the same file", () => {
    const previews = validateTenantImportRows(
      [
        { rowNumber: 2, input: row() },
        { rowNumber: 3, input: row({ tenantName: "Brian Okello", phone: "+256 772 123 456" }) },
      ],
      [vacantUnit],
    );
    expect(previews[1]?.errors).toEqual(
      expect.arrayContaining([
        "Phone is duplicated in this file.",
        "Unit is duplicated in this file.",
      ]),
    );
  });

  it("parses DD/MM/YYYY and Excel serial dates without rollover", () => {
    expect(parseTenantImportDate("31/02/2025")).toBeNull();
    expect(parseTenantImportDate("15/01/2025")).toBe("2025-01-15");
    expect(parseTenantImportDate(45_000)).toBe("2023-03-15");
  });

  it("reads formula cells as text and escapes formula-like exports", () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      tenantImportFields.map((field) => field.label),
      [
        "Kololo Heights",
        "B4",
        "Amina Nakato",
        "0772 123 456",
        "",
        1_200_000,
        5,
        "15/01/2025",
        0,
        0,
        0,
        "",
        "",
        "",
      ],
    ]);
    worksheet["D2"] = { t: "n", f: 'HYPERLINK("https://example.test","open")', v: 772123456 };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Tenants");
    const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const parsed = parseTenantImportBytes(new Uint8Array(bytes));
    expect(parsed.rows[0]?.[3]).toBe('=HYPERLINK("https://example.test","open")');

    const preview = validateTenantImportRows(
      [{ rowNumber: 2, input: row({ phone: parsed.rows[0]?.[3] ?? "" }) }],
      [vacantUnit],
    );
    expect(createTenantImportErrorsCsv(preview)).toContain("'=HYPERLINK(");
  });

  it("rejects files larger than 5 MB before parsing", () => {
    expect(validateTenantImportFileSize(MAX_TENANT_IMPORT_BYTES + 1)).toContain("5 MB");
    expect(() => parseTenantImportBytes(new Uint8Array(MAX_TENANT_IMPORT_BYTES + 1))).toThrow(
      "5 MB",
    );
  });

  it("rejects spreadsheets containing more than 1,000 data rows", () => {
    const csv = ["Property,Unit", ...Array.from({ length: 1_001 }, () => "Kololo Heights,B4")].join(
      "\n",
    );
    expect(() => parseTenantImportBytes(new TextEncoder().encode(csv))).toThrow("1,000");
  });
});
