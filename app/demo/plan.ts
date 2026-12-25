import {
  ACCESS_NOTES,
  ASSOCIATIONS,
  ASSOCIATION_PLACES,
  BUSINESSES,
  CREW_NOTES,
  CREW_PEOPLE,
  FAMILY_NAMES,
  FIRST_NAMES,
  INSTRUCTIONS,
  OFFICE_PERSON,
  POSTAL_CODES,
  REQUEST_NOTES,
  STREET_KINDS,
  STREET_NAMES,
  seeded,
} from "./roster";
import type { Random, RosterCompany } from "./roster";
import { DEMO_CLIENT_EMAIL, DEMO_USERS } from "./users";

/*
 * The plan of the demo: a lawn and landscape company in Tampa, Florida,
 * where grass is cut all year. buildDemoPlan() decides every row and reads
 * no clock, so it always returns the same company. app/demo/data.ts writes
 * the plan through the packages' functions and app/demo/generate.ts saves
 * it as a migration.
 *
 * The plan has no date. A visit is on a week and a day of the week, where
 * week 0 is the week the migration is applied in. An invoice of an earlier
 * month is a number of months back. The migration works each day out when
 * it is applied (app/demo/anchors.ts).
 *
 * The week of every crew is laid out on a grid. A crew works Monday to
 * Friday in nine windows of an hour, from 8 in the morning to 5 in the
 * afternoon. The first seven windows hold the recurring plans: in each
 * window a crew has either one weekly plan, or two plans that come every
 * two weeks on alternate weeks. That is 4 crews, 5 days and 7 windows: 140
 * visits a week from 80 weekly plans and 120 plans every two weeks. The
 * last two hours of the day are one window for a single job, so no crew
 * ever has two jobs in one window.
 */

/** A day of the reference calendar, as "2026-06-01". */
export type Day = string;

/** The Monday of week 0 on the calendar the generator writes the plan on. The migration holds no day of it. */
export const REFERENCE_MONDAY: Day = "2026-06-01";

/** How many weeks of visits before week 0 the migration carries, and how many after. */
export const WEEKS_BACK = 14;
export const WEEKS_AHEAD = 4;

/** The week every plan started in. A plan that comes every two weeks on the other weeks started a week later. */
export const PLAN_START_WEEK = -26;

/** The months back that have an invoice with lines the plan writes. The months after them are invoiced from jobs. */
export const WRITTEN_MONTHS = [6, 5, 4, 3];

export const CREWS = 4;
export const WORKDAYS = 5;

/** The windows of a crew's day that hold recurring plans, an hour each from 8 in the morning. */
export const PLAN_SLOTS = 7;

/** The window of a single job: 3 to 5 in the afternoon, in minutes after midnight. */
export const SINGLE_WINDOW = { startMinute: 900, endMinute: 1020 };

/** How many single jobs a week has, among the 20 afternoons of the four crews. */
export const SINGLES_A_WEEK = 13;

export interface PlanPerson {
  key: string;
  name: string;
  email: string;
  roles: string[];
}

export interface PlanCrew {
  key: string;
  name: string;

  /** The keys of its members. The first leads the crew. */
  members: string[];
}

export interface PlanService {
  key: string;
  name: string;
  description: string;
  priceCents: number;
  durationMinutes: number;
}

export interface PlanContact {
  name: string;
  title: string | null;
  email: string;
  phone: string;
}

export interface PlanProperty {
  key: string;
  customerKey: string;
  name: string;
  line1: string;
  postalCode: string;
  accessNote: string | null;
}

export interface PlanCustomer {
  key: string;
  name: string;
  kind: "household" | "business" | "association";
  line1: string;
  postalCode: string;
  paymentTermsDays: number;

  /** How many days before the apply day the customer was added. */
  addedDaysAgo: number;
  contact: PlanContact;

  /** The email of the customer's portal user, or null. */
  userEmail: string | null;

  /** How many days after an invoice goes out the customer pays it. Null never pays. */
  payAfterDays: number | null;
  payMethod: "check" | "bankTransfer" | "card" | "cash";
}

