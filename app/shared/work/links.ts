/*
 * The addresses the pages of the jobs link to. Each is a route of
 * app/routes.ts, and each page's template under app/pages/work passes the
 * ones the package's page asks for as its `links`.
 */

/** The board. */
export const BOARD = "/b/board";

/** The list of every job. */
export const JOBS = "/b/jobs";

/** The list of every property. */
export const PROPERTIES = "/b/properties";

/** The finished jobs that wait for an invoice. */
export const UNINVOICED = "/b/uninvoiced";

/** The crew's day, where a crew member lands. */
export const CREW_DAY = "/crew";

/** The page of one job, for the office. */
export function jobHref(id: string): string {
  return `${JOBS}/${id}`;
}

/** The page of one job, for its crew. */
export function crewJobHref(id: string): string {
  return `${CREW_DAY}/jobs/${id}`;
}

/** The page of one property. */
export function propertyHref(id: string): string {
  return `${PROPERTIES}/${id}`;
}

/** The page of one customer. */
export function customerHref(id: string): string {
  return `/b/customers/${id}`;
}

/** The page of one invoice. */
export function invoiceHref(id: string): string {
  return `/b/invoices/${id}`;
}

/** The board on a day such as "2026-06-01". */
export function boardHref(day: string): string {
  return `${BOARD}?day=${day}`;
}

/** The jobs of one day that stand at a status: "/b/jobs?status=done&from=2026-06-01&to=2026-06-01". */
export function jobsOnHref(day: string, status: string): string {
  return `${JOBS}?status=${status}&from=${day}&to=${day}`;
}
