import * as accountingInvoices from "@elements/accounting-invoices";
import type { BillTo, InvoiceWithLines, NewLine } from "@elements/accounting-invoices/models";
import * as workClients from "@elements/work-clients";
import type { Client } from "@elements/work-clients/models";
import * as workJobs from "@elements/work-jobs";
import type { UninvoicedLine } from "@elements/work-jobs/models";

/*
 * Where the three packages of the work meet. The jobs package knows visits
 * and not invoices, the invoices package knows invoices and not visits, and
 * neither knows a customer's address. These functions connect them, and
 * setup/packages.ts passes them as hooks.
 */

/** The name and address an invoice to a customer is sent to. */
export function billToOf(client: Client): BillTo {
  return {
    name: client.name,
    email: client.billingEmail,
    line1: client.addressLine1,
    line2: client.addressLine2,
    city: client.city,
    region: client.region,
    postalCode: client.postalCode,
    country: client.country,
  };
}

/** The day a number of days after a day, as "2026-12-14". */
export function dayAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** Today's date on the server's clock, as "2026-12-14". @server */
export function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${now.getFullYear()}-${month}-${day}`;
}

/* "Dec 3" for "2026-12-03". */
function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * What an invoice line says for a finished job: the service, the property's
 * street and the day, such as "Mowing, 412 Elm Street, Dec 3". A property
 * with no street is named.
 */
export function lineDescription(line: Pick<UninvoicedLine, "serviceName" | "propertyName" | "addressLine1" | "scheduledOn">): string {
  const place = line.addressLine1.trim() === "" ? line.propertyName : line.addressLine1;

  return `${line.serviceName}, ${place}, ${shortDay(line.scheduledOn)}`;
}

/** An invoice line for a finished job: one visit at the job's stored price, pointing at the job. */
export function invoiceLineFor(line: UninvoicedLine): NewLine {
  return {
    description: lineDescription(line),
    quantity: 1,
    unitPriceCents: line.amountCents,
    source: "job",
    sourceId: line.jobId,
  };
}

/**
 * The id of the invoice that bills a job, from the invoice line stored on
 * the job, or null when no invoice of the job's customer has the line. The
 * job's page asks it for a person with the finance role, to link the
 * invoice. It reads the invoices of the job's own customer and no other.
 * The caller checks the role first.
 *
 * @server
 */
export function invoiceOfJobLine(jobId: string, invoiceLineId: string): string | null {
  const job = workJobs.findJob(jobId);

  for (const invoice of accountingInvoices.listInvoices({ clientId: job.clientId })) {
    const lines = accountingInvoices.findInvoice(invoice.id).lines;

    if (lines.some((line) => line.id === invoiceLineId)) {
      return invoice.id;
    }
  }

  return null;
}

/**
 * Makes a draft invoice for a customer from its finished jobs: one line for
 * each job, at the price stored on the job. Each job is then marked with
 * the line that bills it, so it cannot be billed again. The draft is due
 * the customer's payment terms after the day it is made. The caller runs it
 * inside a database transaction, so a job that was billed in the meantime
 * leaves no invoice behind.
 *
 * @server
 */
export function createInvoiceFromJobs(clientId: string, lines: UninvoicedLine[], madeOn: string = today()): InvoiceWithLines {
  const client = workClients.findClient(clientId);

  const invoice = accountingInvoices.createInvoice({
    clientId,
    billTo: billToOf(client),
    lines: lines.map(invoiceLineFor),
    dueOn: dayAfter(madeOn, client.paymentTermsDays),
  });

  for (let index = 0; index < lines.length; index += 1) {
    workJobs.markInvoiced([lines[index].jobId], invoice.lines[index].id);
  }

  return invoice;
}
