import { request } from "node:http";
import { describe, expect, it } from "vitest";
import { SCREEN_ID } from "./helpers/fakes.js";
import { servedWorkspace } from "./helpers/served.js";

/** A raw request, so the test sets Host and Origin exactly as another page or a rebound domain would. */
function raw(
  origin: string,
  path: string,
  options: { method?: string; headers?: Record<string, string> } = {},
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    // The path goes as written, never normalized, as a hand-made request would send it.
    const { hostname, port } = new URL(origin);
    const headers = options.headers;
    const sent = request({ hostname, port, path, method: options.method ?? "GET", headers }, (response) => {
      let body = "";
      response.on("data", (chunk: Buffer) => {
        body += chunk.toString();
      });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
    });
    sent.on("error", reject);
    sent.end(options.method === "POST" ? JSON.stringify({ screen: SCREEN_ID }) : undefined);
  });
}

describe("the local server's security", () => {
  it("signs a browser in only through the link with the session's token", async () => {
    const { signedIn, server, origin, cookie } = await servedWorkspace();
    expect(signedIn.status).toBe(303);
    expect(signedIn.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict; Path=\//);
    expect(cookie).toMatch(/^variants-\d+=/);
    const forged = `${origin}/session/${"x".repeat(new URL(server.url).pathname.length - "/session/".length)}`;
    expect((await fetch(forged, { redirect: "manual" })).status).toBe(401);
  });

  it("refuses the page, the API and previews without the session cookie", async () => {
    const { origin } = await servedWorkspace();
    for (const pathname of ["/", "/api/events", "/api/previews/original.png", "/assets/app.js"]) {
      expect((await raw(origin, `${pathname}`)).status).toBe(401);
    }
  });

  it("needs the cookie for a path that only starts like the sign-in link", async () => {
    const { origin } = await servedWorkspace();
    for (const pathname of ["/session/../api/events", "/session/%2e%2e/api/events"]) {
      expect((await raw(origin, `${pathname}`)).status).toBe(401);
    }
    const use = await raw(origin, `/session/../api/use`, { method: "POST", headers: { origin } });
    expect(use.status).toBe(401);
    expect((await raw(origin, "//[")).status).toBe(400);
  });

  it("refuses another host name, so a rebound domain can't reach it", async () => {
    const { origin, cookie } = await servedWorkspace();
    const response = await raw(origin, `/`, { headers: { cookie, host: "attacker.example" } });
    expect(response.status).toBe(403);
  });

  it("refuses requests from another page's origin, and changes without this page's origin", async () => {
    const { origin, cookie } = await servedWorkspace();
    const other = await raw(origin, `/api/events`, { headers: { cookie, origin: "http://127.0.0.1:1" } });
    expect(other.status).toBe(403);
    const noOrigin = await raw(origin, `/api/open`, { method: "POST", headers: { cookie } });
    expect(noOrigin.status).toBe(403);
    const ours = await raw(origin, `/api/open`, { method: "POST", headers: { cookie, origin } });
    expect(ours.status).toBe(202);
  });

  it("serves the page with a policy that allows only its own scripts and connections", async () => {
    const { call } = await servedWorkspace();
    const page = await call("/");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect((await call("/assets/app.js")).headers.get("content-type")).toContain("text/javascript");
    for (const pathname of ["/assets/../index.html", "/assets/%2e%2e/index.html", "/assets/a/b.js"]) {
      expect((await call(pathname)).status).toBe(404);
    }
  });
});
