import { ForbiddenError, NotFoundError, validate } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import { InvoiceState, invoiceState, printedInvoice } from "@elements/accounting-invoices/models";
import type { Invoice, InvoiceStatus, PrintedInvoice } from "@elements/accounting-invoices/models";
import * as auth from "@elements/auth";
import * as workClients from "@elements/work-clients";
import type { Client } from "@elements/work-clients/models";
import * as workJobs from "@elements/work-jobs";
import { JobStatus, ServiceStatus, isDay } from "@elements/work-jobs/models";
import type { JobRow, Property } from "@elements/work-jobs/models";
import { CLIENT } from "#app/shared/access";
import { dayAfter, today } from "./invoicing";

/*
 * What a customer sees in the portal. Every function here starts from the
 * signed-in user's own customer, so a customer can never be shown another
 * customer's invoice, visit or property.
 */

/**
 * One invoice in the lists of the portal's home page: what a row of a list
 * draws and nothing else of the invoice. It carries no bill-to, no notes,
 * no customer id and no time it was sent.
 */
export interface PortalInvoiceRow {
  /** The id in the link to the invoice's page, /portal/invoices/:id. */
  id: string;

  /** Shown with the app's prefix: INV-1042. */
  number: number;

  /** "2026-12-01", or null. */
  issuedOn: string | null;
  dueOn: string | null;

  /** The day of the payment that brought the balance to zero, or null. */
  paidOn: string | null;

  /** The status and the amounts the invoice's state is worked out from: open, partly paid, overdue or paid. */
  status: InvoiceStatus;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
}

/** What the portal's home page shows. */
export interface PortalData {
  clientName: string;
  contactName: string;
  today: string;
  owedCents: number;
  open: PortalInvoiceRow[];
  paid: PortalInvoiceRow[];
}

/**
 * The customer the signed-in user belongs to. It needs the client role:
 * nobody signed in is refused with 401, and a user without the role, such
 * as a person on staff, with 403. A user with the role and no customer is
 * refused with 403 too.
 *
 * @server
 */
export function portalClient(): Client {
  const user = auth.requireRoles(CLIENT);
  const client = workClients.findClientByUserId(user.id);

  if (!client) {
    throw new ForbiddenError();
  }

  return client;
}

/* The invoices a customer is shown: the ones that were sent. A draft is the company's, and a void one is gone. */
function sentTo(clientId: string, today: string): Invoice[] {
  return accountingInvoices.listInvoices({ clientId, today }).filter((invoice) => {
    const state = invoiceState(invoice, today);

    return state !== InvoiceState.Draft && state !== InvoiceState.Void;
  });
}

/* An invoice as a list of the portal's home page draws it. Each field is named, so a column added to an invoice later
   is not sent to a customer's browser by default. */
function invoiceRowOf(invoice: Invoice): PortalInvoiceRow {
  return {
    id: invoice.id,
    number: invoice.number,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    paidOn: invoice.paidOn,
    status: invoice.status,
    totalCents: invoice.totalCents,
    paidCents: invoice.paidCents,
    balanceCents: invoice.balanceCents,
  };
}

/**
 * The portal's home page for the signed-in customer: what they owe, and
 * their open and paid invoices.
 *
 * @server
 */
export function portalData(today: string): PortalData {
  const client = portalClient();
  const user = auth.requireUser();
  const invoices = sentTo(client.id, today);
  const open = invoices.filter((invoice) => invoice.balanceCents > 0);

  return {
    clientName: client.name,
    contactName: user.name || user.email,
    today,
    owedCents: open.reduce((sum, invoice) => sum + invoice.balanceCents, 0),
    open: open.map(invoiceRowOf),
    paid: invoices.filter((invoice) => invoice.balanceCents === 0).slice(0, 12).map(invoiceRowOf),
  };
}

