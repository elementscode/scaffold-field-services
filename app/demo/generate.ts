/*
 * Generates the migration that puts the demo in a fresh database:
 *
 *   app/migrations/<time>-demo-company.migration.sql
 *     A lawn and landscape company in Tampa, Florida: its people with the
 *     demo users' passwords, its customers and their properties, the price
 *     list, the crews, the recurring plans, the jobs of the last months and
 *     the next four weeks, six months of invoices with their payments, and
 *     the books. It is tagged env=development, so a deploy machine skips
 *     it.
 *
 * The migration holds no date. Every day and time in it is SQL that is
 * worked out when the migration is applied, from today, the Monday of this
 * week and the first of this month. A database made from it on any day has
 * a company whose history ends that day: the crews are out on today's
 * jobs, the board has work for the next four weeks, and last month's
 * invoices are out. Nothing is regenerated to keep the demo current.
 * app/demo/anchors.ts says how a week or a month of the plan becomes a day.
 *
 * The plan (app/demo/plan.ts) is written through the packages' own
 * functions (app/demo/data.ts) on a reference calendar, inside one database
 * transaction. This program reads the rows back in that transaction, writes
 * them into the migration as the rows of holding tables, with each day as a
 * week, a month or a number of days, and rolls the transaction back, so the
 * database is left as it was. The statements of app/demo/apply.ts follow
 * the rows in the migration. They insert the rows into the packages' tables
 * with their days worked out, and decide what depends on the day: what each
 * job is today, the invoices made from the finished jobs, and the books.
 *
 * The same run always writes the same file, apart from the demo users'
 * password hashes, which are salted anew each run: the plan reads no clock,
 * and the ids are numbered in the order the rows were written.
 *
 * Run it after a change to the plan, the roster, the demo users or a
 * package's tables:
 *
 *   elements run app/demo/generate.ts
 *
 * The development database must hold no demo rows, which is so in two
 * cases, and in both the program writes over the demo migration that is
 * there, keeping its name:
 *
 *   - A package changed its tables and the demo migration no longer
 *     applies. The build reports the migration's error and the database has
 *     no demo rows. Run the command.
 *   - The demo migration applies. Save it with its build tag line and no
 *     statement, let the build rebuild the database without the demo rows,
 *     and run the command.
 *
 * The build then applies the new migration. Every row added to the
 * development database by hand since the demo migration first applied is
 * lost, and everyone is signed out.
 *
 * To write the file somewhere else and leave the migration as it is, name
 * the file: DEMO_OUT=/tmp/demo.sql elements run app/demo/generate.ts
 *
 * Migrations from the app and from every installed package apply in one
 * order, by the time at the start of the file name. The demo migration
 * inserts into the packages' tables, so it must sort after every package
 * migration. A new file is named with the time this program runs, or with
 * a time just after the newest package migration when that one is later.
 * After a package adds a migration that sorts later than the demo
 * migration, delete the demo migration and run the command.
 */
import "../../setup";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { db } from "@elements/app";
import * as auth from "@elements/auth";
import config from "#config";
import { ANCHOR_DROP, ANCHOR_SQL, STAGE_TABLES } from "./anchors";
import { ANALYZE_SQL, BOOKS_SQL, INVOICES_SQL, JOBS_SQL, PEOPLE_SQL } from "./apply";
import { issuedOnOf, writeDemoCompany } from "./data";
import type { DemoIds } from "./data";
import {
  PLAN_START_WEEK,
  SINGLE_WINDOW,
  WEEKS_AHEAD,
  WEEKS_BACK,
  buildDemoPlan,
  crewNote,
  isCanceled,
  slotWindow,
  todayRole,
  weekOf,
  weekdayOf,
} from "./plan";
import type { DemoPlan, PlanInvoice } from "./plan";
import { DEMO_USERS, ensureDemoUsers } from "./users";

const MIGRATIONS = "app/migrations";
const DEMO_NAME = "demo-company.migration.sql";

/* The sequences the demo's rows take numbers from, by the names Postgres stores them under. Each starts again at 1
   before the plan is written. */
