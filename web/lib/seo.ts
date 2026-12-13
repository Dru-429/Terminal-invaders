import type { Metadata } from "next";
import { homepage } from "@/package.json";
import { PERSONAL_X_URL } from "@/lib/links";

// Use the configured production homepage, never the local navigation/API URL.
export const SITE_URL = new URL(homepage).origin;

const socialTitle = "Terminal Invaders — Retro arcade leaderboard";
const socialDescription =
  "Terminal Invaders is a retro-inspired arcade experience with a global leaderboard, player profiles, and modern terminal style.";
const twitterHandle = `@${new URL(PERSONAL_X_URL).pathname.split("/").filter(Boolean)[0]}`;

// Measured from the supplied PNG. Keep the original bytes and dimensions intact.
export const socialImage = {
  url: new URL("/og-image.png", SITE_URL).href,
  secureUrl: new URL("/og-image.png", SITE_URL).href,
  width: 1733,
  height: 907,
  type: "image/png",
  alt: 'Terminal Invaders — "play in ur terminal", with blue pixel aliens on a dark background.',
};

export const seo: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Terminal Invaders — Retro arcade leaderboard for coder commanders",
  description:
    "Terminal Invaders is a retro-inspired arcade experience with a global leaderboard, player profiles, and a sleek terminal-themed landing page.",
  applicationName: "Terminal Invaders",
  openGraph: {
    title: socialTitle,
    description: socialDescription,
    url: SITE_URL,
    siteName: "Terminal Invaders",
    type: "website",
    locale: "en_US",
    images: [socialImage],
  },
  twitter: {
    card: "summary_large_image",
    title: socialTitle,
    description: socialDescription,
    creator: twitterHandle,
    site: twitterHandle,
    images: [{ url: socialImage.url, alt: socialImage.alt }],
  },
};
