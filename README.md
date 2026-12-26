![The Field Services scaffold's home page, for a lawn and landscape company in Tampa: the headline, an Ask for a visit button and the services it offers.](.github/field-services.png)

# Field Services

For lawn care, HVAC, plumbing, electrical and cleaning companies: customers
and properties, crews, recurring visits, a schedule board and invoices.

Install Elements and run this scaffold from its page:
https://elements.dev/scaffolds/field-services

With Elements installed, `elements create <name> -from=elementscode/scaffold-field-services`
creates a project from this scaffold.

## Sign-Ins

The app runs at `http://localhost:4000` with no keys, and its database starts
with the demo data of a lawn and landscape company: its customers and their
properties, four crews, the recurring plans, the jobs of the last months and
the next four weeks, invoices, payments and journal entries, ending on the
day the database is created. Customers use the site at `/` and their portal at
`/portal`. The office works at `/b`, and a crew member lands on `/crew`.

Sign in with one click as a demo user: the sign-in page, `/signin`, lists
six on a card. Every demo user's password is `demo-password`.

- Marisol Vega, Owner. Roles `staff`, `office`, `finance` and `owner`. She
  lands on Today, `/b`, and opens every page under `/b`. She changes the
  price list and the crews, and has Users and the email pages.
- Tobias Reed, Office. Roles `staff` and `office`. He lands on Today and
  works the board, the jobs, the properties, the plans, the customers and
  the contacts. His pages show no price.
- Priyanka Shah, Finance. Roles `staff`, `office` and `finance`. She lands
  on Today and has the office pages with their prices, the uninvoiced jobs,
  the invoices and the books.
- Andre Mills, Crew. Role `staff`. He leads the North crew and lands on its
  day, `/crew`.
- Kenji Sato, Crew. Role `staff`. He leads the South crew and lands on its
  day, `/crew`.
- Helen Brooks, Customer. Role `client`. She lands on the portal, `/portal`,
  with her visits and her invoices.

## Tour

The tour takes about ten minutes and uses two browser windows.

1. Sign in as Tobias Reed and open Board, `/b/board`. The board has a column
   for the jobs with no day, a column for today's jobs with no crew and a
   column for each crew.
2. Drag a card from Not scheduled to North crew. The job is now scheduled
   for today with that crew.
3. Open a second window, a private one, and sign in as Andre Mills. His
   page, `/crew`, lists the North crew's jobs for today, with the job you
   just moved.
4. In Andre's window press Start on that job, then Finish, and type a note.
   The card on the board in the first window changes to In progress and then
   to Done as you press each button.
5. Sign in as Priyanka Shah and open Uninvoiced, `/b/uninvoiced`. Press
   Create invoice in a customer's row. The draft invoice opens with one line
   for each finished job, at the price stored on the job.
6. Send the invoice from its page, then open Books Check, `/b/books/check`.
   The invoice posted its journal entry, and every check passes.
7. Sign in as Helen Brooks. The portal, `/portal`, shows her next visits,
   her past visits, what she owes and her invoices.
8. Press Ask for a visit, choose a property and a service, and send the
   form. The request is a card in Not scheduled on the board.

## Features

- Customers. Each customer's status from lead to former, contacts, billing
  address and payment terms, with a CSV import and export. The contact form
  of the public site adds a lead.
- Jobs. A price list, each customer's properties with their access notes,
  and one job for each visit, with its day, time window, crew, instructions
  and notes.
- Schedule board. The jobs of a day by crew, or of a week by day. A card is
  moved by pointer, touch, keyboard or its menu, and a move by one person
  appears on every open board with no reload.
- Recurring plans. A plan makes its property's visits 8 weeks ahead, each
  morning.
- Crew's day. A crew member's phone lists the jobs of their own crew for
  today, with the address, the access note and the instructions, and Start,
  Finish and Add note on each job.
- Invoices. A numbered invoice with the customer's billing address and
  payment terms, emailed with a link the customer opens to read it, and a
  page of what each customer owes by age. Uninvoiced lists the finished jobs
  by customer and makes a customer's draft invoice with one button.
- Customer portal. A customer signs in to see the visits to come, the past
  visits, the amount owed and the open and paid invoices, and asks for a
  visit with a form.
- Books. Each invoice, payment and void posts its journal entry in the same
  database transaction as the record, so the invoices and the financial
  statements show the same money. The Books Check page, `/b/books/check`,
  checks every posted transaction.
- Roles. The office, finance, the owner and the crew each open their own
  pages, and every page checks the role in its own route. A crew member
  reads and works the jobs of their own crew, and prices are shown to
  finance.
- Sign-in. Email and password, a reset link, and a code from an
  authenticator app as a second step.

## Packages

- `@elements/auth`: the users, their roles and the role checks a route calls.
- `@elements/auth-password`: sign in with an email and a password, and the
  reset link.
- `@elements/auth-two-factor`: a code from an authenticator app as a second
  step at sign in.
- `@elements/email`: every email the scaffold sends, with a layout, a log and
  a suppression list.
- `@elements/work-clients`: the customers, with each customer's status (lead,
  prospect, customer or former), billing address, payment terms and
  contacts, and an import and an export of both as CSV files. The contact
  form of the home page adds a lead.
