import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/plans";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* The recurring plans, each with its rhythm, its crew and its next visit. It is for the office. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