const SEQUENCES = ["accounting_invoices.invoice_numbers", "accounting_ledger.transaction_numbers", "work_jobs.job_numbers"];

/* How many rows one insert statement carries. */
const ROWS_PER_INSERT = 200;

/*
 * True: the history is written with no email. Nothing the generator calls
 * sends one today: an invoice is issued and paid here and never emailed.
 * The check after the plan is written holds that, and stops the program if
 * a package starts to queue a job or log an email for a row of the past.
 * The switch is this program's own. The app has none.
 */
const WITHOUT_EMAIL = true;

/* The time at the start of a migration's file name as 14 digits, or "" for a name with none. */
function stampOf(fileName: string): string {
  const digits = (/^[0-9-]+/.exec(fileName)?.[0] ?? "").replaceAll("-", "");

  return digits.length === 14 ? digits : "";
}

/* The migration files in a folder, or none when the folder does not exist. */
function migrationsIn(folder: string): string[] {
  if (!existsSync(folder)) {
    return [];
  }

  return readdirSync(folder).filter((name) => name.endsWith(".migration.sql"));
}

/* The newest time on a migration of an installed package. */
function newestPackageStamp(): string {
  const packages = "node_modules/@elements";
  let newest = "";

  for (const name of readdirSync(packages)) {
    const files = [
      ...migrationsIn(`${packages}/${name}/src/migrations`),
      ...migrationsIn(`${packages}/${name}/migrations`),
    ];

    for (const file of files) {
      if (stampOf(file) > newest) {
        newest = stampOf(file);
      }
    }
  }

  return newest;
}

/* A time as the 14 digits of a migration's file name, on this machine's clock. */
function stampAt(time: Date): string {
  const two = (value: number): string => String(value).padStart(2, "0");
  const day = `${time.getFullYear()}${two(time.getMonth() + 1)}${two(time.getDate())}`;

  return `${day}${two(time.getHours())}${two(time.getMinutes())}${two(time.getSeconds())}`;
}

/* The time of a 14 digit stamp. */
function timeOfStamp(stamp14: string): Date {
  const part = (from: number, to: number): number => Number(stamp14.slice(from, to));

  return new Date(part(0, 4), part(4, 6) - 1, part(6, 8), part(8, 10), part(10, 12), part(12, 14));
}

/* The time for a new migration file: now, or one minute after the newest package migration when that is not in the past. */
function newStamp(): string {
  const afterPackages = new Date(timeOfStamp(newestPackageStamp() || "20000101000000").getTime() + 60000);

  return stampAt(new Date(Math.max(Date.now(), afterPackages.getTime())));
}

/*
 * The file the demo migration is written to. A demo migration that is there
 * keeps its name, so the build sees a changed migration and not a deleted
 * one and a new one. It must sort after every package migration.
 */
function demoFile(): string {
  const existing = migrationsIn(MIGRATIONS).find((each) => each.endsWith(DEMO_NAME));

  if (existing === undefined) {
    return `${MIGRATIONS}/${newStamp()}-${DEMO_NAME}`;
  }

  if (stampOf(existing) <= newestPackageStamp()) {
    throw new Error(
      `${MIGRATIONS}/${existing} sorts before a package's migration, so it would run before the package's tables exist. Delete it and run this again.`,
    );
  }

  return `${MIGRATIONS}/${existing}`;
}

function quote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

/* A value as SQL. A list is an array of text. */
function literal(value: unknown): string {
  if (value === null || value === undefined) {
    return "null";
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return `array[${value.map((each) => quote(String(each))).join(", ")}]`;
  }

  return quote(String(value));
}

/* The statements that make a holding table and fill it with rows, 200 to a statement. */
function stage(name: string, rows: unknown[][]): string[] {
  const table = STAGE_TABLES.find((each) => each.name === name);

  if (!table) {
    throw new Error(`The demo has no holding table named ${name}.`);
  }

  const statements = [`create table demoSeed.${name} (\n${table.columns.map((column) => `  ${column}`).join(",\n")}\n);`];

  for (const row of rows) {
    if (row.length !== table.columns.length) {
      throw new Error(`A row of demoSeed.${name} has ${row.length} values for ${table.columns.length} columns.`);
    }
  }

  const lines = rows.map((row) => `  (${row.map(literal).join(", ")})`);

  for (let from = 0; from < lines.length; from += ROWS_PER_INSERT) {
    statements.push(`insert into demoSeed.${name} values\n${lines.slice(from, from + ROWS_PER_INSERT).join(",\n")};`);
  }

  return statements;
}

