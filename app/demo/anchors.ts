/*
 * How a week or a month of the plan becomes a day of the database the demo
 * migration is applied to. The migration holds no date. It starts by
 * working out its anchors from the clock, in SQL, and every day and time in
 * it is an expression over them:
 *
 *   today      the day the migration is applied
 *   thisWeek   the Monday of that week
 *   thisMonth  the first day of that month
 *
 * The database keeps time in GMT and cannot know the app server's time
 * zone, so today is counted eight hours behind GMT: the day has then
 * started everywhere in the Americas, and no row is dated in the future
 * there. A time of day, such as when a crew started a job, is written eight
 * hours behind GMT as well.
 *
 * Each row is written with the calendar unit it belongs to:
 *
 *   A week and a day of the week. A visit is "Tuesday of the week three
 *   weeks back", so a plan's visits stay on their day of the week, and a
 *   plan that comes every two weeks keeps its weeks. Week 0 is the week the
 *   migration is applied in. demoSeed.weekDay(weeks, day of the week) gives
 *   the day.
 *
 *   A month and a working day in it. An invoice goes out on "the first
 *   working day of the month two months back", and the costs of a month are
 *   on its working days. demoSeed.workday(months back, position) gives the
 *   day. The month the migration is applied in is month 0.
 *
 *   A number of days. A customer pays a number of days after the invoice
 *   went out, and a customer was added a number of days ago.
 *
 * What a row is depends on the day as well. A visit before today is done,
 * a visit after today is scheduled, and today's visits are some of each. A
 * payment whose day has not come is not inserted. So the migration writes
 * every job as scheduled and then moves the ones whose day has come
 * forward, one status at a time, as a crew would.
 *
 * To see the demo as of another day, set demo.today before the migration's
 * statements run, in a transaction that is rolled back or in a scratch
 * database:
 *
 *   begin;
 *   select set_config('demo.today', '2028-02-29', true);
 *   \i app/migrations/<time>-demo-company.migration.sql
 *   ...
 *   rollback;
 *
 * The setting is never set when the build applies the migration, and the
 * anchors then come from now().
 */

/** The statements that open the demo migration: the anchors and the functions the rows are dated with. */
export const ANCHOR_SQL: string[] = [
  "create schema demoSeed;",

  `create table demoSeed.anchors as
select
  picked.today,
  date_trunc('week', picked.today)::date as thisWeek,
  date_trunc('month', picked.today)::date as thisMonth,
  picked.nowAt
from (
  select
    coalesce(setting.day, (now() - interval '8 hours')::date) as today,
    case
      when setting.day is null then now()
      else (setting.day + time '18:00')::timestamptz
    end as nowAt
  from (
    select nullif(current_setting('demo.today', true), '')::date as day
  ) setting
) picked;`,

  `create function demoSeed.today() returns date
language sql stable
as $$
  select a.today from demoSeed.anchors a
$$;`,

  `-- A day of a week: Monday is 1. Week 0 is this week, and a negative week is before it.
create function demoSeed.weekDay(weeks int, dow int) returns date
language sql stable
as $$
  select a.thisWeek + 7 * weeks + (dow - 1)
  from demoSeed.anchors a
$$;`,

  `-- The first day of the month a number of months back. Month 0 is this month.
create function demoSeed.monthStart(back int) returns date
language sql stable
as $$
  select (a.thisMonth - make_interval(months => back))::date
  from demoSeed.anchors a
$$;`,

  `-- The working day at a position of a month, from 1. Every month has twenty.
create function demoSeed.workday(back int, pos int) returns date
language sql stable
as $$
  select w.day::date
  from generate_series(
    demoSeed.monthStart(back)::timestamp,
    demoSeed.monthStart(back) + interval '1 month - 1 day',
    interval '1 day'
  ) as w (day)
  where extract(isodow from w.day) < 6
  order by w.day
  offset pos - 1
  limit 1
$$;`,

  `-- A day that is a working day: the day itself, or the Monday after a weekend.
create function demoSeed.nextWorkday(d date) returns date
language sql immutable
as $$
  select d + case extract(isodow from d)::int when 6 then 2 when 7 then 1 else 0 end
$$;`,

  `-- A time of day on a day, in minutes after midnight, eight hours behind GMT.
create function demoSeed.instant(d date, mins int) returns timestamptz
language sql immutable
as $$
  select (d::timestamp + make_interval(mins => mins) + interval '8 hours') at time zone 'UTC'
$$;`,

  `-- Three in the afternoon GMT on a day, or ten minutes ago when that time
-- has not come yet, so no row is made after now.
create function demoSeed.clock(d date) returns timestamptz
language sql stable
as $$
  select least((d + time '15:00')::timestamptz, a.nowAt - interval '10 minutes')
  from demoSeed.anchors a
$$;`,
];

