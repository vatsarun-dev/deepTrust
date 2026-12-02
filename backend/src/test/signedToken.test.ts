import test from "node:test";
import assert from "node:assert/strict";
import { readToken, signToken } from "../services/signedToken.js";

test("case sessions and scan evidence reject tampering, expiry, and tokens for the other purpose", t => {
  const previous = process.env.AUTH_SESSION_SECRET;
  process.env.AUTH_SESSION_SECRET = "test-secret-with-at-least-thirty-two-bytes";
  t.after(() => {
    if (previous === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = previous;
  });

  const userId = "123456789012345678901234";
  const session = signToken("session", userId, 10000);
  assert.equal(readToken("session", session), userId);
  assert.equal(readToken("scan", session), null);

  const [body, signature] = session.split(".");
  const modifiedBody = Buffer.from(JSON.stringify({
    kind: "session", value: "987654321098765432109876", expires: Date.now() + 10000,
  })).toString("base64url");
  assert.notEqual(modifiedBody, body);
  assert.equal(readToken("session", `${modifiedBody}.${signature}`), null);

  const expired = signToken("scan", { kind: "image", score: 0.95 }, -1000);
  assert.equal(readToken("scan", expired), null);
});
