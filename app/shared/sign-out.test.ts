import { session, test, equal } from "@elements/app";
import * as auth from "@elements/auth";
import { DEV_ROUTES, ROUTES } from "#app/routes";
import { endSession } from "./sign-out";

test("signing out", () => {
  test("the rpc ends the session of the person who calls it", () => {
    const user = auth.createUser({ email: "leaving@sign-out.example.com", name: "Test", roles: [] });

    auth.signIn(user.id);
    equal(session.isLoggedIn(), true);

    endSession();

    equal(session.isLoggedIn(), false);
    equal(auth.currentUser(), undefined);
  });

  test("with nobody signed in the rpc does nothing", () => {
    endSession();

    equal(session.isLoggedIn(), false);
  });

  test("no route signs a person out, so no address requested with GET does", () => {
    equal([...ROUTES, ...DEV_ROUTES].some((route) => route.path.includes("signout")), false);
  });
});
