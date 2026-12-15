import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Express } from "express";

const { identity } = vi.hoisted(() => ({
  identity: {
    email: "new.student@gmail.com",
    name: "New Student",
    sub: "sub-1",
  },
}));

vi.mock("../src/modules/auth/google-identity", () => ({
  verifyGoogleCredential: vi.fn(async () => identity),
}));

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

describe("Google sign-in", () => {
  beforeEach(async () => {
    await resetDatabase();
    client = new ApiClient(app);
  });

  afterEach(() => {
    clock.reset();
  });

  it("creates a student account on first Google sign-in and queues a welcome email", async () => {
    const response = await client.post("/api/v1/auth/google", {
      credential: "x".repeat(32),
    });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe("new.student@gmail.com");
    expect(response.body.user.accountStatus).toBe("ACTIVE");

    const user = await prisma.user.findUnique({
      where: { email: "new.student@gmail.com" },
      include: { roles: { include: { role: true } } },
    });
    expect(user).not.toBeNull();
    expect(user!.passwordHash).toBeNull();
    expect(user!.emailVerifiedAt).not.toBeNull();
    expect(user!.roles.map((role) => role.role.name)).toEqual(["STUDENT"]);

    const notification = await prisma.notification.findFirst({
      where: {
        type: "GOOGLE_WELCOME",
        recipient: { email: "new.student@gmail.com" },
      },
    });
    expect(notification).not.toBeNull();
    expect((notification!.payload as { detail?: string }).detail).toContain(
      "Google",
    );
  });

  it("signs into an existing account without creating a duplicate", async () => {
    await createUser({ email: "existing@gmail.com", roles: ["STUDENT"] });
    identity.email = "existing@gmail.com";

    const response = await client.post("/api/v1/auth/google", {
      credential: "x".repeat(32),
    });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe("existing@gmail.com");

    const users = await prisma.user.findMany({
      where: { email: "existing@gmail.com" },
    });
    expect(users).toHaveLength(1);

    const notification = await prisma.notification.findFirst({
      where: { type: "GOOGLE_WELCOME" },
    });
    expect(notification).toBeNull();
  });
});
