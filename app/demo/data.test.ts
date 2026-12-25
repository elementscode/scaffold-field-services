import { test, equal } from "@elements/app";
import * as workJobs from "@elements/work-jobs";
import { JobSource, JobStatus } from "@elements/work-jobs/models";
import { signInFinance, testClient, testCrew, testProperty, testService } from "#app/shared/work/fixtures";
import { recordDemoPlan } from "./data";
import { PLAN_START_WEEK, REFERENCE_MONDAY, addDays, referenceDay, slotWindow } from "./plan";

/*
 * How the generator writes one recurring plan of the demo: the plan with
 * every visit from its first day, 26 weeks before the reference Monday,
 * through eight weeks after that Monday. The demo migration is written from
 * these rows, so the company's finished work of the last months is there
 * only when the visits before the reference Monday are.
 */

/* A Tuesday plan of a crew at a new property, in a window of the plan, from the plan's first week. */
function demoPlan(crewId: string, slot: number, everyWeeks: number) {
  signInFinance();

  const property = testProperty(testClient(`Plan Customer ${crypto.randomUUID().slice(0, 8)}`));

  return recordDemoPlan({
    propertyId: property.id,
    serviceId: testService().id,
    crewId,
    everyWeeks,
    weekday: 2,
    ...slotWindow(slot),
    startsOn: referenceDay(PLAN_START_WEEK, 2),
    priceCents: 7000,
  });
}

/* The days of a plan's visits, the earliest first. */
function daysOf(planId: string): string[] {
  return workJobs
    .listJobs({ planId })
    .map((job) => job.scheduledOn ?? "")
    .sort();
}

test("a recurring plan of the demo", () => {
  test("a weekly plan has a visit every week from its first day through eight weeks after the reference Monday", () => {
    const plan = demoPlan(testCrew().id, 0, 1);
    const days = daysOf(plan.id);
    const first = referenceDay(PLAN_START_WEEK, 2);

    // Tuesday of the weeks -26 to 7: the Tuesday of week 8 is past the last day visits are made through.
    equal(days.length, 34);
    equal(days[0], first);
    equal(days[33], referenceDay(7, 2));
    equal(days, days.map((day, index) => addDays(first, index * 7)));
    equal(days.filter((day) => day < REFERENCE_MONDAY).length, 26);
  });

  test("a plan that comes every two weeks keeps its weeks before and after the reference Monday", () => {
    const plan = demoPlan(testCrew().id, 0, 2);
    const days = daysOf(plan.id);
    const first = referenceDay(PLAN_START_WEEK, 2);

    equal(days.length, 17);
    equal(days, days.map((day, index) => addDays(first, index * 14)));
    equal(days.filter((day) => day < REFERENCE_MONDAY).length, 13);
  });

  test("every visit is the plan's, scheduled, with the plan's crew, window and price", () => {
    const crew = testCrew();
    const plan = demoPlan(crew.id, 1, 1);
    const jobs = workJobs.listJobs({ planId: plan.id });
    const window = slotWindow(1);

    equal(jobs.length, 34);

    for (const job of jobs) {
      equal(
        [job.source, job.status, job.crewId, job.startMinute, job.endMinute, job.priceCents],
        [JobSource.Plan, JobStatus.Scheduled, crew.id, window.startMinute, window.endMinute, 7000],
        String(job.scheduledOn),
      );
    }
  });

  test("on every day, before and after the reference Monday, a crew's visits are in the order their plans were written", () => {
    const crew = testCrew();
    const earlier = demoPlan(crew.id, 0, 1);
    const later = demoPlan(crew.id, 1, 1);
    const rankOf = (planId: string) => new Map(workJobs.listJobs({ planId }).map((job) => [job.scheduledOn, job.boardRank]));
    const first = rankOf(earlier.id);
    const second = rankOf(later.id);

    equal(first.size, 34);
    equal(second.size, 34);

    for (const [day, rank] of first) {
      equal((second.get(day) ?? 0) > rank, true, String(day));
    }
  });
});
