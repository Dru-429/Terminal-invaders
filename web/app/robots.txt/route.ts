import { NextResponse } from "next/server";
import { SITE_URL } from "@/lib/seo";

const body = `User-agent: *
Allow: /
Sitemap: ${SITE_URL}/sitemap.xml
Host: ${SITE_URL}
`; 

export function GET() {
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/plain",
    },
  });
}
