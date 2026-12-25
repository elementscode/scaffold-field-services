import { Request, Response, test, equal, throws } from "@elements/app";
import * as auth from "@elements/auth";
import * as workJobs from "@elements/work-jobs";
import { localDay } from "@elements/work-jobs/models";
import { crewJobPage } from "#app/shared/work/crew";
import type { CrewJobData } from "#app/shared/work/crew";
import {
  signInAs,
  signInFinance,
  testClient,
  testCrew,
  testJob,
  testProperty,
  testService,
  testUser,
} from "#app/shared/work/fixtures";
import html from "./template";

/*
 * The crew's page of one job, /crew/jobs/:id, when its live job holds no
 * row. For a person of the office that is a canceled job. For a crew member
 * it is also a job the office gave to another crew, and the page then opens
 * the crew's day and never says the job was canceled.
 */

const CANCELED = "This job was canceled.";

const RESPONSE = {} as Response;

/* A request for the crew's page of a job. */
function request(id: string): Request {
  return { url: `/crew/jobs/${id}`, headers: {}, query: {}, params: { id } } as unknown as Request;
}

/* The page as the server sends it. */
function pageOf(data: CrewJobData): string {
  return new html({ data }).toHtml();
}

/*
 * A crew member in the first of two crews, a job of that crew today and a
 * canceled job. Signs in as nobody.
 */
function crewAndJobs() {
  signInFinance();

  const member = testUser({ email: `member-${crypto.randomUUID()}@crew.example`, name: "Olive One", roles: ["staff"] });
  const crewOne = testCrew([member.id]);
  const crewTwo = testCrew();
  const property = testProperty(testClient("Quay Street Holdings"));
  const mowing = testService();
  const day = localDay(new Date());
  const mine = testJob(property, { scheduledOn: day, crewId: crewOne.id, service: mowing });
  const canceled = testJob(property, { scheduledOn: day, crewId: crewOne.id, service: mowing });

  workJobs.cancelJob(canceled.id);
  auth.signOut();

  return { member, crewOne, crewTwo, mine, canceled };
}

test("the crew's page of a job whose live job holds no row", () => {
  test("a crew member reads a job only as a member of its crew, and a person of the office reads it whatever its crew is", () => {
    const rows = crewAndJobs();

    auth.signIn(rows.member.id);

    const own = crewJobPage(request(rows.mine.id), RESPONSE);

    signInAs("office-one@example.com", ["staff", "office"]);

    const office = crewJobPage(request(rows.mine.id), RESPONSE);

    equal([own.ownCrewOnly, office.ownCrewOnly], [true, false]);
    equal([own.live.partition, office.live.partition], [{ id: rows.mine.id, crewId: rows.crewOne.id }, { id: rows.mine.id }]);
  });

  test("with its row the page draws the job with Start and the note form, and no word of a canceled job", () => {
    const rows = crewAndJobs();

    auth.signIn(rows.member.id);

    const page = pageOf(crewJobPage(request(rows.mine.id), RESPONSE));

    equal(page.includes(CANCELED), false);
    equal(page.includes("Start"), true);
    equal(page.includes("Add note"), true);
  });

  test("a crew member's page with no row draws no word of a canceled job, no Start and no note form", () => {
    const rows = crewAndJobs();

    auth.signIn(rows.member.id);

    const own = crewJobPage(request(rows.mine.id), RESPONSE);

    // A view that holds no row: the office's view of a canceled job.
    signInAs("office-one@example.com", ["staff", "office"]);

    const empty = workJobs.jobView(rows.canceled.id);

    equal(empty.toArray(), []);

    const page = pageOf({ ...own, live: empty });

    equal(page.includes(CANCELED), false);
    equal(page.toLowerCase().includes("canceled"), false);
    equal(page.includes("Start"), false);
    equal(page.includes("Add note"), false);
  });

  test("a person of the office's page with no row says the job was canceled", () => {
    const rows = crewAndJobs();

    signInAs("office-one@example.com", ["staff", "office"]);

    const office = crewJobPage(request(rows.canceled.id), RESPONSE);

    equal(office.ownCrewOnly, false);
    equal(office.live.toArray(), []);

    const page = pageOf(office);

    equal(page.includes(CANCELED), true);
    equal(page.includes("Start"), false);
  });

  test("after the office gives the job to another crew, the crew member's address of the job is a 404", () => {
    const rows = crewAndJobs();

    signInAs("office-one@example.com", ["staff", "office"]);
    workJobs.scheduleJob(rows.mine.id, { crewId: rows.crewTwo.id });
    auth.signIn(rows.member.id);

    const error = throws(() => crewJobPage(request(rows.mine.id), RESPONSE)) as Error & { statusCode?: number };

    equal(error.statusCode, 404);
  });
});
