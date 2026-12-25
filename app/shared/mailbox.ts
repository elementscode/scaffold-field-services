import { isEmailAddress } from "@elements/app";

/**
 * True for the address of one mailbox, such as "ana@example.com": at most
 * 254 characters, one "@" with text on both sides, and no comma, semicolon,
 * angle bracket, quote, space or control character. "a@x.test, b@evil.test"
 * is two addresses, and a mail program would write to both, so it is
 * refused. The check is isEmailAddress of @elements/app, which reads the
 * text once after its length.
 *
 * A form of the app that takes an email address checks it with this before
 * the address is stored or written to.
 */
export function isMailbox(address: unknown): address is string {
  return typeof address === "string" && isEmailAddress(address);
}
