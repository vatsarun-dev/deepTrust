import test from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { scanImage } from "../services/imageDetectionService.js";
import { verifyMedia } from "../services/mediaVerification.js";
import { youtubeVideoUrl } from "../services/youtubeVideo.js";

test("YouTube checks accept one canonical video and reject other hosts and playlists", () => {
  const url = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  assert.equal(youtubeVideoUrl(url + "&list=example"), url);
  assert.equal(youtubeVideoUrl("https://youtu.be/aqz-KE-bpKQ"), url);
  assert.equal(youtubeVideoUrl("https://youtube.com/shorts/aqz-KE-bpKQ"), url);
  for (const invalid of ["https://www.youtube.com.evil.example/watch?v=aqz-KE-bpKQ", "https://youtube.com/playlist?list=example", "http://127.0.0.1/"]) {
    assert.throws(() => youtubeVideoUrl(invalid), { status: 400 });
  }
});

test("opt-in gates the provider, and Python failure preserves a completed scan", async t => {
  const keys = ["SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "PYTHON_BIN"] as const;
  const saved = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, index) => {
    if (saved[index] === undefined) delete process.env[key];
    else process.env[key] = saved[index];
  }));
  process.env.PYTHON_BIN = "deeptrust-test-nonexistent-python";
  const file = { path: import.meta.filename, buffer: Buffer.from("fixture"), mimetype: "image/jpeg" } as Express.Multer.File;
  const post = t.mock.method(axios, "post", async (url, form) => {
    assert.equal(url, "https://api.sightengine.com/1.0/check.json");
    assert.match(form.getBuffer().toString(), /name="models"\r\n\r\ngenai/);
    return { status: 200, data: { status: "success", type: { ai_generated: 0.92 } } };
  });
  delete process.env.SIGHTENGINE_API_USER;
  process.env.SIGHTENGINE_API_SECRET = "mock-secret";
  assert.deepEqual((await verifyMedia(file, "image", true)).visualScan,
    { status: "not_configured", variables: ["SIGHTENGINE_API_USER"] });
  process.env.SIGHTENGINE_API_USER = "mock-user";
  process.env.SIGHTENGINE_API_SECRET = "your_api_secret";
  assert.deepEqual((await verifyMedia(file, "image", true)).visualScan,
    { status: "not_configured", variables: ["SIGHTENGINE_API_SECRET"] });
  delete process.env.SIGHTENGINE_API_SECRET;
  assert.deepEqual((await verifyMedia(file, "image", true)).visualScan,
    { status: "not_configured", variables: ["SIGHTENGINE_API_SECRET"] });
  process.env.SIGHTENGINE_API_SECRET = "mock-secret";
  assert.deepEqual((await verifyMedia(file, "image")).visualScan, { status: "not_requested" });
  assert.equal(post.mock.callCount(), 0);

  const result = await verifyMedia(file, "image", true);
  assert.equal(result.provenance.c2pa.declaration, undefined);
  assert.deepEqual(result.visualScan, { status: "completed", score: 0.92 });
  assert.equal(result.syntheticMedia.status, "INCONCLUSIVE");
  assert.equal(post.mock.callCount(), 1);
});

test("Sightengine failures return only stable outcome codes", async t => {
  const scan = () => scanImage({ buffer: Buffer.from("fixture"), mimetype: "image/jpeg" });
  const previousUser = process.env.SIGHTENGINE_API_USER;
  const previousSecret = process.env.SIGHTENGINE_API_SECRET;
  t.after(() => {
    if (previousUser === undefined) delete process.env.SIGHTENGINE_API_USER;
    else process.env.SIGHTENGINE_API_USER = previousUser;
    if (previousSecret === undefined) delete process.env.SIGHTENGINE_API_SECRET;
    else process.env.SIGHTENGINE_API_SECRET = previousSecret;
  });
  process.env.SIGHTENGINE_API_USER = "mock-user";
  process.env.SIGHTENGINE_API_SECRET = "mock-secret";
  const responses = [
    [400, "credentials_error", "credentials_rejected"],
    [400, "media_error", "unsupported_media"],
    [429, "usage_limit", "rate_limit"],
    [504, undefined, "timeout"],
    [500, undefined, "provider_failure"],
  ] as const;
  const post = t.mock.method(axios, "post", async (): Promise<{ status: number; data: unknown }> => {
    throw new axios.AxiosError("Sensitive upstream diagnostic", "ECONNABORTED");
  });
  assert.deepEqual(await scan(), { status: "timeout" });
  for (const [http, type, status] of responses) {
    post.mock.mockImplementationOnce(async () => ({
      status: http,
      data: { status: "failure", error: { type, message: "Sensitive upstream diagnostic" } },
    }));
    assert.deepEqual(await scan(), { status });
  }
});
