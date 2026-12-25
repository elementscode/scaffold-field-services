import config from "#config";
import * as accountingInvoices from "@elements/accounting-invoices";
import { invoiceNumber, invoiceState } from "@elements/accounting-invoices/models";
import * as workClients from "@elements/work-clients";
import type { Client, ClientAmounts, ClientSection, Words } from "@elements/work-clients/models";
import { isFinance } from "#app/shared/guard";
import { today } from "./invoicing";

/*
 * What the clients package shows about a customer that it does not hold
 * itself: what the customer owes and its invoices come from the invoices
 * package.
 */

/**
 * The words the pages of the clients package say in this app: "Customers"
 * and "Contacts", with the menu's area over each title. Each page under app/pages/clients passes them to the
 * package's load.
 */
export const CUSTOMER_WORDS: Words = {
  area: "Customers",
  client: "customer",
  clients: "customers",
  contact: "contact",
  contacts: "contacts",
};

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function money(cents: number): string {
  return dollars.format(cents / 100);
}

/* "Dec 14, 2026" for "2026-12-14", and a dash for no day. */
function dayLabel(day: string | null): string {
  if (day === null) {
    return "–";
  }

  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/* A status label as a person reads it: "Partly paid" for "partlyPaid". */
function words(label: string): string {
  const spaced = label.replace(/([A-Z])/g, " $1").toLowerCase();

  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * What each customer owes on invoices, for the customers list and a
 * customer's page. Only a person with the finance role sees amounts: for
 * anyone else no customer has a row, and the pages show a dash.
 *
 * @server
 */
export function clientAmounts(clientId?: string): ClientAmounts[] {
  if (!isFinance()) {
    return [];
  }

  const amounts = new Map<string, ClientAmounts>();

  const of = (id: string): ClientAmounts => {
    const found = amounts.get(id) ?? { clientId: id, owedCents: 0, unbilledCents: 0 };

    amounts.set(id, found);

    return found;
  };

  // Every customer has a row, so a customer that owes nothing shows $0.00.
  for (const client of workClients.listClients()) {
    of(client.id);
  }

  for (const owed of accountingInvoices.owedByClient(today())) {
    of(owed.clientId).owedCents = owed.owedCents;
  }

  if (clientId !== undefined) {
    return [of(clientId)];
  }

  return [...amounts.values()];
}

/**
 * The sections of a customer's page: its invoices, for a person with the
 * finance role. Each link is a route of app/routes.ts.
 *
 * @server
 */
export function clientSections(client: Client): ClientSection[] {
  if (!isFinance()) {
    return [];
  }

  const day = today();

  return [
    {
      title: "Invoices",
      href: `/b/invoices?client=${client.id}`,
      hrefLabel: "All invoices",
      columns: [
        { label: "Invoice" },
        { label: "Issued" },
        { label: "Due" },
        { label: "State" },
        { label: "Total", align: "end" },
        { label: "Balance", align: "end" },
      ],
      rows: accountingInvoices.listInvoices({ clientId: client.id, today: day }).slice(0, 12).map((invoice) => {
        return {
          href: `/b/invoices/${invoice.id}`,
          cells: [
            invoiceNumber(invoice.number, config.accountingInvoices.numberPrefix),
            dayLabel(invoice.issuedOn),
            dayLabel(invoice.dueOn),
            words(invoiceState(invoice, day)),
            money(invoice.totalCents),
            money(invoice.balanceCents),
          ],
        };
      }),
      empty: "No invoices yet.",
    },
  ];
}
