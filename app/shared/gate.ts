import { Request, Response, isDeployMachine, session } from "@elements/app";
import { DEV_ROUTES, ROUTES } from "#app/routes";
import { requireStaff } from "./guard";
import { isBusiness, isCrew, isPublic } from "./routes";

/* The longest path the middleware reads. */
const LONGEST = 2048;

/**
 * The path of a request as the router matches it. The router matches
 * `req.parsedUrl`, in which "//b" and "/x/../b" are already "/b", so the
 * middleware and the router read one address. A slash at the end is
 * dropped, because "/b/" reaches the handler of "/b".
 *
 * @server
 */
export function pathOf(req: Request): string {
  const path = req.parsedUrl.pathname;
  let end = path.length;

  while (end > 1 && path.charCodeAt(end - 1) === 47) {
    end -= 1;
  }

  return path.slice(0, end);
}

/*
 * A path with its escapes decoded, "\" read as "/", repeated slashes read
 * as one and capitals read as small letters. A path that is under /b or
 * /crew only when read this way reaches no page, and it is still asked for
 * the staff role. Only the path as the router matches it is ever looked up in the
 * list of public pages.
 */
function loosely(path: string): string {
  let decoded = path;

  try {
    decoded = decodeURIComponent(path);
  } catch {
    // A path with a broken escape is read as it was sent.
  }

  return decoded.replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase();
}

/* The routes index.ts registers, each as the pattern the router matches a path with. */
const PATTERNS = (isDeployMachine() ? ROUTES : [...ROUTES, ...DEV_ROUTES]).map((route) => {
  return new URLPattern({ pathname: route.path });
});

/**
 * True when a route of the app has the path. The middleware asks it only
 * about a path that is not public, so a route it finds needs a sign in.
 *
 * @server
 */
export function hasRoute(path: string): boolean {
  return PATTERNS.some((pattern) => pattern.test({ pathname: path }));
}

/**
 * The app's middleware: who may open what. The company's home page and an
 * invoice's public link are open to anyone. Every other page needs a
 * signed-in user, and a person who is not signed in is sent to sign in.
 * An address no route has is a 404 for a person who is not signed in.
 * The business application under /b and the crew's page under /crew also
 * need the staff role, so a customer who opens one gets the 403 page.
 *
 * It sends a visitor to the right page. It is not the check: every page
 * that is not open to anyone checks its own roles in its own route (the
 * office, finance or owner roles for a page under /b, so a crew member who
 * opens one gets the 403 page), and app/routes.test.ts calls each one
 * without this middleware.
 *
 * @server
 */
export function gate(req: Request, res: Response, next: () => unknown): void {
  const path = pathOf(req);

  // No page has a path this long. One that is longer is never public and is
  // asked for the staff role without being read further.
  const long = path.length > LONGEST;

  if (!long && isPublic(path)) {
    next();

    return;
  }

  if (!session.isLoggedIn()) {
    // A page that needs a sign in sends the visitor to sign in. An address
    // no route has goes on to the router, which answers 404.
    if (long || hasRoute(path) || hasRoute(loosely(path))) {
      res.redirect("/signin", 302);

      return;
    }

    next();

    return;
  }

  const loose = loosely(path);

  if (long || isBusiness(path) || isBusiness(loose) || isCrew(path) || isCrew(loose)) {
    requireStaff();
  }

  next();
}
