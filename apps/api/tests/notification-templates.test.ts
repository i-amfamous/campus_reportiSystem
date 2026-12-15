import { describe, expect, it } from "vitest";
import {
  renderEmail,
  type TemplateContext,
} from "../src/modules/notifications/templates";
import type { NotificationType } from "@campus-resolve/shared";

const baseContext: TemplateContext = {
  appUrl: "http://localhost:5173",
  institutionName: "Test Institution",
  recipientName: "Test User",
};

describe("new notification templates", () => {
  it.each([
    "GOOGLE_WELCOME",
    "PASSWORD_CHANGED",
    "ACCOUNT_LOCKED",
    "ACCOUNT_REACTIVATED",
    "ACCOUNT_DEACTIVATED",
    "ROLE_CHANGED",
    "FEEDBACK_RECEIVED",
  ] as NotificationType[])("renders %s without throwing", (type) => {
    const rendered = renderEmail(type, baseContext);
    expect(rendered.subject.length).toBeGreaterThan(0);
    expect(typeof rendered.text).toBe("string");
    expect(rendered.text.length).toBeGreaterThan(0);
    expect(rendered.html.length).toBeGreaterThan(0);
  });

  it("includes the access role for ROLE_CHANGED", () => {
    const rendered = renderEmail("ROLE_CHANGED", {
      ...baseContext,
      recipientName: "Test User",
      roleLabel: "Administrator",
    });
    expect(rendered.text).toContain("Administrator");
  });

  it("mentions the feedback rating for FEEDBACK_RECEIVED", () => {
    const rendered = renderEmail("FEEDBACK_RECEIVED", {
      ...baseContext,
      detail: "Rated 4 out of 5.",
    });
    expect(rendered.text).toContain("Rated 4 out of 5.");
  });
});
