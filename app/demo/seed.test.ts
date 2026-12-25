import { test, equal, db, env, isDeployMachine } from "@elements/app";
import * as ledger from "@elements/accounting-ledger";
import * as workJobs from "@elements/work-jobs";
import { CODES } from "#app/shared/books/chart";
import { addDays } from "./plan";
import { DEMO_CLIENT_EMAIL, DEMO_USERS } from "./users";

/*
 * What must be true of the demo migration's rows on whatever day the
 * database was made, read from the test database, which gets the same
 * migration. Each check compares the rows with each other, with today or
 * with the list of demo users, never with a fixed day, so they pass on any
 * day.
 *
 * The migration is applied in the environment named development and in no
 * other. A check that needs the demo's rows asks hasDemo() first, which
 * checks what can be known where the tests run: the demo's users in
 * development, no row of the demo on a deploy machine, and on a
 * development machine in another environment neither of the two.
 */

/* The users the demo migration adds: the six of the sign-in card and eight more, who have no password. */
const DEMO_PEOPLE = 14;

/* The names the demo gives its crews and its price list. A test's own crew or service ends with a few unique characters. */
const DEMO_CREWS = ["North crew", "South crew", "East crew", "West crew"];
const DEMO_SERVICES = ["Mowing", "Edging and trimming", "Hedge trimming", "Leaf cleanup", "Mulch", "Fertilizing", "Irrigation check", "Yard cleanup"];

/* How many rows of the demo the database holds: its people, its customer with a sign-in, its crews and its price list. */
function demoRows(): { users: number; linked: number; crews: number; services: number } {
  return db.query<{ users: number; linked: number; crews: number; services: number }>`
    select
      (select count(*) from auth.users u where u.email like '%@fieldservice.test' or u.email = ${DEMO_CLIENT_EMAIL})::int as users,
      (select count(*) from workClients.clients c join auth.users u on u.id = c.userId where u.email = ${DEMO_CLIENT_EMAIL})::int as linked,
      (select count(*) from workJobs.crews c where c.name = any(${DEMO_CREWS}::text[]))::int as crews,
      (select count(*) from workJobs.services s where s.name = any(${DEMO_SERVICES}::text[]))::int as services
  `.firstOrThrow();
}

/*
 * What a test can know about the demo's rows before it reads them, from the
 * condition the demo migration has: its build tag is
 * `@migration env=development`.
 *
 * A project has one test database, whatever ENV is. A build applies to it
 * the migrations of the environment the build runs in and removes no row
 * of a migration applied before. So the test database holds the demo from
 * the first build in development on, and still holds it when a later build
 * runs with ENV=production on the same machine.
 *
 * "here": the environment is development, so this build applied the demo
 * migration before the tests ran.
 * "absent": a deploy machine in another environment. Its database is
 * never built in development, so no row of the demo is in it.
 * "unknown": a development machine in another environment. The demo is
 * here when the project was built in development before and is not here on
 * a database first built in this environment. A test claims neither.
 */
function demoState(): "here" | "absent" | "unknown" {
  if (env() === "development") {
    return "here";
  }

  return isDeployMachine() ? "absent" : "unknown";
}

/*
 * True when the demo's rows are in the database, after checking what the
 * answer of demoState() allows: all of the demo's users where the demo is
 * here, no row of the demo where it is absent, and where it is unknown
 * that the demo's users are all in the database or none of them is. A
 * test that needs the demo's rows ends when this is false.
 */
function hasDemo(): boolean {
  const rows = demoRows();

  switch (demoState()) {
    case "here":
      equal(rows.users, DEMO_PEOPLE, "the development database does not hold every user of the demo");

      return true;

    case "absent":
      equal(rows, { users: 0, linked: 0, crews: 0, services: 0 });

      return false;

    default:
      equal(rows.users === 0 || rows.users === DEMO_PEOPLE, true, `${rows.users} of the demo's ${DEMO_PEOPLE} users`);

      return rows.users > 0;
  }
}

/*
 * The day the demo was made, as "2026-12-24": the last day a crew started
 * a job. It is read from the rows, because the test database keeps the day
 * it was made on and the tests run on later days as well. Made on a
 * weekend, it is the Friday before.
 */
