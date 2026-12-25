import { Request, Response } from "@elements/app";
import load from "@elements/auth-two-factor/pages/two-factor-setup";
import { requireSignedIn } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

/* Two-factor is for every signed-in person. The office sees the page inside
   the business application, and a crew member and a customer see it on the
   public site. */
export default function route(req: Request, res: Response) {
  requireSignedIn();

  return new html({
    shell: shellFor(req),
    viewer: currentViewer(),
    data: load(req, res),
  });
}
