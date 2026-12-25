import { AccountingInvoicesAction } from "@elements/accounting-invoices/models";
import { AccountingLedgerAction } from "@elements/accounting-ledger/models";
import * as auth from "@elements/auth";
import { AuthAction, hasEveryRole } from "@elements/auth/models";
import { EmailAction } from "@elements/email/models";
import * as workClients from "@elements/work-clients";
import { WorkClientsAction } from "@elements/work-clients/models";
import * as workJobs from "@elements/work-jobs";
import { JobSource, JobStatus, WorkJobsAction } from "@elements/work-jobs/models";
import type { WorkJobsRequest } from "@elements/work-jobs/models";
import { CLIENT, FINANCE, OFFICE, OWNER, STAFF } from "./access";

/*
 * Who may do what, for every package the app installs. Each package tells
 * its authorize hook the action a person is taking, and the table for that
 * package gives the roles the action requires. A user needs every role in
 * the list. auth.requireRoles throws AuthError (401) when nobody is
 * signed in and ForbiddenError (403) when a role is missing.
 *
 * To change who may do something, change its row. A new action in a package
 * is a type error here until it has a row.
 */

const LEDGER: Record<AccountingLedgerAction, string[]> = {
  [AccountingLedgerAction.Read]: FINANCE,
  [AccountingLedgerAction.Post]: FINANCE,
  [AccountingLedgerAction.ManageAccounts]: FINANCE,
  [AccountingLedgerAction.Approve]: FINANCE,
  [AccountingLedgerAction.ManageRules]: FINANCE,
  [AccountingLedgerAction.Verify]: FINANCE,
  [AccountingLedgerAction.Close]: FINANCE,
};

const AUTH: Record<AuthAction, string[]> = {
  [AuthAction.ReadUsers]: OWNER,
  [AuthAction.ManageRoles]: OWNER,
};

/* The office sees the customers and their contacts, adds and changes them,
   and exports or imports a CSV file of them. Seeing rates and amounts owed
   is for finance. A crew member, who holds the staff role alone, has no
   row here. */
const WORK_CLIENTS: Record<WorkClientsAction, string[]> = {
  [WorkClientsAction.Read]: OFFICE,
  [WorkClientsAction.Manage]: OFFICE,
  [WorkClientsAction.ReadAmounts]: FINANCE,
  [WorkClientsAction.Export]: OFFICE,
  [WorkClientsAction.Import]: OFFICE,

  // A lead comes from the home page's form, whose visitor is not signed in:
  // authorizeWorkClients allows it before it asks for a role.
  [WorkClientsAction.CreateLead]: [],
};

const ACCOUNTING_INVOICES: Record<AccountingInvoicesAction, string[]> = {
  [AccountingInvoicesAction.Read]: FINANCE,
  [AccountingInvoicesAction.Manage]: FINANCE,
  [AccountingInvoicesAction.Send]: FINANCE,
  [AccountingInvoicesAction.RecordPayment]: FINANCE,
  [AccountingInvoicesAction.Void]: FINANCE,
};

/* The log of every email the app sent and the addresses no mail goes to are for the owner. */
const EMAIL: Record<EmailAction, string[]> = {
  [EmailAction.ReadLog]: OWNER,
  [EmailAction.ManageSuppressions]: OWNER,
};

/*
 * The jobs. The office reads all of them: the board, the lists, the
 * properties, the plans, the price list and the crews. A crew member reads
 * the day and the jobs of their own crew and nothing else. The office adds,
 * changes and schedules jobs, properties and plans. The price list and the
 * crews are the owner's. Prices and the invoice made from finished jobs are
 * for finance.
 *
 * Three rows need more than a role, and authorizeWorkJobs decides them from
 * the stored record the package passes: Read and Work are for the office,
 * and for a crew member about a job or a day of their own crew. Request is
 * for a customer, about a property of their own.
 */
const WORK_JOBS: Record<WorkJobsAction, string[]> = {
  [WorkJobsAction.Read]: STAFF,
  [WorkJobsAction.ManageJobs]: OFFICE,
  [WorkJobsAction.Schedule]: OFFICE,
  [WorkJobsAction.Work]: STAFF,
  [WorkJobsAction.Request]: CLIENT,
  [WorkJobsAction.ManageProperties]: OFFICE,
  [WorkJobsAction.ManageServices]: OWNER,
  [WorkJobsAction.ManageCrews]: OWNER,
  [WorkJobsAction.ManagePlans]: OFFICE,
  [WorkJobsAction.Bill]: FINANCE,
};

