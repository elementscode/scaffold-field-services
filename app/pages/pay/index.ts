import { Request, Response } from "@elements/app";
import load from "@elements/accounting-invoices/pages/pay";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

/* An invoice as its client sees it, from the signed link the firm sent. No
   sign in is needed: the package's load checks the token in the link. */
export default function route(req: Request, res: Response) {
  return new html({
    viewer: currentViewer(),
    data: load(req, res),
  });
}
