import { redirect } from "@elements/app";
import * as auth from "@elements/auth";

/**
 * Ends the session of the person who calls it. It takes no argument: the
 * session is the caller's own. With nobody signed in it does nothing.
 *
 * Signing out is an rpc and not a page, so a link or an image on another
 * site cannot sign a person out by making their browser request an address.
 *
 * @rpc
 */
export function endSession(): void {
  auth.signOut();
}

/**
 * The click handler of every Sign out link: it ends the session, then opens
 * the sign-in page. The link's own address is the sign-in page, which the
 * click does not follow.
 */
export function signOutFrom(event: Event): void {
  event.preventDefault();
  endSession();
  redirect("/signin");
}
