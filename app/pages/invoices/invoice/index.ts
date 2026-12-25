import { Request, Response, getAppUrl } from "@elements/app";
import load from "@elements/accounting-invoices/pages/invoice";
import { shellFor } from "#app/shared/shell";
import { invoiceBooks } from "./books";
import html from "./template";

export default function route(req: Request, res: Response) {
  const data = load(req, res);

  // The link a person copies from the page to send a client is a full
  // address: the app's URL, then the /pay/:token route of index.ts, which
  // the template writes.
  return new html({
    shell: shellFor(req),
    data,
    appUrl: getAppUrl(),
    books: invoiceBooks(data.invoice),
  });
}
