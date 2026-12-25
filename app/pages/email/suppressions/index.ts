import { Request, Response } from "@elements/app";
import load from "@elements/email/pages/suppressions";
import { shellFor } from "#app/shared/shell";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
