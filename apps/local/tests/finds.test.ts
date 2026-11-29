import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { findFor } from "../src/client/find-source.js";
import { downloadPicture, isPublicAddress } from "../src/server/download-picture.js";
import { FindPictures, MAX_PICTURES_BYTES } from "../src/server/find-pictures.js";
import { appRepo, openWorkspace, servedWorkspace } from "./helpers/served.js";

const never = new AbortController().signal;
const FIND = {
  title: "Calm onboarding",
  url: "https://example.com/onboarding",
  why: "One question per screen.",
};
const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(64)]);
const png = (bytes: number) => Buffer.concat([PNG, Buffer.alloc(bytes)]);

/** A picture server on this machine, which tests reach by widening which addresses are allowed. */
async function pictureServer() {
  const held: (() => void)[] = [];
  const server = createServer((request, response) => {
    if (request.url === "/ok.png") return response.end(PNG);
    if (request.url === "/big.png") return response.end(png(2_100_000));
    if (request.url?.startsWith("/large")) return response.end(png(1_500_000));
    if (request.url === "/page.html") return response.end("<!doctype html>");
    if (request.url === "/slow.png") return void held.push(() => response.end(PNG));
    if (request.url === "/moved") return response.writeHead(302, { location: "/ok.png" }).end();
    return response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return Object.assign(origin, { held });
}

const anywhere = (_address: string) => true;
const download = (url: string, isAllowed = anywhere) =>
  downloadPicture(url, { signal: never, isAllowed, budget: { left: MAX_PICTURES_BYTES } });

describe("a find's picture", () => {
  it("reaches only public addresses, by name or number", async () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "::1"])
      expect(isPublicAddress(address)).toBe(false);
    for (const address of ["fc00::1", "fe80::1", "::ffff:192.168.0.1", "0.0.0.0"])
      expect(isPublicAddress(address)).toBe(false);
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:4700::1")).toBe(true);

    const origin = await pictureServer();
    await expect(download(`${origin}/ok.png`, isPublicAddress)).rejects.toThrow("isn't allowed");
    const port = new URL(origin).port;
    await expect(download(`http://localhost:${port}/ok.png`, isPublicAddress)).rejects.toThrow(
      "isn't allowed",
    );
    await expect(download("file:///etc/passwd")).rejects.toThrow("isn't allowed");
    await expect(download(`http://user:secret@127.0.0.1:${port}/ok.png`)).rejects.toThrow("isn't allowed");
    for (const literal of [
      "http://[::ffff:7f00:1]/",
      "http://2130706433/",
      "http://0/",
      "http://[64:ff9b::7f00:1]/",
    ])
      await expect(download(literal, isPublicAddress)).rejects.toThrow("isn't allowed");
    for (const address of [
      "198.18.0.1",
      "192.0.0.8",
      "224.0.0.1",
      "240.0.0.1",
      "2002:7f00:1::",
      "fec0::1",
      "::7f00:1",
    ])
      expect(isPublicAddress(address)).toBe(false);
  });

  it("is a png, jpg or webp by its bytes, under 2 MB, and never follows a redirect", async () => {
    const origin = await pictureServer();
    await expect(download(`${origin}/ok.png`)).resolves.toEqual({ data: PNG, type: "png" });
    await expect(download(`${origin}/big.png`)).rejects.toThrow("too large");
    await expect(download(`${origin}/page.html`)).rejects.toThrow("isn't a png");
    await expect(download(`${origin}/moved`)).rejects.toThrow("couldn't be downloaded");
  });

  it("keeps a search's pictures in memory within its total, and a find whose picture fails has none", async () => {
    const origin = await pictureServer();
    const pictures = new FindPictures(anywhere);
    const finds = Array.from({ length: 20 }, (_, index) => ({
      ...FIND,
      url: `https://example.com/${index}`,
      imageUrl: `${origin}/large-${index}.png`,
    }));
    const shown = await pictures.save([{ ...FIND, imageUrl: `${origin}/page.html` }, ...finds], never);
    expect(shown[0]).toEqual(FIND);
    const saved = shown.flatMap((find) => ("image" in find && find.image !== undefined ? [find.image] : []));
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.length).toBeLessThan(finds.length);
    const bytes = saved.reduce(
      (total, image) => total + (pictures.get(image.slice("/api/finds/".length))?.data.length ?? 0),
      0,
    );
    expect(bytes).toBeLessThanOrEqual(MAX_PICTURES_BYTES);
  });
});

