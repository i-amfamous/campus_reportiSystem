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
    "VISITOR_NEW",
    "VISITOR_MONTHLY_SUMMARY",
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

  it("shows the address, page and browser in the new-visitor alert", () => {
    const rendered = renderEmail("VISITOR_NEW", {
      ...baseContext,
      visitorIp: "203.0.113.24",
      visitorCountry: "GH",
      visitorPath: "/tickets/new",
      visitorReferrer: "https://example.org/search",
      visitorUserAgent: "Mozilla/5.0 Chrome/120.0",
      occurredAt: new Date("2026-12-22T10:00:00Z"),
    });
    expect(rendered.text).toContain("203.0.113.24");
    expect(rendered.text).toContain("/tickets/new");
    expect(rendered.text).toContain("GH");
    expect(rendered.text).toContain("https://example.org/search");
  });

  it("summarises visits and top pages in the monthly recap", () => {
    const rendered = renderEmail("VISITOR_MONTHLY_SUMMARY", {
      ...baseContext,
      periodLabel: "November 2026",
      visitsCount: 42,
      uniqueVisitors: 17,
      summaryLines: ["/ (20)", "/help (8)"],
    });
    expect(rendered.subject).toContain("November 2026");
    expect(rendered.text).toContain("42");
    expect(rendered.text).toContain("17");
    expect(rendered.text).toContain("/help (8)");
  });
});
