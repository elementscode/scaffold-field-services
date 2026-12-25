import { Request, Response } from "@elements/app";
import config from "#config";
import { currentViewer } from "#app/shared/viewer";
import { today } from "#app/shared/work/invoicing";
import { portalData, portalVisits } from "#app/shared/work/portal";
import html from "./template";

/* The customer portal: the signed-in customer's visits, what they owe and their invoices. portalData refuses anyone
   else, as its first line. */
export default function route(req: Request, res: Response) {
  return new html({
    viewer: currentViewer(),
    data: portalData(today()),
    visits: portalVisits(),
    numberPrefix: config.accountingInvoices.numberPrefix,
  });
}