function seedDay(): string {
  return db.query<{ day: string }>`
    select max(j.scheduledOn)::text as day
    from workJobs.jobs j
    where
      j.planId is not null
      and j.status in ('done', 'inProgress')
  `.firstOrThrow().day;
}

/* The balance of a ledger account over the posted transactions, in cents. */
function balanceOf(code: string): number {
  return db.query<{ cents: number }>`
    select coalesce(sum(e.debitCents - e.creditCents), 0)::float8 as cents
    from accountingLedger.entries e
    join accountingLedger.transactions t on t.id = e.transactionId
    join accountingLedger.accounts a on a.id = e.accountId
    where
      a.code = ${code}
      and t.status = 'posted'
  `.firstOrThrow().cents;
}

test("the demo's rows", () => {
  test("each demo user of the sign-in card is a user with the card's roles", () => {
    if (!hasDemo()) {
      return;
    }

    for (const demo of DEMO_USERS) {
      const stored = db.query<{ name: string; roles: string[] }>`
        select
          u.name,
          array(
            select r.name
            from auth.userRoles ur
            join auth.roles r on r.id = ur.roleId
            where ur.userId = u.id
            order by r.name
          ) as roles
        from auth.users u
        where u.email = ${demo.email}
      `.first();

      equal(stored?.name, demo.name, demo.email);
      equal(stored?.roles, [...demo.roles].sort(), demo.email);
    }
  });

  test("the demo customer's user is the user of one customer", () => {
    if (!hasDemo()) {
      return;
    }

    const linked = db.query<{ rows: number }>`
      select count(*)::int as rows
      from workClients.clients c
      join auth.users u on u.id = c.userId
      where u.email = ${DEMO_CLIENT_EMAIL}
    `.firstOrThrow();

    equal(linked.rows, 1);
  });

  test("the ledger's receivables are what the sent invoices are still owed", () => {
    const invoices = db.query<{ cents: number }>`
      select (
        (
          select coalesce(sum(l.amountCents), 0)
          from accountingInvoices.lines l
          join accountingInvoices.invoices i on i.id = l.invoiceId
          where i.status = 'sent'
        ) - (
          select coalesce(sum(p.amountCents), 0)
          from accountingInvoices.payments p
        )
      )::float8 as cents
    `.firstOrThrow();

    equal(balanceOf(CODES.receivables), invoices.cents);
  });

  test("every sent invoice and every payment has its journal entry, for its amount", () => {
    const missing = db.query<{ rows: number }>`
      select (
        (
          select count(*)
          from accountingInvoices.invoices i
          where
            i.status = 'sent'
            and not exists (
              select 1
              from accountingLedger.transactions t
              join accountingLedger.entries e on e.transactionId = t.id
              where
                t.source = 'invoice'
                and t.sourceId = i.id::text
                and t.status = 'posted'
                and t.postedOn = i.issuedOn
                and e.debitCents = (
                  select sum(l.amountCents)
                  from accountingInvoices.lines l
                  where l.invoiceId = i.id
                )
            )
        ) + (
          select count(*)
          from accountingInvoices.payments p
          where not exists (
            select 1
            from accountingLedger.transactions t
            join accountingLedger.entries e on e.transactionId = t.id
            where
              t.source = 'invoice.payment'
              and t.sourceId = p.id::text
              and t.status = 'posted'
              and t.postedOn = p.paidOn
              and e.debitCents = p.amountCents
          )
        )
      )::int as rows
    `.firstOrThrow();

    equal(missing.rows, 0);
  });

  test("no invoice, payment or journal entry is dated after today", () => {
    const later = db.query<{ rows: number }>`
      select (
        (select count(*) from accountingInvoices.invoices where issuedOn > current_date)
        + (select count(*) from accountingInvoices.payments where paidOn > current_date)
        + (select count(*) from accountingLedger.transactions where postedOn > current_date)
      )::int as rows
    `.firstOrThrow();

    equal(later.rows, 0);
  });

  test("14 users, and only the six demo users have a password", () => {
    if (!hasDemo()) {
      return;
    }

    const people = db.query<{ email: string; hasPassword: boolean }>`
      select
        u.email,
        exists (select 1 from authPassword.passwords p where p.userId = u.id) as hasPassword
      from auth.users u
      where u.email like '%@fieldservice.test' or u.email = ${DEMO_CLIENT_EMAIL}
      order by u.email
    `.all();

    equal(people.length, DEMO_PEOPLE);
    equal(people.filter((person) => person.hasPassword).map((person) => person.email), DEMO_USERS.map((demo) => demo.email).sort());
  });

  test("the company has its customers, properties, price list, crews and plans", () => {
    if (!hasDemo()) {
      return;
    }

    const counts = db.query<Record<string, number>>`
      select
        (select count(*) from workClients.clients c where c.lifecycle = 'customer' and exists (select 1 from workJobs.properties p where p.clientId = c.id))::int as customers,
        (select count(*) from workClients.clients c where c.lifecycle = 'lead' and c.name in ('Delgado Residence', 'Ferncliff Animal Hospital'))::int as leads,
        (select count(*) from workJobs.properties p join workClients.contacts k on k.clientId = p.clientId and k.email like '%.test')::int as properties,
        (select count(*) from workJobs.services s where s.name in ('Mowing', 'Edging and trimming', 'Hedge trimming', 'Leaf cleanup', 'Mulch', 'Fertilizing', 'Irrigation check', 'Yard cleanup'))::int as services,
        (select count(*) from workJobs.crews c where c.name in ('North crew', 'South crew', 'East crew', 'West crew'))::int as crews,
        (select count(*) from workJobs.crewMembers m join workJobs.crews c on c.id = m.crewId where c.name like '% crew')::int as members,
        (select count(*) from workJobs.crewMembers m join workJobs.crews c on c.id = m.crewId where c.name like '% crew' and m.isLead)::int as crewLeads,
        (select count(*) from workJobs.plans pl where pl.status = 'active' and pl.everyWeeks = 1 and pl.generatedThroughOn is not null)::int as weekly,
        (select count(*) from workJobs.plans pl where pl.status = 'active' and pl.everyWeeks = 2 and pl.generatedThroughOn is not null)::int as other
    `.firstOrThrow();

    equal(counts, {
      customers: 220,
      leads: 2,
      properties: 240,
      services: 8,
      crews: 4,
      members: 9,
      crewLeads: 4,
      weekly: 80,
      other: 120,
    });
  });

  test("the two demo crew members are in different crews", () => {
    if (!hasDemo()) {
      return;
    }

    const crews = db.query<{ crewId: string }>`
      select m.crewId
      from workJobs.crewMembers m
      join auth.users u on u.id = m.userId
      where u.email in ('andre@fieldservice.test', 'kenji@fieldservice.test')
    `.all();

    equal(crews.length, 2);
    equal(crews[0].crewId !== crews[1].crewId, true);
  });

  test("every job before the day the demo was made is done or canceled, and every job after it is scheduled", () => {
    if (!hasDemo()) {
      return;
    }

    const day = seedDay();

    const jobs = db.query<Record<string, number>>`
      select
        (count(*) filter (where j.scheduledOn < ${day}::date and j.status not in ('done', 'canceled')))::int as openBefore,
        (count(*) filter (where j.scheduledOn > ${day}::date and j.status <> 'scheduled'))::int as notScheduledAfter,
        (count(*) filter (where j.scheduledOn < ${day}::date and j.status = 'done'))::int as done,
        (count(*) filter (where j.status = 'canceled'))::int as canceled,
        (count(*) filter (where j.scheduledOn > ${day}::date))::int as coming,
        (count(*) filter (where j.scheduledOn > ${day}::date + 21))::int as weeksAhead,
        (count(*) filter (where j.scheduledOn < ${day}::date - 56))::int as weeksBack,
        (count(*) filter (where extract(isodow from j.scheduledOn) > 5))::int as weekend
      from workJobs.jobs j
    `.firstOrThrow();

    equal(jobs.openBefore, 0);
    equal(jobs.notScheduledAfter, 0);
    equal(jobs.weekend, 0);
    equal(jobs.done > 1200 && jobs.done < 2300, true, `${jobs.done} done`);
    equal(jobs.canceled > 5 && jobs.canceled < 60, true, `${jobs.canceled} canceled`);
    equal(jobs.coming > 560 && jobs.coming < 800, true, `${jobs.coming} coming`);
    equal(jobs.weeksAhead > 0, true);
    equal(jobs.weeksBack > 0, true);
  });

  test("on the day the demo was made each crew had jobs done, one or two in progress and the rest scheduled, and three jobs had no crew", () => {
    if (!hasDemo()) {
      return;
    }

    const day = seedDay();

    const crews = db.query<{ name: string | null; done: number; doing: number; todo: number }>`
      select
        c.name,
        (count(*) filter (where j.status = 'done'))::int as done,
        (count(*) filter (where j.status = 'inProgress'))::int as doing,
        (count(*) filter (where j.status = 'scheduled'))::int as todo
      from workJobs.jobs j
      left join workJobs.crews c on c.id = j.crewId
      where j.scheduledOn = ${day}::date
      group by c.name
      order by c.name nulls last
    `.all();

    const inProgress = crews.reduce((sum, crew) => sum + crew.doing, 0);

    // Made on a weekend: the last day with work is the Friday, and all of it is done.
    if (inProgress === 0) {
      equal(new Date(`${day}T00:00:00Z`).getUTCDay(), 5);
      equal(crews.every((crew) => crew.name !== null && crew.todo === 0), true);

      return;
    }

    equal(crews.map((crew) => crew.name), ["East crew", "North crew", "South crew", "West crew", null]);

    for (const crew of crews.slice(0, 4)) {
      equal(crew.done, 3, String(crew.name));
      equal(crew.doing === 1 || crew.doing === 2, true, String(crew.name));
      equal(crew.todo >= 2, true, String(crew.name));
    }

    equal(crews[4], { name: null, done: 0, doing: 0, todo: 3 });
  });

  test("a finished job was started and finished in that order, by now", () => {
    const wrong = db.query<{ rows: number }>`
      select count(*)::int as rows
      from workJobs.jobs j
      where
        j.status = 'done'
        and (j.startedAt >= j.finishedAt or j.finishedAt > now())
    `.firstOrThrow();

    equal(wrong.rows, 0);
  });

  test("the queue has twelve jobs with no day, four of them requests with a day and a note, one by the demo customer", () => {
    if (!hasDemo()) {
      return;
    }

    const queue = db.query<{ source: string; preferred: boolean; notes: number; byDemo: boolean }>`
      select
        j.source,
        j.preferredOn is not null as preferred,
        (select count(*) from workJobs.jobNotes n where n.jobId = j.id)::int as notes,
        exists (
          select 1
          from workClients.clients c
          join auth.users u on u.id = c.userId
          where c.id = j.clientId and u.email = ${DEMO_CLIENT_EMAIL}
        ) as byDemo
      from workJobs.jobs j
      where j.status = 'unscheduled'
      order by j.number
    `.all();

    const requests = queue.filter((job) => job.source === "request");

    equal(queue.length, 12);
    equal(requests.length, 4);
    equal(requests.every((job) => job.preferred && job.notes === 1), true);
    equal(requests.filter((job) => job.byDemo).length, 1);
    equal(queue.filter((job) => job.source === "office").every((job) => !job.preferred && job.notes === 0), true);
  });

  test("the morning job adds each plan's next visits on the plan's own weeks, and no visit twice", () => {
    if (!hasDemo()) {
      return;
    }

    const plans = db.query<{ id: string; everyWeeks: number; through: string; last: string }>`
      select
        pl.id,
        pl.everyWeeks,
        pl.generatedThroughOn::text as through,
        (select max(j.scheduledOn) from workJobs.jobs j where j.planId = pl.id)::text as last
      from workJobs.plans pl
      where pl.status = 'active'
    `.all();

    const through = plans[0].through;

    equal(plans.every((plan) => plan.through === through && plan.last <= through), true);

    // The morning job makes visits for 8 weeks from its day. On the morning four weeks before the day the plans'
    // visits were made through, that is four more weeks: every weekly plan gets four visits and every other plan two.
    const morning = addDays(through, -28);
    const made = workJobs.generateJobs(addDays(through, 28), morning);
    const expected = plans.reduce((sum, plan) => sum + (plan.everyWeeks === 1 ? 4 : 2), 0);

    equal(made, expected);

    const gaps = db.query<{ rows: number }>`
      select count(*)::int as rows
      from (
        select
          j.planId,
          j.scheduledOn - lag(j.scheduledOn) over (partition by j.planId order by j.scheduledOn) as gap,
          pl.everyWeeks
        from workJobs.jobs j
        join workJobs.plans pl on pl.id = j.planId
        where j.scheduledOn > ${through}::date - 28
      ) visits
      where visits.gap is not null and visits.gap <> visits.everyWeeks * 7
    `.firstOrThrow();

    equal(gaps.rows, 0);
    equal(workJobs.generateJobs(addDays(through, 28), morning), 0);
  });

  test("every invoiced job is billed by one line for its price that points at it, and some finished jobs wait for an invoice", () => {
    if (!hasDemo()) {
      return;
    }

    const jobs = db.query<Record<string, number>>`
      select
        (count(*) filter (where j.invoiceLineId is not null))::int as invoiced,
        (count(*) filter (where j.invoiceLineId is null and j.status = 'done'))::int as waiting,
        (count(*) filter (where j.invoiceLineId is not null and not exists (
          select 1
          from accountingInvoices.lines l
          join accountingInvoices.invoices i on i.id = l.invoiceId
          where
            l.id = j.invoiceLineId
            and l.source = 'job'
            and l.sourceId = j.id::text
            and l.amountCents = j.priceCents
            and i.clientId = j.clientId
            and i.status = 'sent'
        )))::int as wrong
      from workJobs.jobs j
    `.firstOrThrow();

    equal(jobs.wrong, 0);
    equal(jobs.invoiced > 1000, true, `${jobs.invoiced} invoiced`);
    equal(jobs.waiting > 0, true, `${jobs.waiting} waiting`);
  });

  test("six months of invoices: most are paid, some are overdue, and each customer has one for a month", () => {
    if (!hasDemo()) {
      return;
    }

    const invoices = db.query<Record<string, number>>`
      select
        count(*)::int as sent,
        (count(*) filter (where exists (select 1 from accountingInvoices.payments p where p.invoiceId = i.id)))::int as paid,
        (count(*) filter (where i.dueOn < ${seedDay()}::date and not exists (select 1 from accountingInvoices.payments p where p.invoiceId = i.id)))::int as overdue,
        count(distinct date_trunc('month', i.issuedOn))::int as months
      from accountingInvoices.invoices i
      where i.status = 'sent'
    `.firstOrThrow();

    equal(invoices.sent > 900 && invoices.sent < 1500, true, `${invoices.sent} invoices`);
    equal(invoices.paid > invoices.sent * 0.7, true, `${invoices.paid} paid`);
    equal(invoices.overdue > 5 && invoices.overdue < 120, true, `${invoices.overdue} overdue`);
    equal(invoices.months >= 5, true, `${invoices.months} months`);
  });

  test("the demo customer has an open invoice, a visit to come and finished visits", () => {
    if (!hasDemo()) {
      return;
    }

    const brooks = db.query<Record<string, number>>`
      select
        (
          select count(*)
          from accountingInvoices.invoices i
          where
            i.clientId = c.id
            and i.status = 'sent'
            and not exists (select 1 from accountingInvoices.payments p where p.invoiceId = i.id)
        )::int as open,
        (select count(*) from workJobs.jobs j where j.clientId = c.id and j.status = 'scheduled')::int as coming,
        (select count(*) from workJobs.jobs j where j.clientId = c.id and j.status = 'done')::int as done
      from workClients.clients c
      join auth.users u on u.id = c.userId
      where u.email = ${DEMO_CLIENT_EMAIL}
    `.firstOrThrow();

    equal(brooks.open >= 1, true, `${brooks.open} open invoices`);
    equal(brooks.coming >= 4, true, `${brooks.coming} visits to come`);
    equal(brooks.done >= 8, true, `${brooks.done} finished visits`);
  });

  test("every check of the books passes", () => {
    const report = ledger.verify();

    equal(report.checks.filter((check) => !check.ok).map((check) => check.id), []);
  });

  test("the demo wrote no email to the email log, so none is sent", () => {
    const sent = db.query<{ rows: number }>`
      select count(*)::int as rows
      from email.messages
    `.firstOrThrow();

    equal(sent.rows, 0);
  });
});