/* The key a stored id was written for. */
function keysById(ids: Map<string, string>): Map<string, string> {
  return new Map([...ids].map(([key, id]) => [id, key]));
}

function found<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new Error(`The demo's rows name ${what}, which the plan does not have.`);
  }

  return value;
}

/* The people, with the password hash of each demo user. */
function userRows(plan: DemoPlan, ids: DemoIds): unknown[][] {
  const hashes = db.query<{ userId: string; hash: string }>`
    select
      p.userId,
      p.hash
    from authPassword.passwords p
    where p.userId = any(${[...ids.people.values()]}::uuid[])
  `.all();

  const hashOf = new Map(hashes.map((row) => [row.userId, row.hash]));

  if (hashOf.size !== DEMO_USERS.length) {
    throw new Error(`${hashOf.size} of the demo's people have a password, and the demo users are ${DEMO_USERS.length}.`);
  }

  return plan.people.map((person) => {
    const id = found(ids.people.get(person.key), person.key);

    return [id, person.email, person.name, person.roles, hashOf.get(id) ?? null];
  });
}

interface StoredCustomer {
  id: string;
  name: string;
  billingEmail: string | null;
  addressLine1: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  paymentTermsDays: number;
  lifecycle: string;
  note: string | null;
  userId: string | null;
}

/* The customers and the leads, each with when it was added and how its customer pays. */
function customerRows(plan: DemoPlan, ids: DemoIds): unknown[][] {
  const keyOf = keysById(ids.customers);
  const customerOf = new Map(plan.customers.map((customer) => [customer.key, customer]));
  const leadOf = new Map(plan.leads.map((lead) => [`lead:${lead.name}`, lead]));

  const stored = db.query<StoredCustomer>`
    select
      c.id,
      c.name,
      c.billingEmail,
      c.addressLine1,
      c.city,
      c.region,
      c.postalCode,
      c.country,
      c.paymentTermsDays,
      c.lifecycle,
      c.note,
      c.userId
    from workClients.clients c
    where c.id = any(${[...ids.customers.values()]}::uuid[])
    order by c.id
  `.all();

  return stored.map((row) => {
    const key = found(keyOf.get(row.id), `customer ${row.id}`);
    const customer = customerOf.get(key);
    const addedDaysAgo = customer?.addedDaysAgo ?? found(leadOf.get(key), key).addedDaysAgo;

    return [
      row.id,
      row.name,
      row.billingEmail,
      row.addressLine1,
      row.city,
      row.region,
      row.postalCode,
      row.country,
      row.paymentTermsDays,
      row.lifecycle,
      row.note,
      row.userId,
      addedDaysAgo,
      customer?.payAfterDays ?? null,
      customer?.payMethod ?? null,
    ];
  });
}

function contactRows(ids: DemoIds): unknown[][] {
  return db.query<{ id: string; clientId: string; name: string; title: string | null; email: string | null; phone: string | null; isPrimary: boolean }>`
    select
      k.id,
      k.clientId,
      k.name,
      k.title,
      k.email,
      k.phone,
      k.isPrimary
    from workClients.contacts k
    where k.clientId = any(${[...ids.customers.values()]}::uuid[])
    order by k.id
  `.all().map((row) => [row.id, row.clientId, row.name, row.title, row.email, row.phone, row.isPrimary]);
}

function serviceRows(): unknown[][] {
  return db.query<{ id: string; name: string; description: string | null; priceCents: number; durationMinutes: number }>`
    select
      s.id,
      s.name,
      s.description,
      s.priceCents::float8 as priceCents,
      s.durationMinutes
    from workJobs.services s
    order by s.id
  `.all().map((row) => [row.id, row.name, row.description, row.priceCents, row.durationMinutes]);
}

