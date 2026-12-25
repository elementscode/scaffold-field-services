import { test, assert } from "@elements/app";
import html from "./template";

test("the server error page", () => {
  test("\"Try again\" is a button, and the page holds no javascript: address", () => {
    const page = new html().toHtml();
    const button = /<button [^>]*type='button'[^>]*>(?:(?!<\/button>).)*Try again/s;

    assert(button.test(page), "no button");
    assert(!page.toLowerCase().includes("javascript:"), "a javascript: address");
  });
});