/** The last statement of the demo migration: nothing of the anchors or the plan's rows stays in the database. */
export const ANCHOR_DROP = "drop schema demoSeed cascade;";

/** A table the plan's rows are held in while the migration runs, with its columns in the order a row is written. */
export interface StageTable {
  name: string;
  columns: string[];
}

/**
 * The tables of the demoSeed schema the generator fills, one for each kind
 * of row. A row holds what the packages' functions stored, and where a
 * stored value was a day, the week, the month or the number of days the
 * migration works the day out from.
 */
export const STAGE_TABLES: StageTable[] = [
  { name: "users", columns: ["id uuid", "email text", "name text", "roles text[]", "hash text"] },
  {
    name: "customers",
    columns: [
      "id uuid",
      "name text",
      "billingEmail text",
      "addressLine1 text",
      "city text",
      "region text",
      "postalCode text",
      "country text",
      "paymentTermsDays int",
      "lifecycle text",
      "note text",
      "userId uuid",
      "addedDaysAgo int",
      "payAfterDays int",
      "payMethod text",
    ],
  },
  {
    name: "contacts",
    columns: ["id uuid", "clientId uuid", "name text", "title text", "email text", "phone text", "isPrimary boolean"],
  },
  { name: "services", columns: ["id uuid", "name text", "description text", "priceCents bigint", "durationMinutes int"] },
  { name: "crews", columns: ["id uuid", "name text"] },
  { name: "crewMembers", columns: ["id uuid", "crewId uuid", "userId uuid", "isLead boolean"] },
  {
    name: "properties",
    columns: [
      "id uuid",
      "clientId uuid",
      "name text",
      "addressLine1 text",
      "city text",
      "region text",
      "postalCode text",
      "country text",
      "accessNote text",
    ],
  },
  {
    name: "plans",
    columns: [
      "id uuid",
      "propertyId uuid",
      "serviceId uuid",
      "crewId uuid",
      "everyWeeks int",
      "weekday int",
      "startMinute int",
      "endMinute int",
      "startWeek int",
      "priceCents bigint",
    ],
  },
  {
    name: "jobs",
    columns: [
      "id uuid",
      "clientId uuid",
      "propertyId uuid",
      "serviceId uuid",
      "planId uuid",
      "source text",
      "week int",
      "weekday int",
      "askedDaysAgo int",
      "preferredInDays int",
      "startMinute int",
      "endMinute int",
      "durationMinutes int",
      "crewId uuid",
      "boardRank float8",
      "instructions text",
      "priceCents bigint",
      "fate text",
      "role text",
      "billNow boolean",
      "beginMinute int",
      "workMinutes int",
    ],
  },
  { name: "notes", columns: ["jobId uuid", "userId uuid", "body text"] },
  {
    name: "invoices",
    columns: [
      "id uuid",
      "number bigint",
      "clientId uuid",
      "billToName text",
      "billToEmail text",
      "billToLine1 text",
      "billToLine2 text",
      "billToCity text",
      "billToRegion text",
      "billToPostalCode text",
      "billToCountry text",
      "currency text",
      "monthsBack int",
      "termsDays int",
      "payAfterDays int",
    ],
  },
  {
    name: "lines",
    columns: ["id uuid", "invoiceId uuid", "position int", "description text", "quantity numeric", "unitPriceCents bigint"],
  },
  { name: "payments", columns: ["id uuid", "invoiceId uuid", "amountCents bigint", "method text"] },
];