function crewRows(): unknown[][] {
  return db.query<{ id: string; name: string }>`
    select
      c.id,
      c.name
    from workJobs.crews c
    order by c.id
  `.all().map((row) => [row.id, row.name]);
}

function crewMemberRows(): unknown[][] {
  return db.query<{ id: string; crewId: string; userId: string; isLead: boolean }>`
    select
      m.id,
      m.crewId,
      m.userId,
      m.isLead
    from workJobs.crewMembers m
    order by m.id
  `.all().map((row) => [row.id, row.crewId, row.userId, row.isLead]);
}

interface StoredProperty {
  id: string;
  clientId: string;
  name: string;
  addressLine1: string;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  accessNote: string | null;
}

function propertyRows(): unknown[][] {
  return db.query<StoredProperty>`
    select
      p.id,
      p.clientId,
      p.name,
      p.addressLine1,
      p.city,
      p.region,
      p.postalCode,
      p.country,
      p.accessNote
    from workJobs.properties p
    order by p.id
  `.all().map((row) => {
    return [row.id, row.clientId, row.name, row.addressLine1, row.city, row.region, row.postalCode, row.country, row.accessNote];
  });
}

interface StoredPlan {
  id: string;
  propertyId: string;
  serviceId: string;
  crewId: string | null;
  everyWeeks: number;
  weekday: number;
  startMinute: number | null;
  endMinute: number | null;
  startsOn: string;
  priceCents: number;
}

/* The plans, each with the week it started in place of the day. */
function planRows(): unknown[][] {
  return db.query<StoredPlan>`
    select
      pl.id,
      pl.propertyId,
      pl.serviceId,
      pl.crewId,
      pl.everyWeeks,
      pl.weekday,
      pl.startMinute,
      pl.endMinute,
      pl.startsOn::text as startsOn,
      pl.priceCents::float8 as priceCents
    from workJobs.plans pl
    order by pl.id
  `.all().map((row) => {
    const startWeek = weekOf(row.startsOn);

    if (weekdayOf(row.startsOn) !== row.weekday || startWeek < PLAN_START_WEEK || startWeek > PLAN_START_WEEK + 1) {
      throw new Error(`The plan ${row.id} starts on ${row.startsOn}, which is not its day of the week of its first week.`);
    }

    return [
      row.id,
      row.propertyId,
      row.serviceId,
      row.crewId,
      row.everyWeeks,
      row.weekday,
      row.startMinute,
      row.endMinute,
      startWeek,
      row.priceCents,
    ];
  });
}

interface StoredJob {
  id: string;
  clientId: string;
  propertyId: string;
  serviceId: string;
  planId: string | null;
  source: string;
  scheduledOn: string | null;
  startMinute: number | null;
  endMinute: number | null;
  durationMinutes: number;
  crewId: string | null;
  boardRank: number;
  status: string;
  instructions: string | null;
  priceCents: number;
}

/* What the plan says of a stored job that the stored row does not hold. */
interface JobFacts {
  askedDaysAgo: number | null;
  preferredInDays: number | null;
  fate: "done" | "canceled";
  role: string;
  billNow: boolean;
  beginMinute: number | null;
  workMinutes: number | null;
}

/* A map from each stored job that is not a plan's visit to what the plan says of it. */
function singleFacts(plan: DemoPlan, ids: DemoIds): Map<string, JobFacts> {
  const facts = new Map<string, JobFacts>();

  for (const single of plan.singles) {
    facts.set(found(ids.singles.get(single.key), single.key), {
      askedDaysAgo: null,
      preferredInDays: null,
      fate: "done",
      role: single.open ? "open" : "todo",
      billNow: single.billNow,
      beginMinute: SINGLE_WINDOW.startMinute + single.beginAfter,
      workMinutes: single.workMinutes,
    });
  }

  for (const queued of plan.queued) {
    facts.set(found(ids.queued.get(queued.key), queued.key), {
      askedDaysAgo: queued.askedDaysAgo,
      preferredInDays: queued.preferredInDays,
      fate: "done",
      role: "todo",
      billNow: false,
      beginMinute: null,
      workMinutes: null,
    });
  }

  return facts;
}

