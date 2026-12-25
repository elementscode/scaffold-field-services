/*
 * The statements of the demo migration that turn the plan's rows into the
 * company as it stands on the day the migration is applied. They follow the
 * rows app/demo/generate.ts writes into the demoSeed tables, and they are
 * the same on every run.
 *
 * Each statement writes the way the app does, with every trigger and
 * constraint in force: a job is inserted as scheduled, then started, then
 * finished; an invoice is a draft with its lines, then sent; a journal
 * entry is a draft with its two lines, then posted.
 *
 * Three things are decided here and not in the plan, because they depend
 * on the day:
 *
 *   - What each job is. A visit before today is done, apart from the few
 *     the plan cancels. Today's visits are done, in progress or scheduled
 *     by their place in the crew's day.
 *   - The invoices of the last two months and of this month. They are made
 *     from the jobs that are done, one line for each job, as "Create
 *     invoice" makes them (app/shared/work/invoicing.ts). The invoices of
 *     the months before were written by the generator through the invoices
 *     package, with the lines the plan gives them.
 *   - The books. Every sent invoice and every payment gets the journal
 *     entry the hooks of setup/packages.ts post for it, with the same
 *     source, memo, accounts and amount. The generator checks that form
 *     against what the hooks posted before it writes the migration.
 */

/** The people, the customers and what the jobs are made from. */
export const PEOPLE_SQL: string[] = [
  `insert into auth.roles (name)
select role.name
from unnest(array['staff', 'office', 'finance', 'owner', 'client']) as role (name)
on conflict (name) do nothing;`,

  `insert into auth.users (
  id,
  createdAt,
  updatedAt,
  email,
  name
)
select
  u.id,
  demoSeed.clock(a.today - 400),
  demoSeed.clock(a.today - 400),
  u.email,
  u.name
from demoSeed.users u
cross join demoSeed.anchors a
order by u.id;`,

  `insert into auth.userRoles (
  userId,
  roleId
)
select
  u.id,
  r.id
from demoSeed.users u
cross join lateral unnest(u.roles) as held (name)
join auth.roles r on r.name = held.name;`,

  `-- Only the demo users of app/demo/users.ts have a password, "demo-password".
insert into authPassword.passwords (
  userId,
  hash
)
select
  u.id,
  u.hash
from demoSeed.users u
where u.hash is not null;`,

  `insert into workClients.clients (
  id,
  createdAt,
  updatedAt,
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
  note,
  userId
)
select
  c.id,
  demoSeed.clock(a.today - c.addedDaysAgo),
  demoSeed.clock(a.today - c.addedDaysAgo),
  c.name,
  c.billingEmail,
  c.addressLine1,
  c.city,
  c.region,
  c.postalCode,
  c.country,
  0,
  c.paymentTermsDays,
  c.lifecycle,
  c.note,
  c.userId
from demoSeed.customers c
cross join demoSeed.anchors a
order by c.id;`,

  `insert into workClients.contacts (
  id,
  createdAt,
  updatedAt,
  clientId,
  name,
  title,
  email,
  phone,
  isPrimary
)
select
  k.id,
  demoSeed.clock(a.today - c.addedDaysAgo),
  demoSeed.clock(a.today - c.addedDaysAgo),
  k.clientId,
  k.name,
  k.title,
  k.email,
  k.phone,
  k.isPrimary
from demoSeed.contacts k
join demoSeed.customers c on c.id = k.clientId
cross join demoSeed.anchors a
order by k.id;`,

  `insert into workJobs.services (
  id,
  createdAt,
  updatedAt,
  name,
  description,
  priceCents,
  durationMinutes
)
select
  s.id,
  demoSeed.clock(a.today - 420),
  demoSeed.clock(a.today - 420),
  s.name,
  s.description,
  s.priceCents,
  s.durationMinutes
from demoSeed.services s
cross join demoSeed.anchors a
order by s.id;`,

  `insert into workJobs.crews (
  id,
  createdAt,
  updatedAt,
  name
)
select
  c.id,
  demoSeed.clock(a.today - 400),
  demoSeed.clock(a.today - 400),
  c.name
from demoSeed.crews c
cross join demoSeed.anchors a
order by c.id;`,

  `insert into workJobs.crewMembers (
  id,
  createdAt,
  updatedAt,
  crewId,
  userId,
  isLead
)
select
  m.id,
  demoSeed.clock(a.today - 400),
  demoSeed.clock(a.today - 400),
  m.crewId,
  m.userId,
  m.isLead
from demoSeed.crewMembers m
cross join demoSeed.anchors a
order by m.id;`,

  `insert into workJobs.properties (
  id,
  createdAt,
  updatedAt,
  clientId,
  name,
  addressLine1,
  city,
  region,
  postalCode,
  country,
  accessNote
)
select
  p.id,
  demoSeed.clock(a.today - c.addedDaysAgo),
  demoSeed.clock(a.today - c.addedDaysAgo),
  p.clientId,
  p.name,
  p.addressLine1,
  p.city,
  p.region,
  p.postalCode,
  p.country,
  p.accessNote
from demoSeed.properties p
join demoSeed.customers c on c.id = p.clientId
cross join demoSeed.anchors a
order by p.id;`,

  `-- A plan started on its day of the week of its first week, and its visits
-- are made through the Sunday four weeks ahead. The morning job of
-- index.ts makes the visits after that day, on the plan's own weeks.
insert into workJobs.plans (
  id,
  createdAt,
  updatedAt,
  propertyId,
  serviceId,
  crewId,
  everyWeeks,
  weekday,
  startMinute,
  endMinute,
  startsOn,
  priceCents,
  generatedThroughOn
)
select
  p.id,
  demoSeed.clock(demoSeed.weekDay(p.startWeek, 1) - 7),
  demoSeed.clock(demoSeed.weekDay(p.startWeek, 1) - 7),
  p.propertyId,
  p.serviceId,
  p.crewId,
  p.everyWeeks,
  p.weekday,
  p.startMinute,
  p.endMinute,
  demoSeed.weekDay(p.startWeek, p.weekday),
  p.priceCents,
  demoSeed.weekDay(4, 7)
from demoSeed.plans p
order by p.id;`,
];

