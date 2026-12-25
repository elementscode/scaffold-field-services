import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/uninvoiced";
import { requireFinance } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* The finished jobs no invoice has billed, by customer, with the button that makes a customer's invoice. It is for
   finance. */
export default function route(req: Request, res: Response) {
  requireFinance();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
