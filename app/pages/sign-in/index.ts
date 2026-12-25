import { Request, Response, isDeployMachine, redirect } from "@elements/app";
import load from "@elements/auth-password/pages/sign-in";
import { shellFor } from "#app/shared/shell";
import config from "#config";
import { demoCard } from "#app/demo/users";
import html from "./template";

export default function route(req: Request, res: Response) {
  const data = load(req, res);

  // A person who is already signed in goes on to where a sign in ends.
  if (data.signedIn) {
    redirect("/signin/continue");

    return;
  }

  // The chart of accounts, the demo users and the demo company are rows the
  // migrations in app/migrations insert, so this route only renders. The
  // card that lists the demo users is drawn on a local machine only.
  const demo = demoCard(config.demo.enabled, isDeployMachine());

  return new html({
    shell: shellFor(req),
    data,
    demoUsers: demo.users,
    demoPassword: demo.password,
  });
}
