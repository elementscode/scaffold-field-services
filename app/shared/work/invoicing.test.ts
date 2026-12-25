import { db, test, equal, throws } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import * as ledger from "@elements/accounting-ledger";
import { invoiceNumber } from "@elements/accounting-invoices/models";
import { effectsOfSources } from "@elements/accounting-ledger";
import { InvoiceState, PaymentMethod, invoiceState } from "@elements/accounting-invoices/models";
import type { Client } from "@elements/work-clients/models";
import * as workJobs from "@elements/work-jobs";
import type { Job } from "@elements/work-jobs/models";
import {
  balances,
  changeIn,
  signInFinance,
  testClient,
  testDoneJob,
  testDraft,
  testJob,
  testName,
  testProperty,
  testService,
} from "./fixtures";
import { billToOf, createInvoiceFromJobs, dayAfter, invoiceLineFor, invoiceOfJobLine, lineDescription } from "./invoicing";

test("invoices and the books", () => {
  test("the day after a number of days crosses a month", () => {
    equal(dayAfter("2026-12-20", 15), "2027-01-04");
    equal(dayAfter("2026-12-01", -1), "2026-11-30");
  });

  test("an invoice is addressed to the customer's name, billing email and address", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");

    equal(billToOf(client), {
      name: testName("Quay Street Holdings"),
      email: "ap@example.com",
      line1: "12 Quay Street",
      line2: null,
      city: "Tampa",
      region: "FL",
      postalCode: "33602",
      country: null,
    });
  });

  test("issuing copies the customer's address as it is that day onto the invoice", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");

    db.query`
      update workClients.clients
      set addressLine1 = '40 Laurel Street'
      where id = ${client.id}
    `;

    const issued = accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    equal(issued.billToLine1, "40 Laurel Street");
    equal(issued.billToName, testName("Quay Street Holdings"));
    equal(issued.dueOn, "2026-12-16");
  });

  test("issuing posts receivables and income, and a draft posts nothing", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const before = balances();
    const draft = testDraft(client, "2026-12-01");

    equal(changeIn("1100", before), 0);

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    equal(changeIn("1100", before), 76000);
    equal(changeIn("4000", before), 76000);
  });

  test("a payment takes its amount from receivables and puts it in checking", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    const before = balances();

    const paid = accountingInvoices.recordPayment({
      invoiceId: draft.id,
      paidOn: "2026-12-10",
      amountCents: 30000,
      method: PaymentMethod.BankTransfer,
    });

    equal(changeIn("1100", before), -30000);
    equal(changeIn("1010", before), 30000);
    equal(paid.balanceCents, 46000);
    equal(invoiceState(paid, "2026-12-10"), InvoiceState.PartlyPaid);
  });

  test("each entry is dated and named for its invoice, and is found by its source", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");
    const issued = accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    const paid = accountingInvoices.recordPayment({
      invoiceId: draft.id,
      paidOn: "2026-12-10",
      amountCents: 30000,
      method: PaymentMethod.BankTransfer,
    });

    const number = invoiceNumber(issued.number, "INV-");

    const books = effectsOfSources([
      { source: "invoice", sourceId: draft.id },
      { source: "invoice.payment", sourceId: paid.payments[0].id },
    ]);

    equal(books.map((effect) => effect.memo), [
      `${number}, ${testName("Quay Street Holdings")}`,
      `Payment on ${number}, ${testName("Quay Street Holdings")}`,
    ]);
    equal(books.map((effect) => effect.postedOn.slice(0, 10)), ["2026-12-01", "2026-12-10"]);
    equal(books.map((effect) => effect.entries.length), [2, 2]);
  });

  test("a void reverses the issue entry", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const before = balances();
    const draft = testDraft(client, "2026-12-01");

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");
    accountingInvoices.voidInvoice(draft.id);

    equal(changeIn("1100", before), 0);
    equal(changeIn("4000", before), 0);
  });

  test("a voided invoice has its issue entry and one reversal in the books, and a second void adds none", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const before = balances();
    const draft = testDraft(client, "2026-12-01");
    const issued = accountingInvoices.issueInvoice(draft.id, "2026-12-01");
    const posted = ledger.findPosting("invoice", issued.id);

    equal(posted !== undefined, true);
    equal(changeIn("1100", before), issued.totalCents);

    // What the books hold for the invoice: its entry, and each reversal of it.
    const held = (): { memo: string; reverses: string | null }[] => {
      return db.query<{ memo: string; reverses: string | null }>`
        select
          t.memo,
          t.reversesId as reverses
        from accountingLedger.transactions t
        where
          t.id = ${posted!.id}
          or t.reversesId = ${posted!.id}
        order by t.id
      `.all();
    };

    equal(held().length, 1);

    accountingInvoices.voidInvoice(draft.id);

    equal(held().map((each) => each.reverses), [null, posted!.id]);
    equal(held()[1].memo.startsWith("Void "), true);
    equal(ledger.findPosting("invoice", issued.id), undefined);
    equal(changeIn("1100", before), 0);
    equal(changeIn("4000", before), 0);

    // A second void is refused, and the books are as the first left them.
    throws(() => accountingInvoices.voidInvoice(draft.id));

    equal(held().length, 2);
    equal(changeIn("1100", before), 0);
    equal(changeIn("4000", before), 0);
  });

  test("an invoice with a payment is not made void, and its entries stay", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    accountingInvoices.recordPayment({
      invoiceId: draft.id,
      paidOn: "2026-12-10",
      amountCents: 30000,
      method: PaymentMethod.Cash,
    });

    const before = balances();

    throws(() => accountingInvoices.voidInvoice(draft.id));

    equal(changeIn("1100", before), 0);
    equal(changeIn("4000", before), 0);
    equal(ledger.findPosting("invoice", draft.id) !== undefined, true);
  });
});