/*
 * The jobs of the weeks the migration carries, each with its week and day
 * of the week in place of its day, and what the plan says it becomes.
 */
function jobRows(plan: DemoPlan, ids: DemoIds): unknown[][] {
  const planIndex = new Map(plan.recurring.map((recurring, index) => [found(ids.plans.get(recurring.key), recurring.key), index]));
  const others = singleFacts(plan, ids);

  const stored = db.query<StoredJob>`
    select
      j.id,
      j.clientId,
      j.propertyId,
      j.serviceId,
      j.planId,
      j.source,
      j.scheduledOn::text as scheduledOn,
      j.startMinute,
      j.endMinute,
      j.durationMinutes,
      j.crewId,
      j.boardRank,
      j.status,
      j.instructions,
      j.priceCents::float8 as priceCents
    from workJobs.jobs j
    order by j.id
  `.all();

  const rows: unknown[][] = [];

  for (const job of stored) {
    const week = job.scheduledOn === null ? null : weekOf(job.scheduledOn);
    const weekday = job.scheduledOn === null ? null : weekdayOf(job.scheduledOn);
    let facts = others.get(job.id);

    if (week !== null && (week < -WEEKS_BACK || week > WEEKS_AHEAD)) {
      continue;
    }

    if (job.status !== (job.scheduledOn === null ? "unscheduled" : "scheduled")) {
      throw new Error(`The job ${job.id} was written as ${job.status}.`);
    }

    if (job.planId !== null && week !== null) {
      const index = found(planIndex.get(job.planId), `plan ${job.planId}`);
      const recurring = plan.recurring[index];

      if (job.startMinute !== slotWindow(recurring.slot).startMinute) {
        throw new Error(`A visit of ${recurring.key} was written in another window than the plan's.`);
      }

      facts = {
        askedDaysAgo: null,
        preferredInDays: null,
        fate: isCanceled(index, week) ? "canceled" : "done",
        role: week === 0 ? todayRole(recurring.slot, recurring.crew) : "todo",
        billNow: false,
        beginMinute: slotWindow(recurring.slot).startMinute + recurring.beginAfter,
        workMinutes: recurring.workMinutes,
      };
    }

    const known = found(facts, `job ${job.id}`);

    rows.push([
      job.id,
      job.clientId,
      job.propertyId,
      job.serviceId,
      job.planId,
      job.source,
      week,
      weekday,
      known.askedDaysAgo,
      known.preferredInDays,
      job.startMinute,
      job.endMinute,
      job.durationMinutes,
      job.crewId,
      job.boardRank,
      job.instructions,
      job.priceCents,
      known.fate,
      known.role,
      known.billNow,
      known.beginMinute,
      known.workMinutes,
    ]);
  }

  return rows;
}

/*
 * The notes: what the lead of a crew wrote after some of the plans' visits
 * of the past weeks, and what each customer wrote when asking for a visit.
 */
function noteRows(plan: DemoPlan, ids: DemoIds): unknown[][] {
  const rows: unknown[][] = [];
  const leads = plan.crews.map((crew) => found(ids.people.get(crew.members[0]), crew.members[0]));

  const visits = db.query<{ id: string; planId: string; scheduledOn: string }>`
    select
      j.id,
      j.planId,
      j.scheduledOn::text as scheduledOn
    from workJobs.jobs j
    where j.planId is not null
    order by j.id
  `.all();

  const planIndex = new Map(plan.recurring.map((recurring, index) => [found(ids.plans.get(recurring.key), recurring.key), index]));

  for (const visit of visits) {
    const week = weekOf(visit.scheduledOn);
    const index = found(planIndex.get(visit.planId), `plan ${visit.planId}`);
    const body = crewNote(index, week);

    if (week >= -WEEKS_BACK && week <= 0 && body !== null && !isCanceled(index, week)) {
      rows.push([visit.id, leads[plan.recurring[index].crew], body]);
    }
  }

  for (const queued of plan.queued) {
    if (queued.note !== null && queued.noteByEmail !== null) {
      const author = found(auth.findUserByEmail(queued.noteByEmail), queued.noteByEmail);

      rows.push([found(ids.queued.get(queued.key), queued.key), author.id, queued.note]);
    }
  }

  return rows;
}