/**
 * How many requests of one customer wait for a day at once. A request is a
 * job on the board's queue and a note, and the office gives each a day or
 * cancels it. A customer with this many waiting is refused another, so one
 * customer's requests never fill the queue the office works from.
 */
export const OPEN_REQUESTS = 10;

/* How many jobs a customer asked for that have no day yet. */
function openRequests(clientId: string): number {
  const waiting = workJobs.listJobs({ clientId, status: JobStatus.Unscheduled });

  return waiting.filter((job) => job.source === JobSource.Request).length;
}

/*
 * A package allows an action only when its authorize hook returns true.
 * Each function below returns true after the role check passes, and the
 * role check throws when it does not.
 */

/**
 * The jobs package's hook. The role check of the action's row comes first
 * and throws. Then three actions are decided from the stored record:
 *
 * Read, which is every page and live view of the package, and Work, which
 * is start, finish and a note: a person of the office may read and work
 * any job. A crew member may read and work a job only when the job has a
 * crew and it is the crew they are a member of, and reads the day of that
 * crew. A job with no crew, a crew member in no crew and a request that
 * names no crew, such as the board's, are refused, because both ids are
 * checked before they are compared.
 *
 * Request, which is a customer asking for a visit: the property's customer
 * must be the customer the signed-in user belongs to. A user with no
 * customer, and a request that names no customer, are refused. So is a
 * customer who already has OPEN_REQUESTS requests waiting for a day.
 *
 * @server
 */
export function authorizeWorkJobs(action: WorkJobsAction, about: WorkJobsRequest): boolean {
  const user = auth.requireRoles(WORK_JOBS[action]);

  switch (action) {
    case WorkJobsAction.Read:
    case WorkJobsAction.Work:
      if (hasEveryRole(user.roles, OFFICE)) {
        return true;
      }

      return about.crewId !== null && about.userCrewId !== null && about.crewId === about.userCrewId;

    case WorkJobsAction.Request: {
      const client = workClients.findClientByUserId(user.id);

      if (!client || about.clientId === null || client.id !== about.clientId) {
        return false;
      }

      return openRequests(client.id) < OPEN_REQUESTS;
    }

    default:
      return true;
  }
}

/** @server */
export function authorizeEmail(action: EmailAction): boolean {
  auth.requireRoles(EMAIL[action]);

  return true;
}

/** @server */
export function authorizeWorkClients(action: WorkClientsAction): boolean {
  // The contact form of the home page adds a lead, and anyone sends it:
  // this one action asks for no sign in.
  if (action === WorkClientsAction.CreateLead) {
    return true;
  }

  auth.requireRoles(WORK_CLIENTS[action]);

  return true;
}

/** @server */
export function authorizeAccountingInvoices(action: AccountingInvoicesAction): boolean {
  auth.requireRoles(ACCOUNTING_INVOICES[action]);

  return true;
}

/** @server */
export function authorizeAccountingLedger(action: AccountingLedgerAction): boolean {
  auth.requireRoles(LEDGER[action]);

  return true;
}

/** @server */
export function authorizeAuth(action: AuthAction): boolean {
  auth.requireRoles(AUTH[action]);

  return true;
}

/*
 * The checks a route calls as its first line. Each throws AuthError (401)
 * when nobody is signed in and ForbiddenError (403) when a role is missing.
 * The middleware sends a visitor to the right page, and these are the check.
 * A page of the portal calls portalClient() of app/shared/work/portal.ts.
 */

/**
 * For a page any signed-in person opens, such as two-factor setup.
 *
 * @server
 */
export function requireSignedIn(): void {
  auth.requireUser();
}

/**
 * For the crew's page: everyone who works at the company.
 *
 * @server
 */
export function requireStaff(): void {
  auth.requireRoles(STAFF);
}

/**
 * For a page of the business application that is not a package's: the
 * office. A crew member is refused with 403.
 *
 * @server
 */
export function requireOffice(): void {
  auth.requireRoles(OFFICE);
}

/** @server */
export function requireFinance(): void {
  auth.requireRoles(FINANCE);
}

/**
 * True when the signed-in person has every role the ledger's table lists
 * for an action. It never throws, so a page of another package asks it
 * whether to show what a record did to the books.
 *
 * @server
 */
export function mayLedger(action: AccountingLedgerAction): boolean {
  const user = auth.currentUser();

  return user !== undefined && hasEveryRole(user.roles, LEDGER[action]);
}

/** True when the signed-in person holds the finance role with the staff role. @server */
export function isFinance(): boolean {
  const user = auth.currentUser();

  return user !== undefined && FINANCE.every((role) => user.roles.includes(role));
}
