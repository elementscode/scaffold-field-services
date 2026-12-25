import { Request, Response, Router, isDeployMachine, test, assert, equal } from "@elements/app";
import * as auth from "@elements/auth";
import { gate, hasRoute } from "#app/shared/gate";
import { isPublic } from "#app/shared/routes";
import { signInAs, testClient, testUser } from "#app/shared/work/fixtures";
import { DEV_ROUTES, ROUTES } from "./routes";

/*
 * Every route of the app is called here without the middleware, with nobody
 * signed in, as a customer, as a crew member, as the office, as finance and
 * as the owner.
 * A route is refused unless it is in one of the lists below, so a route
 * added to app/routes.ts with no check of its own fails this file.
 */

/* The pages anyone opens. Each is also a public path of the middleware. */
const PUBLIC_ROUTES = [
  "/",
  "/pay/:token",
  "/email/unsubscribe/:token",
  "/account",
  "/signin",
  "/signup",
  "/signin/continue",
  "/signin/verify",
  "/password/forgot",
  "/password/reset/:token",
];

/* The email package's router. Its one route is the webhook Amazon SNS
   posts to, which checks Amazon's signature and no session. */
const PACKAGE_ROUTERS = [
  "/email/hooks/*",
];

/* The pages any signed-in person opens, with no role. */
const SIGNED_IN_ROUTES = [
  "/account/twofactor",
];

/* The customer portal: for a signed-in user who is a customer's own, found
   by the user id stored on the customer. */
const PORTAL_ROUTES = [
  "/portal",
  "/portal/invoices/:id",
  "/portal/request",
];

/* The crew's pages: for everyone with the staff role. The page of one job
   opens a crew member only a job of their own crew, which
   app/shared/work/records.test.ts checks with stored jobs. */
const CREW_ROUTES = [
  "/crew",
  "/crew/jobs/:id",
];

/* The pages of the business application that need the finance role with the staff role. */
const FINANCE_ROUTES = [
  "/b/uninvoiced",
  "/b/invoices",
  "/b/invoices/:id",
  "/b/books/journal",
  "/b/books/equation",
  "/b/books/transactions/:reference",
  "/b/books/accounts",
  "/b/books/accounts/:code",
  "/b/books/statements",
  "/b/books/statements/compare",
  "/b/books/review",
  "/b/books/rules",
  "/b/books/check",
];

/* The pages of the business application that need the owner role with the staff role. */
const OWNER_ROUTES = [
  "/b/users",
  "/b/email/messages",
  "/b/email/suppressions",
];

const ALL = [...ROUTES, ...DEV_ROUTES];

/* The email previews, which index.ts registers on a local machine only. */
const DEV_PATHS = DEV_ROUTES.map((route) => route.path);

/* The text of a row id that no row has. */
const SAMPLE_ID = "00000000-0000-7000-8000-000000000001";

/* A sample value for a route's parameter: the text of an id for ":id", and
   "1" for every other. A package's page answers 404 for an ":id" that is
   not the text of an id before it asks who is signed in, so a route is
   asked with an id its page reads. */
function sampleValue(name: string): string {
  return name === ":id" ? SAMPLE_ID : "1";
}

/* A route's address with a sample value for each parameter: "/b/books/accounts/1". */
function sampleOf(path: string): string {
  return path.replace(/:[a-zA-Z]+/g, sampleValue);
}

/* A request for a route, as its handler receives it. */
function requestFor(path: string): Request {
  const params: Record<string, string> = {};

  for (const name of path.match(/:[a-zA-Z]+/g) ?? []) {
    params[name.slice(1)] = sampleValue(name);
  }

  const address = sampleOf(path);

  return {
    method: "GET",
    url: address,
    originalUrl: address,
    parsedUrl: new URL(address, "http://localhost"),
    headers: {},
    query: {},
    path: params,
    params,
  } as unknown as Request;
}

/* What a route answered when called directly: the status of the error it
   threw, or "answered" when it returned a page or sent the visitor on. */
async function answerOf(path: string): Promise<string> {
  const route = ALL.find((each) => each.path === path);

  if (!route || route.handler instanceof Router || typeof route.handler !== "function") {
    return "no page";
  }

  const response = {
    status(): unknown {
      return response;
    },
    setHeader(): void {},
    redirect(): void {},
  } as unknown as Response;

  try {
    await route.handler(requestFor(path), response);
  } catch (error) {
    return String((error as { statusCode?: number }).statusCode ?? error);
  }

  return "answered";
}