- `@elements/work-jobs`: the price list, each customer's properties, the
  crews, the recurring plans and every visit, with the board, a crew's day,
  the pages of each list and the finished jobs that wait for an invoice.
- `@elements/accounting-invoices`: invoices, the payments received and what
  each customer owes.
- `@elements/accounting-ledger`: the double-entry books and the financial
  statements.
- `@elements/ui`: the templates and styles every page is made of.

## Connections

`setup/packages.ts` has one `configure` call for each package. A package
reports an event by calling a hook, a function passed to its `configure`
call, and the hook calls another package.

- An issued invoice posts a journal entry: `onIssued` of
  `accountingInvoices.configure` calls `ledger.postInvoice`.
- A payment posts a receipt: `onPaid` calls `ledger.postReceipt`.
- A void reverses the invoice's entry: `onVoided` calls `ledger.reverse`.
- Finished jobs become a draft invoice with one line for each job, at the
  price stored on the job: `createInvoice` of `workJobs.configure` calls
  `createInvoiceFromJobs` in `app/shared/work/invoicing.ts`.
- A void, and a line removed from a draft, release the jobs they billed:
  `onVoided` and `onLineRemoved` call `workJobs.releaseInvoiced`.
- A crew member reads, starts and finishes the jobs of their own crew, and a
  customer asks for a visit at their own property: `authorize` of
  `workJobs.configure` is `authorizeWorkJobs` in `app/shared/guard.ts`.
- The portal's form asks for a visit: `requestVisit` in
  `app/shared/work/portal.ts` starts from the signed-in user's own customer
  and calls `workJobs.requestJob`. The customer's note is the job's note,
  which the office reads on the job's page.
- A job's page links its invoice for finance: `invoiceOfLine` of the job
  page's load calls `invoiceOfJobLine` in `app/shared/work/invoicing.ts`.
- Each recurring plan's visits are made every morning: the `app.cron` line
  of `index.ts` calls `workJobs.scheduleGenerateJobs`.
- An invoice is addressed to the customer's billing address: `billTo` calls
  `workClients.findClient`.
- Sending an invoice emails the customer a link to the invoice's page, the
  route `/pay/:token`: `sendInvoice` calls `email.send`.
- A customer's page shows what the customer owes and its invoices: `amounts`
  and `sections` of `workClients.configure`, in
  `app/shared/work/clients.ts`.

## Layout

- `app/routes.ts` lists every route. `index.ts` registers each one and
  schedules the daily check of the books and the morning job that makes the
  plans' visits.
- Each page that is not public checks its own roles in its route, with a
  function of `app/shared/guard.ts`, `portalClient()` for a page of the
  portal, or the load function of a package. The test `app/routes.test.ts`
  calls every route with nobody signed in, as a customer, as a crew member,
  as the office, as finance and as the owner.
- `app/pages` has one page for each route. A page's template passes the
  package's page the `links` that page leads to, so every address is
  written in the app. The pages of the jobs are under `app/pages/work`, and
  `app/shared/work/links.ts` has their addresses.
- `app/pages/crew` has the crew's day and the page of one job, on
  `app/shared/templates/crew-layout`, a layout for a phone. The functions
  that decide which job a crew member opens are in
  `app/shared/work/crew.ts`.
- `setup/packages.ts` has every `configure` call and every hook.
- `app/shared` has the functions the hooks call. `app/shared/guard.ts`
  decides who may do what, with one table of roles for each package,
  `app/shared/access.ts` names the sets of roles, and
  `app/shared/routes.ts` lists the pages a person opens before signing in
  and says where each person lands after signing in.
- `app/shared/templates/site-layout/index.ehtml` is the menu of the pages
  under `/b`.
- A full URL is built from `getAppUrl()` and a route of `app/routes.ts` in
  two files: `setup/packages.ts` for the invoice and reset emails, and
  `app/pages/invoices/invoice/index.ts` for the link a person copies from an
  invoice.
- `app/emails` has the invoice email and the reset email, and `app/jobs` has
  the job that checks the books.
- `app/migrations` has the chart of accounts and the demo data. The role
  names `staff`, `office`, `finance`, `owner` and `client` are declared in
  the migration whose name ends `role-names.migration.sql`, which every
  environment applies.
  `app/demo` has the files that write the demo data, and
  `app/demo/users.ts` lists the demo users of the sign-in card.
- `config.jsoc` has the packages, their settings and the name of each key.

## Keys

