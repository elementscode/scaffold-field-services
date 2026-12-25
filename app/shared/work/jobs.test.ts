import { test, equal, throws } from "@elements/app";
import * as auth from "@elements/auth";
import * as workJobs from "@elements/work-jobs";
import { JobSource, JobStatus, WorkJobsAction } from "@elements/work-jobs/models";
import type { WorkJobsRequest } from "@elements/work-jobs/models";
import { authorizeWorkJobs } from "#app/shared/guard";
import {
  signInAs,
  signInFinance,
  testClient,
  testCrew,
  testJob,
  testProperty,
  testService,
  testUser,
} from "./fixtures";

/*
 * Who may do what with the jobs. The first tests call the hook of
 * app/shared/guard.ts with what the jobs package would pass it. The last
 * ones go through the package's own functions as a crew member and as a
 * customer, so the hook is asked about the stored record.
 */

const EVERY_ACTION = [
  WorkJobsAction.Read,
  WorkJobsAction.ManageJobs,
  WorkJobsAction.Schedule,
  WorkJobsAction.Work,
  WorkJobsAction.Request,
  WorkJobsAction.ManageProperties,
  WorkJobsAction.ManageServices,
  WorkJobsAction.ManageCrews,
  WorkJobsAction.ManagePlans,
  WorkJobsAction.Bill,
];

const CREW_A = "00000000-0000-7000-8000-00000000000a";
const CREW_B = "00000000-0000-7000-8000-00000000000b";
const CLIENT_X = "00000000-0000-7000-8000-0000000000c1";

