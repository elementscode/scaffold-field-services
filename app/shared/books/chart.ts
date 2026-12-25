import { AccountKind } from "@elements/accounting-ledger/models";
import type { NewAccount } from "@elements/accounting-ledger/models";

/**
 * The account codes the hooks of setup/packages.ts post to, through the
 * ledger's own posting functions: an issued invoice debits Accounts
 * Receivable and credits Service Income, and a payment debits Checking and
 * credits Accounts Receivable.
 */
export const CODES = {
  checking: "1010",
  receivables: "1100",
  income: "4000",
} as const;

/**
 * The chart of accounts of a company that sends crews to customers'
 * properties. The reference migration in app/migrations adds the same rows
 * to every environment: change both together. Accounts are renamed and
 * added on the Accounts page.
 */
export const FIELD_SERVICE_CHART: NewAccount[] = [
  { code: "1010", name: "Checking", kind: AccountKind.Asset },
  { code: "1100", name: "Accounts Receivable", kind: AccountKind.Asset },
  { code: "1500", name: "Vehicles and Equipment", kind: AccountKind.Asset },
  { code: "2000", name: "Accounts Payable", kind: AccountKind.Liability },
  { code: "3000", name: "Owner's Capital", kind: AccountKind.Equity },
  { code: "3900", name: "Retained Earnings", kind: AccountKind.Equity },
  { code: "4000", name: "Service Income", kind: AccountKind.Income },
  { code: "5000", name: "Materials and Supplies", kind: AccountKind.Cogs },
  { code: "6000", name: "Wages", kind: AccountKind.Expense },
  { code: "6100", name: "Fuel", kind: AccountKind.Expense },
  { code: "6200", name: "Equipment Repairs", kind: AccountKind.Expense },
  { code: "6300", name: "Insurance", kind: AccountKind.Expense },
  { code: "6510", name: "Rent", kind: AccountKind.Expense },
];
