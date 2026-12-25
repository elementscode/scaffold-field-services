import { findInvoice } from "@elements/accounting-invoices";
import type { InvoiceWithLines } from "@elements/accounting-invoices/models";
import type { TransactionEffect } from "@elements/accounting-ledger";
import { booksOf } from "#app/shared/books/effects";
import { requireFinance } from "#app/shared/guard";

/**
 * What an invoice did to the books. The issue is posted with the invoice's
 * id and each payment with its own. A void is the ledger's reversal of the
 * issue, which is listed with it. Null for a person who may not read the
 * ledger.
 *
 * @server
 */
export function invoiceBooks(invoice: InvoiceWithLines): TransactionEffect[] | null {
  return booksOf([
    { source: "invoice", sourceId: invoice.id },
    ...invoice.payments.map((payment) => ({ source: "invoice.payment", sourceId: payment.id })),
  ]);
}

/**
 * The same for the invoice with an id, read again. The invoice's page calls
 * it after each change to the invoice, so its Books panel shows the entry a
 * Send, a payment or a void has just posted.
 *
 * @rpc
 */
export function readInvoiceBooks(invoiceId: string): TransactionEffect[] | null {
  requireFinance();

  return invoiceBooks(findInvoice(invoiceId));
}