/* A customer with two finished jobs no invoice has billed: mowing at $65.00 and hedge trimming at $120.00. */
interface TwoJobs {
  client: Client;
  mowing: Job;
  hedges: Job;

  /** The names of the two services, which end with a few unique characters. */
  names: string[];
}

function twoFinishedJobs(): TwoJobs {
  signInFinance();

  const client = testClient("Quay Street Holdings");
  const property = testProperty(client);
  const mowingService = testService("Mowing", 6500);
  const hedgeService = testService("Hedge trimming", 12000);
  const mowing = testDoneJob(property, { scheduledOn: "2026-12-03", service: mowingService });
  const hedges = testDoneJob(property, { scheduledOn: "2026-12-10", service: hedgeService });

  return { client, mowing, hedges, names: [mowingService.name, hedgeService.name] };
}

/* How many finished jobs of every customer no invoice has billed. The demo's rows are among them. */
function uninvoicedJobs(): number {
  return workJobs.uninvoicedTotals().jobs;
}

test("invoicing finished jobs", () => {
  test("a job's invoice is found from the line that bills it, among its own customer's invoices only", () => {
    const jobs = twoFinishedJobs();
    const invoice = createInvoiceFromJobs(jobs.client.id, workJobs.uninvoicedLines(jobs.client.id), "2026-12-12");
    const billed = workJobs.findJob(jobs.hedges.id);

    equal(invoiceOfJobLine(jobs.hedges.id, billed.invoiceLineId ?? ""), invoice.id);
    equal(invoiceOfJobLine(jobs.mowing.id, workJobs.findJob(jobs.mowing.id).invoiceLineId ?? ""), invoice.id);

    // A line no invoice has, and a line of another customer's invoice, name no invoice.
    equal(invoiceOfJobLine(jobs.hedges.id, "00000000-0000-7000-8000-000000000001"), null);

    const other = testDraft(testClient("Zebra Wharf Partners"), "2026-12-01");

    equal(invoiceOfJobLine(jobs.hedges.id, other.lines[0].id), null);
    equal((throws(() => invoiceOfJobLine("00000000-0000-7000-8000-000000000001", other.lines[0].id)) as { statusCode?: number }).statusCode, 404);
  });

  test("a line says the service, the street and the day, and names a property with no street", () => {
    const line = { serviceName: "Mowing", propertyName: "Home", addressLine1: "412 Elm Street", scheduledOn: "2026-12-03" };

    equal(lineDescription(line), "Mowing, 412 Elm Street, Dec 3");
    equal(lineDescription({ ...line, addressLine1: " " }), "Mowing, Home, Dec 3");
  });

  test("a line bills one visit at the job's stored price and points at the job", () => {
    const line = invoiceLineFor({
      jobId: "job-1",
      number: 1042,
      serviceName: "Mowing",
      propertyName: "Home",
      addressLine1: "412 Elm Street",
      scheduledOn: "2026-12-03",
      finishedAt: new Date("2026-12-03T17:00:00Z"),
      amountCents: 6500,
    });

    equal(line.quantity, 1);
    equal(line.unitPriceCents, 6500);
    equal(line.source, "job");
    equal(line.sourceId, "job-1");
  });

  test("an invoice from finished jobs has a line for each job, and the jobs become invoiced", () => {
    const { client, mowing, hedges, names } = twoFinishedJobs();
    const invoice = createInvoiceFromJobs(client.id, workJobs.uninvoicedLines(client.id), "2026-12-15");

    equal(invoice.lines.map((line) => line.description), [
      `${names[0]}, 412 Elm Street, Dec 3`,
      `${names[1]}, 412 Elm Street, Dec 10`,
    ]);
    equal(invoice.lines.map((line) => Number(line.quantity)), [1, 1]);
    equal(invoice.lines.map((line) => line.unitPriceCents), [6500, 12000]);
    equal(invoice.totalCents, 18500);
    equal(invoice.dueOn, "2026-12-30");
    equal(invoice.billToName, testName("Quay Street Holdings"));
    equal(invoiceState(invoice, "2026-12-15"), InvoiceState.Draft);
    equal(workJobs.uninvoicedLines(client.id), []);
    equal(workJobs.findJob(mowing.id).invoiceLineId, invoice.lines[0].id);
    equal(workJobs.findJob(hedges.id).invoiceLineId, invoice.lines[1].id);
  });

  test("the amount comes from the price stored on the job, and a price list that changes later does not change it", () => {
    const { client, mowing, names } = twoFinishedJobs();

    workJobs.recordService({ id: mowing.serviceId, name: names[0], priceCents: 9900 });

    equal(createInvoiceFromJobs(client.id, workJobs.uninvoicedLines(client.id)).totalCents, 18500);
  });

  test("a job that is not finished is never put on an invoice", () => {
    const { client } = twoFinishedJobs();
    const waiting = testJob(testProperty(client, "7 Heron Lane"), { scheduledOn: "2026-12-17" });
    const invoice = createInvoiceFromJobs(client.id, workJobs.uninvoicedLines(client.id));

    equal(invoice.lines.length, 2);
    equal(workJobs.findJob(waiting.id).invoiceLineId, null);
  });

  test("the action of the page of finished jobs makes the draft and answers with its id", () => {
    const { client } = twoFinishedJobs();
    const before = uninvoicedJobs();
    const invoice = accountingInvoices.findInvoice(workJobs.createInvoiceFor(client.id));

    equal(invoice.clientId, client.id);
    equal(invoice.totalCents, 18500);
    equal(invoiceState(invoice, "2026-12-15"), InvoiceState.Draft);
    equal(before - uninvoicedJobs(), 2);
  });

  test("a customer with no finished job gets no invoice", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");

    throws(() => workJobs.createInvoiceFor(client.id));
    equal(accountingInvoices.listInvoices({ clientId: client.id }), []);
  });

  test("voiding the sent invoice reverses its entry and the jobs wait to be invoiced again", () => {
    const { client } = twoFinishedJobs();
    const before = balances();
    const draft = createInvoiceFromJobs(client.id, workJobs.uninvoicedLines(client.id), "2026-12-15");

    accountingInvoices.issueInvoice(draft.id, "2026-12-15");

    equal(changeIn("1100", before), 18500);

    accountingInvoices.voidInvoice(draft.id);

    equal(changeIn("1100", before), 0);
    equal(changeIn("4000", before), 0);
    equal(workJobs.uninvoicedLines(client.id).map((line) => line.amountCents), [6500, 12000]);
  });

  test("a line removed from a draft releases the job it billed, and no other", () => {
    const { client, mowing, hedges } = twoFinishedJobs();
    const draft = createInvoiceFromJobs(client.id, workJobs.uninvoicedLines(client.id), "2026-12-15");

    accountingInvoices.removeLine(draft.lines[1].id);

    equal(workJobs.uninvoicedLines(client.id).map((line) => line.jobId), [hedges.id]);
    equal(workJobs.findJob(mowing.id).invoiceLineId, draft.lines[0].id);
  });

  test("a job billed on one invoice cannot be billed on another", () => {
    const { client } = twoFinishedJobs();
    const lines = workJobs.uninvoicedLines(client.id);

    createInvoiceFromJobs(client.id, lines, "2026-12-15");

    throws(() => db.tx(() => createInvoiceFromJobs(client.id, lines, "2026-12-16")));
  });

  test("a failure part of the way undoes the invoice and every mark", () => {
    const { client, mowing, hedges } = twoFinishedJobs();
    const lines = workJobs.uninvoicedLines(client.id);

    // The first job is billed. The second attempt bills the other job first,
    // then fails on the one that is already billed.
    createInvoiceFromJobs(client.id, [lines[0]], "2026-12-15");

    throws(() => db.tx(() => createInvoiceFromJobs(client.id, [lines[1], lines[0]], "2026-12-16")));

    equal(accountingInvoices.listInvoices({ clientId: client.id }).length, 1);
    equal(workJobs.findJob(hedges.id).invoiceLineId, null);
    equal(workJobs.findJob(mowing.id).invoiceLineId !== null, true);
    equal(workJobs.uninvoicedLines(client.id).map((line) => line.jobId), [hedges.id]);
  });

  test("a createInvoice hook that throws leaves no invoice and no job invoiced", () => {
    const { client } = twoFinishedJobs();

    const before = accountingInvoices.listInvoices({}).length;
    const waiting = uninvoicedJobs();

    // The hook reads the customer for the invoice's address. With the
    // customer's row gone it throws, as any failure inside the hook would.
    db.query`
      delete from workClients.clients
      where id = ${client.id}
    `;

    throws(() => workJobs.createInvoiceFor(client.id));

    equal(accountingInvoices.listInvoices({}).length, before);
    equal(uninvoicedJobs(), waiting);
  });
});