interface StoredInvoice {
  id: string;
  number: number;
  clientId: string;
  billToName: string;
  billToEmail: string | null;
  billToLine1: string | null;
  billToLine2: string | null;
  billToCity: string | null;
  billToRegion: string | null;
  billToPostalCode: string | null;
  billToCountry: string | null;
  currency: string;
  issuedOn: string;
  dueOn: string;
  status: string;
}

/* The invoices of the earlier months, each with its month, its payment terms and when it is paid in place of its days. */
function invoiceRows(plan: DemoPlan, ids: DemoIds): unknown[][] {
  const keyOf = keysById(ids.invoices);
  const planned = new Map(plan.invoices.map((invoice) => [invoice.key, invoice]));

  const stored = db.query<StoredInvoice>`
    select
      i.id,
      i.number::float8 as number,
      i.clientId,
      i.billToName,
      i.billToEmail,
      i.billToLine1,
      i.billToLine2,
      i.billToCity,
      i.billToRegion,
      i.billToPostalCode,
      i.billToCountry,
      i.currency,
      i.issuedOn::text as issuedOn,
      i.dueOn::text as dueOn,
      i.status
    from accountingInvoices.invoices i
    order by i.number
  `.all();

  return stored.map((row) => {
    const invoice: PlanInvoice = found(planned.get(found(keyOf.get(row.id), `invoice ${row.id}`)), `invoice ${row.id}`);
    const termsDays = Math.round((Date.parse(row.dueOn) - Date.parse(row.issuedOn)) / 86400000);

    if (row.status !== "sent" || row.issuedOn !== issuedOnOf(invoice)) {
      throw new Error(`The demo expects invoice ${row.number} to be sent on ${issuedOnOf(invoice)}, and it is ${row.status} on ${row.issuedOn}.`);
    }

    return [
      row.id,
      row.number,
      row.clientId,
      row.billToName,
      row.billToEmail,
      row.billToLine1,
      row.billToLine2,
      row.billToCity,
      row.billToRegion,
      row.billToPostalCode,
      row.billToCountry,
      row.currency,
      invoice.monthsBack,
      termsDays,
      invoice.payAfterDays,
    ];
  });
}

function lineRows(): unknown[][] {
  return db.query<{ id: string; invoiceId: string; position: number; description: string; quantity: number; unitPriceCents: number }>`
    select
      l.id,
      l.invoiceId,
      l.position,
      l.description,
      l.quantity::float8 as quantity,
      l.unitPriceCents::float8 as unitPriceCents
    from accountingInvoices.lines l
    order by l.id
  `.all().map((row) => [row.id, row.invoiceId, row.position, row.description, row.quantity, row.unitPriceCents]);
}

function paymentRows(): unknown[][] {
  return db.query<{ id: string; invoiceId: string; amountCents: number; method: string }>`
    select
      p.id,
      p.invoiceId,
      p.amountCents::float8 as amountCents,
      p.method
    from accountingInvoices.payments p
    order by p.id
  `.all().map((row) => [row.id, row.invoiceId, row.amountCents, row.method]);
}

interface Posted {
  source: string;
  memo: string;
  expected: string;
  debitCode: string;
  creditCode: string;
  debitCents: number;
  amountCents: number;
}

/*
 * Stops unless every invoice and payment written was posted by the hooks of
 * setup/packages.ts in exactly the form the migration's own statements
 * write (app/demo/apply.ts): the same source, memo, accounts and amount. A
 * change to a hook is then a failure here, and never a migration whose
 * books differ from the app's.
 */
