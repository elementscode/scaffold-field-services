import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/my-day";
import { requireStaff } from "#app/shared/guard";
import { currentViewer } from "#app/shared/viewer";
import { emptyCrewDay, hasCrewDay } from "#app/shared/work/crew";
import html from "./template";

/* The crew's page, where a crew member lands after signing in: the day's jobs of their own crew. It is for everyone
   who works at the company. A crew member who is in no crew yet has a day with no job. */
export default function route(req: Request, res: Response) {
  requireStaff();

  return new html({
    viewer: currentViewer(),
    data: hasCrewDay() ? load(req, res) : emptyCrewDay(),
  });
}
