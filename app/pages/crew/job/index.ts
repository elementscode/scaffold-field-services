import { Request, Response } from "@elements/app";
import { requireStaff } from "#app/shared/guard";
import { currentViewer } from "#app/shared/viewer";
import { crewJobPage } from "#app/shared/work/crew";
import html from "./template";

/* One job, as its crew reads it on a phone. It is for everyone who works at the company, and crewJobPage opens a
   crew member only a job of their own crew. */
export default function route(req: Request, res: Response) {
  requireStaff();

  return new html({
    viewer: currentViewer(),
    data: crewJobPage(req, res),
  });
}