describe("a search's pictures", () => {
  it("are kept from the last save only: a new save or clearing drops a slower one's late pictures", async () => {
    const origin = await pictureServer();
    const pictures = new FindPictures(anywhere);
    const slow = [{ ...FIND, imageUrl: `${origin}/slow.png` }];
    const first = pictures.save(slow, never).catch((error: unknown) => error);
    await expect.poll(() => origin.held.length).toBe(1);
    const [second] = await pictures.save([{ ...FIND, imageUrl: `${origin}/ok.png` }], never);
    for (const release of origin.held.splice(0)) release();
    expect(await first).toBeInstanceOf(Error);
    expect(second?.image).toBeDefined();
    expect(pictures.get(second?.image?.slice("/api/finds/".length) ?? "")).toBeDefined();

    const third = pictures.save(slow, never).catch((error: unknown) => error);
    await expect.poll(() => origin.held.length).toBe(1);
    pictures.clear();
    for (const release of origin.held.splice(0)) release();
    expect(await third).toBeInstanceOf(Error);
    expect(pictures.get(second?.image?.slice("/api/finds/".length) ?? "")).toBeUndefined();
  });

  it("count the liked ones kept against the session's total", async () => {
    const origin = await pictureServer();
    const pictures = new FindPictures(anywhere);
    const large = (n: number) => ({
      ...FIND,
      url: `https://example.com/${n}`,
      imageUrl: `${origin}/large-${n}.png`,
    });
    const first = await pictures.save([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(large), never);
    const liked = first.filter((find) => "image" in find && find.image !== undefined).slice(0, 4);
    const next = await pictures.save(
      [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map(large),
      never,
      liked,
    );
    const bytes = [...liked, ...next].reduce(
      (total, find) =>
        total +
        ("image" in find
          ? (pictures.get(find.image?.slice("/api/finds/".length) ?? "")?.data.length ?? 0)
          : 0),
      0,
    );
    expect(bytes).toBeLessThanOrEqual(MAX_PICTURES_BYTES);
    expect(next.filter((find) => "image" in find && find.image !== undefined).length).toBeLessThan(12);
  });
});

describe("finding inspiration in the workspace", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("gives the page a way to find only when the agent can search, and checks what comes back", async () => {
    expect(findFor(false)).toBeUndefined();
    const fetch = vi.fn(async () => Response.json([FIND, { title: "No link" }], { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    const source = findFor(true);
    await expect(source?.find("onboarding", never)).rejects.toThrow();
    fetch.mockResolvedValueOnce(Response.json([FIND], { status: 202 }));
    await expect(source?.find("onboarding", never)).resolves.toEqual([FIND]);
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/find",
      expect.objectContaining({ body: '{"query":"onboarding"}' }),
    );
    source?.clearFinds();
    expect(fetch).toHaveBeenLastCalledWith("/api/find/clear", expect.objectContaining({ method: "POST" }));
  });

  it("serves only the last search's pictures, keeps the liked ones for Find more, and lets go when told", async () => {
    const origin = await pictureServer();
    const { post, call, findInspiration } = await servedWorkspace(
      undefined,
      undefined,
      new FindPictures(anywhere),
    );
    const withPicture = (n: number) => ({
      ...FIND,
      url: `https://example.com/${n}`,
      imageUrl: `${origin}/ok.png`,
    });
    const search = async (body: unknown) =>
      (await (await post("/api/find", body)).json()) as { image: string }[];
    const status = async (image: string) => (await call(image)).status;

    findInspiration.mockResolvedValueOnce([withPicture(1), withPicture(2)]);
    const [first, second] = await search({ query: "cards" });
    expect(first?.image).toMatch(/^\/api\/finds\/[\w-]+\.png$/);
    const served = await call(first?.image ?? "");
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await served.arrayBuffer())).toEqual(PNG);
    expect(await status("/api/finds/nothing.png")).toBe(404);

    const liked = { ...FIND, url: "https://example.com/1", image: first?.image };
    findInspiration.mockResolvedValueOnce([withPicture(3)]);
    const [third] = await search({
      query: "cards",
      more: { seen: [liked.url, "https://example.com/2"], liked: [liked] },
    });
    expect(findInspiration).toHaveBeenLastCalledWith("cards", expect.any(AbortSignal), {
      seen: [liked.url, "https://example.com/2"],
      liked: [{ title: FIND.title, why: FIND.why }],
    });
    expect(await status(first?.image ?? "")).toBe(200);
    expect(await status(second?.image ?? "")).toBe(404);
    expect(await status(third?.image ?? "")).toBe(200);

    findInspiration.mockResolvedValueOnce([]);
    await search({ query: "other cards" });
    expect(await status(first?.image ?? "")).toBe(404);
    expect(await status(third?.image ?? "")).toBe(404);

    findInspiration.mockResolvedValueOnce([withPicture(4)]);
    const [fourth] = await search({ query: "cards" });
    expect((await post("/api/find/clear", {})).status).toBe(202);
    expect(await status(fourth?.image ?? "")).toBe(404);
  });

  it("runs one search at a time, and closing stops the last and waits for it to clean up", async () => {
    const { workspace, findInspiration } = await openWorkspace(await appRepo(), await tempDir());
    expect(workspace.snapshot().project.canFind).toBe(true);
    let cleaned = false;
    findInspiration.mockImplementation(
      (_query, signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () =>
            setTimeout(() => {
              cleaned = true;
              reject(new Error("Stopped."));
            }, 20),
          ),
        ),
    );
    const first = workspace.find("cards", never).catch(() => "stopped");
    void workspace.find("cards again", never).catch(() => undefined);
    expect(await first).toBe("stopped");
    cleaned = false;
    await workspace.close();
    expect(cleaned).toBe(true);
  });
});
