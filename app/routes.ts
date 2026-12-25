import type { Router } from "@elements/app";
import { router as emailRouter } from "@elements/email/router";
import * as emails from "#app/dev/emails";
import home from "#app/pages/home";
import journal from "#app/pages/books/journal";
import equation from "#app/pages/books/equation";
import transaction from "#app/pages/books/transaction";
import accounts from "#app/pages/books/accounts";
import account from "#app/pages/books/account";
import statements from "#app/pages/books/statements";
import compare from "#app/pages/books/compare";
import review from "#app/pages/books/review";
import rules from "#app/pages/books/rules";
import booksCheck from "#app/pages/books/books-check";
import users from "#app/pages/users";
import emailMessages from "#app/pages/email/messages";
import emailSuppressions from "#app/pages/email/suppressions";
import emailUnsubscribe from "#app/pages/email/unsubscribe";
import today from "#app/pages/today";
import crewDay from "#app/pages/crew/day";
import crewJob from "#app/pages/crew/job";
import board from "#app/pages/work/board";
import jobs from "#app/pages/work/jobs";
import job from "#app/pages/work/job";
import properties from "#app/pages/work/properties";
import property from "#app/pages/work/property";
import plans from "#app/pages/work/plans";
import services from "#app/pages/work/services";
import crews from "#app/pages/work/crews";
import uninvoiced from "#app/pages/work/uninvoiced";
import customers from "#app/pages/clients/list";
import customer from "#app/pages/clients/client";
import customersImport from "#app/pages/clients/import";
import contacts from "#app/pages/clients/contacts";
import contact from "#app/pages/clients/contact";
import invoices from "#app/pages/invoices/list";
import invoice from "#app/pages/invoices/invoice";
import pay from "#app/pages/pay";
import portal from "#app/pages/portal/home";
import portalInvoice from "#app/pages/portal/invoice";
import portalRequest from "#app/pages/portal/request";
import continueSignIn from "#app/pages/sign-in/continue";
import signIn from "#app/pages/sign-in";
import signUp from "#app/pages/sign-up";
import forgot from "#app/pages/forgot-password";
import reset from "#app/pages/reset-password";
import twoFactorCode from "#app/pages/two-factor";
import twoFactorSetup from "#app/pages/account/two-factor-setup";

/**
 * One route of the app, as `app.route()` takes it: an address and the page
 * or the package's router that answers it.
 */
export type AppRoute = Extract<Parameters<Router["route"]>[0], { path: string }>;

/**
 * Every route of the app, in the order the router matches them. index.ts
 * registers each one, and app/routes.test.ts calls each one with nobody
 * signed in, as a customer and as a crew member, without the middleware, so
 * a route added here with no check of its own fails that test until it has
 * one or is listed there as a public page.
 *
 * @server
 */
export const ROUTES: AppRoute[] = [
  // The public site.
  { path: "/", handler: home },
  { path: "/pay/:token", handler: pay },
  { path: "/portal", handler: portal },
  { path: "/portal/invoices/:id", handler: portalInvoice },
  { path: "/portal/request", handler: portalRequest },

  // A reader of an email opens its unsubscribe link, and a mail program
  // posts to the same address. Amazon SNS posts delivery, bounce and
  // complaint notifications to the webhook.
  { path: "/email/unsubscribe/:token", handler: emailUnsubscribe },
  { path: "/email/hooks/*", handler: emailRouter },

  // Signing in.
  { path: "/account", handler: continueSignIn },
  { path: "/signin", handler: signIn },
  { path: "/signup", handler: signUp },
  { path: "/signin/continue", handler: continueSignIn },
  { path: "/password/forgot", handler: forgot },
  { path: "/password/reset/:token", handler: reset },
  { path: "/signin/verify", handler: twoFactorCode },
  { path: "/account/twofactor", handler: twoFactorSetup },

  // The crew's pages: the day of a crew member's own crew, and one job of it.
  { path: "/crew", handler: crewDay },
  { path: "/crew/jobs/:id", handler: crewJob },

  // The business application.
  { path: "/b", handler: today },
  { path: "/b/board", handler: board },
  { path: "/b/jobs", handler: jobs },
  { path: "/b/jobs/:id", handler: job },
  { path: "/b/properties", handler: properties },
  { path: "/b/properties/:id", handler: property },
  { path: "/b/plans", handler: plans },
  { path: "/b/services", handler: services },
  { path: "/b/crews", handler: crews },
  { path: "/b/uninvoiced", handler: uninvoiced },
  { path: "/b/customers", handler: customers },
  { path: "/b/customers/import", handler: customersImport },
  { path: "/b/customers/:id", handler: customer },
  { path: "/b/contacts", handler: contacts },
  { path: "/b/contacts/:id", handler: contact },
  { path: "/b/invoices", handler: invoices },
  { path: "/b/invoices/:id", handler: invoice },
  { path: "/b/users", handler: users },
  { path: "/b/email/messages", handler: emailMessages },
  { path: "/b/email/suppressions", handler: emailSuppressions },
  { path: "/b/books/journal", handler: journal },
  { path: "/b/books/equation", handler: equation },
  { path: "/b/books/transactions/:reference", handler: transaction },
  { path: "/b/books/accounts", handler: accounts },
  { path: "/b/books/accounts/:code", handler: account },
  { path: "/b/books/statements", handler: statements },
  { path: "/b/books/statements/compare", handler: compare },
  { path: "/b/books/review", handler: review },
  { path: "/b/books/rules", handler: rules },
  { path: "/b/books/check", handler: booksCheck },
];

/**
 * A preview of each email, with sample values. index.ts registers these on
 * a local machine only, and each asks for the office role.
 *
 * @server
 */
export const DEV_ROUTES: AppRoute[] = [
  { path: "/dev/emails/invoice", handler: emails.invoice },
  { path: "/dev/emails/reset", handler: emails.reset },
];
