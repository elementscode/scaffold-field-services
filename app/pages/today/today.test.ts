import { test, equal } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { PaymentMethod } from "@elements/accounting-invoices/models";
import * as workJobs from "@elements/work-jobs";
import {
  signInAs,
  signInFinance,
  testClient,
  testCrew,
  testDoneJob,
  testDraft,
  testJob,
  testProperty,
  testService,
} from "#app/shared/work/fixtures";
import { todayData } from "./today";

test("the Today page", () => {
  test("issuing an invoice adds it to receivables, revenue and the assets of the books", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const before = todayData("2026-12-01", true).money;
    const draft = testDraft(client, "2026-12-01");

    equal(todayData("2026-12-01", true).money?.outstandingCents, before?.outstandingCents);

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    const after = todayData("2026-12-01", true).money;

    equal((after?.outstandingCents ?? 0) - (before?.outstandingCents ?? 0), 76000);
    equal((after?.revenueCents ?? 0) - (before?.revenueCents ?? 0), 76000);

    // The issue is posted to the ledger, so the equation's assets go up by the same amount.
    equal((after?.equation.assetsCents ?? 0) - (before?.equation.assetsCents ?? 0), 76000);
    equal((after?.equation.revenueCents ?? 0) - (before?.equation.revenueCents ?? 0), 76000);
  });

  test("a payment leaves receivables and is counted in the payments of the last 30 days", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    const before = todayData("2026-12-20", true).money;

    accountingInvoices.recordPayment({
      invoiceId: draft.id,
      paidOn: "2026-12-10",
      amountCents: 30000,
      method: PaymentMethod.Check,
    });

    const after = todayData("2026-12-20", true).money;

    equal((before?.outstandingCents ?? 0) - (after?.outstandingCents ?? 0), 30000);
    equal((after?.receivedCents ?? 0) - (before?.receivedCents ?? 0), 30000);
    equal((after?.payments ?? 0) - (before?.payments ?? 0), 1);
  });

  test("an invoice past its due day is on the list of what is waiting", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const draft = testDraft(client, "2026-12-01");

    accountingInvoices.issueInvoice(draft.id, "2026-12-01");

    const waiting = todayData("2027-03-01", true).waiting;

    equal(waiting.some((item) => item.href === "/b/invoices?state=overdue"), true);
  });

  test("a person without the finance role sees no figure of the company's money", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");

    accountingInvoices.issueInvoice(testDraft(client, "2026-12-01").id, "2026-12-01");
    signInAs("office@example.com", ["staff", "office"]);

    const data = todayData("2027-03-01", false);

    equal(data.money, null);
    equal(data.waiting, []);
  });

  /* The day these tests put their jobs on: far from the demo's days, so each figure starts from the demo's rows of
     that day, which are none, and the change is the test's own. */
  const DAY = "2031-03-05";

  test("today's jobs are counted by where they stand, and a canceled job nowhere", () => {
    signInFinance();

    const property = testProperty(testClient("Quay Street Holdings"));
    const crew = testCrew();
    const before = todayData(DAY, false).jobs;

    testJob(property, { scheduledOn: DAY, crewId: crew.id });
    testJob(property, { scheduledOn: DAY, crewId: crew.id });
    workJobs.startJob(testJob(property, { scheduledOn: DAY, crewId: crew.id }).id);
    testDoneJob(property, { scheduledOn: DAY, crewId: crew.id });
    workJobs.cancelJob(testJob(property, { scheduledOn: DAY, crewId: crew.id }).id);

    // A job on another day is not today's.
    testJob(property, { scheduledOn: "2031-03-06", crewId: crew.id });

    const after = todayData(DAY, false).jobs;

    equal(after.scheduled - before.scheduled, 2);
    equal(after.inProgress - before.inProgress, 1);
    equal(after.done - before.done, 1);
    equal(after.noCrew - before.noCrew, 0);
    equal(after.noDay - before.noDay, 0);
  });

  test("a job today with no crew, and a job with no day, are each counted", () => {
    signInFinance();

    const property = testProperty(testClient("Quay Street Holdings"));
    const before = todayData(DAY, false).jobs;

    testJob(property, { scheduledOn: DAY });
    testJob(property, { scheduledOn: null });
    testJob(property, { scheduledOn: null });

    const after = todayData(DAY, false).jobs;

    equal(after.noCrew - before.noCrew, 1);
    equal(after.scheduled - before.scheduled, 1);
    equal(after.noDay - before.noDay, 2);
  });

  test("finance sees the finished jobs with no invoice, and an invoice takes them off", () => {
    signInFinance();

    const client = testClient("Quay Street Holdings");
    const property = testProperty(client);
    const before = todayData(DAY, true).uninvoiced;

    testDoneJob(property, { scheduledOn: DAY, service: testService("Mowing", 6500) });
    testDoneJob(property, { scheduledOn: DAY, service: testService("Hedge trimming", 12000) });

    const waiting = todayData(DAY, true).uninvoiced;

    equal((waiting?.jobs ?? 0) - (before?.jobs ?? 0), 2);
    equal((waiting?.amountCents ?? 0) - (before?.amountCents ?? 0), 18500);

    workJobs.createInvoiceFor(client.id);

    equal(todayData(DAY, true).uninvoiced, before);
  });

  test("a person without the finance role sees the jobs and no amount of the finished ones", () => {
    signInFinance();

    testDoneJob(testProperty(testClient("Quay Street Holdings")), { scheduledOn: DAY });
    signInAs("office@example.com", ["staff", "office"]);

    const data = todayData(DAY, false);

    equal(data.uninvoiced, null);
    equal(data.jobs.done >= 1, true);
    equal(JSON.stringify(data).includes("amountCents"), false);
  });
});
