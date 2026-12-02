import { createHmac, timingSafeEqual } from "node:crypto";

function secret() {
  const value = process.env.AUTH_SESSION_SECRET?.trim();
  if (!value || Buffer.byteLength(value) < 32) {
    throw Object.assign(new Error("Configure AUTH_SESSION_SECRET with at least 32 bytes."), { status: 503 });
  }
  return value;
}

export function signToken(kind: "session" | "scan", value: unknown, lifetimeMs: number) {
  const body = Buffer.from(JSON.stringify({ kind, value, expires: Date.now() + lifetimeMs })).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}

export function readToken(kind: "session" | "scan", token: unknown): unknown {
  if (typeof token !== "string" || token.length > 4096 || !/^[\w-]+\.[\w-]{43}$/.test(token)) return null;
  const [body, signature] = token.split(".");
  const expected = createHmac("sha256", secret()).update(body).digest("base64url");
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return payload.kind === kind && payload.expires > Date.now() ? payload.value : null;
  } catch {
    return null;
  }
}
