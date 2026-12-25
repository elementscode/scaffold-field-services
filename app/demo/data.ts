import { db } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import type { PaymentMethod } from "@elements/accounting-invoices/models";
import * as auth from "@elements/auth";
import * as workClients from "@elements/work-clients";
import * as workJobs from "@elements/work-jobs";
import { JobSource } from "@elements/work-jobs/models";
import type { NewPlan, Plan } from "@elements/work-jobs/models";
import { billToOf, dayAfter } from "#app/shared/work/invoicing";
import { CITY, COUNTRY, REGION } from "./roster";
import {
  PLAN_START_WEEK,
  REFERENCE_MONDAY,
  SINGLE_WINDOW,
  addDays,
  firstWorkday,
  nextWorkday,
  referenceDay,
  slotWindow,
} from "./plan";
import type { DemoPlan, PlanContact, PlanInvoice } from "./plan";

/*
 * Writes the demo's plan to the database, on the plan's reference calendar.
 * app/demo/generate.ts reads the rows back and writes each day as SQL that
 * works it out from the day the migration is applied. app/demo/plan.ts
 * decides every row.
 *
 * The rows go through the packages' own functions: a user through the auth
 * package, the price list, the crews, the properties, the plans and the
 * jobs through the jobs package, which makes each plan's coming visits as
 * the morning job does and its earlier visits as it does for sample data
 * (recordDemoPlan), and the invoices of the earlier months through the
 * invoices package, so every hook of setup/packages.ts runs and the ledger
 * is posted the way live data posts it.
 *
 * Customers and their contacts are inserted directly. The clients package
 * saves them only for a signed-in person, and this program has no session.
 * The inserts name every column the package's form sets, and the database's
 * constraints check them.
 *
 * A job is written as the office or a plan makes it: scheduled, or with no
 * day. The jobs package starts and finishes a job for the signed-in member
 * of its crew, so the migration moves each job forward itself, on the day
 * it is applied (app/demo/apply.ts).
 */

/** The ids the plan's rows were stored under, by the keys the plan gives them. */
export interface DemoIds {
  people: Map<string, string>;
  customers: Map<string, string>;
  services: Map<string, string>;
  crews: Map<string, string>;
  properties: Map<string, string>;
  plans: Map<string, string>;
  singles: Map<string, string>;
  queued: Map<string, string>;
  invoices: Map<string, string>;
}

/* The id a key was stored under. */
function idOf(ids: Map<string, string>, key: string): string {
  const id = ids.get(key);

  if (id === undefined) {
    throw new Error(`The demo plan names "${key}", which was not written.`);
  }

  return id;
}

/* The company's people as users. The demo users exist already. The others get no password, so nobody signs in as them. */
function writePeople(plan: DemoPlan): Map<string, string> {
  const ids = new Map<string, string>();

  for (const person of plan.people) {
    const user = auth.findUserByEmail(person.email)
      ?? auth.createUser({ email: person.email, name: person.name, roles: person.roles });

    ids.set(person.key, user.id);
  }

  return ids;
}

/* A customer's or a lead's one contact. */
function writeContact(clientId: string, contact: PlanContact): void {
  db.query`
    insert into workClients.contacts (
      clientId,
      name,
      title,
      email,
      phone,
      isPrimary
    ) values (
      ${clientId},
      ${contact.name},
      ${contact.title},
      ${contact.email},
      ${contact.phone},
      true
    )
  `;
}

