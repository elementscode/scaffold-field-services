import { test, equal } from "@elements/app";
import {
  CREWS,
  PLAN_SLOTS,
  SINGLES_A_WEEK,
  SINGLE_WINDOW,
  WEEKS_AHEAD,
  WEEKS_BACK,
  WORKDAYS,
  WRITTEN_MONTHS,
  buildDemoPlan,
  crewNote,
  firstWorkday,
  isCanceled,
  nextWorkday,
  referenceDay,
  slotWindow,
  todayRole,
  visitsIn,
  weekOf,
  weekdayOf,
} from "./plan";
import type { DemoPlan } from "./plan";
import { DEMO_CLIENT_EMAIL, DEMO_USERS } from "./users";

/*
 * The rules of the demo's plan, checked on the plan itself with no
 * database. app/demo/seed.test.ts checks the rows the migration writes.
 */

const plan: DemoPlan = buildDemoPlan();

/* How many people hold exactly a set of roles. */
function holding(roles: string[]): number {
  return plan.people.filter((person) => [...person.roles].sort().join() === [...roles].sort().join()).length;
}

/* The windows a crew works in one week, as "weekday:startMinute", one for each job. */
function windowsOf(crew: number, week: number): string[] {
  const visits = plan.recurring
    .filter((each) => each.crew === crew && visitsIn(each, week))
    .map((each) => `${each.weekday}:${slotWindow(each.slot).startMinute}`);

  const singles = plan.singles
    .filter((each) => each.crew === crew && each.week === week)
    .map((each) => `${each.weekday}:${SINGLE_WINDOW.startMinute}`);

  return [...visits, ...singles];
}