/* What the middleware did with an address: "next" when it let the request
   on to the router, or the redirect it sent. Slashes at the start are read
   as one, as the runtime reads them. */
function throughGate(address: string): string {
  let result = "nothing";

  const request = {
    url: address,
    originalUrl: address,
    parsedUrl: new URL(address.replace(/^\/+/, "/"), "http://localhost"),
    headers: {},
  } as unknown as Request;

  const response = {
    redirect(to: string, status: number = 302): void {
      result = `${status} ${to}`;
    },
  } as unknown as Response;

  gate(request, response, () => {
    result = "next";
  });

  return result;
}

function signInWith(roles: string[]): string {
  const user = testUser({ email: `${roles.join("-") || "none"}@routes.example.com`, name: "Test", roles });

  auth.signIn(user.id);

  return user.id;
}

/* Signs in as a user who is a customer's own: the office saves the customer
   with the user's id, and then the user signs in. */
function signInAsClient(): void {
  const user = testUser({ email: "own@client-one.example.com", name: "Client", roles: ["client"] });

  signInAs("office@routes.example.com", ["staff", "office"]);
  testClient("Client One", user.id);
  auth.signIn(user.id);
}

const OPEN = [...PUBLIC_ROUTES, ...PACKAGE_ROUTERS];

/* The routes that are not open to anyone: each has to refuse. */
const GUARDED = ALL.map((route) => route.path).filter((path) => !OPEN.includes(path));

/* The pages of the business application and the email previews: for the office, finance or the owner. */
const BUSINESS_ONLY = GUARDED.filter((path) => {
  return !SIGNED_IN_ROUTES.includes(path) && !PORTAL_ROUTES.includes(path) && !CREW_ROUTES.includes(path);
});

/* The pages of the business application the office role opens with the staff role and no other. */
const OFFICE_ROUTES = BUSINESS_ONLY.filter((path) => !FINANCE_ROUTES.includes(path) && !OWNER_ROUTES.includes(path));

/* True for a page that reads one record: with a sample id it answers 404 for a person who may read it. */
function readsOne(path: string): boolean {
  return path.includes(":");
}

/* What a page answers a person who may open it: the page, or 404 for the sample id of a page that reads one record. */
async function opens(path: string): Promise<boolean> {
  const answer = await answerOf(path);

  return answer === "answered" || (readsOne(path) && answer === "404");
}

