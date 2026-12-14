const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createSessionToken,
  hashSessionToken,
  getSessionToken,
  setSessionCookie,
  clearSessionCookie
} = require("../auth");

test("session token is unguessable-format and only its hash is used for storage", () => {
  const token = createSessionToken();

  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(hashSessionToken(token), /^[a-f0-9]{64}$/);
  assert.notEqual(hashSessionToken(token), token);
});

test("cookie parser accepts the session cookie and rejects malformed values", () => {
  assert.equal(getSessionToken({ headers: { cookie: "theme=dark; intranet_vgv_admin_session=abc_123" } }), null);
  const token = "A".repeat(43);
  assert.equal(getSessionToken({ headers: { cookie: `theme=dark; intranet_vgv_admin_session=${token}` } }), token);
});

test("production session cookie is HTTP-only, secure and same-site", () => {
  const previousEnvironment = process.env.NODE_ENV;
  const response = { setHeader(name, value) { this[name] = value; } };
  process.env.NODE_ENV = "production";

  try {
    setSessionCookie(response, "test-token");
    assert.match(response["Set-Cookie"], /HttpOnly/);
    assert.match(response["Set-Cookie"], /Secure/);
    assert.match(response["Set-Cookie"], /SameSite=Lax/);
    clearSessionCookie(response);
    assert.match(response["Set-Cookie"], /Max-Age=0/);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});
