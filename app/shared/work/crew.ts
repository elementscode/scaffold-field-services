import { NotFoundError } from "@elements/app";
import type { LiveView, Request, Response } from "@elements/app";
import * as auth from "@elements/auth";
import { hasEveryRole } from "@elements/auth/models";
import * as workJobs from "@elements/work-jobs";
import { JobStatus, localDay } from "@elements/work-jobs/models";
import type { JobRow, LiveJob } from "@elements/work-jobs/models";
import loadJob from "@elements/work-jobs/pages/job";
import type { JobNoteRow } from "@elements/work-jobs/pages/job";
import loadMyDay from "@elements/work-jobs/pages/my-day";
import type { MyDayData } from "@elements/work-jobs/pages/my-day";
import { OFFICE, STAFF } from "#app/shared/access";

/*
 * What a crew member lands on after signing in: their crew and its jobs for
 * one day. The function starts from the signed-in user and reads the crew
 * that user is a member of, so it takes no crew id and a crew member is
 * never shown another crew's day.
 */

/**
 * One job of a crew's day as the crew reads it: when, where, what and how
 * it stands. It carries no price and no customer id.
 */
export interface CrewJob {
  id: string;

  /** The number the office says aloud: Job 1042. */
  number: number;
  status: JobStatus;

  /** The time window in minutes after midnight, both null for any time of the day. */
  startMinute: number | null;
  endMinute: number | null;
  propertyName: string;
  addressLine1: string;
  city: string | null;
  serviceName: string;

  /** What the office tells the crew, or null. */
  instructions: string | null;
}

/** A crew's day. */
export interface CrewDay {
  /** "2026-12-03". */
  day: string;

  /** The crew the signed-in person is a member of, or null for a person in no crew. */
  crewName: string | null;

  /** The names of the crew's members, the lead first. */
  members: string[];

  /** The day's jobs in the order the office gave them. A canceled job is left out. */
  jobs: CrewJob[];

  /** How many of the jobs are finished. */
  done: number;
}

/* A job as its crew reads it. Each field is named, so the price and the customer never leave with it. */
function crewJobOf(job: JobRow): CrewJob {
  return {
    id: job.id,
    number: job.number,
    status: job.status,
    startMinute: job.startMinute,
    endMinute: job.endMinute,
    propertyName: job.propertyName,
    addressLine1: job.addressLine1,
    city: job.city,
    serviceName: job.serviceName,
    instructions: job.instructions,
  };
}

/**
 * The signed-in person's crew and its jobs for a day. It needs the staff
 * role. A person in no crew, such as a person of the office, has no crew
 * name and no job.
 *
 * @server
 */
export function crewDay(day: string): CrewDay {
  const user = auth.requireRoles(STAFF);
  const crew = workJobs.crewOfUser(user.id);

  if (crew === null) {
    return { day, crewName: null, members: [], jobs: [], done: 0 };
  }

  const names = new Map(auth.listUsers().map((each) => [each.id, each.name || each.email]));
  const members = [...crew.members].sort((a, b) => Number(b.isLead) - Number(a.isLead));

  const jobs = workJobs
    .listJobs({ crewId: crew.id, fromOn: day, toOn: day })
    .filter((job) => job.status !== JobStatus.Canceled)
    .sort((a, b) => a.boardRank - b.boardRank || a.number - b.number);

  return {
    day,
    crewName: crew.name,
    members: members.map((member) => names.get(member.userId) ?? ""),
    jobs: jobs.map(crewJobOf),
    done: jobs.filter((job) => job.status === JobStatus.Done).length,
  };
}

/**
 * A day with no crew and no job, as the jobs package's page of a crew's day
 * draws it. The crew's page shows it to a crew member who is in no crew yet.
 */
export function emptyCrewDay(): MyDayData {
  return {
    title: "My Day",
    day: localDay(new Date()),
    crewName: null,
    clients: [],
    jobs: null,
    canWork: false,
  };
}

/**
 * True when the signed-in person has a crew's day to read from the jobs
 * package: a member of a crew, and a person of the office, whom the package
 * shows a day with no job. It needs the staff role. A crew member who is in
 * no crew yet has none, and the crew's page shows them emptyCrewDay()
 * without asking the package.
 *
 * @server
 */
export function hasCrewDay(): boolean {
  const user = auth.requireRoles(STAFF);

  return hasEveryRole(user.roles, OFFICE) || workJobs.crewOfUser(user.id) !== null;
}

/**
 * What the crew's page, /crew, shows: the day of the signed-in person's own
 * crew from the jobs package's page, kept current. The crew is read on the
 * server from the signed-in person, and nothing in the request names one.
 *
 * @server
 */
export function crewDayPage(req: Request, res: Response): MyDayData {
  return hasCrewDay() ? loadMyDay(req, res) : emptyCrewDay();
}

/**
 * One note of a job as the crew's page draws it: its words, when it was
 * written and its author's name. It carries no id of its author.
 */
export interface CrewNote {
  id: string;
  createdAt: Date;
  body: string;

  /** The author's name, or "" when nobody is named. */
  author: string;
}

/* A note as the crew's page draws it. Each field is named, so the id of its author never leaves with it. */
function crewNoteOf(note: JobNoteRow): CrewNote {
  return { id: note.id, createdAt: note.createdAt, body: note.body, author: note.author };
}

/**
 * One job as its crew's page draws it. Each field is named, so the price,
 * the invoice and the plan never leave with it.
 */
export interface CrewJobData {
  /** "Job 1042". */
  title: string;

  /** The job, kept current: its status changes here when it is started, finished or moved. A canceled job is not in it. */
  live: LiveView<LiveJob>;

  /**
   * Whether the person reads the job only as a member of its crew, as the
   * jobs package's page decided it. The live job then holds the job only
   * while it is that crew's, and the page opens the crew's day when the
   * office gives the job to another crew. For a person of the office it is
   * false, and a live job with no row is a canceled job.
   */
  ownCrewOnly: boolean;

  /** The customer's name. */
  clientName: string;

  /** The job's notes, the oldest first, each with its author's name. */
  notes: CrewNote[];

  /** Whether the person may start and finish the job and add a note. */
  canWork: boolean;
}

/**
 * The job a crew member may open, by the id of the address. It needs the
 * staff role. A crew member opens a job only when the job has a crew and it
 * is the crew they are a member of. A person of the office opens any job.
 * An id that is not the text of an id, an id no job has and a job of
 * another crew are one NotFoundError with no words, so the answer does not
 * say which jobs exist.
 *
 * @server
 */
export function crewJobFor(id: unknown): JobRow {
  const user = auth.requireRoles(STAFF);
  let job: JobRow;

  try {
    job = workJobs.findJob(typeof id === "string" ? id : "");
  } catch (err) {
    if (err instanceof NotFoundError) {
      throw new NotFoundError();
    }

    throw err;
  }

  if (hasEveryRole(user.roles, OFFICE)) {
    return job;
  }

  const crew = workJobs.crewOfUser(user.id);

  if (job.crewId === null || crew === null || job.crewId !== crew.id) {
    throw new NotFoundError();
  }

  return job;
}

/**
 * What the page of one job under /crew shows. crewJobFor decides who may
 * open the job before the jobs package's page is asked for it.
 *
 * @server
 */
export function crewJobPage(req: Request, res: Response): CrewJobData {
  crewJobFor(req.params?.id);

  const data = loadJob(req, res);

  return {
    title: data.title,
    live: data.live,
    ownCrewOnly: data.ownCrewOnly,
    clientName: data.clientName,
    notes: data.notes.map(crewNoteOf),
    canWork: data.canWork,
  };
}
