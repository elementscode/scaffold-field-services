import { test, equal } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { PaymentMethod } from "@elements/accounting-invoices/models";
import { clientAmounts, clientSections } from "./clients";
import { signInAs, signInFinance, testClient, testDraft } from "./fixtures";

test("what a customer's pages show from the invoices", () => {
  test("finance sees what a customer owes once it is invoiced, less what it paid", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");

    equal(clientAmounts(client.id), [{ clientId: client.id, owedCents: 0, unbilledCents: 0 }]);

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    equal(clientAmounts(client.id), [{ clientId: client.id, owedCents: 76000, unbilledCents: 0 }]);

    accountingInvoices.recordPayment({
      invoiceId: draft.id,
      paidOn: "2026-12-10",
      amountCents: 30000,
      method: PaymentMethod.Check,
    });

    equal(clientAmounts(client.id), [{ clientId: client.id, owedCents: 46000, unbilledCents: 0 }]);
  });

  test("finance gets a row for every customer, also one that owes nothing", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const row = clientAmounts().find((each) => each.clientId === client.id);

    equal(row, { clientId: client.id, owedCents: 0, unbilledCents: 0 });
  });

  test("a person without the finance role gets no amounts", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");

    accountingInvoices.issueInvoice(testDraft(client, "2026-12-01").id, "2026-12-01");
    signInAs("office@example.com", ["staff", "office"]);

    equal(clientAmounts(), []);
    equal(clientAmounts(client.id), []);
  });

  test("only finance sees a customer's invoices", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");

    equal(clientSections(client).map((section) => section.title), ["Invoices"]);

    signInAs("office@example.com", ["staff", "office"]);

    equal(clientSections(client), []);
  });

  test("the section lists the customer's invoices and links to each one's page", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const other = testClient("Laurel Street Holdings");

    equal(clientSections(client)[0].rows, []);
    equal(clientSections(client)[0].empty, "No invoices yet.");

    const draft = testDraft(client, "2026-12-01");

    accountingInvoices.issueInvoice(testDraft(other, "2026-12-01").id, "2026-12-01");

    const section = clientSections(client)[0];

    equal(section.href, `/b/invoices?client=${client.id}`);
    equal(section.rows.map((row) => row.href), [`/b/invoices/${draft.id}`]);
    equal(section.rows[0].cells.slice(3), ["Draft", "$760.00", "$0.00"]);
  });
});
