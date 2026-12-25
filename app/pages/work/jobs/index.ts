import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/jobs";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* Every job, with filters for its status, crew, customer and days. It is for the office. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