/** A lead from the home page's form. */
export interface PlanLead {
  name: string;
  note: string;
  addedDaysAgo: number;
  contact: PlanContact;
}

/** A recurring plan: a visit at a property every week or every two weeks, in one window of one crew's day. */
export interface PlanRecurring {
  key: string;
  propertyKey: string;
  customerKey: string;
  serviceKey: string;

  /** 0 to 3. */
  crew: number;
  everyWeeks: 1 | 2;

  /** For a plan every two weeks: 0 comes on the even weeks, week 0 among them, and 1 on the odd weeks. */
  parity: 0 | 1;

  /** 1 for Monday to 5 for Friday. */
  weekday: number;

  /** 0 to 6: the hour of the crew's day, from 8 in the morning. */
  slot: number;
  priceCents: number;

  /** How many minutes into its window the crew starts, and how long the work takes. */
  beginAfter: number;
  workMinutes: number;
}

/** What a job is on the day the migration is applied, when the job is on that day. */
export type TodayRole = "done" | "doing" | "todo" | "open";

/** A single job on a day: one visit that is not of a plan. */
export interface PlanSingle {
  key: string;
  propertyKey: string;
  serviceKey: string;
  week: number;
  weekday: number;
  crew: number;
  instructions: string | null;

  /** True for a job of week 0 that has no crew from the apply day on. Before that day its crew did it. */
  open: boolean;

  /** True when the job is invoiced on its own a day after it is finished, in the month the migration is applied. */
  billNow: boolean;
  beginAfter: number;
  workMinutes: number;
}

/** A job with no day yet: the queue of the board. */
export interface PlanQueued {
  key: string;
  propertyKey: string;
  serviceKey: string;
  source: "office" | "request";
  instructions: string | null;

  /** How many days before the apply day the job was added. */
  askedDaysAgo: number;

  /** For a request: how many days after the apply day the customer would like the visit, and what they wrote. */
  preferredInDays: number | null;
  note: string | null;

  /** The email of the user who wrote the note. */
  noteByEmail: string | null;
}

export interface PlanLine {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

/** An invoice of a month before the jobs the migration carries, with the lines the plan writes. */
export interface PlanInvoice {
  key: string;
  customerKey: string;

  /** The month the invoice bills. It goes out on the first working day of the month after. */
  monthsBack: number;
  lines: PlanLine[];
  totalCents: number;