/* The customers with their contacts, and then the leads. The demo customer's user is linked to her household. */
function writeCustomers(plan: DemoPlan, people: Map<string, string>): Map<string, string> {
  const ids = new Map<string, string>();

  for (const customer of plan.customers) {
    const userId = customer.userEmail === null ? null : idOf(people, customer.userEmail.split("@")[0]);

    const stored = db.query<{ id: string }>`
      insert into workClients.clients (
        name,
        billingEmail,
        addressLine1,
        city,
        region,
        postalCode,
        country,
        defaultRateCents,
        paymentTermsDays,
        lifecycle,
        userId
      ) values (
        ${customer.name},
        ${customer.contact.email},
        ${customer.line1},
        ${CITY},
        ${REGION},
        ${customer.postalCode},
        ${COUNTRY},
        0,
        ${customer.paymentTermsDays},
        'customer',
        ${userId}
      )
      returning id
    `.firstOrThrow();

    ids.set(customer.key, stored.id);
    writeContact(stored.id, customer.contact);
  }

  for (const lead of plan.leads) {
    const stored = db.query<{ id: string }>`
      insert into workClients.clients (
        name,
        defaultRateCents,
        paymentTermsDays,
        lifecycle,
        note
      ) values (
        ${lead.name},
        0,
        30,
        'lead',
        ${lead.note}
      )
      returning id
    `.firstOrThrow();

    ids.set(`lead:${lead.name}`, stored.id);
    writeContact(stored.id, lead.contact);
  }

  return ids;
}

function writeServices(plan: DemoPlan): Map<string, string> {
  const ids = new Map<string, string>();

  for (const service of plan.services) {
    const stored = workJobs.recordService({
      name: service.name,
      description: service.description,
      priceCents: service.priceCents,
      durationMinutes: service.durationMinutes,
    });

    ids.set(service.key, stored.id);
  }

  return ids;
}

function writeCrews(plan: DemoPlan, people: Map<string, string>): Map<string, string> {
  const ids = new Map<string, string>();

  for (const crew of plan.crews) {
    const stored = workJobs.recordCrew({ name: crew.name });
    const members = crew.members.map((key) => idOf(people, key));

    workJobs.recordCrewMembers(stored.id, members, members[0]);
    ids.set(crew.key, stored.id);
  }

  return ids;
}

function writeProperties(plan: DemoPlan, customers: Map<string, string>): Map<string, string> {
  const ids = new Map<string, string>();

  for (const property of plan.properties) {
    const stored = workJobs.recordProperty({
      clientId: idOf(customers, property.customerKey),
      name: property.name,
      addressLine1: property.line1,
      city: CITY,
      region: REGION,
      postalCode: property.postalCode,
      country: COUNTRY,
      accessNote: property.accessNote,
    });

    ids.set(property.key, stored.id);
  }

  return ids;
}

/**
 * One recurring plan of the demo with its visits, on the reference
 * calendar. recordPlan makes the plan's visits from the reference Monday
 * through eight weeks after it, as it does for a plan a person saves on
 * that day, and makes none before that Monday. recordPastVisits then makes
 * the visits from the plan's first day to that Monday, which the jobs
 * package offers for sample data: they are the company's finished work.
 *
 * @server
 */
export function recordDemoPlan(input: NewPlan): Plan {
  const stored = workJobs.recordPlan(input, REFERENCE_MONDAY);

  workJobs.recordPastVisits(stored.id, REFERENCE_MONDAY);

  return stored;
}

/*
 * The recurring plans, in the order of their windows. Each of a plan's
 * visits goes last in its crew's day when it is made, and a day's visits
 * are made plan after plan: so a crew's visits are in the order of their
 * windows.
 */
function writePlans(plan: DemoPlan, ids: DemoIds): Map<string, string> {
  const written = new Map<string, string>();
  const crewIds = plan.crews.map((crew) => idOf(ids.crews, crew.key));

  for (const recurring of plan.recurring) {
    const stored = recordDemoPlan({
      propertyId: idOf(ids.properties, recurring.propertyKey),
      serviceId: idOf(ids.services, recurring.serviceKey),
      crewId: crewIds[recurring.crew],
      everyWeeks: recurring.everyWeeks,
      weekday: recurring.weekday,
      ...slotWindow(recurring.slot),
      startsOn: referenceDay(PLAN_START_WEEK + recurring.parity, recurring.weekday),
      priceCents: recurring.priceCents,
    });

    written.set(recurring.key, stored.id);
  }

  return written;
}

