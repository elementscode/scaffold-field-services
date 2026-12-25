import { test, equal, throws } from "@elements/app";
import * as auth from "@elements/auth";
import * as workJobs from "@elements/work-jobs";
import { JobStatus } from "@elements/work-jobs/models";
import { crewDay } from "./crew";
import {
  signInAs,
  signInFinance,
  testClient,
  testCrew,
  testDoneJob,
  testJob,
  testProperty,
  testService,
  testUser,
} from "./fixtures";

const DAY = "2026-12-03";

/*
 * Two crews, each with a lead, and the first with a second member. Each
 * crew has jobs on the day at one customer's property, and the second
 * crew's rows carry words no row of the first has. Signs in as nobody.
 */
function twoCrewDays() {
  signInFinance();

  const lead = testUser({ email: "lead@crew-one.example", name: "Lena Lead", roles: ["staff"] });
  const hand = testUser({ email: "hand@crew-one.example", name: "Hal Hand", roles: ["staff"] });
  const other = testUser({ email: "lead@crew-two.example", name: "Zed Zebra", roles: ["staff"] });
  const mine = testCrew([lead.id, hand.id]);
  const theirs = testCrew([other.id]);
  const property = testProperty(testClient("Quay Street Holdings"), "412 Elm Street");
  const zebraPlace = testProperty(testClient("Zebra Wharf Partners"), "77 Zebra Wharf");
  const mowing = testService("Mowing", 6543210);
  const first = testDoneJob(property, { scheduledOn: DAY, crewId: mine.id, service: mowing });
  const second = testJob(property, { scheduledOn: DAY, crewId: mine.id, service: mowing, instructions: "Bag the clippings." });
  const canceled = testJob(property, { scheduledOn: DAY, crewId: mine.id, service: mowing });
  const tomorrow = testJob(property, { scheduledOn: "2026-12-04", crewId: mine.id, service: mowing });
  const zebra = testJob(zebraPlace, { scheduledOn: DAY, crewId: theirs.id, instructions: "Zebra gate." });
  const unassigned = testJob(zebraPlace, { scheduledOn: DAY });

  workJobs.cancelJob(canceled.id);
  auth.signOut();

  return { lead, hand, other, mine, theirs, mowing, first, second, canceled, tomorrow, zebra, unassigned };
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

test("the crew's day", () => {
  test("a crew member sees their crew, its members with the lead first, and the day's jobs in order", () => {
    const rows = twoCrewDays();

    auth.signIn(rows.hand.id);

    const day = crewDay(DAY);

    equal(day.crewName, rows.mine.name);
    equal(day.members, ["Lena Lead", "Hal Hand"]);
    equal(day.jobs.map((job) => job.id), [rows.first.id, rows.second.id]);
    equal(day.jobs.map((job) => job.status), [JobStatus.Done, JobStatus.Scheduled]);
    equal(day.done, 1);

    equal(day.jobs[1], {
      id: rows.second.id,
      number: rows.second.number,
      status: JobStatus.Scheduled,
      startMinute: 480,
      endMinute: 600,
      propertyName: "Home",
      addressLine1: "412 Elm Street",
      city: "Tampa",
      serviceName: rows.mowing.name,
      instructions: "Bag the clippings.",
    });
  });

  test("a crew member reads no other crew's day: no job, address, instruction or member of it", () => {
    const rows = twoCrewDays();

    auth.signIn(rows.lead.id);

    const shown = JSON.stringify(crewDay(DAY)).toLowerCase();

    for (const text of ["zebra", rows.zebra.id, rows.unassigned.id, rows.theirs.id, rows.theirs.name, rows.other.id]) {
      equal(shown.includes(text.toLowerCase()), false, `the crew's day holds ${text}`);
    }

    // The other crew's lead sees their own job, so the row was there to be found.
    auth.signIn(rows.other.id);

    equal(crewDay(DAY).jobs.map((job) => job.id), [rows.zebra.id]);
    equal(crewDay(DAY).members, ["Zed Zebra"]);
    equal(JSON.stringify(crewDay(DAY)).includes("Elm Street"), false);
  });

  test("a job carries no price and no customer", () => {
    const rows = twoCrewDays();

    auth.signIn(rows.lead.id);

    const shown = JSON.stringify(crewDay(DAY));

    equal(shown.includes("price"), false);
    equal(shown.includes("6543210"), false);
    equal(shown.includes("clientId"), false);
    equal(shown.includes(rows.first.clientId), false);
  });

  test("another day has that day's jobs only", () => {
    const rows = twoCrewDays();

    auth.signIn(rows.lead.id);

    equal(crewDay("2026-12-04").jobs.map((job) => job.id), [rows.tomorrow.id]);
    equal(crewDay("2026-12-05").jobs, []);
  });

  test("a person on staff who is in no crew has no crew and no job", () => {
    twoCrewDays();
    signInAs("office-one@example.com", ["staff", "office"]);

    equal(crewDay(DAY), { day: DAY, crewName: null, members: [], jobs: [], done: 0 });
  });

  test("a customer is refused with 403 and nobody signed in with 401", () => {
    twoCrewDays();

    equal(statusOf(() => crewDay(DAY)), 401);

    signInAs("asks@client-one.example", ["client"]);

    equal(statusOf(() => crewDay(DAY)), 403);
  });
});
