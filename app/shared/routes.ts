import { OFFICE, STAFF } from "./access";

/*
 * The map of the app. The root of the domain is the site customers see: the
 * company's home page, the invoice a customer opens from a link, and the
 * customer portal. The business application, which the office uses, is
 * everything under /b. The crew's page is /crew.
 */

/** Where the business application is mounted. */
export const BUSINESS = "/b";

/** Where a signed-in crew member lands. */
export const CREW = "/crew";

/** Where a signed-in customer lands. */
export const PORTAL = "/portal";

/**
 * The pages a person can open before signing in. A path that ends with "/"
 * also opens every page under it. An invoice's public page and the
 * unsubscribe page check the signed token in their link instead of a
 * session, and the email webhook checks Amazon's signature. /account and
 * /signin/continue send a visitor to /signin themselves. /signout has no
 * page: signing out is the rpc of app/shared/sign-out.ts. It is listed so
 * the address answers 404 for everyone.
 */
const PUBLIC = [
  "/",
  "/pay/",
  "/email/hooks/sns",
  "/email/unsubscribe/",
  "/account",
  "/signin",
  "/signin/continue",
  "/signout",
  "/signup",
  "/password/forgot",
  "/password/reset/",
  "/signin/verify",
];

/** True for a page that needs no signed-in user. */
export function isPublic(path: string): boolean {
  return PUBLIC.some((open) => {
    if (open !== "/" && open.endsWith("/")) {
      return path.startsWith(open);
    }

    return path === open;
  });
}

/** True for a page of the business application. */
export function isBusiness(path: string): boolean {
  return path === BUSINESS || path.startsWith(`${BUSINESS}/`);
}

/** True for the crew's page and the pages under it. */
export function isCrew(path: string): boolean {
  return path === CREW || path.startsWith(`${CREW}/`);
}

/** True for a user who works at the company, as opposed to a customer. */
export function isStaff(roles: string[]): boolean {
  return STAFF.every((role) => roles.includes(role));
}

/** True for a user who works in the office, as opposed to a crew member. */
export function isOffice(roles: string[]): boolean {
  return OFFICE.every((role) => roles.includes(role));
}

/** True for a page of the customer portal. */
export function isPortal(path: string): boolean {
  return path === PORTAL || path.startsWith(`${PORTAL}/`) || path.startsWith(`${PORTAL}?`);
}

/**
 * Where a person lands after signing in: the business application for the
 * office, the crew's page for a crew member, and the portal for a customer.
 */
export function landingFor(roles: string[]): string {
  if (isOffice(roles)) {
    return BUSINESS;
  }

  return isStaff(roles) ? CREW : PORTAL;
}
