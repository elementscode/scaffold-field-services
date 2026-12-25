import { Request, Response } from "@elements/app";
import { currentViewer } from "#app/shared/viewer";
import { today } from "#app/shared/work/invoicing";
import { portalClient, portalProperties, portalServices } from "#app/shared/work/portal";
import html from "./template";

/* The portal's form that asks for a visit. It is for a customer's own user: portalClient refuses anyone else. */
export default function route(req: Request, res: Response) {
  const client = portalClient();

  return new html({
    viewer: currentViewer(),
    clientName: client.name,
    properties: portalProperties(),
    services: portalServices(),
    today: today(),
  });
}
