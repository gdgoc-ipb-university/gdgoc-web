import { describe, expect, it } from "vitest";
import { attachment, bucketConfig, presign, sha256Hex } from "gdgoc-api/packages/shared/src/lib/s3-sign";

// AWS's own example, "Authenticating Requests: Using Query Parameters (AWS Signature Version 4)" in the S3 API
// reference: its published key pair, date and signature.
const aws = { endpoint: "https://examplebucket.s3.amazonaws.com", bucket: "", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" };
const awsNow = Date.parse("2013-05-24T00:00:00Z");
const r2 = bucketConfig({ R2_ACCOUNT_ID: "0123456789abcdef", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret", LEAGUE_SUBMISSIONS_BUCKET: "league-submissions" })!;
const now = Date.parse("2026-12-21T03:04:05Z");

describe("presigned bucket addresses", () => {
  it("signs AWS's published example to its published signature", async () => {
    expect(await presign(aws, { method: "GET", key: "test.txt", expiresIn: 86400, now: awsNow })).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request"
      + "&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
  });

  it("reads the bucket from env, and is null while any part is missing", () => {
    expect(r2).toEqual({ endpoint: "https://0123456789abcdef.r2.cloudflarestorage.com", bucket: "league-submissions", accessKeyId: "key-id", secretAccessKey: "secret", region: "auto" });
    const full = { R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", LEAGUE_SUBMISSIONS_BUCKET: "d" };
    for (const name of Object.keys(full)) expect(bucketConfig({ ...full, [name]: " " })).toBeNull();
    expect(bucketConfig({})).toBeNull();
    // A stand-in's own address replaces the account's host.
    expect(bucketConfig({ ...full, R2_ACCOUNT_ID: "", R2_ENDPOINT: "http://127.0.0.1:9100/" })?.endpoint).toBe("http://127.0.0.1:9100");
  });

  it("addresses the object path-style on the account's S3 host, for the seconds asked", async () => {
    const url = new URL(await presign(r2, { method: "PUT", key: "2026-27/K7M2Q9XA/proposal/ab12.pdf", expiresIn: 300, now, headers: { "Content-Type": "application/pdf", "content-length": "1048576" } }));
    expect(url.origin + url.pathname).toBe("https://0123456789abcdef.r2.cloudflarestorage.com/league-submissions/2026-27/K7M2Q9XA/proposal/ab12.pdf");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": "key-id/20261221/auto/s3/aws4_request", "X-Amz-Date": "20261221T030405Z", "X-Amz-Expires": "300",
      "X-Amz-SignedHeaders": "content-length;content-type;host",
    });
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.href).not.toContain("secret");
  });

  it("changes the signature with the method, the key, the time and every signed header", async () => {
    const base = { method: "PUT" as const, key: "a/b.pdf", expiresIn: 300, now, headers: { "content-type": "application/pdf", "content-length": "10" } };
    const signature = async (request: Parameters<typeof presign>[1], config = r2) => new URL(await presign(config, request)).searchParams.get("X-Amz-Signature");
    const signatures = await Promise.all([
      signature(base), signature({ ...base, method: "GET" }), signature({ ...base, key: "a/c.pdf" }), signature({ ...base, now: now + 1000 }),
      signature({ ...base, headers: { ...base.headers, "content-type": "image/png" } }), signature({ ...base, headers: { ...base.headers, "content-length": "11" } }),
      signature(base, { ...r2, secretAccessKey: "other" }),
    ]);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(await signature(base)).toBe(signatures[0]);
  });

  it("encodes keys and query values the way the signature expects", async () => {
    const url = await presign(r2, { method: "GET", key: "a b/c(1)+é.pdf", expiresIn: 60, now, query: { "response-content-disposition": attachment("K7M2Q9XA_SOFTWARE_PROPOSAL.pdf") } });
    expect(url).toContain("/league-submissions/a%20b/c%281%29%2B%C3%A9.pdf?");
    expect(url).toContain("response-content-disposition=attachment%3B%20filename%3D%22K7M2Q9XA_SOFTWARE_PROPOSAL.pdf%22");
    expect(attachment('x"y z.pdf')).toBe('attachment; filename="x_y_z.pdf"');
  });

  it("hashes bytes as SHA-256 in hex", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
