/**
 * This test commits for real, because it runs five transactions at once on
 * five connections: inside a test's own transaction there is one
 * connection, and the five requests would run one after the other. It
 * writes rows of its own, removes what it wrote, and checks that none is
 * left.
 *
 * @test tx=false
 */
import { ForbiddenError, test, equal, db } from "@elements/app";
import * as auth from "@elements/auth";
import * as workJobs from "@elements/work-jobs";
import { JobSource, JobStatus } from "@elements/work-jobs/models";
import { OPEN_REQUESTS } from "#app/shared/guard";
import { requestVisit } from "./portal";

/* What one call came to: what it returned, or the error it threw. */
interface Outcome<T> {
  value: T | null;
  error: unknown;
}

/* One call as a promise that keeps its error. It is marked async, so the
   build does not wait for it at the call and five of them run at once. */
async function attempt<T>(run: () => T | Promise<T>): Promise<Outcome<T>> {
  try {
    return { value: await run(), error: null };
  } catch (error) {
    return { value: null, error };
  }
}

/* A committed customer with a user of the client role, a property and a service on offer. */
function customer() {
  const tag = crypto.randomUUID().slice(0, 8);
  const user = auth.createUser({ email: `asks-${tag}@requestrace.test`, name: "Asks Often", roles: ["client"] });

  const client = db.query<{ id: string }>`
    insert into workClients.clients (
      name,
      defaultRateCents,
      paymentTermsDays,
      lifecycle,
      userId
    ) values (
      ${`Request Race ${tag}`},
      0,
      30,
      'customer',
      ${user.id}
    )
    returning id
  `.firstOrThrow();

  const property = workJobs.recordProperty({ clientId: client.id, name: "Home", addressLine1: "412 Elm Street" });
  const service = workJobs.recordService({ name: `Mowing ${tag}`, priceCents: 6500, durationMinutes: 45 });

  return { user, clientId: client.id, property, service };
}

/* Removes what the test committed: the customer's jobs with their notes, the property, the service, the customer and
   the user. */
function cleanUp(made: ReturnType<typeof customer>): void {
  auth.signOut();

  db.query`
    delete from workJobs.jobNotes
    where jobId in (
      select j.id
      from workJobs.jobs j
      where j.clientId = ${made.clientId}
    )
  `;

  db.query`
    delete from workJobs.jobs
    where clientId = ${made.clientId}
  `;

  db.query`
    delete from workJobs.properties
    where id = ${made.property.id}
  `;

  db.query`
    delete from workJobs.services
    where id = ${made.service.id}
  `;

  db.query`
    delete from workClients.clients
    where id = ${made.clientId}
  `;

  db.query`
    delete from auth.users
    where id = ${made.user.id}
  `;
}

/* How many rows of the test are stored. */
function left(made: ReturnType<typeof customer>): number {
  return db.query<{ rows: number }>`
    select (
      (select count(*) from workJobs.jobs where clientId = ${made.clientId})
      + (select count(*) from workJobs.properties where id = ${made.property.id})
      + (select count(*) from workJobs.services where id = ${made.service.id})
      + (select count(*) from workClients.clients where id = ${made.clientId})
      + (select count(*) from auth.users where id = ${made.user.id})
    )::int as rows
  `.firstOrThrow().rows;
}

/* The customer's requests that wait for a day. */
function waiting(clientId: string) {
  return workJobs
    .listJobs({ clientId, status: JobStatus.Unscheduled })
    .filter((job) => job.source === JobSource.Request);
}

test("a customer's requests sent at once", () => {
  test("a customer with 9 requests waiting sends 5 at once through the portal's form: 1 is stored, 4 are refused, and 10 wait", async () => {
    const made = customer();
    const form = { propertyId: made.property.id, serviceId: made.service.id, preferredOn: "" };

    try {
      auth.signIn(made.user.id);

      for (let each = 1; each < OPEN_REQUESTS; each += 1) {
        requestVisit({ ...form, note: `Request ${each}` });
      }

      equal(OPEN_REQUESTS, 10);
      equal(waiting(made.clientId).length, 9);

      const calls = [1, 2, 3, 4, 5].map((n) => attempt(() => requestVisit({ ...form, note: `At once ${n}` })));
      const outcomes = await Promise.all(calls);
      const stored = waiting(made.clientId);
      const notes = stored.flatMap((job) => workJobs.listJobNotes(job.id)).map((note) => note.body);

      equal(outcomes.filter((outcome) => outcome.error === null).length, 1, "one request is stored");
      equal(outcomes.filter((outcome) => outcome.error instanceof ForbiddenError).length, 4, "four are refused with 403");
      equal(stored.length, 10, "the customer ends with 10 requests");
      equal(notes.length, 10, "each stored request has its note, and no refused one left a note");
      equal(notes.filter((body) => body.startsWith("At once")).length, 1);

      // The next one is refused too, through the form and through the package.
      equal((await attempt(() => requestVisit({ ...form, note: "One more" }))).error instanceof ForbiddenError, true);
      equal((await attempt(() => workJobs.requestJob({ propertyId: made.property.id, serviceId: made.service.id }))).error instanceof ForbiddenError, true);
      equal(waiting(made.clientId).length, 10);
    } finally {
      cleanUp(made);
    }

    equal(left(made), 0, "the test removed every row it committed");
  });
});
