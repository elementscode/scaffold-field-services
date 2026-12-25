import { Request, Response, test, equal, throws } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import * as auth from "@elements/auth";
import * as workClients from "@elements/work-clients";
import * as workJobs from "@elements/work-jobs";
import { JobStatus, localDay } from "@elements/work-jobs/models";
import type { LiveJob } from "@elements/work-jobs/models";
import boardLoad from "@elements/work-jobs/pages/board";
import crewsLoad from "@elements/work-jobs/pages/crews";
import jobLoad from "@elements/work-jobs/pages/job";
import jobsLoad from "@elements/work-jobs/pages/jobs";
import myDayLoad from "@elements/work-jobs/pages/my-day";
import plansLoad from "@elements/work-jobs/pages/plans";
import propertiesLoad from "@elements/work-jobs/pages/properties";
import propertyLoad from "@elements/work-jobs/pages/property";
import servicesLoad from "@elements/work-jobs/pages/services";
import uninvoicedLoad from "@elements/work-jobs/pages/uninvoiced";
import { ROUTES } from "#app/routes";
import { crewDayPage, crewJobFor, crewJobPage } from "./crew";
import {
  signInAs,
  signInFinance,
  testClient,
  testCrew,
  testDoneJob,
  testJob,
  testName,
  testProperty,
  testService,
  testUser,
} from "./fixtures";
import { dayAfter, invoiceOfJobLine } from "./invoicing";

/*
 * What a crew member, the office, finance and a customer reach of the jobs,
 * through the routes of the app and through the same page loads, live
 * views and rpc functions a browser calls. Every test makes its own people
 * and jobs, and its changes are undone when it ends.
 */

/* The day the crew's page shows: the server's own. */
const DAY = localDay(new Date());

/* A price no other row has, so a page that holds it is found by its digits. */
const PRICE = 6543210;

/* The text of a row id that no row has. */
const NO_ROW = "00000000-0000-7000-8000-000000000001";

const RESPONSE = {
  status(): unknown {
    return RESPONSE;
  },
  setHeader(): void {},
  redirect(): void {},
} as unknown as Response;

