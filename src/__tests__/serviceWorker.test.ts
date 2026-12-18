/// <reference types="jest" />
/**
 * public/sw.js run in a VM with fake Cache Storage, fetch and clients.
 * Checks what the service worker stores on the device.
 */
import fs from "fs";
import path from "path";
import vm from "vm";

type Handler = (e: Record<string, unknown>) => void;

function loadSw() {
  const listeners: Record<string, Handler[]> = {};
  const stores = new Map<string, Map<string, Response>>();
  const opened: string[] = [];
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      put: async (req: Request | string, res: Response) => void m.set(typeof req === "string" ? req : req.url, res),
      match: async (req: Request | string) => m.get(typeof req === "string" ? req : req.url),
      keys: async () => [...m.keys()].map((u) => new Request(u)),
      delete: async (req: Request) => m.delete(req.url),
      addAll: async () => {},
    };
  };
  const windowsOpened: string[] = [];
  const self = {
    location: { origin: "https://app.example" },
    addEventListener: (t: string, h: Handler) => ((listeners[t] ??= []).push(h)),
    skipWaiting: () => {},
    registration: { showNotification: async () => {} },
    clients: { claim: () => {}, matchAll: async () => [], openWindow: async (u: string) => void windowsOpened.push(u) },
  };
  const sandbox = {
    self,
    caches: { open: async (n: string) => (opened.push(n), open(n)), keys: async () => [...stores.keys()], match: async () => undefined, delete: async () => true },
    fetch: async () => new Response("<html>ok</html>", { status: 200 }),
    URL, Request, Response, Promise, console,
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8"), sandbox);
  const fire = async (type: string, event: Record<string, unknown>) => {
    let p: Promise<unknown> | undefined;
    for (const h of listeners[type] ?? []) h({ ...event, respondWith: (x: Promise<unknown>) => (p = x), waitUntil: (x: Promise<unknown>) => (p = x) });
    await p;
    await new Promise((r) => setTimeout(r, 10));
  };
  const allKeys = () => [...stores.values()].flatMap((m) => [...m.keys()]);
  return { fire, allKeys, windowsOpened };
}

test("SAFE: authenticated API GETs are never cached", async () => {
  const sw = loadSw();
  const request = new Request("https://app.example/api/sync/changes?workspaceId=x", { headers: { authorization: "Bearer t" } });
  await sw.fire("fetch", { request });
  expect(sw.allKeys().some((k) => k.includes("/api/"))).toBe(false);
});

test("SAFE: a password-reset link's token is not written to Cache Storage", async () => {
  const sw = loadSw();
  const request = new Request("https://app.example/auth/reset-password?token=eyJhbGciOi.reset.token");
  Object.defineProperty(request, "mode", { value: "navigate" });
  await sw.fire("fetch", { request });
  // The page strips the token from the address bar and history, but the SW
  // stored the navigation response under the full URL.
  expect(sw.allKeys().filter((k) => k.includes("token="))).toEqual([]);
});

test("SAFE: a notification click opens only this app's own pages", async () => {
  const sw = loadSw();
  await sw.fire("notificationclick", { notification: { close: () => {}, data: { url: "https://evil.example/phish" } } });
  expect(sw.windowsOpened.every((u) => u.startsWith("https://app.example/"))).toBe(true);
});
