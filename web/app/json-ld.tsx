import { SITE_URL, seo } from "@/lib/seo";
import { PERSONAL_PORTFOLIO_URL } from "@/lib/links";

export default function JsonLd() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    url: SITE_URL,
    name: "Terminal Invaders",
    description: seo.openGraph?.description,
    publisher: {
      "@type": "Person",
      name: "Dhruv Sahoo",
      url: PERSONAL_PORTFOLIO_URL,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
