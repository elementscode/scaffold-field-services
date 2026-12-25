/* Who may open each part of the app. Roles are intersecting sets: a check
   names the roles it requires, and the signed-in user needs every one. */

/** The role of everyone who works at the company. A crew member holds this role alone. */
export const STAFF = ["staff"];

/** The roles the pages of the business application require: Today, the customers and their contacts. */
export const OFFICE = ["staff", "office"];

/** The roles the invoices and books pages require. */
export const FINANCE = ["staff", "finance"];

/** The roles the users page and the email pages require. */
export const OWNER = ["staff", "owner"];

/** No role: a check with this list passes for anyone who is signed in. */
export const SIGNED_IN: string[] = [];

/** The role of a customer who signs in to the portal. */
export const CLIENT = ["client"];
