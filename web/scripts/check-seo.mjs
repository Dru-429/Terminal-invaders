import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const { homepage } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
const production = new URL(homepage).origin;
const origin = new URL(process.argv[2] ?? production).origin;
const image = readFileSync(new URL("../public/og-image.png", import.meta.url));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const imageUrl = `${production}/og-image.png`;

assert.equal(new URL(production).protocol, "https:");
assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "PNG signature");
const width = image.readUInt32BE(16);
const height = image.readUInt32BE(20);
assert(width >= 300 && height >= 157 && width <= 4096 && height <= 4096, "Large card dimensions");
assert(image.length < 5_000_000, "Image must be below 5 MB");

async function get(path, agent) {
  const response = await fetch(`${origin}${path}`, {
    headers: { "user-agent": agent },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(response.status, 200, `${agent} ${path}: expected HTTP 200`);
  assert(!response.headers.get("x-robots-tag")?.match(/noindex|none/i), `${path}: blocked by X-Robots-Tag`);
  return response;
}

for (const agent of ["Twitterbot/1.0", "LinkedInBot/1.0", "Discordbot/2.0", "WhatsApp/2.0", "facebookexternalhit/1.1"]) {
  for (const path of ["/", "/leaderboard", "/player"]) {
    const html = await (await get(path, agent)).text();
    const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1];
    assert(head, `${path}: server-rendered head`);
    const tags = {};
    for (const [, key, value] of head.matchAll(/<meta\s+(?:property|name)="((?:og:|twitter:)[^"]+)"\s+content="([^"]*)"\s*\/?\s*>/g)) {
      assert(!(key in tags), `${path}: duplicate ${key}`);
      tags[key] = value;
    }
    for (const key of ["og:title", "og:description", "og:site_name", "og:locale", "og:image:alt", "twitter:title", "twitter:description", "twitter:creator", "twitter:site", "twitter:image:alt"]) {
      assert(tags[key]?.length, `${path}: missing ${key}`);
    }
    const expected = {
      "og:type": "website",
      "og:url": production,
      "og:image": imageUrl,
      "og:image:secure_url": imageUrl,
      "og:image:width": String(width),
      "og:image:height": String(height),
      "og:image:type": "image/png",
      "twitter:card": "summary_large_image",
      "twitter:image": imageUrl,
      "twitter:image:alt": tags["og:image:alt"],
      "twitter:title": tags["og:title"],
      "twitter:description": tags["og:description"],
    };
    for (const [key, value] of Object.entries(expected)) assert.equal(tags[key], value, `${path}: ${key}`);
    if (path === "/") assert(head.includes(`<link rel="canonical" href="${production}"`), "Homepage canonical");
    console.log(`PASS ${agent} ${path}: unique social tags in server HTML, default image inherited`);
  }
  const response = await get("/og-image.png", agent);
  assert(response.headers.get("content-type")?.startsWith("image/png"), "Image Content-Type");
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(image), "Public image bytes must match the supplied image");
  const robots = await (await get("/robots.txt", agent)).text();
  assert(robots.includes("User-agent: *") && robots.includes("Allow: /"), "Crawler access");
  assert(!/^Disallow:\s*\/\s*$/m.test(robots), "Robots must allow the public site");
  assert(robots.includes(`${production}/sitemap.xml`), "Robots sitemap domain");
  console.log(`PASS ${agent}: image HTTP 200, image/png, original SHA-256; robots allow access`);
}
const sitemap = await (await get("/sitemap.xml", "Twitterbot/1.0")).text();
assert(sitemap.includes(`${production}/`) && !sitemap.includes("localhost"), "Sitemap domain");
console.log(`PASS ${origin}: PNG ${width} x ${height}, ${image.length} bytes, SHA-256 ${hash(image)}`);
