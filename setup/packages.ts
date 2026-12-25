import config from "#config";
import { getAppUrl } from "@elements/app";
import * as accountingInvoices from "@elements/accounting-invoices";
import type { AccountingInvoicesOptions } from "@elements/accounting-invoices";
import { invoiceNumber } from "@elements/accounting-invoices/models";
import type { InvoiceWithLines } from "@elements/accounting-invoices/models";
import * as ledger from "@elements/accounting-ledger";
import type { InvoicePosting } from "@elements/accounting-ledger/models";
import * as auth from "@elements/auth";
import * as authPassword from "@elements/auth-password";
import type { AuthPasswordOptions } from "@elements/auth-password";
import * as authTwoFactor from "@elements/auth-two-factor";
import * as email from "@elements/email";
import { MessageKind, SendOutcome } from "@elements/email/models";
import * as workClients from "@elements/work-clients";
import * as workJobs from "@elements/work-jobs";
import InvoiceEmail from "#app/emails/invoice";
import ResetEmail from "#app/emails/reset";
import {
  authorizeAccountingInvoices,
  authorizeAccountingLedger,
  authorizeAuth,
  authorizeEmail,
  authorizeWorkClients,
  authorizeWorkJobs,
} from "#app/shared/guard";
import { clientAmounts, clientSections } from "#app/shared/work/clients";
import { billToOf, createInvoiceFromJobs, today } from "#app/shared/work/invoicing";

/*
 * Every package the app installs is set up here, with one configure call
 * each, and connected to the others through hooks. The web server, the job
 * worker and tests all load the setup folder, so a job reports to the same
 * hooks a request does.
 *
 * Every hook a package offers is passed, or a comment at its call says why
 * it is left out.
 */

// config.jsoc types its values generally (a string is a string), and a
// package types its options precisely, so a call whose options have a
// literal type casts. The package checks the value when the app starts.

// Sign in is a password, then a code from an authenticator app for a user
// who has set one up. Password and two-factor do not know each other: after
// a correct password, the app asks two-factor whether a code is needed.
//
// onSignIn and onSignOut are not passed: the app keeps no record of its own
// of who signed in.
auth.configure({
  authorize: authorizeAuth,
});

// Every email the app sends goes through the email package, which records
// the message in the email log and gives it to Elements to send. Each email
// is a template of the app under app/emails: a package's body inside the
// email package's layout.
//
// onBounced and onComplained are not passed: the package already stops mail
// to an address that bounced or complained, and the app does nothing more.
// fetch is for the package's own tests.
email.configure(config.mail, {
  authorize: authorizeEmail,
});

// The reset email answers something the person did, so its kind is
// transactional, and it is keyed on the reset's id, so one reset link is
// sent once. The password package makes the reset's token in the job worker
// and calls onResetRequested there, and the link in the email is the token
// on the route index.ts gives the reset page.
//
// onSignUp is not passed: sign up is closed, and an owner adds each person.
authPassword.configure(config.authPassword as AuthPasswordOptions, {
  afterPassword: (user) => authTwoFactor.challenge(user),

  onResetRequested: (data) => {
    const url = `${getAppUrl()}/password/reset/${data.token}`;

    email.send({
      to: data.to,
      subject: data.subject,
      body: new ResetEmail({ layout: email.layoutData(), data, url }),
      kind: MessageKind.Transactional,
      userId: data.userId,
      idempotencyKey: `password-reset:${data.resetId}`,
    });
  },
});

authTwoFactor.configure(config.authTwoFactor, {});

// The books. No classify hook is passed: an imported transaction no rule
// matches waits on the Pending Transactions page for a person to pick its
// account.
ledger.configure({}, {
  authorize: authorizeAccountingLedger,
});

// The customers. What a customer owes comes from the invoices: the clients
// package asks for it through hooks and shows it on its pages. The amounts
// hook returns a row for every customer, so the totals of the customers
// page add up every customer a search matches and not only the page shown.
//
// onSaved is not passed: no other package keeps a copy of a customer.
// onLead is not passed: a lead from the home page's form is read on the
// Customers page. users is not passed: a customer has no owner.
workClients.configure(config.workClients, {
  authorize: authorizeWorkClients,
  currentUserId: () => auth.currentUser()?.id ?? null,
  amounts: clientAmounts,
  sections: clientSections,
});

/* The people who can be in a crew: every user with the staff role. */
function staffOptions(): { id: string; name: string }[] {
  return auth
    .listUsers()
    .filter((user) => user.roles.includes("staff"))
    .map((user) => ({ id: user.id, name: user.name || user.email }));
}