/* A request for an address, as a route's handler receives it. */
function request(address: string, params: Record<string, string> = {}): Request {
  const url = new URL(address, "http://localhost");

  return {
    method: "GET",
    url: address,
    originalUrl: address,
    parsedUrl: url,
    headers: {},
    query: Object.fromEntries(url.searchParams),
    path: params,
    params,
  } as unknown as Request;
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

/* What a route of app/routes.ts answers when its handler is called with no
   middleware: the status of the error it threw, or "answered". */
async function routeAnswer(path: string, params: Record<string, string> = {}): Promise<string> {
  const route = ROUTES.find((each) => each.path === path);

  if (!route || typeof route.handler !== "function") {
    return "no page";
  }

  const address = path.replace(/:([a-zA-Z]+)/g, (whole, name: string) => params[name] ?? whole);

  try {
    await route.handler(request(address, params), RESPONSE);
  } catch (error) {
    return String((error as { statusCode?: number }).statusCode ?? error);
  }

  return "answered";
}

/* What a page's data holds, as text. A live view is read as its rows. */
function textOf(data: unknown): string {
  return JSON.stringify(data, (key, value) => {
    return value && typeof value === "object" && typeof value.toArray === "function" ? value.toArray() : value;
  });
}

/*
 * Two crews with one member each. Each crew has a job today at its own
 * customer's property, every job is at a price no other row has, and the
 * second crew's rows carry a word no row of the first has. A third job
 * today has no crew. Signs in as nobody.
 */
function twoCrews() {
  signInFinance();

  const one = testUser({ email: `one-${crypto.randomUUID()}@crew.example`, name: "Olive One", roles: ["staff"] });
  const two = testUser({ email: `two-${crypto.randomUUID()}@crew.example`, name: "Zed Zebra", roles: ["staff"] });
  const crewOne = testCrew([one.id]);
  const crewTwo = testCrew([two.id]);
  const property = testProperty(testClient("Quay Street Holdings"), "412 Elm Street");
  const zebraPlace = testProperty(testClient("Zebra Wharf Partners"), "77 Zebra Wharf");
  const mowing = testService("Mowing", PRICE);
  const mine = testJob(property, { scheduledOn: DAY, crewId: crewOne.id, service: mowing, instructions: "Bag the clippings." });
  const theirs = testJob(zebraPlace, { scheduledOn: DAY, crewId: crewTwo.id, service: mowing, instructions: "Zebra gate." });
  const unassigned = testJob(zebraPlace, { scheduledOn: DAY, service: mowing });

  auth.signOut();

  return { one, two, crewOne, crewTwo, property, zebraPlace, mowing, mine, theirs, unassigned };
}

/* The routes of the jobs under /b, each with a sample of the record it reads. */
function officeRoutes(rows: ReturnType<typeof twoCrews>): [string, Record<string, string>][] {
  return [
    ["/b/board", {}],
    ["/b/jobs", {}],
    ["/b/jobs/:id", { id: rows.mine.id }],
    ["/b/properties", {}],
    ["/b/properties/:id", { id: rows.property.id }],
    ["/b/plans", {}],
    ["/b/services", {}],
    ["/b/crews", {}],
  ];
}

/* Every page load of the jobs package the app routes, each asked about a stored record. A load reads the database, so
   a caller awaits it. */
function everyLoad(rows: ReturnType<typeof twoCrews>): [string, () => unknown | Promise<unknown>][] {
  return [
    ["board", () => boardLoad(request("/b/board"), RESPONSE)],
    ["board week", () => boardLoad(request("/b/board?view=week"), RESPONSE)],
    ["jobs", () => jobsLoad(request("/b/jobs"), RESPONSE)],
    ["job", () => jobLoad(request(`/b/jobs/${rows.theirs.id}`, { id: rows.theirs.id }), RESPONSE)],
    ["properties", () => propertiesLoad(request("/b/properties"), RESPONSE)],
    ["property", () => propertyLoad(request(`/b/properties/${rows.property.id}`, { id: rows.property.id }), RESPONSE)],
    ["plans", () => plansLoad(request("/b/plans"), RESPONSE)],
    ["services", () => servicesLoad(request("/b/services"), RESPONSE)],
    ["crews", () => crewsLoad(request("/b/crews"), RESPONSE)],
    ["uninvoiced", () => uninvoicedLoad(request("/b/uninvoiced"), RESPONSE)],
  ];
}

/*
 * The first crew's customer with a plan and a finished job that no invoice
 * has billed, so every change of the package has a stored row to be asked
 * about and the customer has a job to invoice. Signs in as nobody.
 */
function withPlanAndDoneJob(rows: ReturnType<typeof twoCrews>) {
  signInFinance();

  const plan = workJobs.recordPlan({ propertyId: rows.property.id, serviceId: rows.mowing.id, startsOn: DAY });
  const done = testDoneJob(rows.property, { scheduledOn: DAY, crewId: rows.crewOne.id, service: rows.mowing });

  auth.signOut();

  return { plan, done };
}

/* Every stored row a change of the jobs package could write, as text: the jobs of both customers with their notes,
   the properties, the plans, the price list, the crews and the invoices. */
function everyRow(rows: ReturnType<typeof twoCrews>): string {
  const jobs = [
    ...workJobs.listJobs({ clientId: rows.property.clientId }),
    ...workJobs.listJobs({ clientId: rows.zebraPlace.clientId }),
  ];

  return textOf({
    jobs,
    notes: jobs.map((job) => workJobs.listJobNotes(job.id)),
    properties: workJobs.listProperties(),
    plans: workJobs.listPlans(),
    services: workJobs.listServices(),
    crews: workJobs.listCrews(),
    invoices: accountingInvoices.listInvoices(),
  });
}

/* Every change of the jobs package the office, the owner or finance makes, each about a row of the first crew's
   customer: a new row and a change of a stored one. */
function officeChanges(rows: ReturnType<typeof twoCrews>, planId: string): [string, () => unknown][] {
  const clientId = rows.property.clientId;
  const nextDay = dayAfter(DAY, 1);

  return [
    ["saveJob, a new job", () => workJobs.saveJob({ propertyId: rows.property.id, serviceId: rows.mowing.id })],
    ["saveJob, a change", () => workJobs.saveJob({ id: rows.mine.id, instructions: "Changed." })],
    ["saveJob, a price", () => workJobs.saveJob({ id: rows.mine.id, priceCents: 1 })],
    ["cancelJob", () => workJobs.cancelJob(rows.mine.id)],
    ["scheduleJob, another day", () => workJobs.scheduleJob(rows.mine.id, { scheduledOn: nextDay })],
    ["scheduleJob, another crew", () => workJobs.scheduleJob(rows.mine.id, { crewId: rows.crewTwo.id })],
    ["scheduleJob, no day", () => workJobs.scheduleJob(rows.mine.id, { scheduledOn: null })],
    ["saveProperty, a new property", () => workJobs.saveProperty({ clientId, name: "Second home", addressLine1: "1 Own Street" })],
    ["saveProperty, a change", () => workJobs.saveProperty({ id: rows.property.id, name: "Renamed", addressLine1: "1 Own Street" })],
    ["savePlan, a new plan", () => workJobs.savePlan({ propertyId: rows.property.id, serviceId: rows.mowing.id, startsOn: DAY })],
    ["savePlan, a change", () => workJobs.savePlan({ id: planId, everyWeeks: 4 })],
    ["saveService, a new service", () => workJobs.saveService({ name: `Edging ${crypto.randomUUID()}`, priceCents: 1 })],
    ["saveService, a change", () => workJobs.saveService({ id: rows.mowing.id, name: rows.mowing.name, priceCents: 1 })],
    ["saveCrew, a new crew", () => workJobs.saveCrew({ name: `Crew ${crypto.randomUUID()}` })],
    ["saveCrew, a change", () => workJobs.saveCrew({ id: rows.crewOne.id, name: "Renamed" })],
    ["setCrewMembers", () => workJobs.setCrewMembers(rows.crewOne.id, [rows.one.id], rows.one.id)],
    ["setCrewMembers, nobody", () => workJobs.setCrewMembers(rows.crewTwo.id, [])],
    ["createInvoiceFor", () => workJobs.createInvoiceFor(clientId)],
  ];
}

test("what a crew member reaches of the jobs", () => {
  test("a crew member reads their own crew's day, with the jobs of no other crew", () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    const day = crewDayPage(request("/crew"), RESPONSE);

    equal(day.crewName, rows.crewOne.name);
    equal(day.day, DAY);
    equal(day.canWork, true);
    equal(day.jobs?.toArray().map((job) => job.id), [rows.mine.id]);
    equal(day.clients.map((client) => client.name), [testName("Quay Street Holdings")]);

    const shown = textOf(day).toLowerCase();

    for (const text of ["zebra", rows.theirs.id, rows.unassigned.id, rows.crewTwo.id, rows.zebraPlace.id, String(PRICE)]) {
      equal(shown.includes(text.toLowerCase()), false, `the crew's day holds ${text}`);
    }

    // The package's own entry points give the same day.
    equal(workJobs.crewDayView(DAY)?.toArray().map((job) => job.id), [rows.mine.id]);
    equal(myDayLoad(request("/crew"), RESPONSE).jobs?.toArray().map((job) => job.id), [rows.mine.id]);

    // The other crew's member sees their own, so the rows were there to be found.
    auth.signIn(rows.two.id);

    equal(crewDayPage(request("/crew"), RESPONSE).jobs?.toArray().map((job) => job.id), [rows.theirs.id]);
  });

  test("a crew member in no crew has a day with no job, and reads no day through the package", () => {
    twoCrews();
    signInAs("crew-none@example.com", ["staff"]);

    const day = crewDayPage(request("/crew"), RESPONSE);

    equal(day.crewName, null);
    equal(day.jobs, null);
    equal(day.canWork, false);
    equal(day.clients, []);
    equal(statusOf(() => workJobs.crewDayView(DAY)), 403);
    equal(statusOf(() => myDayLoad(request("/crew"), RESPONSE)), 403);
  });

  test("a crew member opens a job of their own crew, with no price and no id of an invoice or a plan", async () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    equal(crewJobFor(rows.mine.id).id, rows.mine.id);

    const page = crewJobPage(request(`/crew/jobs/${rows.mine.id}`, { id: rows.mine.id }), RESPONSE);

    equal(Object.keys(page).sort(), ["canWork", "clientName", "live", "notes", "ownCrewOnly", "title"]);
    equal(page.ownCrewOnly, true);
    equal(page.live.partition, { id: rows.mine.id, crewId: rows.crewOne.id });
    equal(page.title, `Job ${rows.mine.number}`);
    equal(page.clientName, testName("Quay Street Holdings"));
    equal(page.canWork, true);
    equal(page.live.toArray().map((job) => job.id), [rows.mine.id]);
    equal(textOf(page).includes(String(PRICE)), false);
    equal(textOf(page).toLowerCase().includes("price"), false);
    equal(await routeAnswer("/crew/jobs/:id", { id: rows.mine.id }), "answered");
  });

  test("a note on the page of a crew member's job is its words, its time and its author's name, with no id of its author or of the job's row", () => {
    const rows = twoCrews();

    // The office writes a note on the first crew's job.
    const office = signInFinance();
    const note = workJobs.addJobNote(rows.mine.id, "Wombat is in the yard.");

    equal(note.userId, office);
    equal(note.jobId, rows.mine.id);

    auth.signIn(rows.one.id);

    const page = crewJobPage(request(`/crew/jobs/${rows.mine.id}`, { id: rows.mine.id }), RESPONSE);

    equal(page.notes.length, 1);
    equal(Object.keys(page.notes[0]).sort(), ["author", "body", "createdAt", "id"]);
    equal(page.notes[0].id, note.id);
    equal(page.notes[0].body, "Wombat is in the yard.");

    const text = JSON.stringify(page.notes);

    equal(text.includes("userId"), false);
    equal(text.includes(office), false);
    equal(text.includes("jobId"), false);
  });

  test("another crew's job, a job with no crew, an id no job has and text that is no id are one 404 with the same words", async () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    const refused: string[] = [];

    for (const id of [rows.theirs.id, rows.unassigned.id, NO_ROW, "1", "", "' or 1=1 --"]) {
      const error = throws(() => crewJobPage(request(`/crew/jobs/${id}`, { id }), RESPONSE)) as Error & { statusCode?: number };

      refused.push(`${error.statusCode} ${error.message}`);
    }

    equal(refused.length, 6);
    equal(new Set(refused).size, 1);
    equal(refused[0].startsWith("404"), true);
    equal(statusOf(() => crewJobFor(undefined)), 404);

    for (const id of [rows.theirs.id, rows.unassigned.id, NO_ROW]) {
      equal(await routeAnswer("/crew/jobs/:id", { id }), "404", id);
    }
  });

  test("a crew member reads no other crew's job through the package: its live view and its page refuse with 403", () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    equal(workJobs.jobView(rows.mine.id).toArray().map((job) => job.id), [rows.mine.id]);
    equal(statusOf(() => workJobs.jobView(rows.theirs.id)), 403);
    equal(statusOf(() => workJobs.jobView(rows.unassigned.id)), 403);
    equal(statusOf(() => workJobs.jobView(NO_ROW)), 403);
    equal(statusOf(() => jobLoad(request(`/b/jobs/${rows.theirs.id}`, { id: rows.theirs.id }), RESPONSE)), 403);
  });

  test("a crew member is refused with 403 by the board, the lists, the price list, the crews and the uninvoiced jobs", async () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    for (const [path, params] of [...officeRoutes(rows), ["/b/uninvoiced", {}] as [string, Record<string, string>]]) {
      equal(await routeAnswer(path, params), "403", path);
    }

    // The package refuses each of them too, with no route of the app in the way.
    for (const [name, load] of everyLoad(rows)) {
      equal(statusOf(load), 403, name);
    }

    equal(statusOf(() => workJobs.boardDayView(DAY)), 403);
    equal(statusOf(() => workJobs.boardDayView("unscheduled")), 403);
    equal(statusOf(() => workJobs.boardWeekView(DAY)), 403);
    equal(statusOf(() => workJobs.createInvoiceFor(rows.property.clientId)), 403);
  });

  test("a crew member starts and finishes a job of their own crew, and is refused another crew's", () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    equal(workJobs.startJob(rows.mine.id).status, JobStatus.InProgress);

    const finished = workJobs.finishJob(rows.mine.id, "Bagged the clippings.");

    equal(finished.status, JobStatus.Done);
    equal(finished.priceCents, null);
    equal(statusOf(() => workJobs.startJob(rows.theirs.id)), 403);
    equal(statusOf(() => workJobs.finishJob(rows.theirs.id)), 403);
    equal(statusOf(() => workJobs.addJobNote(rows.theirs.id, "Not mine.")), 403);
    equal(statusOf(() => workJobs.startJob(rows.unassigned.id)), 403);
    equal(workJobs.findJob(rows.theirs.id).status, JobStatus.Scheduled);
    equal(workJobs.listJobNotes(rows.theirs.id), []);
  });

  test("a crew member is refused every change of the office, the owner and finance with 403, and nothing is written", () => {
    const rows = twoCrews();
    const made = withPlanAndDoneJob(rows);

    auth.signIn(rows.one.id);

    const before = everyRow(rows);

    for (const [name, change] of officeChanges(rows, made.plan.id)) {
      equal(statusOf(change), 403, name);
    }

    equal(everyRow(rows), before);
  });

  test("a crew member's move of a job through the live view of their own day and of the job is refused, and the job stays as stored", () => {
    const rows = twoCrews();

    auth.signIn(rows.one.id);

    const day = workJobs.crewDayView(DAY);
    const row = day?.get(rows.mine.id) as LiveJob;
    const before = everyRow(rows);

    equal(row.id, rows.mine.id);
    equal(row.crewId, rows.crewOne.id);

    // Another day, no day and another place in the day reach the package's check, which refuses with 403.
    for (const move of [{ scheduledOn: dayAfter(DAY, 1) }, { scheduledOn: null }, { boardRank: row.boardRank + 5 }]) {
      equal(statusOf(() => day?.update({ ...row, ...move })), 403, textOf(move));
    }

    // The crew is part of what the day's view was opened on, so a row that names another crew or none is refused too.
    for (const move of [{ crewId: rows.crewTwo.id }, { crewId: null }, { crewId: rows.crewTwo.id, scheduledOn: dayAfter(DAY, 1) }]) {
      throws(() => day?.update({ ...row, ...move }));
    }

    equal(everyRow(rows), before);

    // A crew member's view of the job's own page is opened on the job and its crew. A move to another day or to no
    // day reaches the package's check, which refuses with 403.
    const own = workJobs.jobView(rows.mine.id);
    const shown = own.get(rows.mine.id) as LiveJob;

    equal(own.partition, { id: rows.mine.id, crewId: rows.crewOne.id });

    for (const move of [{ scheduledOn: dayAfter(DAY, 1) }, { scheduledOn: null }]) {
      equal(statusOf(() => own.update({ ...shown, ...move })), 403, textOf(move));
    }

    // The crew is part of what that view was opened on, so a row that names another crew or none is refused with 400
    // before the package is asked.
    for (const move of [{ crewId: rows.crewTwo.id }, { crewId: null }, { crewId: rows.crewTwo.id, scheduledOn: dayAfter(DAY, 1) }]) {
      equal(statusOf(() => own.update({ ...shown, ...move })), 400, textOf(move));
    }

    equal(everyRow(rows), before);
    equal(workJobs.findJob(rows.mine.id).crewId, rows.crewOne.id);
    equal(workJobs.findJob(rows.mine.id).scheduledOn, DAY);

    // The office moves the same job through the same view, so the move was there to be made.
    signInAs("office-one@example.com", ["staff", "office"]);
    workJobs.jobView(rows.mine.id).update({ ...shown, crewId: rows.crewTwo.id });

    equal(workJobs.findJob(rows.mine.id).crewId, rows.crewTwo.id);
  });

  test("a crew member reads no price in the data of /crew and /crew/jobs/:id, of a job with a price of its own too", async () => {
    const rows = twoCrews();
    const own = 7654321;

    signInFinance();
    workJobs.saveJob({ id: rows.mine.id, priceCents: own });

    equal(workJobs.findJob(rows.mine.id).priceCents, own);

    auth.signIn(rows.one.id);

    const address = request(`/crew/jobs/${rows.mine.id}`, { id: rows.mine.id });

    const data: [string, unknown][] = [
      ["/crew", crewDayPage(request("/crew"), RESPONSE)],
      ["the package's day", myDayLoad(request("/crew"), RESPONSE)],
      ["the day's live view", workJobs.crewDayView(DAY)],
      ["the day's customers", workJobs.crewDayClients()],
      ["/crew/jobs/:id", crewJobPage(address, RESPONSE)],
      ["the package's job", jobLoad(address, RESPONSE)],
      ["the job's live view", workJobs.jobView(rows.mine.id)],
      ["a started job", workJobs.startJob(rows.mine.id)],
      ["a finished job", workJobs.finishJob(rows.mine.id)],
    ];

    for (const [name, each] of data) {
      const text = textOf(each);

      equal(text.length > 20, true, `${name} was not read`);
      equal(text.includes(String(PRICE)), false, `${name} holds the service's price`);
      equal(text.includes(String(own)), false, `${name} holds the job's price`);
      equal(/"priceCents":\s*\d/.test(text), false, `${name} holds a price`);
    }

    equal(textOf(data[0][1]).toLowerCase().includes("price"), false);
    equal(textOf(data[4][1]).toLowerCase().includes("price"), false);
    equal(await routeAnswer("/crew"), "answered");
    equal(await routeAnswer("/crew/jobs/:id", { id: rows.mine.id }), "answered");

    // Finance is given the job's price by the same page, so it was there to be found.
    signInFinance();

    equal(textOf(jobLoad(address, RESPONSE)).includes(String(own)), true);
  });
});

