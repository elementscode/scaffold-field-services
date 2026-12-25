import { db } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import type { InvoiceWithLines } from "@elements/accounting-invoices/models";
import * as auth from "@elements/auth";
import type { NewUser, User } from "@elements/auth/models";
import * as ledger from "@elements/accounting-ledger";
import * as workClients from "@elements/work-clients";
import type { Client } from "@elements/work-clients/models";
import * as workJobs from "@elements/work-jobs";
import type { Crew, Job, Property, Service } from "@elements/work-jobs/models";
import { FIELD_SERVICE_CHART } from "#app/shared/books/chart";
import { billToOf, dayAfter } from "./invoicing";

/* Rows the tests share. Each test runs in a database transaction that is rolled back. */

/* The letters a test's tag is written in: no digit and no vowel, so a tag is never a price or a word a test looks for. */
const TAG_LETTERS = "bcdfghjkmnpqrstvwxz";

/*
 * The tag of the test that calls: the number of the test's database
 * transaction, written in letters. Tests run at the same time, each in a
 * database transaction of its own, so no two have the same tag, and inside
 * one test the same tag always comes back.
 */
function testTag(): string {
  const transaction = db.query<{ id: string }>`
    select txid_current()::text as id
  `.firstOrThrow();

  let left = Number(transaction.id);
  let tag = "";

  do {
    tag = TAG_LETTERS[left % TAG_LETTERS.length] + tag;
    left = Math.floor(left / TAG_LETTERS.length);
  } while (left > 0);

  return tag;
}

/**
 * An email address for a test's user: the address given with the test's
 * tag in it. A user's email is unique, and tests run at the same time, each
 * in its own transaction, so two tests that stored the same address would
 * wait on each other. Inside one test the same address always comes back.
 *
 * @server
 */
export function testEmail(email: string): string {
  const [name, domain] = email.split("@");

  return `${name}.${testTag()}@${domain}`;
}

/**
 * A customer's name for a test: the name given with the test's tag after
 * it. A customer's name is unique, as a user's email is, so two tests that
 * run at the same time each store a name of their own. Inside one test the
 * same name always comes back.
 *
 * @server
 */
export function testName(name: string): string {
  return `${name} ${testTag()}`;
}

/**
 * A new user with some roles, stored with the test's own address for the
 * email given (see testEmail). The role names are rows of every database:
 * the migration of app/migrations whose name ends role-names.migration.sql
 * adds them, so a test that gives a user a role adds no role.
 *
 * @server
 */
export function testUser(user: NewUser): User {
  return auth.createUser({ ...user, email: testEmail(user.email) });
}

/**
 * Checks that the database has the chart of accounts the hooks post to,
 * and writes the accounts when one is missing. The reference migration of
 * app/migrations adds the chart to every database, so a test finds it and
 * writes nothing.
 *
 * @server
 */
export function testChart(): void {
  const codes = FIELD_SERVICE_CHART.map((account) => account.code);

  const found = db.query<{ accounts: number }>`
    select count(*)::int as accounts
    from accountingLedger.accounts
    where code = any(${codes}::text[])
  `.firstOrThrow();

  if (found.accounts < codes.length) {
    ledger.addAccounts(FIELD_SERVICE_CHART);
  }
}

/** Creates a user with some roles, or finds the one this test made for the address, and signs in as them. @server */
export function signInAs(address: string, roles: string[]): string {
  const email = testEmail(address);
  const user = auth.findUserByEmail(email) ?? auth.createUser({ email, name: address.split("@")[0], roles });

  auth.signIn(user.id);

  return user.id;
}

/** Signs in as a person with the office and finance roles, who may do everything these tests do. @server */
export function signInFinance(): string {
  testChart();

  return signInAs("finance-test@example.com", ["staff", "office", "finance"]);
}

/** A customer on 15 day terms, stored with the test's own name for the name given (see testName). @server */
export function testClient(name: string, userId?: string): Client {
  const client = workClients.saveClient({
    name: testName(name),
    billingEmail: "ap@example.com",
    addressLine1: "12 Quay Street",
    city: "Tampa",
    region: "FL",
    postalCode: "33602",
    paymentTermsDays: 15,
  });

  return userId === undefined ? client : workClients.linkUser(client.id, userId);
}

/**
 * A draft invoice to a customer for two visits, $760.00 in all, due the
 * customer's payment terms after the day it is made.
 *
 * @server
 */
export function testDraft(client: Client, madeOn: string): InvoiceWithLines {
  return accountingInvoices.createInvoice({
    clientId: client.id,
    billTo: billToOf(client),
    lines: [
      { description: "Lawn mowing, 12 Quay Street", quantity: 4, unitPriceCents: 6500 },
      { description: "Hedge trimming, 12 Quay Street", quantity: 1, unitPriceCents: 50000 },
    ],
    dueOn: dayAfter(madeOn, client.paymentTermsDays),
  });
}

/* A few characters no other call gets. A service's name and a crew's name are unique, and test files run at the same
   time, so each fixture names its row with them. */
function unique(): string {
  return crypto.randomUUID().slice(0, 8);
}

/** A new service of the price list. Its name starts with the words given and ends with a few unique characters. @server */
export function testService(words: string = "Mowing", priceCents: number = 6500): Service {
  return workJobs.recordService({ name: `${words} ${unique()}`, priceCents, durationMinutes: 45 });
}

/** A new crew with the people given as its members, the first of them its lead. @server */
export function testCrew(userIds: string[] = []): Crew {
  const crew = workJobs.recordCrew({ name: `Crew ${unique()}` });

  return userIds.length === 0 ? crew : workJobs.recordCrewMembers(crew.id, userIds, userIds[0]);
}

/** A property of a customer, with a gate code as its access note. @server */
export function testProperty(client: Client, addressLine1: string = "412 Elm Street"): Property {
  return workJobs.recordProperty({
    clientId: client.id,
    name: "Home",
    addressLine1,
    city: "Tampa",
    region: "FL",
    postalCode: "33606",
    accessNote: "Gate code 2468.",
  });
}

/** What a test job is: its day, its crew and its service. A day of null is no day yet. */
export interface TestJob {
  scheduledOn?: string | null;
  crewId?: string | null;

  /** The job's service. A new service at $65.00 with none given. */
  service?: Service;
  instructions?: string;
}

/** A job at a property, scheduled on its day from 8 to 10, or with no day. @server */
export function testJob(property: Property, job: TestJob = {}): Job {
  const scheduledOn = job.scheduledOn === undefined ? "2026-12-03" : job.scheduledOn;

  return workJobs.recordJob({
    propertyId: property.id,
    serviceId: (job.service ?? testService()).id,
    scheduledOn,
    startMinute: scheduledOn === null ? null : 480,
    endMinute: scheduledOn === null ? null : 600,
    crewId: job.crewId ?? null,
    instructions: job.instructions,
  });
}

/**
 * A finished job at a property: scheduled, started and finished by the
 * signed-in person, who must be of the office or of the job's crew.
 *
 * @server
 */
export function testDoneJob(property: Property, job: TestJob = {}): Job {
  const scheduled = testJob(property, { ...job, crewId: job.crewId ?? testCrew().id });

  workJobs.startJob(scheduled.id);

  return workJobs.finishJob(scheduled.id);
}

/** What every account's balance is, by code. @server */
export function balances(): Map<string, number> {
  return new Map(ledger.accountBalances().map((balance) => [balance.account.code, balance.cents]));
}

/** How much an account's balance changed since an earlier reading. @server */
export function changeIn(code: string, before: Map<string, number>): number {
  return (balances().get(code) ?? 0) - (before.get(code) ?? 0);
}
