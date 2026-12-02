import { useEffect } from "react";

const DEFAULT_DESCRIPTION =
  "Protegé el valor de tus pesos pasando a dólares, USDT y Bitcoin con tasas transparentes en tiempo real y cotizaciones claras en un solo lugar.";

function upsertMeta(
  selector: string,
  attribute: "name" | "property",
  key: string,
  content: string,
) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);

  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }

  element.setAttribute("content", content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );

  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }

  link.setAttribute("href", href);
}

export function useDocumentTitle(title: string, description?: string) {
  useEffect(() => {
    const previousTitle = document.title;
    const formattedTitle = title.includes("Refugio")
      ? title
      : `${title} | Refugio`;
    const metaDescription = description ?? DEFAULT_DESCRIPTION;

    document.title = formattedTitle;

    upsertMeta(
      'meta[name="description"]',
      "name",
      "description",
      metaDescription,
    );
    upsertMeta(
      'meta[property="og:title"]',
      "property",
      "og:title",
      formattedTitle,
    );
    upsertMeta(
      'meta[property="og:description"]',
      "property",
      "og:description",
      metaDescription,
    );
    upsertMeta(
      'meta[name="twitter:title"]',
      "name",
      "twitter:title",
      formattedTitle,
    );
    upsertMeta(
      'meta[name="twitter:description"]',
      "name",
      "twitter:description",
      metaDescription,
    );

    if (typeof window !== "undefined" && window.location?.origin) {
      const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
      upsertCanonical(canonicalUrl);
      upsertMeta(
        'meta[property="og:url"]',
        "property",
        "og:url",
        canonicalUrl,
      );
    }

    return () => {
      document.title = previousTitle;
    };
  }, [title, description]);
}
