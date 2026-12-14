const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword } = require("../passwords");

test("password hashes verify only the matching password", async () => {
  const password = "test-only-admin-password";
  const hash = await hashPassword(password);

  assert.match(hash, /^scrypt\$32768\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword("different-test-password", hash), false);
});

test("malformed hashes are rejected", async () => {
  assert.equal(await verifyPassword("test-only-admin-password", "not-a-password-hash"), false);
});