/**
 * One of the signed-in customer's invoices, as its sheet prints it: the
 * number, the bill-to, the days, the amounts, each line's description,
 * quantity and amounts, and each payment's day, amount and method. An
 * invoice of another customer, a draft and an id that does not exist are
 * all the same 404, so the portal does not say which invoices exist.
 *
 * @server
 */
export function portalInvoice(invoiceId: string, today: string): PrintedInvoice {
  const client = portalClient();
  const found = sentTo(client.id, today).find((invoice) => invoice.id === invoiceId);

  if (!found) {
    throw new NotFoundError();
  }

  return printedInvoice(accountingInvoices.findInvoice(found.id));
}

/**
 * One visit as a customer sees it: when, where, what and how it stands.
 * It carries no price, no instructions of the office, no access note, no
 * crew and no note of the crew.
 */
export interface PortalVisit {
  /** The number the office says aloud: Job 1042. */
  number: number;

  /** "2026-12-03". */
  day: string;

  /** The time window in minutes after midnight, both null for any time of the day. */
  startMinute: number | null;
  endMinute: number | null;
  propertyName: string;
  addressLine1: string;
  serviceName: string;
  status: JobStatus;
}

/** The visits the portal shows a customer. */
export interface PortalVisits {
  /** The visits to come, and one a crew is at now, the soonest first. */
  next: PortalVisit[];

  /** The last 20 finished visits, the newest first. */
  past: PortalVisit[];
}

/** How many finished visits the portal lists. */
const PAST_VISITS = 20;

/** The most jobs one read of a customer's visits to come returns: the most jobsOfClient gives. */
const NEXT_VISITS = 200;

/** The numbers of days ahead the visits to come are read through for a customer with 200 or more of them. */
const NEXT_DAYS = [56, 28, 14, 7, 3, 1, 0];

/* A job as a customer sees it. Each field is named, so a column added to a job later is not shown by default. */
function visitOf(job: JobRow): PortalVisit {
  return {
    number: job.number,
    day: job.scheduledOn ?? "",
    startMinute: job.startMinute,
    endMinute: job.endMinute,
    propertyName: job.propertyName,
    addressLine1: job.addressLine1,
    serviceName: job.serviceName,
    status: job.status,
  };
}

function byDay(a: PortalVisit, b: PortalVisit): number {
  return a.day.localeCompare(b.day) || (a.startMinute ?? 0) - (b.startMinute ?? 0) || a.number - b.number;
}

/**
 * A customer's visits to come and the one a crew is at now. jobsOfClient
 * returns 200 jobs at most, the latest day first. A customer with fewer
 * than 200 visits to come gets every one, however far ahead its day is.
 * For a customer with 200 or more, the read is repeated through a day 8
 * weeks ahead, then 4 weeks, 2 weeks, 1 week, 3 days, tomorrow and today,
 * until it returns fewer than 200: the soonest visits, and never the
 * latest 200 with the soonest left out.
 */
function comingJobs(clientId: string): JobRow[] {
  const statuses = [JobStatus.Scheduled, JobStatus.InProgress];
  let coming = workJobs.jobsOfClient(clientId, { statuses, limit: NEXT_VISITS });

  for (const days of NEXT_DAYS) {
    if (coming.length < NEXT_VISITS) {
      break;
    }

    coming = workJobs.jobsOfClient(clientId, { statuses, toOn: dayAfter(today(), days), limit: NEXT_VISITS });
  }

  return coming;
}

/**
 * The signed-in customer's own visits: the ones to come by day, and the
 * last 20 finished ones. It takes no id, and reads the jobs of the customer
 * the signed-in user belongs to in two reads with a stated most: the
 * visits to come (comingJobs), and the 20 finished jobs of the latest
 * days. Only what those reads returned is sorted here.
 *
 * @server
 */
export function portalVisits(): PortalVisits {
  const client = portalClient();
  const coming = comingJobs(client.id);
  const done = workJobs.jobsOfClient(client.id, { statuses: [JobStatus.Done], limit: PAST_VISITS });

  return {
    next: coming.map(visitOf).sort(byDay),
    past: done.map(visitOf).sort((a, b) => byDay(b, a)),
  };
}

