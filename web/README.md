This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Terminal Invaders social previews

The production site is **https://terminalinvader.vercel.app**. `package.json`'s
`homepage` is the source for the production origin used by `lib/seo.ts`, the
homepage canonical link, JSON-LD, robots.txt, and sitemap.xml.
`NEXT_PUBLIC_WEBSITE_URL` can still control navigation during local development;
it cannot replace SEO URLs with localhost or a preview deployment.
The developer's portfolio URL in `lib/links.ts` is a personal social link, not
this application's production origin.

`app/layout.tsx` applies the centralized Next.js Metadata API configuration from
`lib/seo.ts`. Open Graph and Twitter/X both reference the unmodified
`public/og-image.png` at
https://terminalinvader.vercel.app/og-image.png. The creator and site handle are
derived from the existing `PERSONAL_X_URL`, currently `@10xdhruv`.

### Supplied image

- Format and MIME type: PNG, `image/png`.
- Actual dimensions: **1733 × 907**, approximately **1.91:1**.
- File size: **1,756,854 bytes** (approximately 1.68 MiB).
- SHA-256: `0650c3f4d8a8fc144cc034ea3f6aca584ce5d8d498ee92abf870859f9a1e6d39`.

The copied file matches the attachment byte for byte. No resizing, cropping,
redesign, conversion, or image effects were applied. It differs from the
preferred 1200 × 630 dimensions but has essentially the same aspect ratio.
It meets the published large-card PNG, pixel bounds (minimum 300 × 157,
maximum 4096 × 4096), and under-5-MB limits. X's recommended 2:1 display ratio
differs from this image's ratio, so platform-side cropping remains possible.
See the [X large-image card size reference](https://shaflex.com/tools/x-image-size)
(X's former card documentation currently redirects to its general API docs).

### Validation

Run a production build and start it locally:

```bash
npm run build
npm run start -- --hostname 127.0.0.1 --port 3101
```

In a second terminal, run:

```bash
npm run check:seo -- http://127.0.0.1:3101
```

The check requests pages and the image without cookies, authentication, or
JavaScript execution. It uses Twitterbot, LinkedInBot, Discordbot, WhatsApp,
and Facebook crawler user agents. It checks metadata in the initial HTML head,
unique social tags, `summary_large_image`, actual image dimensions, matching
Open Graph and Twitter image URLs and alt text, inherited images on `/`,
`/leaderboard`, and `/player`, homepage canonical, image HTTP 200 and
`image/png`, exact image SHA-256, robots access, and sitemap origin.

Validated locally on December 13, 2026:

- Production build and TypeScript: passed.
- Production HTTP crawler checks above: passed for all five user agents.
- Targeted ESLint for the SEO configuration, routes, layout, links, and check
  script: passed. The homepage still has its existing unused `Roadmap` warning.
- Full-project ESLint: four existing errors for synchronous state updates in
  effects in `LeaderboardClient.tsx`, `PlayerClient.tsx`, `Navbar.tsx`, and
  `hooks/use-mobile.tsx`, plus four existing warnings.
- No `opengraph-image` or `twitter-image` convention files, custom metadata tags,
  middleware/proxy, or repository deployment security rules override this image.
  robots.txt permits all crawlers. Hosting account protection and firewall
  settings must also be checked after deployment.

All existing pages inherit the layout's social defaults. If a future page
defines `openGraph` or `twitter`, spread the corresponding object from `seo`
before its overrides, including `images` unless intentionally replacing it.
[Next.js shallowly replaces nested metadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata#merging);
page-specific titles alone should not replace the social image objects.

### After deployment

1. Deploy `web` including `public/og-image.png` to the confirmed production
   domain. No deployment was performed as part of this change.
2. Run `npm run check:seo` without an argument to check the public HTTPS site.
   The same checks must pass against the deployed page and original image.
3. Check Vercel deployment protection, firewall/bot rules, and any CDN settings:
   production pages, robots.txt, and `/og-image.png` must be public and must not
   require a login, challenge, cookie, or JavaScript.
4. Request a fresh scrape with LinkedIn Post Inspector or the platform's
   available sharing/debugging tools. Check the actual preview on X, LinkedIn,
   Discord, and WhatsApp. Existing shares can retain cached metadata; allow
   platform caches to refresh. If a cache-busting image URL becomes necessary,
   update the shared URL in `lib/seo.ts` consistently for both card types while
   preserving the supplied image bytes.

Before deployment, the current production page and robots.txt returned HTTP
200 for Twitterbot, but `/og-image.png` returned **404**, and the live page did
not yet contain social image tags. The live X preview and post-deployment
platform caches have **not** been verified.