test("the routes of the app", () => {
  test("every route is listed once, and every listed route exists", () => {
    const paths = ALL.map((route) => route.path);

    equal(new Set(paths).size, paths.length);

    for (const listed of [...OPEN, ...SIGNED_IN_ROUTES, ...PORTAL_ROUTES, ...CREW_ROUTES, ...FINANCE_ROUTES, ...OWNER_ROUTES]) {
      assert(paths.includes(listed), `${listed} is listed and is not a route`);
    }
  });

  test("a page is public in the middleware exactly when it is in the list of public pages", () => {
    for (const route of ALL) {
      if (!(route.handler instanceof Router)) {
        equal(isPublic(sampleOf(route.path)), PUBLIC_ROUTES.includes(route.path), route.path);
      }
    }
  });

  test("a package's router is a router, and every other route is a page", () => {
    for (const route of ALL) {
      equal(route.handler instanceof Router, PACKAGE_ROUTERS.includes(route.path), route.path);
    }
  });

  test("every page for the office, finance or the owner is under /b or is an email preview", () => {
    for (const path of BUSINESS_ONLY) {
      assert(path === "/b" || path.startsWith("/b/") || path.startsWith("/dev/"), path);
    }

    for (const path of [...FINANCE_ROUTES, ...OWNER_ROUTES]) {
      assert(path.startsWith("/b/"), path);
    }
  });

  test("with nobody signed in, every route that is not public refuses with 401", async () => {
    assert(GUARDED.length > 0);

    for (const path of GUARDED) {
      equal(await answerOf(path), "401", path);
    }
  });

  test("with nobody signed in, the middleware sends every route that is not public to sign in, and an address no route has on to the router's 404", () => {
    for (const path of GUARDED) {
      // index.ts registers no email preview on a deploy machine, so the address of one has no route there.
      if (isDeployMachine() && DEV_PATHS.includes(path)) {
        equal(hasRoute(sampleOf(path)), false, path);
        equal(throughGate(sampleOf(path)), "next", path);

        continue;
      }

      equal(hasRoute(sampleOf(path)), true, path);
      equal(throughGate(sampleOf(path)), "302 /signin", path);
      equal(throughGate(`/${sampleOf(path)}`), "302 /signin", path);
    }

    for (const unknown of ["/nothing", "/b/nothing", "/crew/nothing", "/portal/nothing/at/all", "/signin/nothing", "/.env"]) {
      equal(hasRoute(unknown), false, unknown);
      equal(throughGate(unknown), "next", unknown);
    }
  });

  test("a customer's own user is refused with 403 by every page of the business application and the crew's page, and opens the portal", async () => {
    signInAsClient();

    for (const path of [...BUSINESS_ONLY, ...CREW_ROUTES]) {
      equal(await answerOf(path), "403", path);
    }

    for (const path of PORTAL_ROUTES) {
      equal(await opens(path), true, path);
    }
  });

  test("a crew member, who holds the staff role alone, is refused with 403 by every page of the business application, and opens the crew's pages", async () => {
    signInWith(["staff"]);

    for (const path of BUSINESS_ONLY) {
      equal(await answerOf(path), "403", path);
    }

    for (const path of CREW_ROUTES) {
      equal(await opens(path), true, path);
    }
  });

  test("the pages of the jobs are for the office, and the finished jobs that wait for an invoice are for finance", () => {
    for (const path of ["/b/board", "/b/jobs", "/b/jobs/:id", "/b/properties", "/b/properties/:id", "/b/plans", "/b/services", "/b/crews"]) {
      equal(OFFICE_ROUTES.includes(path), true, path);
    }

    equal(FINANCE_ROUTES.includes("/b/uninvoiced"), true);
  });

  test("the office opens Today, the jobs, the customers and the contacts, and is refused with 403 by the uninvoiced jobs, the invoices, the books, the users and the email pages", async () => {
    signInWith(["staff", "office"]);

    for (const path of OFFICE_ROUTES) {
      equal(await opens(path), true, path);
    }

    for (const path of [...FINANCE_ROUTES, ...OWNER_ROUTES]) {
      equal(await answerOf(path), "403", path);
    }

    for (const path of CREW_ROUTES) {
      equal(await opens(path), true, path);
    }
  });

  test("finance opens the uninvoiced jobs, the invoices and the books, and is refused with 403 by the users and the email pages", async () => {
    signInWith(["staff", "office", "finance"]);

    for (const path of [...OFFICE_ROUTES, ...FINANCE_ROUTES]) {
      equal(await opens(path), true, path);
    }

    for (const path of OWNER_ROUTES) {
      equal(await answerOf(path), "403", path);
    }
  });

  test("the owner opens every page of the business application and the crew's pages", async () => {
    signInWith(["staff", "office", "finance", "owner"]);

    for (const path of [...BUSINESS_ONLY, ...CREW_ROUTES]) {
      equal(await opens(path), true, path);
    }
  });

  test("finance without the office role opens the uninvoiced jobs and no page of the office", async () => {
    signInWith(["staff", "finance"]);

    equal(await answerOf("/b/uninvoiced"), "answered");

    for (const path of OFFICE_ROUTES) {
      equal(await answerOf(path), "403", path);
    }
  });

  test("the office or finance role without the staff role opens no page of the business application", async () => {
    signInWith(["office", "finance", "owner"]);

    for (const path of [...BUSINESS_ONLY, ...CREW_ROUTES]) {
      equal(await answerOf(path), "403", path);
    }
  });

  test("a signed-in person with no role and no customer is refused with 403 by the business application, the crew's page and the portal", async () => {
    signInWith([]);

    for (const path of [...BUSINESS_ONLY, ...CREW_ROUTES, ...PORTAL_ROUTES]) {
      equal(await answerOf(path), "403", path);
    }
  });

  test("the client role alone does not open the portal: the user has to be a customer's own", async () => {
    signInWith(["client"]);

    for (const path of PORTAL_ROUTES) {
      equal(await answerOf(path), "403", path);
    }
  });

  test("a person on staff is refused with 403 by the portal", async () => {
    signInWith(["staff", "office", "finance", "owner"]);

    for (const path of PORTAL_ROUTES) {
      equal(await answerOf(path), "403", path);
    }
  });
});