/** A property of the customer, for the form that asks for a visit. */
export interface PortalProperty {
  id: string;
  name: string;

  /** "412 Elm Street, Tampa, FL 33606". */
  address: string;
}

/* A property's address on one line. */
function addressOf(property: Property): string {
  const region = [property.region, property.postalCode].filter((part) => part).join(" ");

  return [property.addressLine1, property.addressLine2, property.city, region].filter((part) => part).join(", ");
}

/**
 * The signed-in customer's own properties that take jobs, by name, without
 * their access notes.
 *
 * @server
 */
export function portalProperties(): PortalProperty[] {
  const client = portalClient();

  return workJobs.propertiesOfClient(client.id).map((property) => {
    return { id: property.id, name: property.name, address: addressOf(property) };
  });
}

/** A service a customer can ask for, with its price. */
export interface PortalService {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
}

/**
 * The services on offer, by name, for the form that asks for a visit. Only
 * a signed-in customer reads them here.
 *
 * @server
 */
export function portalServices(): PortalService[] {
  portalClient();

  return workJobs.listServices(ServiceStatus.Active).map((service) => {
    return {
      id: service.id,
      name: service.name,
      description: service.description,
      priceCents: service.priceCents ?? 0,
    };
  });
}

/** What a customer sends from the portal's form that asks for a visit. */
export interface VisitRequest {
  /** One of the customer's own properties. */
  propertyId: string;

  /** A service on offer. */
  serviceId: string;

  /** The day the customer would like, such as "2026-12-18", or "" for any day. */
  preferredOn: string;

  /** What the customer wants the office to know, up to 4000 characters, or "". */
  note: string;
}

/** The longest note a customer sends with a request. */
export const VISIT_NOTE_LENGTH = 4000;

/* What a field of the form holds when it is text, and "" for anything else. */
function typed(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Asks for a visit, from the portal's form. It starts from the signed-in
 * user's own customer: nobody signed in is refused with 401, and a person
 * with no customer, such as a person on staff, with 403. The property must
 * be one of that customer's own that takes jobs, and another customer's
 * property and an id no property has are refused with the same words. The
 * service must be on offer, the day today or later, and the note at most
 * 4000 characters.
 *
 * The jobs package then makes a job with no day at the service's stored
 * price, after it asks the Request action about the stored property. The
 * note is stored as the job's note, which the office and the job's crew
 * read on the job's page. It is in no email. The call returns nothing.
 *
 * @rpc
 */
export function requestVisit(request: VisitRequest): void {
  const client = portalClient();

  const sent = {
    propertyId: typed(request?.propertyId),
    serviceId: typed(request?.serviceId),
    preferredOn: typed(request?.preferredOn),
    note: typed(request?.note).trim(),
  };

  const own = workJobs.propertiesOfClient(client.id).some((property) => property.id === sent.propertyId);
  const offered = workJobs.listServices(ServiceStatus.Active).some((service) => service.id === sent.serviceId);

  validate(sent, (sent, errors) => {
    if (!own) {
      errors.add("propertyId", "Choose one of your properties.");
    }

    if (!offered) {
      errors.add("serviceId", "Choose a service.");
    }

    if (sent.preferredOn !== "" && (!isDay(sent.preferredOn) || sent.preferredOn < today())) {
      errors.add("preferredOn", "Choose today or a later day, or leave the day empty.");
    }

    if (sent.note.length > VISIT_NOTE_LENGTH) {
      errors.add("note", "Write a note of at most 4000 characters.");
    }
  });

  workJobs.requestJob({
    propertyId: sent.propertyId,
    serviceId: sent.serviceId,
    preferredOn: sent.preferredOn === "" ? undefined : sent.preferredOn,
    note: sent.note === "" ? undefined : sent.note,
  });
}