/** The jobs: each inserted as the office or a plan makes it, then moved forward to where it stands today. */
export const JOBS_SQL: string[] = [
  `-- Each job with its day. A job of the queue has none.
create table demoSeed.visits as
select
  j.*,
  case
    when j.weekday is null then null
    else demoSeed.weekDay(j.week, j.weekday)
  end as day
from demoSeed.jobs j;`,

  `-- The jobs from the first day of the month two months back, in the order
-- of their days, so the numbers the sequence gives them rise with the days.
-- A job is scheduled when it has a day and unscheduled when it has none. A
-- job of this week that the plan leaves open has no crew from today on.
insert into workJobs.jobs (
  id,
  createdAt,
  updatedAt,
  clientId,
  propertyId,
  serviceId,
  planId,
  source,
  scheduledOn,
  preferredOn,
  startMinute,
  endMinute,
  durationMinutes,
  crewId,
  boardRank,
  status,
  instructions,
  priceCents
)
select
  v.id,
  demoSeed.clock(made.day),
  demoSeed.clock(made.day),
  v.clientId,
  v.propertyId,
  v.serviceId,
  v.planId,
  v.source,
  v.day,
  a.today + v.preferredInDays,
  v.startMinute,
  v.endMinute,
  v.durationMinutes,
  case
    when v.role = 'open' and v.day >= a.today then null
    else v.crewId
  end,
  v.boardRank,
  case
    when v.day is null then 'unscheduled'
    else 'scheduled'
  end,
  v.instructions,
  v.priceCents
from demoSeed.visits v
cross join demoSeed.anchors a
cross join lateral (
  select
    case
      when v.day is null then a.today - v.askedDaysAgo
      when v.planId is null then v.day - 9
      else v.day - 28
    end as day
) made
where
  v.day is null
  or v.day >= demoSeed.monthStart(2)
order by
  v.day nulls last,
  v.crewId,
  v.boardRank,
  v.id;`,

  `-- The few visits the plan cancels, the afternoon before their day.
update workJobs.jobs j
set
  status = 'canceled',
  canceledAt = demoSeed.instant(v.day - 1, 990)
from demoSeed.visits v
cross join demoSeed.anchors a
where
  v.id = j.id
  and v.fate = 'canceled'
  and v.day < a.today;`,

  `-- A crew starts every job before today, and the jobs of today's first
-- hours. A time today is never later than a few minutes ago.
update workJobs.jobs j
set
  status = 'inProgress',
  startedAt = least(demoSeed.instant(v.day, v.beginMinute), a.nowAt - interval '25 minutes')
from demoSeed.visits v
cross join demoSeed.anchors a
where
  v.id = j.id
  and j.status = 'scheduled'
  and j.crewId is not null
  and (
    v.day < a.today
    or (v.day = a.today and v.role in ('done', 'doing'))
  );`,

  `-- And finishes them, apart from the ones in progress today.
update workJobs.jobs j
set
  status = 'done',
  finishedAt = greatest(
    j.startedAt + interval '10 minutes',
    least(demoSeed.instant(v.day, v.beginMinute + v.workMinutes), a.nowAt - interval '5 minutes')
  )
from demoSeed.visits v
cross join demoSeed.anchors a
where
  v.id = j.id
  and j.status = 'inProgress'
  and (
    v.day < a.today
    or v.role = 'done'
  );`,

  `-- What a crew wrote when it finished a visit, and what a customer wrote
-- when asking for one.
insert into workJobs.jobNotes (
  createdAt,
  updatedAt,
  jobId,
  userId,
  body
)
select
  coalesce(j.finishedAt, j.createdAt),
  coalesce(j.finishedAt, j.createdAt),
  n.jobId,
  n.userId,
  n.body
from demoSeed.notes n
join workJobs.jobs j on j.id = n.jobId
where j.status in ('done', 'unscheduled')
order by
  coalesce(j.finishedAt, j.createdAt),
  n.jobId;`,
];

