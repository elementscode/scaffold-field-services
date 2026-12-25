import * as accountingInvoices from "@elements/accounting-invoices";
import type { Aging } from "@elements/accounting-invoices/models";
import * as ledger from "@elements/accounting-ledger";
import type { EquationAmounts } from "@elements/accounting-ledger";
import * as workJobs from "@elements/work-jobs";
import { JobStatus } from "@elements/work-jobs/models";
import { dayAfter } from "#app/shared/work/invoicing";

/** One month of the revenue chart, in whole cents. */
export interface MonthRevenue {
  /** "2026-12". */
  month: string;
  totalCents: number;
}

/** One line of the list of things waiting for a person. */
export interface Waiting {
  text: string;
  detail: string;
  href: string;
}

/** What the Today page shows a person with the finance role. */
export interface MoneyFigures {
  outstandingCents: number;
  overdueCents: number;
  overdueInvoices: number;
  revenueCents: number;
  revenueLastMonthCents: number;

  /** What customers paid in the last 30 days, and in how many payments. */
  receivedCents: number;
  payments: number;
  months: MonthRevenue[];
  aging: Aging;

  /** The accounting equation at the end of today: the ledger's assets, liabilities and equity. */
  equation: EquationAmounts;
}

/** The jobs the Today page counts for the office. */
export interface JobFigures {
  /** Today's jobs a crew has not started, in progress, and finished. */
  scheduled: number;
  inProgress: number;
  done: number;

  /** Today's jobs that are not finished and have no crew. */
  noCrew: number;

  /** The jobs with no day yet: the queue of the board. */
  noDay: number;
}

/** The finished jobs no invoice has billed, for a person with the finance role. */
export interface UninvoicedFigures {
  jobs: number;
  amountCents: number;
}

/** Everything the Today page shows. */
export interface TodayData {
  today: string;
  jobs: JobFigures;

  /** The finished jobs with no invoice, or null for a person without the finance role. */
  uninvoiced: UninvoicedFigures | null;

  /** The company's money, or null for a person without the finance role. */
  money: MoneyFigures | null;
  waiting: Waiting[];
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function money(cents: number): string {
  return dollars.format(cents / 100);
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/* The first day of the month a number of months before a day's month. */
function monthsBefore(day: string, months: number): string {
  const [year, month] = day.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1 - months, 1)).toISOString().slice(0, 10);
}

/* The company's money: receivables, revenue, payments and the books. */
function moneyFigures(today: string): MoneyFigures {
  const receivables = accountingInvoices.receivables(today);
  const months = accountingInvoices.invoicedByMonth(monthsBefore(today, 11), today);
  const received = accountingInvoices.paymentsBetween(dayAfter(today, -30), today);

  return {
    outstandingCents: receivables.outstandingCents,
    overdueCents: receivables.overdueCents,
    overdueInvoices: receivables.overdueInvoices,
    revenueCents: months[months.length - 1]?.totalCents ?? 0,
    revenueLastMonthCents: months[months.length - 2]?.totalCents ?? 0,
    receivedCents: received.reduce((sum, payment) => sum + payment.amountCents, 0),
    payments: received.length,
    months: months.map((month) => ({ month: month.month, totalCents: month.totalCents })),
    aging: accountingInvoices.aging(today),
    equation: ledger.equationTotals(today),
  };
}

/* What is waiting for a person with the finance role. */
function waitingFor(figures: MoneyFigures): Waiting[] {
  const waiting: Waiting[] = [];

  if (figures.overdueInvoices > 0) {
    waiting.push({
      text: `${plural(figures.overdueInvoices, "invoice is", "invoices are")} overdue`,
      detail: money(figures.overdueCents),
      href: "/b/invoices?state=overdue",
    });
  }

  return waiting;
}

/* Today's jobs by where they stand, and the jobs with no day. A canceled job is counted nowhere. */
function jobFigures(today: string): JobFigures {
  const jobs = workJobs.listJobs({ fromOn: today, toOn: today });
  const count = (status: JobStatus): number => jobs.filter((job) => job.status === status).length;
  const open = jobs.filter((job) => job.status === JobStatus.Scheduled || job.status === JobStatus.InProgress);

  return {
    scheduled: count(JobStatus.Scheduled),
    inProgress: count(JobStatus.InProgress),
    done: count(JobStatus.Done),
    noCrew: open.filter((job) => job.crewId === null).length,
    noDay: workJobs.listJobs({ status: JobStatus.Unscheduled }).length,
  };
}

/* The finished jobs no invoice has billed, of every customer. */
function uninvoicedFigures(): UninvoicedFigures {
  const totals = workJobs.uninvoicedTotals();

  return { jobs: totals.jobs, amountCents: totals.amountCents };
}

/**
 * The figures of the Today page. The office sees today's jobs by where they
 * stand, the ones with no crew and the jobs with no day. A person with the
 * finance role also sees the finished jobs with no invoice, receivables,
 * revenue, the payments of the last 30 days and the books. The route checks
 * the office role before it calls this.
 *
 * @server
 */
export function todayData(today: string, finance: boolean): TodayData {
  const figures = finance ? moneyFigures(today) : null;

  return {
    today,
    jobs: jobFigures(today),
    uninvoiced: finance ? uninvoicedFigures() : null,
    money: figures,
    waiting: figures ? waitingFor(figures) : [],
  };
}
