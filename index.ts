import "./setup";
import { App, isDeployMachine } from "@elements/app";
import * as workJobs from "@elements/work-jobs";
import config from "#config";
import { CheckBooksJob } from "#app/jobs/check-books";
import forbidden from "#app/pages/errors/forbidden";
import notFound from "#app/pages/errors/not-found";
import unhandled from "#app/pages/errors/unhandled";
import { DEV_ROUTES, ROUTES } from "#app/routes";
import { gate } from "#app/shared/gate";

const app = new App();

/*
 * Who may open what. The company's home page and an invoice's public link
 * are open to anyone. Every other page needs a signed-in user, and a person
 * who is not signed in is sent to sign in. The business application under
 * /b and the crew's page under /crew also need the staff role, so a
 * customer who opens one gets the 403 page. The middleware reads the path
 * the router matches, and each page checks its own roles as well: a crew
 * member who opens a page under /b gets the 403 page from the page.
 */
app.use(gate);

// Every route of the app is a row of app/routes.ts, in the order the router
// matches them.
for (const route of ROUTES) {
  app.route(route);
}

// A preview of each email, on a local machine only.
if (!isDeployMachine()) {
  for (const route of DEV_ROUTES) {
    app.route(route);
  }
}

// The books are checked every morning. A check that fails is written to
// the job log, and the Books Check page shows the same report.
app.cron("every day at 6am", "check the books", () => new CheckBooksJob().schedule());

// Each recurring plan's visits are made every morning for the next 8 weeks.
// A day that already has a plan's visit is skipped, so a second run adds none.
app.cron("every day at 5am", "plan jobs", () => workJobs.scheduleGenerateJobs());

app.error((req, res, err) => {
  switch (err.statusCode) {
    case 403:
      return forbidden(req, res, err);

    case 404:
      return notFound(req, res, err);

    default:
      return unhandled(req, res, err);
  }
});

app.start(config);
