const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fsp = require("node:fs").promises;
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const { createOnwayClient, MIN_INTERVAL_MS } = require("../onway");
const { createGpsRouter, chileDayRange } = require("../gps-routes");

const ENV = { ONWAY_CLIENT_ID: "cid", ONWAY_CLIENT_SECRET: "csecret", ONWAY_USERNAME: "user", ONWAY_PASSWORD: "pass" };

function json(status, body, headers = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

function fakeUpstream(script = {}) {
  const calls = [];
  let sessions = 0;
  const fetchImpl = async (url, options) => {
    const target = new URL(url);
    calls.push({ method: options.method, path: target.pathname, search: target.search, auth: options.headers?.Authorization, body: options.body });
    if (target.hostname === "location-world.auth0.com") return json(200, { access_token: `tok${calls.length}`, expires_in: 86400, scope: "read:users" });
    if (target.pathname.endsWith("/sessions")) {
      sessions += 1;
      return json(200, { clientId: `c/${sessions}`, userId: `u+${sessions}` });
    }
    const next = script[target.pathname]?.shift();
    return next ? next() : json(200, { records: 0, content: [] });
  };
  return { fetchImpl, calls };
}

function client(upstream, extra = {}) {
  let clock = 1_000_000;
  return createOnwayClient({ env: ENV, fetchImpl: upstream.fetchImpl, now: () => clock, sleep: async (ms) => { clock += ms; extra.slept?.push(ms); }, ...extra });
}

test("reuses token and session, encodes encrypted ids and respects 2 req/s", async () => {
  const upstream = fakeUpstream();
  const slept = [];
  const onway = client(upstream, { slept });
  await onway.listDevices({ page: 0, pageSize: 5 });
  await onway.getLastLocation("dev/1+x");
  const auth = upstream.calls.filter((call) => call.path === "/oauth/token");
  const sessions = upstream.calls.filter((call) => call.path.endsWith("/sessions"));
  assert.equal(auth.length, 1);
  assert.equal(sessions.length, 1);
  assert.deepEqual(JSON.parse(auth[0].body), { client_id: "cid", client_secret: "csecret", audience: "https://customer-api.location-world.com", grant_type: "client_credentials" });
  const last = upstream.calls.at(-1);
  assert.equal(last.path, "/v1/fleet/entelfleet/users/u%2B1/devices/dev%2F1%2Bx/last-location");
  assert.equal(last.auth, "Bearer tok1");
  assert.ok(slept.every((ms) => ms <= MIN_INTERVAL_MS) && slept.length >= 2);
});

test("persists the access token and reuses it without regenerating for the same cache", async () => {
  const temporary = await fsp.mkdtemp(path.join(os.tmpdir(), "onway-token-"));
  const cachePath = path.join(temporary, "token.json");
  const upstream = fakeUpstream();
  const onway = createOnwayClient({
    env: { ...ENV, ONWAY_TOKEN_CACHE_PATH: cachePath },
    fetchImpl: upstream.fetchImpl,
    sleep: async () => {},
    now: () => 1_000_000
  });
  await onway.listDevices({});

  const second = createOnwayClient({
    env: { ...ENV, ONWAY_TOKEN_CACHE_PATH: cachePath },
    fetchImpl: upstream.fetchImpl,
    sleep: async () => {},
    now: () => 1_000_000
  });
  await second.listDevices({});

  assert.equal(upstream.calls.filter((call) => call.path === "/oauth/token").length, 1);
  assert.equal(upstream.calls.filter((call) => call.path.endsWith("/sessions")).length, 2);
  await fsp.rm(temporary, { recursive: true, force: true });
});

test("recreates the session on 409 and retries 429 with backoff", async () => {
  const upstream = fakeUpstream({
    "/v1/fleet/entelfleet/users/u%2B1/devices": [() => json(409)],
    "/v1/fleet/entelfleet/users/u%2B2/devices": [() => json(429, undefined, { "Retry-After": "2" })]
  });
  const slept = [];
  const result = await client(upstream, { slept }).listDevices({});
  assert.deepEqual(result, { records: 0, content: [] });
  assert.equal(upstream.calls.filter((call) => call.path.endsWith("/sessions")).length, 2);
  assert.equal(upstream.calls.at(-1).path, "/v1/fleet/entelfleet/users/u%2B2/devices");
  assert.ok(slept.includes(2000));
});

test("reports missing configuration without calling Onway", async () => {
  const upstream = fakeUpstream();
  const onway = createOnwayClient({ env: { ONWAY_CLIENT_ID: "x" }, fetchImpl: upstream.fetchImpl });
  await assert.rejects(onway.listDevices({}), (error) => error.status === 503 && /ONWAY_CLIENT_SECRET/.test(error.message) && !/x/.test(error.message.split(":")[0]));
  assert.equal(upstream.calls.length, 0);
});

test("converts a Chilean local day to the UTC range Onway expects", () => {
  assert.deepEqual(chileDayRange("2026-10-01"), { from: "2026-10-01T03:00:00Z", to: "2026-10-02T02:59:59Z" });
  assert.deepEqual(chileDayRange("2026-07-01"), { from: "2026-07-01T04:00:00Z", to: "2026-07-02T03:59:59Z" });
});

test("GPS routes validate ranges and map upstream errors", async (t) => {
  const upstream = fakeUpstream({ "/v1/fleet/entelfleet/users/u%2B1/devices/d1/last-location": [() => json(403)] });
  const onway = client(upstream);
  const app = express();
  app.use("/gps", createGpsRouter({ getClient: () => onway }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/gps`;

  const tooLong = await fetch(`${url}/dispositivos/d1/historial?from=2026-10-01&to=2026-10-03`);
  assert.equal(tooLong.status, 400);
  const badSize = await fetch(`${url}/dispositivos?pageSize=500`);
  assert.equal(badSize.status, 400);

  const trips = await fetch(`${url}/dispositivos/d1/viajes?fecha=2026-10-01`);
  assert.equal(trips.status, 200);
  const tripCall = upstream.calls.at(-1);
  assert.equal(tripCall.path, "/v1/fleet/entelfleet/users/u%2B1/devices/d1/trips");
  assert.equal(new URLSearchParams(tripCall.search).get("from"), "2026-10-01T03:00:00Z");

  const forbidden = await fetch(`${url}/dispositivos/d1/ultima-ubicacion`);
  assert.equal(forbidden.status, 502);
  const payload = await forbidden.json();
  assert.equal(payload.upstreamStatus, 403);
  assert.doesNotMatch(JSON.stringify(payload), /tok\d|csecret|pass/);

  const search = await fetch(`${url}/vehiculos/buscar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campo: "plate", valor: "ABCD12" }) });
  assert.equal(search.status, 200);
  assert.equal(JSON.parse(upstream.calls.at(-1).body).userId, "u+1");
});