test("what the office, finance and a customer reach of the jobs", () => {
  test("the office opens a job of any crew under /crew and under /b", async () => {
    const rows = twoCrews();

    signInAs("office-one@example.com", ["staff", "office"]);

    equal(crewJobFor(rows.theirs.id).id, rows.theirs.id);
    equal(crewJobFor(rows.unassigned.id).id, rows.unassigned.id);
    equal(statusOf(() => crewJobFor(NO_ROW)), 404);
    equal(await routeAnswer("/crew/jobs/:id", { id: rows.theirs.id }), "answered");
    equal(await routeAnswer("/crew", {}), "answered");

    for (const [path, params] of officeRoutes(rows)) {
      equal(await routeAnswer(path, params), "answered", path);
    }
  });

  test("the office without finance is given no price by any page, and is refused the uninvoiced jobs", async () => {
    const rows = twoCrews();

    signInAs("office-one@example.com", ["staff", "office"]);

    for (const [name, load] of everyLoad(rows).filter(([name]) => name !== "uninvoiced")) {
      const text = textOf(await load());

      equal(text.length > 20, true, `${name} was not read`);
      equal(text.includes(String(PRICE)), false, `${name} holds a price`);
    }

    equal(textOf(crewJobPage(request(`/crew/jobs/${rows.mine.id}`, { id: rows.mine.id }), RESPONSE)).includes(String(PRICE)), false);
    equal(statusOf(() => uninvoicedLoad(request("/b/uninvoiced"), RESPONSE)), 403);
    equal(await routeAnswer("/b/uninvoiced"), "403");
    equal(statusOf(() => workJobs.createInvoiceFor(rows.property.clientId)), 403);

    // Finance is given the price by the pages that draw one, so it was there to be found.
    signInFinance();

    for (const name of ["jobs", "job", "property", "services"]) {
      const load = everyLoad(rows).find((each) => each[0] === name)![1];

      equal(textOf(await load()).includes(String(PRICE)), true, `${name} holds no price for finance`);
    }

    equal(await routeAnswer("/b/uninvoiced"), "answered");
  });

  test("the page of an invoiced job gives finance the id of its invoice as text, and the office without finance no id", async () => {
    const rows = twoCrews();
    const made = withPlanAndDoneJob(rows);

    signInFinance();

    const invoice = accountingInvoices.findInvoice(workJobs.createInvoiceFor(rows.property.clientId));
    const address = request(`/b/jobs/${made.done.id}`, { id: made.done.id });

    // The option the route of app/pages/work/job passes to the package's load.
    const options = {
      invoiceOfLine: (invoiceLineId: string) => invoiceOfJobLine(made.done.id, invoiceLineId),
    };

    equal(invoice.lines.map((line) => line.id).includes(workJobs.findJob(made.done.id).invoiceLineId ?? ""), true);

    const forFinance = await jobLoad(address, RESPONSE, options);

    equal(typeof forFinance.invoiceId, "string");
    equal(forFinance.invoiceId, invoice.id);
    equal(forFinance.canBill, true);
    equal(await routeAnswer("/b/jobs/:id", { id: made.done.id }), "answered");

    // The office reads the same job, and its page holds no id of the invoice.
    signInAs("office-one@example.com", ["staff", "office"]);

    const forOffice = await jobLoad(address, RESPONSE, options);

    equal(forOffice.job.id, made.done.id);
    equal(forOffice.canBill, false);
    equal(forOffice.invoiceId, null);
    equal(textOf(forOffice).includes(invoice.id), false);
    equal(await routeAnswer("/b/jobs/:id", { id: made.done.id }), "answered");
  });

  test("a customer reaches none of it: every route, page load, live view and change refuses with 403", async () => {
    const rows = twoCrews();
    const user = testUser({ email: `own-${crypto.randomUUID()}@client.example`, name: "Client", roles: ["client"] });

    signInFinance();
    testClient("Client One", user.id);
    auth.signIn(user.id);

    for (const [path, params] of [...officeRoutes(rows), ["/b/uninvoiced", {}] as [string, Record<string, string>]]) {
      equal(await routeAnswer(path, params), "403", path);
    }

    equal(await routeAnswer("/crew"), "403");
    equal(await routeAnswer("/crew/jobs/:id", { id: rows.mine.id }), "403");
    equal(await routeAnswer("/crew/jobs/:id", { id: NO_ROW }), "403");

    for (const [name, load] of everyLoad(rows)) {
      equal(statusOf(load), 403, name);
    }

    equal(statusOf(() => crewDayPage(request("/crew"), RESPONSE)), 403);
    equal(statusOf(() => crewJobFor(rows.mine.id)), 403);
    equal(statusOf(() => workJobs.crewDayView(DAY)), 403);
    equal(statusOf(() => workJobs.jobView(rows.mine.id)), 403);
    equal(statusOf(() => workJobs.boardDayView(DAY)), 403);
    equal(statusOf(() => workJobs.startJob(rows.mine.id)), 403);
    equal(statusOf(() => workJobs.finishJob(rows.mine.id)), 403);
    equal(statusOf(() => workJobs.scheduleJob(rows.mine.id, { scheduledOn: DAY })), 403);
    equal(workJobs.findJob(rows.mine.id).status, JobStatus.Scheduled);
  });

  test("a customer is refused every change of the package with 403, about their own property and job too, and nothing is written", () => {
    const rows = twoCrews();
    const made = withPlanAndDoneJob(rows);
    const user = testUser({ email: `own-${crypto.randomUUID()}@client.example`, name: "Client", roles: ["client"] });

    // The customer of the first crew's job, so every change is asked about a row of the customer's own.
    signInFinance();
    workClients.linkUser(rows.property.clientId, user.id);
    auth.signIn(user.id);

    const before = everyRow(rows);

    const work: [string, () => unknown][] = [
      ["addJobNote", () => workJobs.addJobNote(rows.mine.id, "From the customer.")],
      ["addJobNote, a finished job", () => workJobs.addJobNote(made.done.id, "From the customer.")],
      ["startJob", () => workJobs.startJob(rows.mine.id)],
      ["finishJob", () => workJobs.finishJob(rows.mine.id, "From the customer.")],
    ];

    for (const [name, change] of [...work, ...officeChanges(rows, made.plan.id)]) {
      equal(statusOf(change), 403, name);
    }

    equal(everyRow(rows), before);
    equal(workJobs.listJobNotes(rows.mine.id), []);

    // Finance makes the invoice the customer was refused, so the finished job was there to be billed.
    signInFinance();

    equal(typeof workJobs.createInvoiceFor(rows.property.clientId), "string");
  });

  test("nobody signed in is refused with 401 by the crew's pages and their data", async () => {
    const rows = twoCrews();

    equal(await routeAnswer("/crew"), "401");
    equal(await routeAnswer("/crew/jobs/:id", { id: rows.mine.id }), "401");
    equal(statusOf(() => crewDayPage(request("/crew"), RESPONSE)), 401);
    equal(statusOf(() => crewJobFor(rows.mine.id)), 401);
    equal(statusOf(() => crewJobPage(request(`/crew/jobs/${rows.mine.id}`, { id: rows.mine.id }), RESPONSE)), 401);
  });
});
