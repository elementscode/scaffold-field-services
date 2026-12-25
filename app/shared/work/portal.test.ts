import { test, equal, throws } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { PaymentMethod, invoiceStateName } from "@elements/accounting-invoices/models";
import * as auth from "@elements/auth";
import { OPEN_REQUESTS } from "#app/shared/guard";
import { billToOf, dayAfter, today } from "./invoicing";
import * as workJobs from "@elements/work-jobs";
import { JobSource, JobStatus } from "@elements/work-jobs/models";
import {
  signInAs,
  signInFinance,
  testClient,
  testCrew,
  testDoneJob,
  testDraft,
  testEmail,
  testJob,
  testName,
  testProperty,
  testService,
  testUser,
} from "./fixtures";
import { portalData, portalInvoice, portalProperties, portalServices, portalVisits, requestVisit } from "./portal";
import type { VisitRequest } from "./portal";

const TODAY = "2026-12-20";

/* Two customers, each with a user and one sent invoice, and a draft of the first. Returns the invoice ids. */
function twoClients(): { mine: string; theirs: string; myDraft: string } {
  signInFinance();

  const me = testUser({ email: "me@client-one.example", name: "Me", roles: ["client"] });
  const them = testUser({ email: "them@client-two.example", name: "Them", roles: ["client"] });
  const one = testClient("Client One", me.id);
  const two = testClient("Client Two", them.id);
  const mine = testDraft(one, "2026-12-01");
  const theirs = testDraft(two, "2026-12-01");

  accountingInvoices.issueInvoice(mine.id, "2026-12-01");
  accountingInvoices.issueInvoice(theirs.id, "2026-12-01");

  const myDraft = testDraft(one, "2026-12-15");

  auth.signIn(me.id);

  return { mine: mine.id, theirs: theirs.id, myDraft: myDraft.id };
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

test("the customer portal", () => {
  test("a customer sees their own sent invoices and what they owe", () => {
    const ids = twoClients();
    const data = portalData(TODAY);

    equal(data.clientName, testName("Client One"));
    equal(data.contactName, "Me");
    equal(data.open.map((invoice) => invoice.id), [ids.mine]);
    equal(data.owedCents, 76000);
    equal(data.paid, []);
  });

  test("a paid invoice moves from the open invoices to the paid ones, and nothing is owed", () => {
    const ids = twoClients();

    signInFinance();

    accountingInvoices.recordPayment({
      invoiceId: ids.mine,
      paidOn: "2026-12-10",
      amountCents: 76000,
      method: PaymentMethod.Check,
    });

    auth.signIn(auth.findUserByEmail(testEmail("me@client-one.example"))!.id);

    const data = portalData(TODAY);

    equal(data.open, []);
    equal(data.owedCents, 0);
    equal(data.paid.map((invoice) => invoice.id), [ids.mine]);
  });

  test("a customer's own invoice opens", () => {
    const ids = twoClients();

    const shown = portalInvoice(ids.mine, TODAY);

    equal(shown.billToName, testName("Client One"));
    equal(shown.totalCents, 76000);
    equal(shown.lines.map((line) => line.description), ["Lawn mowing, 12 Quay Street", "Hedge trimming, 12 Quay Street"]);
  });

  test("a customer's own invoice holds no payment note, customer id, line source, job id or row id", () => {
    signInFinance();

    const me = testUser({ email: "me@client-one.example", name: "Me", roles: ["client"] });
    const one = testClient("Client One", me.id);
    const job = testJob(testProperty(one));

    const invoice = accountingInvoices.createInvoice({
      clientId: one.id,
      billTo: billToOf(one),
      lines: [{ description: "Lawn mowing, 412 Elm Street", quantity: 1, unitPriceCents: 6500, source: "job", sourceId: job.id }],
      dueOn: "2026-12-16",
    });

    accountingInvoices.issueInvoice(invoice.id, "2026-12-01");

    accountingInvoices.recordPayment({
      invoiceId: invoice.id,
      paidOn: "2026-12-10",
      amountCents: 2500,
      method: PaymentMethod.Check,
      note: "Quokka says the rest comes late again.",
    });

    // The stored invoice has each of them, so they were there to be found.
    const stored = accountingInvoices.findInvoice(invoice.id);

    equal(stored.lines[0].sourceId, job.id);
    equal(stored.payments[0].note, "Quokka says the rest comes late again.");

    auth.signIn(me.id);

    const shown = portalInvoice(invoice.id, TODAY);
    const text = JSON.stringify(shown);

    const absent = [
      "Quokka",
      "clientId",
      one.id,
      "source",
      job.id,
      invoice.id,
      stored.lines[0].id,
      stored.payments[0].id,
    ];

    for (const each of absent) {
      equal(text.includes(each), false, `the portal's invoice holds ${each}`);
    }

    // What the sheet prints is there.
    equal(shown.lines, [{ position: stored.lines[0].position, description: "Lawn mowing, 412 Elm Street", quantity: 1, unitPriceCents: 6500, amountCents: 6500 }]);
    equal(shown.payments, [{ paidOn: "2026-12-10", amountCents: 2500, method: PaymentMethod.Check }]);
    equal(shown.balanceCents, 4000);
  });

  test("another customer's invoice is a 404", () => {
    const ids = twoClients();

    equal(statusOf(() => portalInvoice(ids.theirs, TODAY)), 404);
  });

  test("a customer's own draft is a 404: it has not been sent", () => {
    const ids = twoClients();

    equal(statusOf(() => portalInvoice(ids.myDraft, TODAY)), 404);
  });

  test("a customer's own void invoice is a 404 and is not listed", () => {
    const ids = twoClients();

    signInFinance();
    accountingInvoices.voidInvoice(ids.mine);
    auth.signIn(auth.findUserByEmail(testEmail("me@client-one.example"))!.id);

    equal(statusOf(() => portalInvoice(ids.mine, TODAY)), 404);
    equal(portalData(TODAY).open, []);
    equal(portalData(TODAY).owedCents, 0);
  });

  test("an id no invoice has, and text that is not an id, are the same 404", () => {
    twoClients();

    equal(statusOf(() => portalInvoice("00000000-0000-7000-8000-000000000001", TODAY)), 404);
    equal(statusOf(() => portalInvoice("", TODAY)), 404);
    equal(statusOf(() => portalInvoice("' or 1=1 --", TODAY)), 404);
  });

  test("the portal's home page holds no id, name, line or amount of a second customer", () => {
    signInFinance();

    const me = testUser({ email: "me@client-one.example", name: "Me", roles: ["client"] });
    const them = testUser({ email: "them@client-two.example", name: "Them", roles: ["client"] });
    const one = testClient("Client One", me.id);
    const two = testClient("Zebra Wharf Partners", them.id);

    accountingInvoices.issueInvoice(testDraft(one, "2026-12-01").id, "2026-12-01");

    // The second customer's invoice, with a word and an amount no row of the first has.
    const theirs = accountingInvoices.createInvoice({
      clientId: two.id,
      billTo: billToOf(two),
      lines: [{ description: "Zebra hedge trimming", quantity: 1, unitPriceCents: 123457 }],
      dueOn: "2026-12-16",
    });

    accountingInvoices.issueInvoice(theirs.id, "2026-12-01");
    auth.signIn(me.id);

    const home = JSON.stringify(portalData(TODAY));

    const absent = [
      "zebra",
      two.id,
      theirs.id,
      ...theirs.lines.map((line) => line.id),
      them.id,
      them.email,
      "123457",
    ];

    for (const text of absent) {
      equal(home.toLowerCase().includes(text.toLowerCase()), false, `the portal's home page holds ${text}`);
    }

    equal(home.includes("Client One"), true);
    equal(statusOf(() => portalInvoice(theirs.id, TODAY)), 404);

    // The second customer sees their own, so the rows were there to be found.
    auth.signIn(them.id);

    equal(portalData(TODAY).owedCents, 123457);
    equal(portalInvoice(theirs.id, TODAY).lines[0].description, "Zebra hedge trimming");
    equal(JSON.stringify(portalData(TODAY)).includes("Client One"), false);
  });

  test("the portal's home page holds the fields its lists draw and no notes, payment note, bill-to, customer id or time sent", () => {
    signInFinance();

    const me = testUser({ email: "me@client-one.example", name: "Me", roles: ["client"] });
    const one = testClient("Client One", me.id);

    const invoice = accountingInvoices.createInvoice({
      clientId: one.id,
      billTo: billToOf(one),
      lines: [{ description: "Lawn mowing, 412 Elm Street", quantity: 1, unitPriceCents: 6500 }],
      dueOn: "2026-12-16",
      notes: "Wombat: bill the estate after March.",
    });

    accountingInvoices.issueInvoice(invoice.id, "2026-12-01");

    accountingInvoices.recordPayment({
      invoiceId: invoice.id,
      paidOn: "2026-12-10",
      amountCents: 2500,
      method: PaymentMethod.Check,
      note: "Quokka says the rest comes late again.",
    });

    // The stored invoice has each of them, so they were there to be found.
    const stored = accountingInvoices.findInvoice(invoice.id);

    equal(stored.notes, "Wombat: bill the estate after March.");
    equal(stored.payments[0].note, "Quokka says the rest comes late again.");
    equal(stored.billToEmail, "ap@example.com");
    equal(stored.clientId, one.id);
    equal(stored.sentAt === null, false);

    auth.signIn(me.id);

    const data = portalData(TODAY);
    const text = JSON.stringify(data);

    const absent = [
      "Wombat",
      "Quokka",
      "clientId",
      one.id,
      "billTo",
      "ap@example.com",
      "Quay Street",
      "sentAt",
      "voidedAt",
      "notes",
      "createdAt",
      "updatedAt",
      "currency",
    ];

    for (const each of absent) {
      equal(text.includes(each), false, `the portal's home page holds ${each}`);
    }

    // What a row of the list draws: the id of its link, the number, the days and the amounts its state is read from.
    equal(data.open, [
      {
        id: invoice.id,
        number: stored.number,
        issuedOn: "2026-12-01",
        dueOn: "2026-12-16",
        paidOn: null,
        status: stored.status,
        totalCents: 6500,
        paidCents: 2500,
        balanceCents: 4000,
      },
    ]);

    equal(invoiceStateName(data.open[0], TODAY), "4 days overdue");
    equal(data.owedCents, 4000);

    // A paid invoice is a row of the same fields.
    signInFinance();

    accountingInvoices.recordPayment({
      invoiceId: invoice.id,
      paidOn: "2026-12-18",
      amountCents: 4000,
      method: PaymentMethod.Check,
      note: "Quokka paid the rest.",
    });

    auth.signIn(me.id);

    const paid = portalData(TODAY);

    equal(paid.open, []);
    equal(Object.keys(paid.paid[0]).sort(), Object.keys(data.open[0]).sort());
    equal(paid.paid[0].paidOn, "2026-12-18");
    equal(paid.paid[0].balanceCents, 0);

    for (const each of absent) {
      equal(JSON.stringify(paid).includes(each), false, `the portal's home page holds ${each} of a paid invoice`);
    }
  });

  test("a person on staff has no customer and is refused with 403", () => {
    twoClients();
    signInAs("crew@example.com", ["staff"]);

    equal(statusOf(() => portalData(TODAY)), 403);
    equal(statusOf(() => portalInvoice("00000000-0000-7000-8000-000000000001", TODAY)), 403);

    signInFinance();

    equal(statusOf(() => portalData(TODAY)), 403);
  });

  test("nobody signed in is refused with 401", () => {
    const ids = twoClients();

    auth.signOut();

    equal(statusOf(() => portalData(TODAY)), 401);
    equal(statusOf(() => portalInvoice(ids.mine, TODAY)), 401);
  });
});

/*
 * Two customers, each with a user, a property and visits. The first has a
 * finished visit, a visit to come and a canceled one. The second's rows
 * carry words and an amount no row of the first has. Signs in as the first.
 */
function twoClientsWithVisits() {
  signInFinance();

  const me = testUser({ email: "me@client-one.example", name: "Me", roles: ["client"] });
  const them = testUser({ email: "them@client-two.example", name: "Them", roles: ["client"] });
  const mine = testProperty(testClient("Client One", me.id), "412 Elm Street");
  const theirs = testProperty(testClient("Zebra Wharf Partners", them.id), "77 Zebra Wharf");
  const crew = testCrew();
  const mowing = testService("Mowing", 6543210);
  const zebra = testService("Zebra pruning", 123457);
  const done = testDoneJob(mine, { scheduledOn: "2026-12-03", crewId: crew.id, service: mowing, instructions: "Bag the clippings." });
  const coming = testJob(mine, { scheduledOn: "2026-12-17", crewId: crew.id, service: mowing });
  const canceled = testJob(mine, { scheduledOn: "2026-12-10", service: mowing });
  const theirDone = testDoneJob(theirs, { scheduledOn: "2026-12-04", crewId: crew.id, service: zebra });
  const theirComing = testJob(theirs, { scheduledOn: "2026-12-18", crewId: crew.id, service: zebra });

  workJobs.addJobNote(done.id, "Left the side gate latched.");
  workJobs.cancelJob(canceled.id);
  auth.signIn(me.id);

  return { me, them, mine, theirs, crew, mowing, zebra, done, coming, canceled, theirDone, theirComing };
}

test("the portal's visits", () => {
  test("a customer sees their visits to come by day and their finished visits, and no canceled one", () => {
    const rows = twoClientsWithVisits();
    const visits = portalVisits();

    equal(visits.next, [
      {
        number: rows.coming.number,
        day: "2026-12-17",
        startMinute: 480,
        endMinute: 600,
        propertyName: "Home",
        addressLine1: "412 Elm Street",
        serviceName: rows.mowing.name,
        status: JobStatus.Scheduled,
      },
    ]);
    equal(visits.past.map((visit) => visit.number), [rows.done.number]);
    equal(visits.past[0].status, JobStatus.Done);
  });

  test("a visit carries no price, instructions, access note, crew or note", () => {
    const rows = twoClientsWithVisits();
    const shown = JSON.stringify(portalVisits());

    const absent = [
      "price",
      "6543210",
      "instructions",
      "Bag the clippings",
      "accessNote",
      "Gate code",
      "crew",
      rows.crew.id,
      rows.crew.name,
      "Left the side gate latched",
      rows.done.id,
      rows.mine.id,
    ];

    for (const text of absent) {
      equal(shown.toLowerCase().includes(text.toLowerCase()), false, `a visit holds ${text}`);
    }

    equal(Object.keys(portalVisits().past[0]).sort(), [
      "addressLine1",
      "day",
      "endMinute",
      "number",
      "propertyName",
      "serviceName",
      "startMinute",
      "status",
    ]);
  });

  test("the visits to come are in the order of their days, and the finished ones newest first, 20 at most", () => {
    const rows = twoClientsWithVisits();

    signInFinance();

    for (let day = 1; day <= 22; day += 1) {
      testDoneJob(rows.mine, { scheduledOn: `2026-11-${String(day).padStart(2, "0")}`, crewId: rows.crew.id, service: rows.mowing });
    }

    testJob(rows.mine, { scheduledOn: "2026-12-16", crewId: rows.crew.id, service: rows.mowing });
    auth.signIn(rows.me.id);

    const visits = portalVisits();

    equal(visits.next.map((visit) => visit.day), ["2026-12-16", "2026-12-17"]);
    equal(visits.past.length, 20);
    equal(visits.past[0].day, "2026-12-03");
    equal(visits.past[1].day, "2026-11-22");
    equal(visits.past[19].day, "2026-11-04");
  });

  test("a customer with 300 jobs is listed the soonest 140 of 270 visits to come and the last 20 of 30 finished ones, and no visit of another customer", () => {
    signInFinance();

    const me = testUser({ email: "me@client-one.example", name: "Me", roles: ["client"] });
    const them = testUser({ email: "them@client-two.example", name: "Them", roles: ["client"] });
    const mine = testProperty(testClient("Client One", me.id), "412 Elm Street");
    const theirs = testProperty(testClient("Zebra Wharf Partners", them.id), "77 Zebra Wharf");
    const crew = testCrew();
    const mowing = testService("Mowing");
    const day = today();

    // 30 finished visits, one on each of the last 30 days, and 270 to come, ten on each of the next 27 days.
    for (let back = 1; back <= 30; back += 1) {
      testDoneJob(mine, { scheduledOn: dayAfter(day, -back), crewId: crew.id, service: mowing });
    }

    for (let ahead = 1; ahead <= 27; ahead += 1) {
      for (let each = 0; each < 10; each += 1) {
        testJob(mine, { scheduledOn: dayAfter(day, ahead), crewId: crew.id, service: mowing });
      }
    }

    // The second customer: a finished visit, one tomorrow and one in four months.
    const theirDone = testDoneJob(theirs, { scheduledOn: dayAfter(day, -1), crewId: crew.id, service: mowing });
    const theirNext = testJob(theirs, { scheduledOn: dayAfter(day, 1), crewId: crew.id, service: mowing });
    const theirLater = testJob(theirs, { scheduledOn: dayAfter(day, 120), crewId: crew.id, service: mowing });

    equal(workJobs.listJobsPage({ clientId: mine.clientId }, 1, 1).total, 300);

    auth.signIn(me.id);

    const visits = portalVisits();
    const nextDays = visits.next.map((visit) => visit.day);
    const pastDays = visits.past.map((visit) => visit.day);

    // 200 or more are to come, so the page lists the ones through the latest day that holds fewer than 200: 14 days.
    equal(visits.next.length, 140);
    equal(nextDays, [...nextDays].sort());
    equal([nextDays[0], nextDays[9], nextDays[10], nextDays[139]], [dayAfter(day, 1), dayAfter(day, 1), dayAfter(day, 2), dayAfter(day, 14)]);
    equal(visits.next.every((visit) => visit.status === JobStatus.Scheduled), true);

    // The last 20 finished ones, the newest first.
    equal(pastDays, Array.from({ length: 20 }, (unused, index) => dayAfter(day, -1 - index)));
    equal(visits.past.every((visit) => visit.status === JobStatus.Done), true);

    const numbers = visits.next.concat(visits.past).map((visit) => visit.number);

    for (const other of [theirDone, theirNext, theirLater]) {
      equal(numbers.includes(other.number), false, `the portal lists Job ${other.number} of another customer`);
    }

    equal(JSON.stringify(visits).toLowerCase().includes("zebra"), false);

    // A customer with fewer than 200 visits to come is listed every one, however far ahead its day is.
    auth.signIn(them.id);

    equal(portalVisits().next.map((visit) => visit.number), [theirNext.number, theirLater.number]);
    equal(portalVisits().past.map((visit) => visit.number), [theirDone.number]);
  });

  test("the visits, properties and services hold no id, name, address, service or amount of a second customer", () => {
    const rows = twoClientsWithVisits();
    const shown = JSON.stringify([portalVisits(), portalProperties()]);

    const absent = [
      "zebra",
      rows.theirs.id,
      rows.theirs.clientId,
      rows.theirDone.id,
      rows.theirComing.id,
      String(rows.theirDone.number),
      "123457",
      rows.them.id,
    ];

    for (const text of absent) {
      equal(shown.toLowerCase().includes(text.toLowerCase()), false, `the portal holds ${text}`);
    }

    // The second customer sees their own, so the rows were there to be found.
    auth.signIn(rows.them.id);

    equal(portalVisits().next.map((visit) => visit.number), [rows.theirComing.number]);
    equal(portalVisits().past.map((visit) => visit.number), [rows.theirDone.number]);
    equal(portalProperties().map((property) => property.id), [rows.theirs.id]);
    equal(JSON.stringify([portalVisits(), portalProperties()]).includes("Elm Street"), false);
  });

  test("a customer's properties are their own, with an address on one line and no access note", () => {
    const rows = twoClientsWithVisits();

    equal(portalProperties(), [{ id: rows.mine.id, name: "Home", address: "412 Elm Street, Tampa, FL 33606" }]);
  });

  test("an archived property is not offered for a request", () => {
    const rows = twoClientsWithVisits();

    signInFinance();
    workJobs.archiveProperty(rows.mine.id);
    auth.signIn(rows.me.id);

    equal(portalProperties(), []);
  });

  test("the services on offer are the active ones, with their prices", () => {
    const rows = twoClientsWithVisits();
    const offered = portalServices();
    const mowing = offered.find((service) => service.id === rows.mowing.id);

    equal(mowing, { id: rows.mowing.id, name: rows.mowing.name, description: null, priceCents: 6543210 });

    signInAs("owner-test@example.com", ["staff", "owner", "finance"]);
    workJobs.archiveService(rows.zebra.id);
    auth.signIn(rows.me.id);

    equal(portalServices().some((service) => service.id === rows.zebra.id), false);
    equal(portalServices().some((service) => service.id === rows.mowing.id), true);
  });

  test("a customer asks for a visit at their own property, and another customer's property is refused whatever id is sent", () => {
    const rows = twoClientsWithVisits();

    equal(statusOf(() => workJobs.requestJob({ propertyId: rows.theirs.id, serviceId: rows.mowing.id })), 403);
    equal(statusOf(() => workJobs.requestJob({ propertyId: "00000000-0000-7000-8000-000000000001", serviceId: rows.mowing.id })), 403);

    const asked = workJobs.requestJob({ propertyId: rows.mine.id, serviceId: rows.mowing.id });

    equal(asked.clientId, rows.mine.clientId);

    // A request has no day yet, so it is not among the visits to come.
    equal(portalVisits().next.map((visit) => visit.number), [rows.coming.number]);
  });

  test("a person on staff has no customer and is refused with 403", () => {
    twoClientsWithVisits();
    signInAs("crew@example.com", ["staff"]);

    equal(statusOf(() => portalVisits()), 403);
    equal(statusOf(() => portalProperties()), 403);
    equal(statusOf(() => portalServices()), 403);

    signInFinance();

    equal(statusOf(() => portalVisits()), 403);
    equal(statusOf(() => portalProperties()), 403);
    equal(statusOf(() => portalServices()), 403);
  });

  test("nobody signed in is refused with 401", () => {
    twoClientsWithVisits();
    auth.signOut();

    equal(statusOf(() => portalVisits()), 401);
    equal(statusOf(() => portalProperties()), 401);
    equal(statusOf(() => portalServices()), 401);
  });
});

/* The messages under each field of a refused request, or the status of any other error. */
function refusal(request: VisitRequest): unknown {
  const error = throws(() => requestVisit(request)) as Error & { statusCode?: number; errors?: unknown };

  return error.errors ?? error.statusCode;
}

/* The unscheduled jobs of a customer: the requests waiting for a day. */
function waiting(clientId: string) {
  return workJobs.jobsOfClient(clientId).filter((job) => job.status === JobStatus.Unscheduled);
}

test("the portal's form that asks for a visit", () => {
  test("a request is a job with no day at the customer's own property, from a request, at the service's stored price", () => {
    const rows = twoClientsWithVisits();
    const day = dayAfter(today(), 7);

    equal(requestVisit({ propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: day, note: " Before noon, please. " }), undefined);

    const [asked] = waiting(rows.mine.clientId);

    equal(asked.status, JobStatus.Unscheduled);
    equal(asked.source, JobSource.Request);
    equal(asked.scheduledOn, null);
    equal(asked.preferredOn, day);
    equal(asked.propertyId, rows.mine.id);
    equal(asked.serviceId, rows.mowing.id);
    equal(asked.priceCents, 6543210);
    equal(asked.crewId, null);

    // The note is the job's note, written by the customer's own user.
    const notes = workJobs.listJobNotes(asked.id);

    equal(notes.map((note) => note.body), ["Before noon, please."]);
    equal(notes[0].userId, rows.me.id);
  });

  test("a request with no day and no note stores neither", () => {
    const rows = twoClientsWithVisits();

    requestVisit({ propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "   " });

    const [asked] = waiting(rows.mine.clientId);

    equal(asked.preferredOn, null);
    equal(workJobs.listJobNotes(asked.id), []);
  });

  test("another customer's property and an id no property has are refused with the same words, and no job is made", () => {
    const rows = twoClientsWithVisits();
    const before = workJobs.jobsOfClient(rows.theirs.clientId).length;
    const words = { propertyId: ["Choose one of your properties."] };

    equal(refusal({ propertyId: rows.theirs.id, serviceId: rows.mowing.id, preferredOn: "", note: "" }), words);
    equal(refusal({ propertyId: "00000000-0000-7000-8000-000000000001", serviceId: rows.mowing.id, preferredOn: "", note: "" }), words);
    equal(refusal({ propertyId: "' or 1=1 --", serviceId: rows.mowing.id, preferredOn: "", note: "" }), words);
    equal(refusal({ propertyId: "", serviceId: rows.mowing.id, preferredOn: "", note: "" }), words);
    equal(workJobs.jobsOfClient(rows.theirs.clientId).length, before);
    equal(waiting(rows.mine.clientId), []);
  });

  test("an archived property of the customer's own is refused with the same words", () => {
    const rows = twoClientsWithVisits();

    signInFinance();
    workJobs.archiveProperty(rows.mine.id);
    auth.signIn(rows.me.id);

    equal(refusal({ propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "" }), {
      propertyId: ["Choose one of your properties."],
    });
  });

  test("a service that is not on offer, a day before today and a note over 4000 characters are each refused under their field", () => {
    const rows = twoClientsWithVisits();
    const mine = { propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "" };

    equal(refusal({ ...mine, serviceId: "00000000-0000-7000-8000-000000000001" }), { serviceId: ["Choose a service."] });
    equal(refusal({ ...mine, serviceId: rows.mine.id }), { serviceId: ["Choose a service."] });

    equal(refusal({ ...mine, preferredOn: dayAfter(today(), -1) }), {
      preferredOn: ["Choose today or a later day, or leave the day empty."],
    });

    equal(refusal({ ...mine, preferredOn: "tomorrow" }), {
      preferredOn: ["Choose today or a later day, or leave the day empty."],
    });

    equal(refusal({ ...mine, note: "a".repeat(4001) }), { note: ["Write a note of at most 4000 characters."] });
    equal(waiting(rows.mine.clientId), []);

    // Today and a note of 4000 characters are taken.
    requestVisit({ ...mine, preferredOn: today(), note: "a".repeat(4000) });

    equal(waiting(rows.mine.clientId).length, 1);
  });

  test("a request that is not an object of text is refused and makes no job", () => {
    const rows = twoClientsWithVisits();

    equal(statusOf(() => requestVisit(undefined as unknown as VisitRequest)), 422);
    equal(statusOf(() => requestVisit({ propertyId: [rows.mine.id], serviceId: {} } as unknown as VisitRequest)), 422);
    equal(waiting(rows.mine.clientId), []);
  });

  test("nobody signed in is refused with 401, and a person on staff with 403, whatever is sent", () => {
    const rows = twoClientsWithVisits();
    const mine = { propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "" };

    auth.signOut();

    equal(statusOf(() => requestVisit(mine)), 401);

    signInAs("crew@example.com", ["staff"]);

    equal(statusOf(() => requestVisit(mine)), 403);

    signInFinance();

    equal(statusOf(() => requestVisit(mine)), 403);

    signInAs("owner-test@example.com", ["staff", "office", "finance", "owner"]);

    equal(statusOf(() => requestVisit(mine)), 403);
    equal(waiting(rows.mine.clientId), []);
  });

  test("a user with the client role and no customer is refused with 403", () => {
    const rows = twoClientsWithVisits();

    signInAs("nobody@client-none.example", ["client"]);

    equal(statusOf(() => requestVisit({ propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "" })), 403);
    equal(waiting(rows.mine.clientId), []);
  });

  test("a customer with 10 requests waiting for a day is refused another by the form and by the package, until the office gives one a day", () => {
    const rows = twoClientsWithVisits();
    const mine = { propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "" };

    const asked = (clientId: string) => waiting(clientId).filter((job) => job.source === JobSource.Request);
    const notes = (clientId: string) => asked(clientId).flatMap((job) => workJobs.listJobNotes(job.id));

    // A job the office added with no day is not a request, and does not count.
    signInFinance();
    testJob(rows.mine, { scheduledOn: null, service: rows.mowing });
    auth.signIn(rows.me.id);

    for (let each = 1; each <= OPEN_REQUESTS / 2; each += 1) {
      requestVisit({ ...mine, note: `Request ${each}` });
      workJobs.requestJob({ propertyId: rows.mine.id, serviceId: rows.mowing.id, note: `Request ${each} again` });
    }

    equal(OPEN_REQUESTS, 10);
    equal(asked(rows.mine.clientId).length, 10);
    equal(notes(rows.mine.clientId).length, 10);

    // The eleventh is refused through both, and writes no job and no note.
    equal(statusOf(() => requestVisit({ ...mine, note: "One more" })), 403);
    equal(statusOf(() => workJobs.requestJob({ propertyId: rows.mine.id, serviceId: rows.mowing.id, note: "One more" })), 403);
    equal(waiting(rows.mine.clientId).length, 11);
    equal(asked(rows.mine.clientId).length, 10);
    equal(notes(rows.mine.clientId).some((note) => note.body === "One more"), false);
    equal(notes(rows.mine.clientId).length, 10);

    // Another customer asks as before.
    auth.signIn(rows.them.id);
    requestVisit({ propertyId: rows.theirs.id, serviceId: rows.mowing.id, preferredOn: "", note: "" });

    equal(asked(rows.theirs.clientId).length, 1);

    // The office gives one of the ten a day, and the customer's next request is taken.
    signInFinance();
    workJobs.scheduleJob(asked(rows.mine.clientId)[0].id, { scheduledOn: dayAfter(today(), 3) });
    auth.signIn(rows.me.id);

    equal(asked(rows.mine.clientId).length, 9);

    requestVisit({ ...mine, note: "After one got a day" });

    equal(asked(rows.mine.clientId).length, 10);
    equal(statusOf(() => requestVisit(mine)), 403);
  });

  test("a user still linked to a customer whose client role was removed is refused the whole portal with 403", () => {
    const rows = twoClientsWithVisits();
    const mine = { propertyId: rows.mine.id, serviceId: rows.mowing.id, preferredOn: "", note: "" };

    // With the role the portal answers, so the customer and the rows were there to be found.
    equal(portalData(TODAY).clientName, testName("Client One"));

    auth.setRoles(rows.me.id, []);
    auth.signIn(rows.me.id);

    equal(statusOf(() => portalData(TODAY)), 403);
    equal(statusOf(() => portalInvoice("00000000-0000-7000-8000-000000000001", TODAY)), 403);
    equal(statusOf(() => portalVisits()), 403);
    equal(statusOf(() => portalProperties()), 403);
    equal(statusOf(() => portalServices()), 403);
    equal(statusOf(() => requestVisit(mine)), 403);
    equal(statusOf(() => requestVisit({ ...mine, propertyId: "" })), 403);

    // A person on staff who is linked to a customer has no client role either.
    auth.setRoles(rows.me.id, ["staff", "office"]);
    auth.signIn(rows.me.id);

    equal(statusOf(() => portalData(TODAY)), 403);
    equal(statusOf(() => portalVisits()), 403);
    equal(statusOf(() => portalProperties()), 403);
    equal(statusOf(() => requestVisit(mine)), 403);
    equal(waiting(rows.mine.clientId), []);
  });
});