/** The invoices: the written ones of the earlier months, then the ones made from the finished jobs. */
export const INVOICES_SQL: string[] = [
  `-- An invoice is written as a draft with its lines, and then sent.
insert into accountingInvoices.invoices (
  id,
  createdAt,
  updatedAt,
  number,
  clientId,
  billToName,
  billToEmail,
  billToLine1,
  billToLine2,
  billToCity,
  billToRegion,
  billToPostalCode,
  billToCountry,
  currency
)
select
  i.id,
  demoSeed.clock(demoSeed.workday(i.monthsBack - 1, 1)),
  demoSeed.clock(demoSeed.workday(i.monthsBack - 1, 1)),
  i.number,
  i.clientId,
  i.billToName,
  i.billToEmail,
  i.billToLine1,
  i.billToLine2,
  i.billToCity,
  i.billToRegion,
  i.billToPostalCode,
  i.billToCountry,
  i.currency
from demoSeed.invoices i
order by i.number;`,

  `select setval('accountingInvoices.invoiceNumbers'::regclass, (select max(i.number) from demoSeed.invoices i));`,

  `insert into accountingInvoices.lines (
  id,
  createdAt,
  updatedAt,
  invoiceId,
  position,
  description,
  quantity,
  unitPriceCents
)
select
  l.id,
  demoSeed.clock(demoSeed.workday(i.monthsBack - 1, 1)),
  demoSeed.clock(demoSeed.workday(i.monthsBack - 1, 1)),
  l.invoiceId,
  l.position,
  l.description,
  l.quantity,
  l.unitPriceCents
from demoSeed.lines l
join demoSeed.invoices i on i.id = l.invoiceId
order by
  i.number,
  l.position;`,

  `-- The finished jobs an invoice bills: every job of the last two months,
-- and the single jobs of this month the plan bills on their own. back is
-- how many months back the job's month is.
create table demoSeed.billed as
select
  j.id as jobId,
  j.clientId,
  j.scheduledOn,
  j.number,
  j.priceCents,
  s.name as serviceName,
  p.addressLine1,
  case
    when j.scheduledOn < demoSeed.monthStart(1) then 2
    when j.scheduledOn < demoSeed.monthStart(0) then 1
    else 0
  end as back,
  uuidGenerateV7() as lineId
from workJobs.jobs j
join demoSeed.visits v on v.id = j.id
join workJobs.services s on s.id = j.serviceId
join workJobs.properties p on p.id = j.propertyId
where
  j.status = 'done'
  and (
    j.scheduledOn < demoSeed.monthStart(0)
    or v.billNow
  );`,

  `-- One invoice for each customer and month, out on the first working day
-- of the month after, and one for each single job of this month, out on
-- the working day after the job. An invoice whose day has not come is not
-- made, and its jobs wait on the page of finished jobs.
create table demoSeed.jobInvoices as
select
  uuidGenerateV7() as id,
  grouped.*
from (
  select
    b.clientId,
    b.back,
    case when b.back = 0 then b.jobId end as jobId,
    case
      when b.back = 0 then demoSeed.nextWorkday(min(b.scheduledOn) + 1)
      else demoSeed.workday(b.back - 1, 1)
    end as issuedOn
  from demoSeed.billed b
  group by
    b.clientId,
    b.back,
    case when b.back = 0 then b.jobId end
) grouped
where grouped.issuedOn <= demoSeed.today();`,

  `-- Addressed to the customer as billToOf of app/shared/work/invoicing.ts
-- addresses it. The numbers follow the written invoices, in the order the
-- invoices went out.
insert into accountingInvoices.invoices (
  id,
  createdAt,
  updatedAt,
  clientId,
  billToName,
  billToEmail,
  billToLine1,
  billToLine2,
  billToCity,
  billToRegion,
  billToPostalCode,
  billToCountry,
  currency
)
select
  i.id,
  demoSeed.clock(i.issuedOn),
  demoSeed.clock(i.issuedOn),
  c.id,
  c.name,
  c.billingEmail,
  c.addressLine1,
  c.addressLine2,
  c.city,
  c.region,
  c.postalCode,
  c.country,
  'USD'
from demoSeed.jobInvoices i
join workClients.clients c on c.id = i.clientId
order by
  i.issuedOn,
  i.back desc,
  c.name,
  i.id;`,

  `-- One line for each job, as invoiceLineFor of app/shared/work/invoicing.ts
-- writes it: the service, the street and the day, one visit at the job's
-- stored price, pointing at the job.
insert into accountingInvoices.lines (
  id,
  createdAt,
  updatedAt,
  invoiceId,
  position,
  description,
  quantity,
  unitPriceCents,
  source,
  sourceId
)
select
  b.lineId,
  demoSeed.clock(i.issuedOn),
  demoSeed.clock(i.issuedOn),
  i.id,
  row_number() over (partition by i.id order by b.scheduledOn, b.number),
  b.serviceName || ', ' || b.addressLine1 || ', ' || to_char(b.scheduledOn, 'Mon FMDD'),
  1,
  b.priceCents,
  'job',
  b.jobId::text
from demoSeed.billed b
join demoSeed.jobInvoices i
  on i.clientId = b.clientId
  and i.back = b.back
  and (i.jobId is null or i.jobId = b.jobId);`,

  `-- Each job is marked with the line that bills it.
update workJobs.jobs j
set invoiceLineId = l.id
from demoSeed.billed b
join accountingInvoices.lines l on l.id = b.lineId
where b.jobId = j.id;`,

  `-- When each invoice went out, its payment terms, and how many days later
-- its customer pays.
create table demoSeed.issued as
select
  s.id,
  demoSeed.workday(s.monthsBack - 1, 1) as issuedOn,
  s.termsDays,
  s.payAfterDays
from demoSeed.invoices s
union all
select
  i.id,
  i.issuedOn,
  c.paymentTermsDays,
  c.payAfterDays + i.back
from demoSeed.jobInvoices i
join demoSeed.customers c on c.id = i.clientId;`,

  `update accountingInvoices.invoices invoice
set
  status = 'sent',
  issuedOn = i.issuedOn,
  dueOn = i.issuedOn + i.termsDays,
  sentAt = demoSeed.clock(i.issuedOn)
from demoSeed.issued i
where i.id = invoice.id;`,

  `-- A customer pays an invoice in full, a number of days after it went out,
-- on a working day. A payment whose day has not come is not made, so the
-- invoices of a customer who pays late are open or overdue.
create table demoSeed.paid as
select
  p.id,
  p.invoiceId,
  demoSeed.nextWorkday(i.issuedOn + i.payAfterDays) as paidOn,
  p.amountCents,
  p.method
from demoSeed.payments p
join demoSeed.issued i on i.id = p.invoiceId
union all
select
  uuidGenerateV7(),
  i.id,
  demoSeed.nextWorkday(i.issuedOn + i.payAfterDays),
  (select sum(l.amountCents)::bigint from accountingInvoices.lines l where l.invoiceId = i.id),
  c.payMethod
from demoSeed.issued i
join demoSeed.jobInvoices made on made.id = i.id
join demoSeed.customers c on c.id = made.clientId
where i.payAfterDays is not null;`,

  `insert into accountingInvoices.payments (
  id,
  createdAt,
  updatedAt,
  invoiceId,
  paidOn,
  amountCents,
  method
)
select
  p.id,
  demoSeed.clock(p.paidOn),
  demoSeed.clock(p.paidOn),
  p.invoiceId,
  p.paidOn,
  p.amountCents,
  p.method
from demoSeed.paid p
where p.paidOn <= demoSeed.today()
order by
  p.paidOn,
  p.id;`,
];