function checkPostings(): void {
  const prefix = config.accountingInvoices.numberPrefix;

  const posted = db.query<Posted>`
    select
      t.source,
      t.memo,
      case
        when t.source = 'invoice' then ${prefix} || lpad(i.number::text, 4, '0') || ', ' || i.billToName
        else 'Payment on ' || ${prefix} || lpad(i.number::text, 4, '0') || ', ' || i.billToName
      end as expected,
      (
        select a.code
        from accountingLedger.entries e
        join accountingLedger.accounts a on a.id = e.accountId
        where e.transactionId = t.id and e.debitCents > 0
      ) as debitCode,
      (
        select a.code
        from accountingLedger.entries e
        join accountingLedger.accounts a on a.id = e.accountId
        where e.transactionId = t.id and e.creditCents > 0
      ) as creditCode,
      (
        select sum(e.debitCents)
        from accountingLedger.entries e
        where e.transactionId = t.id
      )::float8 as debitCents,
      coalesce(
        p.amountCents,
        (select sum(l.amountCents) from accountingInvoices.lines l where l.invoiceId = i.id)
      )::float8 as amountCents
    from accountingLedger.transactions t
    left join accountingInvoices.payments p
      on t.source = 'invoice.payment'
      and p.id::text = t.sourceId
    join accountingInvoices.invoices i
      on i.id = coalesce(p.invoiceId::text, t.sourceId)::uuid
    where t.status = 'posted'
  `.all();

  const invoices = db.query<{ rows: number }>`
    select (
      (select count(*) from accountingInvoices.invoices)
      + (select count(*) from accountingInvoices.payments)
    )::int as rows
  `.firstOrThrow();

  if (posted.length !== invoices.rows) {
    throw new Error(`${invoices.rows} invoices and payments were written, and the hooks posted ${posted.length} journal entries.`);
  }

  for (const entry of posted) {
    const accounts = entry.source === "invoice" ? ["1100", "4000"] : ["1010", "1100"];

    const same = entry.memo === entry.expected
      && entry.debitCode === accounts[0]
      && entry.creditCode === accounts[1]
      && entry.debitCents === entry.amountCents;

    if (!same) {
      throw new Error(
        `The hooks posted "${entry.memo}" as ${entry.debitCode} to ${entry.creditCode} for ${entry.debitCents} cents. `
          + `app/demo/apply.ts writes "${entry.expected}" as ${accounts[0]} to ${accounts[1]} for ${entry.amountCents}. Change it to match the hooks.`,
      );
    }
  }
}

/* Stops when writing the history queued a job or logged an email: the demo's past sends nothing. */
function checkNothingSent(): void {
  const sent = db.query<{ jobs: number; emails: number }>`
    select
      (select count(*) from elements.jobs)::int as jobs,
      (select count(*) from email.messages)::int as emails
  `.firstOrThrow();

  if (sent.jobs > 0 || sent.emails > 0) {
    throw new Error(`Writing the demo queued ${sent.jobs} jobs and logged ${sent.emails} emails. The history must send nothing.`);
  }
}

/* Every id of the demo's rows is a uuid that holds the time the generator made it. Each is replaced with a number in
   the same order, so the same plan always writes the same file and the rows still sort the way they were written. */
function numberIds(statements: string): string {
  const pattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
  const made = [...new Set(statements.match(pattern) ?? [])].sort();
  const numbered = new Map(made.map((id, index) => [id, `00000000-0000-7000-8000-${String(index + 1).padStart(12, "0")}`]));

  return statements.replace(pattern, (id) => numbered.get(id) ?? id);
}

