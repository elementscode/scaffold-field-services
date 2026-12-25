import { effectsOfSources } from "@elements/accounting-ledger";
import type { SourceRecord, TransactionEffect } from "@elements/accounting-ledger";
import { AccountingLedgerAction } from "@elements/accounting-ledger/models";
import { mayLedger } from "#app/shared/guard";

/**
 * What the records of another package did to the books: the effect of each
 * transaction posted for them on assets, liabilities and equity. records
 * are the source and sourceId the app posted each with, as the hooks of
 * setup/packages.ts write them. Null for a person who may not read the ledger, so the page
 * draws no Books panel for them.
 *
 * @server
 */
export function booksOf(records: SourceRecord[]): TransactionEffect[] | null {
  if (!mayLedger(AccountingLedgerAction.Read)) {
    return null;
  }

  return effectsOfSources(records);
}