/* The single jobs, each on its day in the afternoon window of its crew, after the plans' visits of that day. */
function writeSingles(plan: DemoPlan, ids: DemoIds): Map<string, string> {
  const written = new Map<string, string>();
  const crewIds = plan.crews.map((crew) => idOf(ids.crews, crew.key));

  for (const single of plan.singles) {
    const stored = workJobs.recordJob({
      propertyId: idOf(ids.properties, single.propertyKey),
      serviceId: idOf(ids.services, single.serviceKey),
      scheduledOn: referenceDay(single.week, single.weekday),
      ...SINGLE_WINDOW,
      crewId: crewIds[single.crew],
      instructions: single.instructions,
    });

    written.set(single.key, stored.id);
  }

  return written;
}

/* The jobs with no day: the ones the office added, and the customers' requests with the day each would like. */
function writeQueued(plan: DemoPlan, ids: DemoIds): Map<string, string> {
  const written = new Map<string, string>();

  for (const queued of plan.queued) {
    const stored = workJobs.recordJob({
      propertyId: idOf(ids.properties, queued.propertyKey),
      serviceId: idOf(ids.services, queued.serviceKey),
      source: queued.source === "request" ? JobSource.Request : JobSource.Office,
      preferredOn: queued.preferredInDays === null ? null : addDays(REFERENCE_MONDAY, queued.preferredInDays),
      instructions: queued.instructions,
    });

    written.set(queued.key, stored.id);
  }

  return written;
}

/** The day of the reference calendar an invoice of the plan goes out. */
export function issuedOnOf(invoice: PlanInvoice): string {
  return firstWorkday(invoice.monthsBack - 1);
}

/*
 * One invoice of an earlier month: made as a draft with the plan's lines,
 * issued on the first working day of the month after, and paid when its
 * customer pays. Issuing and the payment each post to the ledger through
 * the hooks.
 */
function writeInvoice(plan: DemoPlan, invoice: PlanInvoice, clientId: string): string {
  const customer = plan.customers.find((each) => each.key === invoice.customerKey);

  if (!customer) {
    throw new Error(`The invoice ${invoice.key} names a customer the plan does not have.`);
  }

  const issuedOn = issuedOnOf(invoice);

  const draft = accountingInvoices.createInvoice({
    clientId,
    billTo: billToOf(workClients.findClient(clientId)),
    lines: invoice.lines,
    dueOn: dayAfter(issuedOn, customer.paymentTermsDays),
  });

  const issued = accountingInvoices.issueInvoice(draft.id, issuedOn);

  if (issued.totalCents !== invoice.totalCents) {
    throw new Error(`The invoice ${invoice.key} was written for ${issued.totalCents} cents, and the plan has ${invoice.totalCents}.`);
  }

  if (invoice.payAfterDays !== null) {
    accountingInvoices.recordPayment({
      invoiceId: issued.id,
      paidOn: nextWorkday(addDays(issuedOn, invoice.payAfterDays)),
      amountCents: invoice.totalCents,
      method: customer.payMethod as PaymentMethod,
    });
  }

  return issued.id;
}

/**
 * Writes a plan to the database: the people, the customers, the price
 * list, the crews, the properties, the plans with their visits, the single
 * jobs, the queue, and the invoices of the earlier months with their
 * payments. Every day it writes is a day of the plan's reference calendar.
 * It expects the chart of accounts, the demo users of ensureDemoUsers(),
 * books with no journal entry, and an invoice sequence that has given out
 * no number.
 *
 * The caller runs it inside a database transaction, so a failure part of
 * the way leaves no row behind.
 *
 * @server
 */
export function writeDemoCompany(plan: DemoPlan): DemoIds {
  const people = writePeople(plan);
  const customers = writeCustomers(plan, people);

  const ids: DemoIds = {
    people,
    customers,
    services: writeServices(plan),
    crews: writeCrews(plan, people),
    properties: new Map(),
    plans: new Map(),
    singles: new Map(),
    queued: new Map(),
    invoices: new Map(),
  };

  ids.properties = writeProperties(plan, customers);
  ids.plans = writePlans(plan, ids);
  ids.singles = writeSingles(plan, ids);
  ids.queued = writeQueued(plan, ids);

  for (const invoice of plan.invoices) {
    ids.invoices.set(invoice.key, writeInvoice(plan, invoice, idOf(customers, invoice.customerKey)));
  }

  return ids;
}