/* What the package tells the hook, with every field null that is not given. */
function about(userId: string, given: Partial<WorkJobsRequest> = {}): WorkJobsRequest {
  return {
    userId,
    userCrewId: null,
    clientId: null,
    propertyId: null,
    crewId: null,
    status: null,
    change: null,
    ...given,
  };
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

/* The actions the hook allows a person, asked about a job of crew A as a member of crew A. */
function allowedTo(userId: string): WorkJobsAction[] {
  return EVERY_ACTION.filter((action) => {
    try {
      return authorizeWorkJobs(action, about(userId, { crewId: CREW_A, userCrewId: CREW_A, clientId: CLIENT_X })) === true;
    } catch {
      return false;
    }
  });
}

test("who may do what with the jobs", () => {
  test("nobody signed in is refused every action with 401", () => {
    for (const action of EVERY_ACTION) {
      equal(statusOf(() => authorizeWorkJobs(action, about(""))), 401, String(action));
    }
  });

  test("a crew member reads the jobs and works a job of their own crew, and nothing else", () => {
    const userId = signInAs("crew-one@example.com", ["staff"]);

    equal(allowedTo(userId), [WorkJobsAction.Read, WorkJobsAction.Work]);
    equal(statusOf(() => authorizeWorkJobs(WorkJobsAction.Schedule, about(userId))), 403);
    equal(statusOf(() => authorizeWorkJobs(WorkJobsAction.Bill, about(userId))), 403);
  });

  test("the office adds, changes and schedules jobs, properties and plans, and works any job", () => {
    const userId = signInAs("office-one@example.com", ["staff", "office"]);

    equal(allowedTo(userId), [
      WorkJobsAction.Read,
      WorkJobsAction.ManageJobs,
      WorkJobsAction.Schedule,
      WorkJobsAction.Work,
      WorkJobsAction.ManageProperties,
      WorkJobsAction.ManagePlans,
    ]);

    // The office works a job of any crew and a job with no crew.
    equal(authorizeWorkJobs(WorkJobsAction.Work, about(userId, { crewId: CREW_B })), true);
    equal(authorizeWorkJobs(WorkJobsAction.Work, about(userId)), true);
    equal(statusOf(() => authorizeWorkJobs(WorkJobsAction.ManageServices, about(userId))), 403);
    equal(statusOf(() => authorizeWorkJobs(WorkJobsAction.ManageCrews, about(userId))), 403);
  });

  test("finance sees prices and makes the invoice, and without the office role changes no job", () => {
    const userId = signInAs("finance-one@example.com", ["staff", "finance"]);

    equal(allowedTo(userId), [WorkJobsAction.Read, WorkJobsAction.Work, WorkJobsAction.Bill]);
    equal(authorizeWorkJobs(WorkJobsAction.Work, about(userId, { crewId: CREW_B, userCrewId: CREW_A })), false);
  });

  test("the price list and the crews are the owner's", () => {
    const userId = signInAs("owner-one@example.com", ["staff", "owner"]);

    equal(authorizeWorkJobs(WorkJobsAction.ManageServices, about(userId)), true);
    equal(authorizeWorkJobs(WorkJobsAction.ManageCrews, about(userId)), true);
    equal(statusOf(() => authorizeWorkJobs(WorkJobsAction.ManageJobs, about(userId))), 403);
  });

  test("a role without the staff role opens nothing of the business", () => {
    const userId = signInAs("no-staff@example.com", ["office", "finance", "owner"]);

    equal(allowedTo(userId), []);
  });

  test("a crew member works a job only when the job has a crew and it is their own", () => {
    const userId = signInAs("crew-one@example.com", ["staff"]);
    const work = (given: Partial<WorkJobsRequest>): boolean => authorizeWorkJobs(WorkJobsAction.Work, about(userId, given));

    equal(work({ crewId: CREW_A, userCrewId: CREW_A }), true);
    equal(work({ crewId: CREW_B, userCrewId: CREW_A }), false);

    // A job with no crew, and a person in no crew: two nulls are never a match.
    equal(work({ crewId: null, userCrewId: CREW_A }), false);
    equal(work({ crewId: CREW_A, userCrewId: null }), false);
    equal(work({ crewId: null, userCrewId: null }), false);
  });

  test("a crew member reads a job or a day only when it has a crew and it is their own, and the office reads everything", () => {
    const userId = signInAs("crew-one@example.com", ["staff"]);
    const read = (given: Partial<WorkJobsRequest>): boolean => authorizeWorkJobs(WorkJobsAction.Read, about(userId, given));

    equal(read({ crewId: CREW_A, userCrewId: CREW_A }), true);
    equal(read({ crewId: CREW_B, userCrewId: CREW_A }), false);

    // The board and the lists name no crew, and a job can have none: two nulls are never a match.
    equal(read({ crewId: null, userCrewId: CREW_A }), false);
    equal(read({ crewId: CREW_A, userCrewId: null }), false);
    equal(read({ crewId: null, userCrewId: null }), false);
    equal(read({ clientId: CLIENT_X, userCrewId: CREW_A }), false);

    // Finance without the office role is a crew member here.
    const financeId = signInAs("finance-one@example.com", ["staff", "finance"]);

    equal(authorizeWorkJobs(WorkJobsAction.Read, about(financeId)), false);

    const officeId = signInAs("office-one@example.com", ["staff", "office"]);

    equal(authorizeWorkJobs(WorkJobsAction.Read, about(officeId)), true);
    equal(authorizeWorkJobs(WorkJobsAction.Read, about(officeId, { crewId: CREW_B, userCrewId: CREW_A })), true);
  });

  test("a customer asks for a visit at a property of their own customer only", () => {
    signInFinance();

    const user = testUser({ email: "asks@client-one.example", name: "Asks", roles: ["client"] });
    const mine = testClient("Client One", user.id);
    const theirs = testClient("Client Two");

    auth.signIn(user.id);

    const request = (clientId: string | null): boolean => authorizeWorkJobs(WorkJobsAction.Request, about(user.id, { clientId }));

    equal(request(mine.id), true);
    equal(request(theirs.id), false);
    equal(request(null), false);
    equal(allowedTo(user.id), []);

    for (const action of EVERY_ACTION.filter((each) => each !== WorkJobsAction.Request)) {
      equal(statusOf(() => authorizeWorkJobs(action, about(user.id, { clientId: mine.id }))), 403, String(action));
    }
  });

  test("a user with the client role and no customer asks for no visit, and staff ask for none", () => {
    signInFinance();

    const client = testClient("Client One");
    const user = testUser({ email: "nobody@client-none.example", name: "Nobody", roles: ["client"] });

    auth.signIn(user.id);

    equal(authorizeWorkJobs(WorkJobsAction.Request, about(user.id, { clientId: client.id })), false);
    equal(authorizeWorkJobs(WorkJobsAction.Request, about(user.id)), false);

    const staffId = signInAs("office-one@example.com", ["staff", "office"]);

    equal(statusOf(() => authorizeWorkJobs(WorkJobsAction.Request, about(staffId, { clientId: client.id }))), 403);
  });
});

/* Two crews with one member each, and a scheduled job for each crew at one property. */
function twoCrews() {
  signInFinance();

  const one = testUser({ email: "crew-one@example.com", name: "One", roles: ["staff"] });
  const two = testUser({ email: "crew-two@example.com", name: "Two", roles: ["staff"] });
  const property = testProperty(testClient("Quay Street Holdings"));
  const crewOne = testCrew([one.id]);
  const crewTwo = testCrew([two.id]);

  return {
    one,
    two,
    mine: testJob(property, { crewId: crewOne.id }),
    theirs: testJob(property, { crewId: crewTwo.id }),
    unassigned: testJob(property),
  };
}

test("the jobs package asks about the stored job", () => {
  test("a crew member starts, notes and finishes a job of their own crew, and is given no price", () => {
    const jobs = twoCrews();

    auth.signIn(jobs.one.id);

    equal(workJobs.startJob(jobs.mine.id).status, JobStatus.InProgress);
    equal(workJobs.addJobNote(jobs.mine.id, "Gate was open.").userId, jobs.one.id);

    const finished = workJobs.finishJob(jobs.mine.id, "Bagged the clippings.");

    equal(finished.status, JobStatus.Done);
    equal(finished.priceCents, null);
  });

  test("a crew member is refused another crew's job and a job with no crew, and the jobs stay as they were", () => {
    const jobs = twoCrews();

    auth.signIn(jobs.one.id);

    equal(statusOf(() => workJobs.startJob(jobs.theirs.id)), 403);
    equal(statusOf(() => workJobs.addJobNote(jobs.theirs.id, "Not mine.")), 403);
    equal(statusOf(() => workJobs.finishJob(jobs.theirs.id)), 403);
    equal(statusOf(() => workJobs.startJob(jobs.unassigned.id)), 403);
    equal(workJobs.findJob(jobs.theirs.id).status, JobStatus.Scheduled);
    equal(workJobs.listJobNotes(jobs.theirs.id), []);
  });

  test("a crew member moves no job, cancels none and changes none", () => {
    const jobs = twoCrews();

    auth.signIn(jobs.one.id);

    equal(statusOf(() => workJobs.scheduleJob(jobs.mine.id, { scheduledOn: "2026-12-04" })), 403);
    equal(statusOf(() => workJobs.cancelJob(jobs.mine.id)), 403);
    equal(statusOf(() => workJobs.saveJob({ id: jobs.mine.id, instructions: "Mine now." })), 403);
    equal(workJobs.findJob(jobs.mine.id).scheduledOn, "2026-12-03");
  });

  test("a person on staff who is in no crew works no job", () => {
    const jobs = twoCrews();

    signInAs("crew-none@example.com", ["staff"]);

    equal(statusOf(() => workJobs.startJob(jobs.mine.id)), 403);
    equal(statusOf(() => workJobs.startJob(jobs.unassigned.id)), 403);
  });

  test("a customer's request is a job with no day at their own property, and another customer's property is refused", () => {
    signInFinance();

    const user = testUser({ email: "asks@client-one.example", name: "Asks", roles: ["client"] });
    const mine = testProperty(testClient("Client One", user.id));
    const theirs = testProperty(testClient("Client Two"), "9 Heron Lane");
    const service = testService("Yard cleanup", 28000);

    auth.signIn(user.id);

    const asked = workJobs.requestJob({
      propertyId: mine.id,
      serviceId: service.id,
      preferredOn: "2026-12-18",
      note: "Before the holidays, please.",
    });

    equal(asked.status, JobStatus.Unscheduled);
    equal(asked.source, JobSource.Request);
    equal(asked.preferredOn, "2026-12-18");
    equal(asked.priceCents, null);
    equal(workJobs.findJob(asked.id).clientId, mine.clientId);

    const before = workJobs.jobsOfClient(theirs.clientId).length;

    equal(statusOf(() => workJobs.requestJob({ propertyId: theirs.id, serviceId: service.id })), 403);
    equal(workJobs.jobsOfClient(theirs.clientId).length, before);
  });
});
