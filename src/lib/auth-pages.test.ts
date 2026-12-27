import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("public auth pages", () => {
  it("still render the Clerk forms beside the account explanation", () => {
    const signUp = readFileSync("src/app/(auth)/sign-up/[[...sign-up]]/page.tsx", "utf8");
    const signIn = readFileSync("src/app/(auth)/sign-in/[[...sign-in]]/page.tsx", "utf8");

    expect(signUp).toContain("<SignUp");
    expect(signIn).toContain("<SignIn");
    expect(signUp).toContain("Keep going after the fit check.");
    expect(signIn).toContain("Sign in to keep the search moving.");
  });
});
