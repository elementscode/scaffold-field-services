import { Request, Response, test, assert, equal } from "@elements/app";
import load from "@elements/auth-password/pages/sign-in";
import { DEMO_PASSWORD, DEMO_USERS, demoCard } from "#app/demo/users";
import html from "./template";

/* The sign-in page as the server sends it, with a demo card. */
function pageWith(enabled: boolean, deployMachine: boolean): string {
  const request = { url: "/signin", headers: {}, params: {}, query: {} } as unknown as Request;
  const card = demoCard(enabled, deployMachine);

  return new html({
    data: load(request, {} as Response),
    demoUsers: card.users,
    demoPassword: card.password,
  }).toHtml();
}

/* True when the page holds a demo user's name or email, or the demo password. */
function showsDemo(page: string): boolean {
  return page.includes(DEMO_PASSWORD) || DEMO_USERS.some((demo) => page.includes(demo.email) || page.includes(demo.name));
}

test("the demo card of the sign-in page", () => {
  test("a demo on a local machine has the demo users and their password", () => {
    equal(demoCard(true, false), { users: DEMO_USERS, password: DEMO_PASSWORD });
  });

  test("a deploy machine has no demo user and no password, whatever DEMO is", () => {
    equal(demoCard(true, true), { users: [], password: "" });
    equal(demoCard(false, true), { users: [], password: "" });
  });

  test("with DEMO=false a local machine has none either", () => {
    equal(demoCard(false, false), { users: [], password: "" });
  });

  test("the page draws every demo user and the password on a local machine", () => {
    const page = pageWith(true, false);

    assert(page.includes(DEMO_PASSWORD), "no demo password");

    for (const demo of DEMO_USERS) {
      assert(page.includes(demo.email), `no ${demo.email}`);
    }
  });

  test("the page a deploy machine sends holds no demo name, email or password", () => {
    equal(showsDemo(pageWith(true, true)), false);
    equal(showsDemo(pageWith(false, true)), false);
    equal(showsDemo(pageWith(false, false)), false);
  });
});
