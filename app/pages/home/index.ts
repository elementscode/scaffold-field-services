import { Request, Response } from "@elements/app";
import config from "#config";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

/* The company's home page, open to anyone. The office in its contact block is
   the address config.jsoc gives for the head of an invoice. */
export default function route(req: Request, res: Response) {
  const business = config.accountingInvoices.business;

  return new html({
    viewer: currentViewer(),
    office: { lines: business.lines, phone: business.phone },
  });
}
