import { beforeEach, afterEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import {
  ApiClient,
  buildApp,
  clock,
  createUser,
  prisma,
  resetDatabase,
} from "./helpers/test-app";

const app: Express = buildApp();
let client: ApiClient;

describe("account lockout", () => {
  beforeEach(async () => {
    await resetDatabase();
    client = new ApiClient(app);
  });

  afterEach(() => {
    clock.reset();
  });

  it("locks the account and emails the user after too many failed sign-ins", async () => {
    const user = await createUser({ email: "lock@example.com" });

    for (let attempt = 0; attempt < 8; attempt += 1) {
      await client.post("/api/v1/auth/login", {
        email: "lock@example.com",
        password: "wrong-password",
      });
    }

    const locked = await prisma.user.findUnique({ where: { id: user.id } });
    expect(locked?.lockedUntil).not.toBeNull();

    const notification = await prisma.notification.findFirst({
      where: { type: "ACCOUNT_LOCKED", recipient: { id: user.id } },
    });
    expect(notification).not.toBeNull();
  });
});
