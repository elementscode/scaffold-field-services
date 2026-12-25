import type { Request } from "@elements/app";

/** What the frame of every page needs from the request. */
export interface Shell {
  /** Whether the sidebar is open: the reader's last choice, kept in a cookie. */
  sidebarOpen: boolean;

  /** The name of the signed-in person, or "" on a page with nobody signed in. */
  userName: string;

  /** True for a person with the office role, who is shown Today, the customers and the contacts. */
  office?: boolean;

  /** True for a person with the finance role, who is shown the invoices and books links. */
  finance?: boolean;

  /** True for the owner, who is also shown the users link. */
  owner?: boolean;
}

/**
 * The frame of a page for a request. The sidebar writes its state to the
 * sidebar_state cookie each time it is opened or collapsed, and the page is
 * rendered with that state, so the sidebar is the same on every page.
 */
export function shellOf(req: Request, userName: string = "", roles: string[] = []): Shell {
  // The expression reads at most the first 8192 characters of the header.
  const cookies = String(req.headers.cookie ?? "").slice(0, 8192);
  const found = /(?:^|; )sidebar_state=(true|false)/.exec(cookies);

  return {
    sidebarOpen: found?.[1] !== "false",
    userName,
    office: roles.includes("office"),
    finance: roles.includes("finance"),
    owner: roles.includes("owner"),
  };
}
