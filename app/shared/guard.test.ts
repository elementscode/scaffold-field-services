import { Request, Response, test, equal, throws } from "@elements/app";
import * as auth from "@elements/auth";
import { AuthAction } from "@elements/auth/models";
import usersLoad from "@elements/auth/pages/users";
import { AccountingLedgerAction } from "@elements/accounting-ledger/models";
import journalLoad from "@elements/accounting-ledger/pages/journal";
import { AccountingInvoicesAction } from "@elements/accounting-invoices/models";
import invoicesLoad from "@elements/accounting-invoices/pages/invoices";
import { EmailAction } from "@elements/email/models";
import messagesLoad from "@elements/email/pages/messages";
import { WorkClientsAction } from "@elements/work-clients/models";
import clientsLoad from "@elements/work-clients/pages/clients";
import { testUser } from "#app/shared/work/fixtures";
import {
  authorizeAccountingInvoices,
  authorizeEmail,
  authorizeAuth,
  authorizeAccountingLedger,
  authorizeWorkClients,
  isFinance,
  mayLedger,
  requireFinance,
  requireOffice,
  requireStaff,
} from "./guard";

function signInWith(roles: string[]): void {
  const user = testUser({ email: `${roles.join("-") || "none"}@example.com`, name: "Test", roles });

  auth.signIn(user.id);
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

const CLIENT_ACTIONS = [
  WorkClientsAction.Read,
  WorkClientsAction.Manage,
  WorkClientsAction.ReadAmounts,
  WorkClientsAction.Export,
  WorkClientsAction.Import,
];

const INVOICE_ACTIONS = [
  AccountingInvoicesAction.Read,
  AccountingInvoicesAction.Manage,
  AccountingInvoicesAction.Send,
  AccountingInvoicesAction.RecordPayment,
  AccountingInvoicesAction.Void,
];

const LEDGER_ACTIONS = [
  AccountingLedgerAction.Read,
  AccountingLedgerAction.Post,
  AccountingLedgerAction.ManageAccounts,
  AccountingLedgerAction.Approve,
  AccountingLedgerAction.ManageRules,
  AccountingLedgerAction.Verify,
  AccountingLedgerAction.Close,
];

const RESPONSE = {
  status(): unknown {
    return RESPONSE;
  },
  setHeader(): void {},
  redirect(): void {},
} as unknown as Response;

/* A request for an address, as a route's handler receives it. */
function request(address: string): Request {
  return {
    method: "GET",
    url: address,
    originalUrl: address,
    parsedUrl: new URL(address, "http://localhost"),
    headers: {},
    query: {},
    path: {},
    params: {},
  } as unknown as Request;
}

/* One page load of each package whose routes have no role check of their own, called as the app's route calls it. A
   load reads the database, so a caller awaits what it returns. */
const PAGE_LOADS: [string, () => unknown | Promise<unknown>][] = [
  ["the users, /b/users", () => usersLoad(request("/b/users"), RESPONSE)],
  ["the invoices, /b/invoices", () => invoicesLoad(request("/b/invoices"), RESPONSE)],
  ["the customers, /b/customers", () => clientsLoad(request("/b/customers"), RESPONSE)],
  ["the journal of the books, /b/books/journal", () => journalLoad(request("/b/books/journal"), RESPONSE)],
  ["the sent email, /b/email/messages", () => messagesLoad(request("/b/email/messages"), RESPONSE)],
];

test("who may do what", () => {
  test("nobody signed in is refused with 401", () => {
    equal(statusOf(() => authorizeAccountingLedger(AccountingLedgerAction.Read)), 401);
    equal(statusOf(() => authorizeAccountingInvoices(AccountingInvoicesAction.Read)), 401);
    equal(statusOf(() => authorizeAuth(AuthAction.ReadUsers)), 401);
    equal(statusOf(() => authorizeEmail(EmailAction.ReadLog)), 401);
    equal(statusOf(() => requireStaff()), 401);
    equal(statusOf(() => requireOffice()), 401);
    equal(statusOf(() => requireFinance()), 401);
  });

  test("a crew member, who holds the staff role alone, is refused every action of every package with 403", () => {
    signInWith(["staff"]);

    requireStaff();
    equal(statusOf(() => requireOffice()), 403);
    equal(statusOf(() => requireFinance()), 403);
    equal(isFinance(), false);
    equal(mayLedger(AccountingLedgerAction.Read), false);

    for (const action of CLIENT_ACTIONS) {
      equal(statusOf(() => authorizeWorkClients(action)), 403, String(action));
    }

    for (const action of INVOICE_ACTIONS) {
      equal(statusOf(() => authorizeAccountingInvoices(action)), 403, String(action));
    }

    for (const action of LEDGER_ACTIONS) {
      equal(statusOf(() => authorizeAccountingLedger(action)), 403, String(action));
    }

    equal(statusOf(() => authorizeAuth(AuthAction.ReadUsers)), 403);
    equal(statusOf(() => authorizeAuth(AuthAction.ManageRoles)), 403);
    equal(statusOf(() => authorizeEmail(EmailAction.ReadLog)), 403);
    equal(statusOf(() => authorizeEmail(EmailAction.ManageSuppressions)), 403);
  });

  test("the office reads, changes, exports and imports the customers, and is refused amounts, invoices and the books", () => {
    signInWith(["staff", "office"]);

    requireOffice();
    equal(authorizeWorkClients(WorkClientsAction.Read), true);
    equal(authorizeWorkClients(WorkClientsAction.Manage), true);
    equal(authorizeWorkClients(WorkClientsAction.Export), true);
    equal(authorizeWorkClients(WorkClientsAction.Import), true);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.ReadAmounts)), 403);

    for (const action of INVOICE_ACTIONS) {
      equal(statusOf(() => authorizeAccountingInvoices(action)), 403, String(action));
    }

    for (const action of LEDGER_ACTIONS) {
      equal(statusOf(() => authorizeAccountingLedger(action)), 403, String(action));
    }

    equal(isFinance(), false);
    equal(mayLedger(AccountingLedgerAction.Read), false);
    equal(statusOf(() => authorizeAuth(AuthAction.ReadUsers)), 403);
  });

  test("finance reads amounts, does every action on an invoice and uses the books, and is refused the users and email pages", () => {
    signInWith(["staff", "finance"]);

    requireFinance();
    equal(authorizeWorkClients(WorkClientsAction.ReadAmounts), true);

    for (const action of INVOICE_ACTIONS) {
      equal(authorizeAccountingInvoices(action), true, String(action));
    }

    for (const action of LEDGER_ACTIONS) {
      equal(authorizeAccountingLedger(action), true, String(action));
    }

    equal(isFinance(), true);
    equal(mayLedger(AccountingLedgerAction.Read), true);
    equal(statusOf(() => authorizeAuth(AuthAction.ManageRoles)), 403);
    equal(statusOf(() => authorizeEmail(EmailAction.ReadLog)), 403);
    equal(statusOf(() => authorizeEmail(EmailAction.ManageSuppressions)), 403);
  });

  test("finance without the office role is refused the customers' pages", () => {
    signInWith(["staff", "finance"]);

    equal(statusOf(() => requireOffice()), 403);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Read)), 403);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Manage)), 403);
  });

  test("a visitor who is not signed in may send the contact form and read no customer", () => {
    equal(authorizeWorkClients(WorkClientsAction.CreateLead), true);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Read)), 401);
  });

  test("the owner manages the users, reads the email log and manages the suppressed addresses", () => {
    signInWith(["staff", "owner"]);

    equal(authorizeAuth(AuthAction.ReadUsers), true);
    equal(authorizeAuth(AuthAction.ManageRoles), true);
    equal(authorizeEmail(EmailAction.ReadLog), true);
    equal(authorizeEmail(EmailAction.ManageSuppressions), true);
  });

  test("a role without the staff role is not enough: roles are intersecting sets", () => {
    signInWith(["office", "finance", "owner"]);

    equal(statusOf(() => requireOffice()), 403);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Read)), 403);
    equal(statusOf(() => authorizeAccountingLedger(AccountingLedgerAction.Read)), 403);
    equal(statusOf(() => authorizeAuth(AuthAction.ManageRoles)), 403);
    equal(isFinance(), false);
  });

  test("the page loads of the users, the invoices, the customers, the books and the sent email refuse a crew member and a customer with 403, and nobody with 401", async () => {
    for (const [name, load] of PAGE_LOADS) {
      equal(statusOf(load), 401, `${name}, nobody`);
    }

    signInWith(["staff"]);

    for (const [name, load] of PAGE_LOADS) {
      equal(statusOf(load), 403, `${name}, a crew member`);
    }

    signInWith(["client"]);

    for (const [name, load] of PAGE_LOADS) {
      equal(statusOf(load), 403, `${name}, a customer`);
    }

    // The person each page is for opens it, so each load was there to refuse.
    signInWith(["staff", "office", "finance", "owner"]);

    for (const [name, load] of PAGE_LOADS) {
      equal(typeof ((await load()) as { title?: unknown }).title, "string", `${name}, the owner`);
    }
  });

  test("a customer is refused every check of the business application with 403", () => {
    signInWith(["client"]);

    equal(statusOf(() => requireStaff()), 403);
    equal(statusOf(() => requireOffice()), 403);
    equal(statusOf(() => authorizeAccountingLedger(AccountingLedgerAction.Read)), 403);
    equal(statusOf(() => authorizeWorkClients(WorkClientsAction.Read)), 403);
    equal(statusOf(() => authorizeAccountingInvoices(AccountingInvoicesAction.Read)), 403);
  });
});
