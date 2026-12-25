import { test, equal } from "@elements/app";
import * as auth from "@elements/auth";
import * as ledger from "@elements/accounting-ledger";
import { AccountingLedgerAction } from "@elements/accounting-ledger/models";
import { mayLedger } from "#app/shared/guard";
import { testChart, testUser } from "#app/shared/work/fixtures";
import { booksOf } from "./effects";

let made = 0;

/* Signs in a new user with some roles. */
function signInWith(roles: string[]): void {
  made += 1;

  const user = testUser({ email: `books-${Date.now()}-${made}@example.com`, name: "Test", roles });

  auth.signIn(user.id);
}

/* Posts an invoice of $1,850.00 and a payment of $500.00 on it, as the
   hooks in setup/packages.ts do. Returns the two source records. */
function postInvoice() {
  made += 1;
  testChart();

  const invoiceId = `effects-invoice-${Date.now()}-${made}`;
  const paymentId = `effects-payment-${Date.now()}-${made}`;

  const issued = ledger.postInvoice({
    source: "invoice",
    sourceId: invoiceId,
    postedOn: "2026-12-01",
    memo: "INV-9001, Hollis Builders",
    amountCents: 185000,
  });

  ledger.postReceipt({
    source: "invoice.payment",
    sourceId: paymentId,
    postedOn: "2026-12-10",
    memo: "Payment on INV-9001, Hollis Builders",
    amountCents: 50000,
  });

  return {
    issuedId: issued.id,
    records: [
      { source: "invoice", sourceId: invoiceId },
      { source: "invoice.payment", sourceId: paymentId },
    ],
  };
}

test("what a record did to the books", () => {
  test("finance gets the issue and the payment of an invoice, in day order", () => {
    signInWith(["staff", "finance"]);

    const { records } = postInvoice();
    const books = booksOf(records) ?? [];

    equal(mayLedger(AccountingLedgerAction.Read), true);
    equal(books.map((effect) => effect.memo), ["INV-9001, Hollis Builders", "Payment on INV-9001, Hollis Builders"]);
    equal(books[0].change.assetsCents, 185000);
    equal(books[0].change.revenueCents, 185000);

    // A payment moves the amount from receivables to checking: no part changes.
    equal(books[1].change.assetsCents, 0);
    equal(books[1].entries.map((entry) => entry.cents), [50000, -50000]);
  });

  test("a voided invoice lists its issue and the reversal, which net to nothing", () => {
    signInWith(["staff", "finance"]);

    const { issuedId, records } = postInvoice();

    ledger.reverse(issuedId, { postedOn: "2026-12-15", memo: "Void INV-9001, Hollis Builders" });

    const books = booksOf([records[0]]) ?? [];

    equal(books.map((effect) => effect.memo), ["INV-9001, Hollis Builders", "Void INV-9001, Hollis Builders"]);
    equal(books[0].reversedBy, books[1].reference);
    equal(ledger.netEffect(books).assetsCents, 0);
  });

  test("an invoice nothing was posted for gives finance an empty list", () => {
    signInWith(["staff", "finance"]);

    equal(booksOf([{ source: "invoice", sourceId: "effects-none" }]), []);
  });

  test("staff without the finance role, a client and nobody signed in get no books", () => {
    const { records } = postInvoice();

    equal(mayLedger(AccountingLedgerAction.Read), false);
    equal(booksOf(records), null);

    signInWith(["staff"]);

    equal(mayLedger(AccountingLedgerAction.Read), false);
    equal(booksOf(records), null);

    signInWith(["client"]);

    equal(booksOf(records), null);
  });
});