function demoMigration(plan: DemoPlan, ids: DemoIds): string {
  const header = [
    "-- The demo: a lawn and landscape company in Tampa, Florida. Its people, customers, properties, price list,",
    "-- crews, recurring plans, jobs, invoices, payments and books. Every name, email, address and amount is invented.",
    "--",
    "-- No date is written here. Each day and time is worked out when the migration is applied, from today, the",
    "-- Monday of this week and the first of this month, so the company's history always ends on the day the",
    "-- database was made: the crews are out on today's jobs and the board has work for the next four weeks.",
    "--",
    "-- The first part holds the plan's rows in tables of the demoSeed schema. The second part inserts them into",
    "-- the packages' tables and decides what depends on the day. The last statement drops the demoSeed schema.",
    "--",
    "-- Generated by app/demo/generate.ts. Do not edit it by hand: the top of that file says how to regenerate",
    "-- it, and app/demo/anchors.ts says how the days are worked out and how to see another day with demo.today.",
    "/** @migration env=development */",
  ];

  const statements = [
    ...ANCHOR_SQL,
    ...stage("users", userRows(plan, ids)),
    ...stage("customers", customerRows(plan, ids)),
    ...stage("contacts", contactRows(ids)),
    ...stage("services", serviceRows()),
    ...stage("crews", crewRows()),
    ...stage("crewMembers", crewMemberRows()),
    ...stage("properties", propertyRows()),
    ...stage("plans", planRows()),
    ...stage("jobs", jobRows(plan, ids)),
    ...stage("notes", noteRows(plan, ids)),
    ...stage("invoices", invoiceRows(plan, ids)),
    ...stage("lines", lineRows()),
    ...stage("payments", paymentRows()),
    ...PEOPLE_SQL,
    ...JOBS_SQL,
    ...INVOICES_SQL,
    ...BOOKS_SQL,
    ...ANALYZE_SQL,
    ANCHOR_DROP,
  ];

  const text = numberIds(`${[header.join("\n"), ...statements].join("\n\n")}\n`);
  const dated = /\d{4}-\d{2}-\d{2}/.exec(text);

  if (dated) {
    throw new Error(`The demo migration holds the date ${dated[0]}: ${text.slice(dated.index - 200, dated.index + 40)}`);
  }

  return text;
}

/* Thrown to roll back the transaction the demo was written in, once its rows are read. */
class RolledBack extends Error {}

/* True when the development database holds a row of the demo, or a row a person added where the demo's rows go. */
function hasDemoRows(): boolean {
  const counted = db.query<{ rows: number }>`
    select (
      (select count(*) from accountingInvoices.invoices)
      + (select count(*) from accountingLedger.transactions)
      + (select count(*) from workClients.clients)
      + (select count(*) from workJobs.services)
      + (select count(*) from workJobs.crews)
    )::int as rows
  `.firstOrThrow();

  return counted.rows > 0 || DEMO_USERS.some((demo) => auth.findUserByEmail(demo.email));
}

/*
 * Writes the plan to the database in one transaction, reads the rows back
 * as the demo migration's text, and rolls the transaction back. A sequence
 * keeps the numbers it gave out when a transaction rolls back, so each
 * starts again at 1 first, and the invoices of every run are numbered from
 * 1. Afterwards each sequence is set back to the number it starts at.
 */
function writeAndRead(plan: DemoPlan): string {
  let text = "";

  try {
    db.tx(() => {
      for (const sequence of SEQUENCES) {
        db.query`select setval(${sequence}::regclass, 1, false)`;
      }

      ensureDemoUsers();

      const ids = writeDemoCompany(plan);

      checkPostings();

      if (WITHOUT_EMAIL) {
        checkNothingSent();
      }

      text = demoMigration(plan, ids);

      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) {
      throw error;
    }
  }

  // The database has no demo rows, so each sequence goes back to its first
  // number, and the first job the migration inserts is Job 1001.
  for (const sequence of SEQUENCES) {
    db.query`
      select setval(${sequence}::regclass, s.start_value, false)
      from pg_sequences s
      where s.schemaname || '.' || s.sequencename = ${sequence}
    `;
  }

  return text;
}

function main(): void {
  const out = process.env.DEMO_OUT ?? "";

  if (hasDemoRows()) {
    throw new Error(
      `The database already has demo rows. Save ${MIGRATIONS}/*-${DEMO_NAME} with its build tag line and no statement, `
        + "let the build finish, and run this again.",
    );
  }

  const plan = buildDemoPlan();
  const demo = writeAndRead(plan);
  const file = out !== "" ? out : demoFile();

  writeFileSync(file, demo);
  console.log(`wrote ${file}`);
  console.log(
    `${plan.people.length} people, ${plan.customers.length} customers, ${plan.properties.length} properties, `
      + `${plan.recurring.length} plans, ${plan.singles.length} single jobs, ${plan.queued.length} queued, `
      + `${plan.invoices.length} written invoices`,
  );
  process.exit(0);
}

main();