/** The books: what the owner paid in, the costs of each month, and the entry of every sent invoice and payment. */
export const BOOKS_SQL: string[] = [
  `-- An entry is written as a draft with its two lines and then posted, which
-- is when the ledger checks that it balances. The entry of an invoice and
-- of a payment has the source the hooks of setup/packages.ts post it with.
create table demoSeed.postings as
select
  demoSeed.workday(7, 1) as postedOn,
  1::bigint as place,
  'Owner''s capital paid in' as memo,
  null::text as source,
  null::text as sourceId,
  '1010' as debitCode,
  '3000' as creditCode,
  15000000::bigint as amountCents
union all
select
  demoSeed.workday(7, 2),
  2,
  'Trucks, trailers and mowers',
  null,
  null,
  '1500',
  '1010',
  4200000
union all
select
  cost.day,
  10 + cost.place,
  cost.memo || ', ' || to_char(cost.day, 'FMMonth YYYY'),
  null,
  null,
  cost.code,
  '1010',
  cost.amountCents
from demoSeed.anchors a
cross join generate_series(0, 6) as back (k)
cross join lateral (
  values
    (demoSeed.workday(back.k, 1), 1, 'Rent', '6510', 320000::bigint),
    (demoSeed.workday(back.k, 5), 2, 'Insurance', '6300', 90000::bigint),
    (demoSeed.workday(back.k, 7), 3, 'Fuel', '6100', (236000 + ((back.k * 37) % 5) * 9000)::bigint),
    (demoSeed.workday(back.k, 10), 4, 'Wages', '6000', 1550000::bigint),
    (demoSeed.workday(back.k, 12), 5, 'Materials and supplies', '5000', (168000 + ((back.k * 53) % 7) * 6000)::bigint),
    (demoSeed.workday(back.k, 16), 6, 'Equipment repairs', '6200', (52000 + ((back.k * 29) % 4) * 8000)::bigint),
    (demoSeed.workday(back.k, 20), 7, 'Wages', '6000', 1550000::bigint)
) as cost (day, place, memo, code, amountCents)
where cost.day <= a.today
union all
select
  i.issuedOn,
  1000 + i.number * 10,
  'INV-' || lpad(i.number::text, 4, '0') || ', ' || i.billToName,
  'invoice',
  i.id::text,
  '1100',
  '4000',
  (select sum(l.amountCents)::bigint from accountingInvoices.lines l where l.invoiceId = i.id)
from accountingInvoices.invoices i
where i.status = 'sent'
union all
select
  p.paidOn,
  1000 + i.number * 10 + 1,
  'Payment on INV-' || lpad(i.number::text, 4, '0') || ', ' || i.billToName,
  'invoice.payment',
  p.id::text,
  '1010',
  '1100',
  p.amountCents
from accountingInvoices.payments p
join accountingInvoices.invoices i on i.id = p.invoiceId;`,

  `create table demoSeed.transactions as
select
  uuidGenerateV7() as id,
  row_number() over (order by p.postedOn, p.place, p.memo)::bigint as number,
  p.*
from demoSeed.postings p;`,

  `insert into accountingLedger.transactions (
  id,
  createdAt,
  updatedAt,
  postedOn,
  reference,
  memo,
  status,
  source,
  sourceId
)
select
  t.id,
  demoSeed.clock(t.postedOn),
  demoSeed.clock(t.postedOn),
  t.postedOn,
  accountingLedger.referenceOf(t.number),
  t.memo,
  'draft',
  t.source,
  t.sourceId
from demoSeed.transactions t
order by t.number;`,

  `insert into accountingLedger.entries (
  transactionId,
  accountId,
  debitCents,
  creditCents
)
select
  t.id,
  account.id,
  case when side.debit then t.amountCents else 0 end,
  case when side.debit then 0 else t.amountCents end
from demoSeed.transactions t
cross join lateral (
  values (true, t.debitCode), (false, t.creditCode)
) as side (debit, code)
join accountingLedger.accounts account on account.code = side.code
order by
  t.number,
  side.debit desc;`,

  `update accountingLedger.transactions posted
set status = 'posted'
from demoSeed.transactions t
where t.id = posted.id;`,

  `select setval(
  'accountingLedger.transactionNumbers'::regclass,
  (select max(t.number) from demoSeed.transactions t)
);`,
];

/*
 * The last statements before the anchors are dropped. After thousands of
 * rows arrive at once, Postgres still plans queries for empty tables until
 * the tables are analyzed, and the board and the daily check of the books
 * are slow until then.
 */
export const ANALYZE_SQL: string[] = [
  "analyze workClients.clients;",
  "analyze workJobs.properties;",
  "analyze workJobs.plans;",
  "analyze workJobs.jobs;",
  "analyze accountingInvoices.invoices;",
  "analyze accountingInvoices.lines;",
  "analyze accountingInvoices.payments;",
  "analyze accountingLedger.transactions;",
  "analyze accountingLedger.entries;",
];