The scaffold runs with no keys, and `config.jsoc` reads each key by name.
`config/env/development.env` is tracked by git and holds the development
values of the three signing secrets. A key of a real service, such as `SMTP_PASSWORD`, goes in `config/env/development.env` for
development and in `config/env/production.env`, a file git ignores, for a
deploy.

- Signing secrets. `EMAIL_SIGNING_SECRET` signs unsubscribe links,
  `INVOICE_TOKEN_SECRET` signs the link a customer opens to read an invoice,
  and `OWNER_SETUP_SECRET` is the value of the link that creates the owner's
  account. `config.jsoc` reads each with `env!()`. A deploy must set each to a long
  random value in `config/env/production.env`: the build stops with an
  error that names the variable until it is set.
- Email. In development Elements writes each email to its log, and the Sent
  Email page at `/b/email/messages` lists each message. `EMAIL_LIVE=true`
  with `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD` sends the emails.
- Amazon SES. With `SES_CONFIGURATION_SET` and `SES_SNS_TOPIC_ARN` the
  webhook at `/email/hooks/sns` records each delivery, bounce and complaint
  that Amazon SES reports.
- `DEMO=false` removes the demo users' card from the sign-in page. The card
  is drawn on a development machine only: a deploy machine draws none.
- `PORT` changes the port: `server.port` in `config.jsoc` reads it, and a
  `PORT` line in `config/env/development.env` sets it.

## Sample Data

The demo data is a migration, the file of `app/migrations` whose name ends
`demo-company.migration.sql`, applied in development only. It is SQL that
computes every date when it is applied, so the company's history ends on the
day the database is created. The chart of accounts is a second migration, which
every environment applies.

To start again from the demo data, delete the development database and apply
the migrations again:

```bash
elements db reset -force
elements db migrate
```

`app/demo/generate.ts` writes the demo migration from the plan in
`app/demo/plan.ts`, and `app/demo/users.ts` lists the demo users. The top of
`app/demo/generate.ts` says how to regenerate the migration after a change
to either.

## Tests

The build runs the tests on every save, and `elements test` prints the
results. The test files are the `*.test.ts` files of `app`, `app/shared`,
`app/demo` and `app/pages`. They cover who opens each route, the journal
entry of each invoice, payment and void, the invoice made from finished
jobs, the invoices and visits a customer sees in the portal, the portal's
request for a visit, a crew's day, which jobs a crew member reads, starts
and finishes, the pages that show a price, the lead the home page's form
adds, the owner's account, the role tables and the demo data. See `elements man tests`.

## Deploy

```bash
elements deploy
```

`elements deploy` copies the app to an Ubuntu machine over SSH, runs the
tests, applies the migrations and serves the app. For the first machine,
follow `elements man deploy/aws`. `elements man deploy` has the rest.

Run `elements deploy domain` in the project, after the machine exists and
before the first deploy. The command gives the app a generated name under
elements.online, so the app is served over HTTPS from its first deploy. For a
domain of your own, see `elements man deploy/domain`.

A deploy reads `config/env/production.env`, a file git ignores. Before the
first deploy, run these three lines from the project folder. Each writes one
signing secret, a long random value, to that file:

```bash Terminal
printf '\nEMAIL_SIGNING_SECRET=%s\n' "$(openssl rand -hex 32)" >> config/env/production.env
printf '\nINVOICE_TOKEN_SECRET=%s\n' "$(openssl rand -hex 32)" >> config/env/production.env
printf '\nOWNER_SETUP_SECRET=%s\n' "$(openssl rand -hex 32)" >> config/env/production.env
```

On Windows, in PowerShell:

```bash Terminal
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content config/env/production.env ("`nEMAIL_SIGNING_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content config/env/production.env ("`nINVOICE_TOKEN_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content config/env/production.env ("`nOWNER_SETUP_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
```

Email is optional. `EMAIL_LIVE=true` with `SMTP_HOST`, `SMTP_USER` and
`SMTP_PASSWORD` in the same file sends the emails, and `elements man
deploy/email` writes those lines for Amazon SES. `SES_CONFIGURATION_SET` and
`SES_SNS_TOPIC_ARN` record each delivery, bounce and complaint.

The demo migration applies in development only, so a deploy starts with the
chart of accounts and the role names. After the deploy, open
`/signup#setup=<your OWNER_SETUP_SECRET>` and create your account. That
account is the owner.

## Changes

The code is yours to change, with an agent or by hand.

- `elements package search payroll` finds the packages for a feature before
  you write the feature, and `elements package show @elements/payroll`
  prints a package's README.
- `elements install @elements/payroll` adds a package. Then add its
  `configure` call to `setup/packages.ts` and its pages to `app/routes.ts`.
- `elements man` lists the manual's pages, and `elements man start/packages`
  says how to connect two packages.

## Support

Questions go to support@elements.dev. The other scaffolds are at
[elements.dev/scaffolds](https://elements.dev/scaffolds).

## License

MIT. See `LICENSE`.