  /** How many days after it goes out it is paid. Null is never. */
  payAfterDays: number | null;
}

export interface DemoPlan {
  people: PlanPerson[];
  crews: PlanCrew[];
  services: PlanService[];
  customers: PlanCustomer[];
  leads: PlanLead[];
  properties: PlanProperty[];
  recurring: PlanRecurring[];
  singles: PlanSingle[];
  queued: PlanQueued[];
  invoices: PlanInvoice[];
}

const SERVICES: PlanService[] = [
  { key: "mowing", name: "Mowing", description: "Mow the lawn and clear the walks and the drive.", priceCents: 6500, durationMinutes: 45 },
  { key: "edging", name: "Edging and trimming", description: "Edge the walks and beds and trim around trees and fences.", priceCents: 4000, durationMinutes: 30 },
  { key: "hedges", name: "Hedge trimming", description: "Trim and shape the hedges and haul the cuttings.", priceCents: 12000, durationMinutes: 90 },
  { key: "leaves", name: "Leaf cleanup", description: "Rake and remove the leaves from the lawn and the beds.", priceCents: 15000, durationMinutes: 90 },
  { key: "mulch", name: "Mulch", description: "Weed the beds and lay fresh mulch.", priceCents: 24000, durationMinutes: 120 },
  { key: "fertilizing", name: "Fertilizing", description: "One application for the season.", priceCents: 9500, durationMinutes: 30 },
  { key: "irrigation", name: "Irrigation check", description: "Run each zone and adjust the heads.", priceCents: 8500, durationMinutes: 60 },
  { key: "cleanup", name: "Yard cleanup", description: "Clear branches and debris, weed the beds and tidy the edges.", priceCents: 28000, durationMinutes: 120 },
];

/* The services of a single job. A recurring plan mows, or edges and trims. */
const SINGLE_SERVICES = ["hedges", "leaves", "mulch", "fertilizing", "irrigation", "cleanup"];

const CREW_NAMES = ["North crew", "South crew", "East crew", "West crew"];

const HOUSEHOLDS = 190;
const HOUSEHOLDS_WITH_PLAN = 150;
const WEEKLY_HOUSEHOLDS = 30;

/** The day a number of days after a day. A negative number goes back. */
export function addDays(day: Day, days: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** The day of the week of a day, where Monday is 1 and Sunday is 7. */
export function weekdayOf(day: Day): number {
  return ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

/** The day of the reference calendar for a week and a day of the week. */
export function referenceDay(week: number, weekday: number): Day {
  return addDays(REFERENCE_MONDAY, week * 7 + weekday - 1);
}

/** The week of a day of the reference calendar, where the week of REFERENCE_MONDAY is 0. */
export function weekOf(day: Day): number {
  return Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${REFERENCE_MONDAY}T00:00:00Z`)) / (7 * 86400000));
}

/** The first working day of the month a number of months before the reference month. */
export function firstWorkday(monthsBack: number): Day {
  const [year, month] = REFERENCE_MONDAY.split("-").map(Number);
  let day = new Date(Date.UTC(year, month - 1 - monthsBack, 1)).toISOString().slice(0, 10);

  while (weekdayOf(day) > 5) {
    day = addDays(day, 1);
  }

  return day;
}

/** A day that is a working day: the day itself, or the Monday after a weekend. */
export function nextWorkday(day: Day): Day {
  const weekday = weekdayOf(day);

  return weekday > 5 ? addDays(day, 8 - weekday) : day;
}

/** The window of a plan's slot, in minutes after midnight. */
export function slotWindow(slot: number): { startMinute: number; endMinute: number } {
  return { startMinute: 480 + slot * 60, endMinute: 540 + slot * 60 };
}

/** True when a plan has a visit in a week. */
export function visitsIn(plan: Pick<PlanRecurring, "everyWeeks" | "parity">, week: number): boolean {
  return plan.everyWeeks === 1 || ((week % 2) + 2) % 2 === plan.parity;
}

/* A number from 0 to 999 for a plan's visit in a week, the same on every run. */
function visitNumber(planIndex: number, week: number): number {
  return (planIndex * 7919 + (week + 100) * 104729) % 1000;
}

/** True for the few visits of a plan that were canceled. Only a visit before the apply day is. */
export function isCanceled(planIndex: number, week: number): boolean {
  return visitNumber(planIndex, week) < 15;
}

/** What the crew wrote after a plan's visit in a week, or null for the many visits with no note. */
export function crewNote(planIndex: number, week: number): string | null {
  const number = visitNumber(planIndex, week);

  return number >= 15 && number < 50 ? CREW_NOTES[(planIndex + week + 1000) % CREW_NOTES.length] : null;
}

/**
 * What a job in a crew's window is on the apply day: the first three
 * windows are done, the fourth is in progress, and for the first and third
 * crews the fifth as well. The rest of the day is scheduled.
 */
export function todayRole(slot: number, crew: number): TodayRole {
  if (slot <= 2) {
    return "done";
  }

  if (slot === 3 || (slot === 4 && crew % 2 === 0)) {
    return "doing";
  }

  return "todo";
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z]/g, "");
}

/* A phone number in the range kept for fiction. */
function phone(n: number): string {
  return `(813) 555-01${String(n % 100).padStart(2, "0")}`;
}

/* Street addresses, each given out once. */
function addresses(random: Random): () => string {
  const taken = new Set<string>(["418 Palmetto Avenue"]);

  return () => {
    for (;;) {
      const street = `${random.pick(STREET_NAMES)} ${random.pick(STREET_KINDS)}`;
      const address = `${random.between(12, 980) * 10 + random.between(0, 9)} ${street}`;

      if (!taken.has(address)) {
        taken.add(address);

        return address;
      }
    }
  };
}

function people(): PlanPerson[] {
  const office = { key: slug(OFFICE_PERSON), name: OFFICE_PERSON, roles: ["staff", "office"] };
  const crew = CREW_PEOPLE.map((name) => ({ key: slug(name), name, roles: ["staff"] }));

  return [
    ...DEMO_USERS.map((demo) => ({ key: demo.email.split("@")[0], name: demo.name, email: demo.email, roles: demo.roles })),
    ...[office, ...crew].map((person) => {
      return { ...person, email: `${person.name.split(" ")[0].toLowerCase()}@fieldservice.test` };
    }),
  ];
}

/* Four crews: the first of three people and the others of two. The two demo crew members lead the first two. */
function crews(): PlanCrew[] {
  const others = CREW_PEOPLE.map(slug);

  const members = [
    ["andre", others[0], others[1]],
    ["kenji", others[2]],
    [others[3], others[4]],
    [others[5], others[6]],
  ];

  return CREW_NAMES.map((name, index) => ({ key: `crew${index}`, name, members: members[index] }));
}

/* How long after an invoice a customer pays: most within a few weeks, a few late, and two never. */
function payAfter(random: Random, index: number): number | null {
  if (index === 37 || index === 196) {
    return null;
  }

  if (index % 17 === 5) {
    return random.between(50, 85);
  }

  return random.between(6, 24);
}

const PAY_METHODS: PlanCustomer["payMethod"][] = ["check", "bankTransfer", "card", "check", "card", "cash", "bankTransfer", "card"];

function household(random: Random, index: number, nextAddress: () => string): PlanCustomer {
  const family = FAMILY_NAMES[index - 1];
  const first = random.pick(FIRST_NAMES);

  return {
    key: `household${index}`,
    name: `${family} Residence`,
    kind: "household",
    line1: nextAddress(),
    postalCode: random.pick(POSTAL_CODES),
    paymentTermsDays: 15,
    addedDaysAgo: random.between(230, 900),
    contact: { name: `${first} ${family}`, title: null, email: `${first.toLowerCase()}@${family.toLowerCase()}.test`, phone: phone(index + 11) },
    userEmail: null,
    payAfterDays: payAfter(random, index),
    payMethod: PAY_METHODS[index % PAY_METHODS.length],
  };
}

/* The demo customer: the household the demo user Helen Brooks signs in to the portal as. She pays late enough that
   one of her invoices is always open. */
function brooks(): PlanCustomer {
  return {
    key: "household0",
    name: "Brooks Residence",
    kind: "household",
    line1: "418 Palmetto Avenue",
    postalCode: "33606",
    paymentTermsDays: 15,
    addedDaysAgo: 380,
    contact: { name: "Helen Brooks", title: null, email: DEMO_CLIENT_EMAIL, phone: phone(11) },
    userEmail: DEMO_CLIENT_EMAIL,
    payAfterDays: 45,
    payMethod: "card",
  };
}

function company(random: Random, roster: RosterCompany, kind: "business" | "association", index: number, line1: string): PlanCustomer {
  const first = random.pick(FIRST_NAMES);
  const family = random.pick(FAMILY_NAMES);

  return {
    key: `${kind}${index - HOUSEHOLDS}`,
    name: roster.name,
    kind,
    line1,
    postalCode: random.pick(POSTAL_CODES),
    paymentTermsDays: 30,
    addedDaysAgo: random.between(260, 1100),
    contact: { name: `${first} ${family}`, title: roster.title, email: `${first.toLowerCase()}@${roster.domain}.test`, phone: phone(index + 11) },
    userEmail: null,
    payAfterDays: payAfter(random, index),
    payMethod: index % 3 === 0 ? "check" : "bankTransfer",
  };
}

/* The customers and their properties: 190 households with a home each, 20 businesses with their grounds, and 10
   homeowner associations with three places each. */
function customersAndProperties(random: Random): { customers: PlanCustomer[]; properties: PlanProperty[] } {
  const nextAddress = addresses(random);
  const customers: PlanCustomer[] = [brooks()];
  const properties: PlanProperty[] = [];

  if (new Set(FAMILY_NAMES).size !== FAMILY_NAMES.length || FAMILY_NAMES.length < HOUSEHOLDS - 1) {
    throw new Error(`The roster needs ${HOUSEHOLDS - 1} family names, each once, and has ${new Set(FAMILY_NAMES).size}.`);
  }

  for (let index = 1; index < HOUSEHOLDS; index += 1) {
    customers.push(household(random, index, nextAddress));
  }

  for (const customer of customers) {
    properties.push({
      key: `${customer.key}:home`,
      customerKey: customer.key,
      name: "Home",
      line1: customer.line1,
      postalCode: customer.postalCode,
      accessNote: customer.key === "household0" || random.next() < 0.3 ? random.pick(ACCESS_NOTES) : null,
    });
  }

  BUSINESSES.forEach((roster, at) => {
    const customer = company(random, roster, "business", HOUSEHOLDS + at, nextAddress());

    customers.push(customer);

    properties.push({
      key: `${customer.key}:grounds`,
      customerKey: customer.key,
      name: "Grounds",
      line1: customer.line1,
      postalCode: customer.postalCode,
      accessNote: at % 4 === 0 ? "Check in at the front desk before you start." : null,
    });
  });

  ASSOCIATIONS.forEach((roster, at) => {
    const first = nextAddress();
    const customer = company(random, roster, "association", HOUSEHOLDS + BUSINESSES.length + at, first);

    customers.push(customer);

    ASSOCIATION_PLACES.forEach((place, n) => {
      properties.push({
        key: `${customer.key}:${n}`,
        customerKey: customer.key,
        name: place,
        line1: n === 0 ? first : nextAddress(),
        postalCode: customer.postalCode,
        accessNote: n === 1 ? "Gate code 4410 at the clubhouse lot." : null,
      });
    });
  });

  return { customers, properties };
}

/* One window of one crew's day, with the weeks a plan in it comes. */
interface GridCell {
  crew: number;
  weekday: number;
  slot: number;
  everyWeeks: 1 | 2;
  parity: 0 | 1;
}

/* The grid of every crew's week: for each crew and day, four windows with a weekly plan and three with two plans
   that alternate. */
function grid(random: Random): GridCell[] {
  const cells: GridCell[] = [];

  for (let crew = 0; crew < CREWS; crew += 1) {
    for (let weekday = 1; weekday <= WORKDAYS; weekday += 1) {
      const slots = random.shuffled([0, 1, 2, 3, 4, 5, 6]);

      slots.forEach((slot, at) => {
        if (at < 4) {
          cells.push({ crew, weekday, slot, everyWeeks: 1, parity: 0 });
        } else {
          cells.push({ crew, weekday, slot, everyWeeks: 2, parity: 0 });
          cells.push({ crew, weekday, slot, everyWeeks: 2, parity: 1 });
        }
      });
    }
  }

  return cells;
}

/* What a plan's visit costs: the service's price for a household, and more for the larger grounds of a business or
   an association. */
function planPrice(random: Random, customer: PlanCustomer, service: PlanService): number {
  switch (customer.kind) {
    case "business":
      return random.between(19, 28) * 500;

    case "association":
      return random.between(30, 44) * 500;

    default:
      return random.next() < 0.15 ? service.priceCents + 1500 : service.priceCents;
  }
}

/* The recurring plans: every property of a business and an association weekly, 30 households weekly and 120 every
   two weeks. They are in the order of their windows, so the plans written first are the earliest of a crew's day. */
function recurring(random: Random, customers: PlanCustomer[], properties: PlanProperty[]): PlanRecurring[] {
  const customerOf = new Map(customers.map((customer) => [customer.key, customer]));
  const cells = grid(random);
  const weeklyCells = random.shuffled(cells.filter((cell) => cell.everyWeeks === 1));
  const otherCells = random.shuffled(cells.filter((cell) => cell.everyWeeks === 2));
  const homes = properties.filter((property) => property.name === "Home").slice(0, HOUSEHOLDS_WITH_PLAN);
  const companyPlaces = properties.filter((property) => property.name !== "Home");

  // Brooks Residence is weekly, with 29 households picked from the rest.
  const picked = random.shuffled(homes.slice(1));
  const weekly = [homes[0], ...picked.slice(0, WEEKLY_HOUSEHOLDS - 1), ...companyPlaces];
  const other = picked.slice(WEEKLY_HOUSEHOLDS - 1);

  if (weekly.length !== weeklyCells.length || other.length !== otherCells.length) {
    throw new Error(`The grid has ${weeklyCells.length} weekly and ${otherCells.length} other windows for ${weekly.length} and ${other.length} plans.`);
  }

  const plans = [...weekly, ...other].map((property, index) => {
    const cell = index < weekly.length ? weeklyCells[index] : otherCells[index - weekly.length];
    const customer = customerOf.get(property.customerKey) as PlanCustomer;
    const service = customer.kind === "household" && cell.everyWeeks === 2 && index % 8 === 3 ? SERVICES[1] : SERVICES[0];

    return {
      key: "",
      propertyKey: property.key,
      customerKey: customer.key,
      serviceKey: service.key,
      crew: cell.crew,
      everyWeeks: cell.everyWeeks,
      parity: cell.parity,
      weekday: cell.weekday,
      slot: cell.slot,
      priceCents: planPrice(random, customer, service),
      beginAfter: random.between(2, 8),
      workMinutes: service.durationMinutes - random.between(0, 5),
    };
  });

  plans.sort((a, b) => a.slot - b.slot || a.weekday - b.weekday || a.crew - b.crew || a.parity - b.parity);

  return plans.map((plan, index) => ({ ...plan, key: `plan${index}` }));
}

/* The single jobs: 13 of the 20 afternoons of each week, and in week 0 every afternoon, where three of each day's
   four have no crew from the apply day on. */
function singles(random: Random, properties: PlanProperty[]): PlanSingle[] {
  const jobs: PlanSingle[] = [];
  const afternoons: { crew: number; weekday: number }[] = [];

  for (let crew = 0; crew < CREWS; crew += 1) {
    for (let weekday = 1; weekday <= WORKDAYS; weekday += 1) {
      afternoons.push({ crew, weekday });
    }
  }

  for (let week = -WEEKS_BACK; week <= WEEKS_AHEAD; week += 1) {
    const taken = week === 0 ? afternoons : random.shuffled(afternoons).slice(0, SINGLES_A_WEEK);

    for (const afternoon of taken) {
      const serviceKey = random.pick(SINGLE_SERVICES);
      const service = SERVICES.find((each) => each.key === serviceKey) as PlanService;

      jobs.push({
        key: `single${jobs.length}`,
        propertyKey: random.pick(properties).key,
        serviceKey: service.key,
        week,
        weekday: afternoon.weekday,
        crew: afternoon.crew,
        instructions: random.next() < 0.4 ? random.pick(INSTRUCTIONS) : null,
        open: week === 0 && afternoon.crew !== (afternoon.weekday - 1) % CREWS,
        billNow: random.next() < 0.5,
        beginAfter: random.between(3, 10),
        workMinutes: service.durationMinutes - (service.durationMinutes >= 120 ? random.between(12, 20) : random.between(3, 9)),
      });
    }
  }

  return jobs;
}

/* The queue: twelve jobs with no day. Four are requests by customers, the first of them by the demo customer. */
function queued(random: Random, customers: PlanCustomer[], properties: PlanProperty[]): PlanQueued[] {
  const office = DEMO_USERS[1].email;
  const askers = [customers[0], customers[23], customers[71], customers[104]];
  const asked = ["cleanup", "hedges", "irrigation", "mulch"];
  const notes = [REQUEST_NOTES[1], REQUEST_NOTES[0], REQUEST_NOTES[2], REQUEST_NOTES[3]];

  const requests = askers.map((customer, at) => {
    const byPhone = customer.userEmail === null;

    return {
      key: `request${at}`,
      propertyKey: `${customer.key}:home`,
      serviceKey: asked[at],
      source: "request" as const,
      instructions: null,
      askedDaysAgo: at + 1,
      preferredInDays: 5 + at * 2,
      note: byPhone ? `${customer.contact.name} called: "${notes[at]}"` : notes[at],
      noteByEmail: byPhone ? office : customer.userEmail,
    };
  });

  const waiting = [0, 1, 2, 3, 4, 5, 6, 7].map((at) => {
    return {
      key: `waiting${at}`,
      propertyKey: random.pick(properties).key,
      serviceKey: SINGLE_SERVICES[at % SINGLE_SERVICES.length],
      source: "office" as const,
      instructions: at % 2 === 0 ? random.pick(INSTRUCTIONS) : null,
      askedDaysAgo: random.between(1, 9),
      preferredInDays: null,
      note: null,
      noteByEmail: null,
    };
  });

  return [...requests, ...waiting];
}

/* The invoices of the months before the jobs: one for each customer with a plan, with a line for each plan and the
   visits it had that month, and one for a few households that had a single job. */
function invoices(random: Random, customers: PlanCustomer[], properties: PlanProperty[], plans: PlanRecurring[]): PlanInvoice[] {
  const propertyOf = new Map(properties.map((property) => [property.key, property]));
  const written: PlanInvoice[] = [];

  for (const monthsBack of WRITTEN_MONTHS) {
    customers.forEach((customer, index) => {
      const lines: PlanLine[] = [];

      plans.forEach((plan, planIndex) => {
        if (plan.customerKey !== customer.key) {
          return;
        }

        const service = SERVICES.find((each) => each.key === plan.serviceKey) as PlanService;
        const street = (propertyOf.get(plan.propertyKey) as PlanProperty).line1;
        const weeklyVisits = (planIndex + monthsBack) % 3 === 0 ? 5 : 4;

        lines.push({
          description: `${service.name}, ${street}`,
          quantity: plan.everyWeeks === 1 ? weeklyVisits : 2,
          unitPriceCents: plan.priceCents,
        });
      });

      // A household with no plan has a single job every fourth month.
      if (lines.length === 0 && customer.kind === "household" && (index + monthsBack) % 4 === 0) {
        const service = SERVICES.find((each) => each.key === SINGLE_SERVICES[index % SINGLE_SERVICES.length]) as PlanService;

        lines.push({ description: `${service.name}, ${customer.line1}`, quantity: 1, unitPriceCents: service.priceCents });
      }

      if (lines.length === 0) {
        return;
      }

      written.push({
        key: `invoice:${monthsBack}:${customer.key}`,
        customerKey: customer.key,
        monthsBack,
        lines,
        totalCents: lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
        payAfterDays: customer.payAfterDays === null ? null : customer.payAfterDays + random.between(0, 5),
      });
    });
  }

  return written;
}

function leads(): PlanLead[] {
  return [
    {
      name: "Delgado Residence",
      note: "Weekly mowing at 77 Laurel Street. The side gate is locked.",
      addedDaysAgo: 2,
      contact: { name: "Rafael Delgado", title: null, email: "rafael@delgado.test", phone: phone(7) },
    },
    {
      name: "Ferncliff Animal Hospital",
      note: "Asked for a price on mowing and hedge trimming for the front lot.",
      addedDaysAgo: 5,
      contact: { name: "Simone Achebe", title: "Office Manager", email: "simone@ferncliffanimal.test", phone: phone(8) },
    },
  ];
}

/** The whole demo company. The same on every call. */
export function buildDemoPlan(): DemoPlan {
  const random = seeded(20261224);
  const { customers, properties } = customersAndProperties(random);
  const plans = recurring(random, customers, properties);

  return {
    people: people(),
    crews: crews(),
    services: SERVICES,
    customers,
    leads: leads(),
    properties,
    recurring: plans,
    singles: singles(random, properties),
    queued: queued(random, customers, properties),
    invoices: invoices(random, customers, properties, plans),
  };
}