/* Every customer with its name, archived ones too: the jobs package reads a
   customer's name from this list, and a finished job of a customer the
   company no longer works for still shows its name. */
function clientNames(): { id: string; name: string }[] {
  return workClients.listClients().map((client) => ({ id: client.id, name: client.name }));
}

// The jobs: the price list, the properties, the crews, the recurring plans
// and each visit. A property belongs to a customer of the clients package,
// and a crew's members are the users with the staff role. "Create invoice"
// on the page of finished jobs makes a draft invoice with one line for each
// job, and the page opens the invoice with the id the hook returns.
//
// onFinished is not passed: a finished job waits to be invoiced, and nothing
// else is told. onRequested is not passed: a customer's request is read in
// the queue of the board.
workJobs.configure(config.workJobs, {
  authorize: authorizeWorkJobs,
  currentUserId: () => auth.currentUser()?.id ?? null,
  clients: clientNames,
  users: staffOptions,
  createInvoice: (clientId, lines) => createInvoiceFromJobs(clientId, lines).id,
});

/* An invoice's number as it is printed, such as "INV-0412". */
function numberOf(invoice: InvoiceWithLines): string {
  return invoiceNumber(invoice.number, config.accountingInvoices.numberPrefix);
}

/* An issued invoice as the ledger posts it. Issuing and voiding both use it. */
function issuedOf(invoice: InvoiceWithLines): InvoicePosting {
  return {
    source: "invoice",
    sourceId: invoice.id,
    postedOn: invoice.issuedOn ?? today(),
    memo: `${numberOf(invoice)}, ${invoice.billToName}`,
    amountCents: invoice.totalCents,
  };
}

// Invoices. Each event posts one journal entry, in the same database
// transaction as the event, so an invoice is never issued, paid or voided
// without its entry. The ledger's posting functions write the entries:
// postInvoice debits Accounts Receivable and credits Service Income, and
// postReceipt debits Checking and credits Accounts Receivable, the accounts
// the ledger uses unless a posting names others. Each is posted with its
// source: "invoice" with the invoice's id, and "invoice.payment" with the
// payment's id, which is how the invoice's page finds its entries. A void
// reverses the issue entry with the ledger's reverse, dated the day of the
// void. Send emails the customer the invoice's link: the invoices package
// writes what the email says and signs the invoice's token, and the app
// sends its own template with the token on its /pay/:token route. An invoice
// with no billing email is not emailed, and its page shows the link to copy.
// A void, and a line removed from a draft, release the jobs they billed.
accountingInvoices.configure(config.accountingInvoices as AccountingInvoicesOptions, {
  authorize: authorizeAccountingInvoices,
  billTo: (clientId) => billToOf(workClients.findClient(clientId)),

  onIssued: (invoice) => {
    ledger.postInvoice(issuedOf(invoice));
  },

  onPaid: (payment, invoice) => {
    ledger.postReceipt({
      source: "invoice.payment",
      sourceId: payment.id,
      postedOn: payment.paidOn,
      memo: `Payment on ${numberOf(invoice)}, ${invoice.billToName}`,
      amountCents: payment.amountCents,
    });
  },

  onVoided: (invoice) => {
    // The entry posted when the invoice was issued, found by the source
    // issuedOf gives it. An entry that is already reversed is not found,
    // so a void reported twice reverses once.
    const issued = ledger.findPosting("invoice", invoice.id);

    if (issued) {
      ledger.reverse(issued.id, {
        postedOn: today(),
        memo: `Void ${numberOf(invoice)}, ${invoice.billToName}`,
      });
    }

    // The jobs the invoice billed wait to be invoiced again.
    workJobs.releaseInvoiced(invoice.lines.map((line) => line.id));
  },

  onLineRemoved: (line) => {
    workJobs.releaseInvoiced([line.id]);
  },

  sendInvoice: (data) => {
    if (data.to === null) {
      return false;
    }

    const url = `${getAppUrl()}/pay/${data.token}`;

    const sent = email.send({
      to: data.to,
      subject: data.subject,
      body: new InvoiceEmail({ layout: email.layoutData(), data, url }),
      kind: MessageKind.Transactional,
      idempotencyKey: data.idempotencyKey,
    });

    // An address on the suppression list gets no mail, and the invoice's
    // page then shows the link to copy.
    return sent.outcome === SendOutcome.Sent || sent.outcome === SendOutcome.Duplicate;
  },
});