test("the demo's plan", () => {
  test("the same plan is built on every call", () => {
    equal(JSON.stringify(buildDemoPlan()), JSON.stringify(plan));
  });

  test("the calendar counts weeks from the reference Monday and finds working days", () => {
    equal(referenceDay(0, 1), "2026-06-01");
    equal(referenceDay(-1, 5), "2026-05-29");
    equal(weekOf("2026-05-31"), -1);
    equal(weekOf("2026-06-07"), 0);
    equal(weekdayOf("2026-06-07"), 7);
    equal(firstWorkday(0), "2026-06-01");
    equal(firstWorkday(1), "2026-05-01");
    equal(firstWorkday(4), "2026-02-02");
    equal(nextWorkday("2026-06-06"), "2026-06-08");
    equal(nextWorkday("2026-06-05"), "2026-06-05");
  });

  test("14 people: an owner, two of the office, one of finance, nine crew members and a customer", () => {
    equal(plan.people.length, 14);
    equal(holding(["staff", "office", "finance", "owner"]), 1);
    equal(holding(["staff", "office"]), 2);
    equal(holding(["staff", "office", "finance"]), 1);
    equal(holding(["staff"]), 9);
    equal(holding(["client"]), 1);
    equal(new Set(plan.people.map((person) => person.email)).size, 14);
    equal(plan.people.every((person) => person.email.endsWith(".test")), true);

    for (const demo of DEMO_USERS) {
      equal(plan.people.find((person) => person.email === demo.email)?.roles, demo.roles, demo.email);
    }
  });

  test("four crews of two or three crew members, each person in one crew, the two demo crew members in different ones", () => {
    const members = plan.crews.flatMap((crew) => crew.members);
    const crewOf = (key: string): number => plan.crews.findIndex((crew) => crew.members.includes(key));

    equal(plan.crews.length, CREWS);
    equal(plan.crews.every((crew) => crew.members.length === 2 || crew.members.length === 3), true);
    equal(members.length, 9);
    equal(new Set(members).size, 9);
    equal(members.every((key) => plan.people.find((person) => person.key === key)?.roles.join() === "staff"), true);
    equal(crewOf("andre") !== crewOf("kenji"), true);
    equal(crewOf("andre") >= 0 && crewOf("kenji") >= 0, true);
  });

  test("eight services, each with a name of its own, a price and a duration", () => {
    equal(plan.services.length, 8);
    equal(new Set(plan.services.map((service) => service.name.toLowerCase())).size, 8);
    equal(plan.services.every((service) => service.priceCents > 0 && service.durationMinutes > 0), true);
  });

  test("220 customers with 240 properties, and every name, address and email is used once", () => {
    const count = (kind: string): number => plan.customers.filter((customer) => customer.kind === kind).length;

    equal(plan.customers.length, 220);
    equal([count("household"), count("business"), count("association")], [190, 20, 10]);
    equal(plan.properties.length, 240);
    equal(new Set(plan.customers.map((customer) => customer.name)).size, 220);
    equal(new Set(plan.customers.map((customer) => customer.contact.email)).size, 220);
    equal(new Set(plan.properties.map((property) => property.line1)).size, 240);
    equal(plan.customers.every((customer) => customer.contact.email.endsWith(".test")), true);
    equal(plan.customers.every((customer) => /^\(813\) 555-01\d\d$/.test(customer.contact.phone)), true);
    equal(plan.customers.every((customer) => /^336\d\d$/.test(customer.postalCode)), true);
    equal(plan.leads.every((lead) => lead.contact.email.endsWith(".test")), true);
  });

  test("an association has three properties and every other customer one, and some properties have an access note", () => {
    for (const customer of plan.customers) {
      const places = plan.properties.filter((property) => property.customerKey === customer.key).length;

      equal(places, customer.kind === "association" ? 3 : 1, customer.name);
    }

    const noted = plan.properties.filter((property) => property.accessNote !== null).length;

    equal(noted > 40 && noted < 120, true, `${noted} properties have an access note`);
  });

  test("the demo customer is Brooks Residence, with the demo user, a weekly plan and a request in the queue", () => {
    const brooks = plan.customers[0];

    equal(brooks.name, "Brooks Residence");
    equal(brooks.userEmail, DEMO_CLIENT_EMAIL);
    equal(plan.customers.filter((customer) => customer.userEmail !== null).length, 1);
    equal(plan.recurring.filter((each) => each.customerKey === brooks.key).map((each) => each.everyWeeks), [1]);
    equal(plan.queued[0].propertyKey, `${brooks.key}:home`);
    equal(plan.queued[0].source, "request");
    equal(plan.queued[0].noteByEmail, DEMO_CLIENT_EMAIL);

    // She pays later than a month, so one of her invoices is open on any day.
    equal((brooks.payAfterDays ?? 0) > 31, true);
  });

  test("200 plans: 80 weekly and 120 every two weeks, half of those on each of the alternate weeks", () => {
    const weekly = plan.recurring.filter((each) => each.everyWeeks === 1);
    const other = plan.recurring.filter((each) => each.everyWeeks === 2);

    equal(plan.recurring.length, 200);
    equal(weekly.length, 80);
    equal(other.length, 120);
    equal(other.filter((each) => each.parity === 0).length, 60);
    equal(new Set(plan.recurring.map((each) => each.propertyKey)).size, 200);
    equal(plan.recurring.every((each) => each.weekday >= 1 && each.weekday <= WORKDAYS), true);
    equal(plan.recurring.every((each) => each.priceCents > 0), true);
  });

  test("every plan's property belongs to the plan's customer", () => {
    const customerOf = new Map(plan.properties.map((property) => [property.key, property.customerKey]));

    for (const recurring of plan.recurring) {
      equal(customerOf.get(recurring.propertyKey), recurring.customerKey, recurring.key);
    }
  });

  test("every crew has seven plan visits on every working day of every week", () => {
    for (const week of [-3, -2, 0, 1]) {
      for (let crew = 0; crew < CREWS; crew += 1) {
        for (let weekday = 1; weekday <= WORKDAYS; weekday += 1) {
          const visits = plan.recurring.filter((each) => each.crew === crew && each.weekday === weekday && visitsIn(each, week));

          equal(visits.length, PLAN_SLOTS, `crew ${crew}, week ${week}, day ${weekday}`);
        }
      }
    }
  });

  test("no crew has two jobs in one window, in any week the migration carries", () => {
    for (let week = -WEEKS_BACK; week <= WEEKS_AHEAD; week += 1) {
      for (let crew = 0; crew < CREWS; crew += 1) {
        const windows = windowsOf(crew, week);

        equal(new Set(windows).size, windows.length, `crew ${crew}, week ${week}`);
      }
    }
  });

  test("a crew's work on a job starts and ends inside the job's window", () => {
    const durationOf = new Map(plan.services.map((service) => [service.key, service.durationMinutes]));

    for (const recurring of plan.recurring) {
      const length = slotWindow(recurring.slot).endMinute - slotWindow(recurring.slot).startMinute;

      equal(recurring.beginAfter > 0 && recurring.beginAfter + recurring.workMinutes < length, true, recurring.key);
      equal((durationOf.get(recurring.serviceKey) ?? 0) <= length, true, recurring.key);
    }

    for (const single of plan.singles) {
      const length = SINGLE_WINDOW.endMinute - SINGLE_WINDOW.startMinute;

      equal(single.beginAfter > 0 && single.beginAfter + single.workMinutes < length, true, single.key);
      equal((durationOf.get(single.serviceKey) ?? 0) <= length, true, single.key);
    }
  });

  test("13 single jobs a week, about 150 in the last eight weeks and the next four", () => {
    for (let week = -WEEKS_BACK; week <= WEEKS_AHEAD; week += 1) {
      const jobs = plan.singles.filter((single) => single.week === week).length;

      equal(jobs, week === 0 ? CREWS * WORKDAYS : SINGLES_A_WEEK, `week ${week}`);
    }

    const near = plan.singles.filter((single) => single.week >= -8 && single.week <= 4 && !single.open).length;

    equal(near > 140 && near < 165, true, `${near} single jobs`);
  });

  test("each day of this week has three single jobs with no crew, and one with a crew", () => {
    for (let weekday = 1; weekday <= WORKDAYS; weekday += 1) {
      const jobs = plan.singles.filter((single) => single.week === 0 && single.weekday === weekday);

      equal(jobs.filter((single) => single.open).length, 3, `day ${weekday}`);
      equal(jobs.filter((single) => !single.open).length, 1, `day ${weekday}`);
    }

    equal(plan.singles.filter((single) => single.open && single.week !== 0).length, 0);
  });

  test("today each crew has three jobs done, one or two in progress and the rest scheduled", () => {
    for (let crew = 0; crew < CREWS; crew += 1) {
      const roles = [0, 1, 2, 3, 4, 5, 6].map((slot) => todayRole(slot, crew));
      const doing = roles.filter((role) => role === "doing").length;

      equal(roles.filter((role) => role === "done").length, 3);
      equal(doing === 1 || doing === 2, true);
      equal(roles.filter((role) => role === "todo").length, PLAN_SLOTS - 3 - doing);
    }
  });

  test("a few visits are canceled, some have a note, and a canceled visit has none", () => {
    let canceled = 0;
    let noted = 0;
    let visits = 0;

    plan.recurring.forEach((recurring, index) => {
      for (let week = -8; week < 0; week += 1) {
        if (!visitsIn(recurring, week)) {
          continue;
        }

        visits += 1;
        canceled += isCanceled(index, week) ? 1 : 0;
        noted += crewNote(index, week) !== null ? 1 : 0;

        equal(isCanceled(index, week) && crewNote(index, week) !== null, false);
      }
    });

    equal(visits, 8 * 140);
    equal(canceled > 5 && canceled < 40, true, `${canceled} canceled`);
    equal(noted > 20 && noted < 80, true, `${noted} notes`);
  });

  test("the queue has twelve jobs with no day, four of them requests with a preferred day and a note", () => {
    const requests = plan.queued.filter((queued) => queued.source === "request");

    equal(plan.queued.length, 12);
    equal(requests.length, 4);
    equal(requests.every((queued) => (queued.preferredInDays ?? 0) > 0 && queued.note !== null && queued.noteByEmail !== null), true);
    equal(plan.queued.filter((queued) => queued.source === "office").every((queued) => queued.note === null), true);
  });

  test("each earlier month has one invoice for each customer with a plan, and its total is its lines", () => {
    const withPlan = new Set(plan.recurring.map((each) => each.customerKey));

    for (const monthsBack of WRITTEN_MONTHS) {
      const month = plan.invoices.filter((invoice) => invoice.monthsBack === monthsBack);
      const customers = month.map((invoice) => invoice.customerKey);

      equal(new Set(customers).size, customers.length, `month ${monthsBack}`);
      equal([...withPlan].every((key) => customers.includes(key)), true, `month ${monthsBack}`);
      equal(month.length > 180 && month.length < 200, true, `${month.length} invoices`);
    }

    for (const invoice of plan.invoices) {
      const total = invoice.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);

      equal(invoice.totalCents, total, invoice.key);
      equal(invoice.lines.length > 0 && total > 0, true, invoice.key);
    }
  });

  test("most customers pay within a month, some pay late and two never pay", () => {
    const never = plan.customers.filter((customer) => customer.payAfterDays === null).length;
    const late = plan.customers.filter((customer) => (customer.payAfterDays ?? 0) > 40).length;

    equal(never, 2);
    equal(late > 8 && late < 20, true, `${late} pay late`);
  });
});
