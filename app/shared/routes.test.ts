import { test, equal } from "@elements/app";
import { isBusiness, isCrew, isOffice, isPublic, isStaff, landingFor } from "./routes";

test("the map of the app", () => {
  test("the public site, an invoice's link and the sign-in pages are open to anyone", () => {
    equal(isPublic("/"), true);
    equal(isPublic("/pay/abc.def"), true);
    equal(isPublic("/signin"), true);
    equal(isPublic("/password/reset/abc123"), true);
    equal(isPublic("/signin/verify"), true);
  });

  test("the portal, two-factor setup, the crew's page and the business application need a sign in", () => {
    equal(isPublic("/portal"), false);
    equal(isPublic("/portal/invoices/1"), false);
    equal(isPublic("/account/twofactor"), false);
    equal(isPublic("/crew"), false);
    equal(isPublic("/b"), false);
    equal(isPublic("/b/books/journal"), false);
  });

  test("only /b and the pages under it are the business application", () => {
    equal(isBusiness("/b"), true);
    equal(isBusiness("/b/invoices"), true);
    equal(isBusiness("/blog"), false);
    equal(isBusiness("/portal"), false);
    equal(isBusiness("/crew"), false);
  });

  test("only /crew and the pages under it are the crew's", () => {
    equal(isCrew("/crew"), true);
    equal(isCrew("/crew/jobs/1"), true);
    equal(isCrew("/crews"), false);
    equal(isCrew("/b/crew"), false);
  });

  test("staff hold the staff role, the office holds the office role with it, and a customer holds neither", () => {
    equal(isStaff(["staff", "finance"]), true);
    equal(isStaff(["finance"]), false);
    equal(isStaff(["client"]), false);
    equal(isOffice(["staff", "office"]), true);
    equal(isOffice(["staff"]), false);
    equal(isOffice(["office"]), false);
  });

  test("after sign in the office lands on the business application, a crew member on the crew's page and a customer on the portal", () => {
    equal(landingFor(["staff", "office"]), "/b");
    equal(landingFor(["staff", "office", "finance", "owner"]), "/b");
    equal(landingFor(["staff"]), "/crew");
    equal(landingFor(["staff", "finance"]), "/crew");
    equal(landingFor(["client"]), "/portal");
    equal(landingFor([]), "/portal");
  });
});
