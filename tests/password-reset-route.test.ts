import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The route must answer identically for existing and unknown emails.
const requestPasswordReset = vi.fn(async ({ email }: { email: string }) => ({ sent: email === "owner@aayushfitness.in" }));
vi.mock("@/lib/password-reset", async (orig) => ({
  ...(await orig<typeof import("@/lib/password-reset")>()),
  requestPasswordReset: (input: { email: string }) => requestPasswordReset(input),
  padResponseTime: async () => undefined,
}));

import { POST } from "@/app/api/password-reset/request/route";
import { setRateLimitStore, MemoryStore } from "@/lib/rate-limit";

const req = (email: string, ip = "198.51.100.1") =>
  new NextRequest("http://localhost:3000/api/password-reset/request", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000", host: "localhost:3000", "x-forwarded-for": ip },
    body: JSON.stringify({ email }),
  });

describe("POST /api/password-reset/request", () => {
  beforeEach(() => {
    setRateLimitStore(new MemoryStore());
    requestPasswordReset.mockClear();
  });

  it("returns the same body for known and unknown emails", async () => {
    const a = await POST(req("owner@aayushfitness.in", "10.0.0.1"), { params: {} });
    const b = await POST(req("nobody@example.com", "10.0.0.2"), { params: {} });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.json()).toEqual(await b.json());
    expect(requestPasswordReset).toHaveBeenCalledTimes(2);
  });

  it("silently stops sending after the per-email limit (still 200)", async () => {
    for (let i = 0; i < 5; i++) expect((await POST(req("owner@aayushfitness.in", `10.1.0.${i}`), { params: {} })).status).toBe(200);
    expect(requestPasswordReset).toHaveBeenCalledTimes(3);
  });

  it("returns 429 + Retry-After when one IP floods the endpoint", async () => {
    let last: Response | undefined;
    for (let i = 0; i < 6; i++) last = await POST(req(`user${i}@x.in`, "203.0.113.9"), { params: {} });
    expect(last!.status).toBe(429);
    expect(Number(last!.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("blocks cross-origin posts", async () => {
    const r = new NextRequest("http://localhost:3000/api/password-reset/request", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example", host: "localhost:3000" },
      body: JSON.stringify({ email: "owner@aayushfitness.in" }),
    });
    expect((await POST(r, { params: {} })).status).toBe(403);
  });
});
