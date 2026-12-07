const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

function textFromHtml(value = "") {
  return String(value)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/?[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) || 32))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16) || 32))
    .replace(/\s+/g, " ")
    .trim();
}

function requestSignal(parentSignal) {
  const timeoutSignal = AbortSignal.timeout(12000);
  return parentSignal ? AbortSignal.any([parentSignal, timeoutSignal]) : timeoutSignal;
}

async function fetchJson(url, parentSignal) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "K2-X-Document-Research/1.0 (document research; contact via project repository)"
    },
    signal: requestSignal(parentSignal)
  });
  if (!response.ok) throw new Error("Research source returned HTTP " + response.status);
  return response.json();
}

async function fetchHtml(url, parentSignal) {
  const response = await fetch(url, {
    headers: {
      Accept: "text/html",
      "User-Agent": "Mozilla/5.0 (compatible; K2-X-Document-Research/1.0; +https://github.com/K-21O2O9/K2-X)"
    },
    signal: requestSignal(parentSignal)
  });
  if (!response.ok) throw new Error("Web search returned HTTP " + response.status);
  return response.text();
}

function duckHtmlSources(markup) {
  const links = [...String(markup || "").matchAll(/<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const snippets = [...String(markup || "").matchAll(/<(?:a|div)[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div)>/gi)];
  return links.slice(0, 8).map((match, index) => {
    let url = textFromHtml(match[1]);
    try {
      const parsed = new URL(url, "https://duckduckgo.com");
      const redirect = parsed.searchParams.get("uddg");
      if (redirect) url = redirect;
      else url = parsed.href;
    } catch (_) {}
    return {
      id: "duck-web-" + index,
      title: textFromHtml(match[2]).slice(0, 180),
      source: "Web search",
      type: "web",
      snippet: textFromHtml(snippets[index]?.[1] || "").slice(0, 1100),
      url
    };
  }).filter((item) => item.title && item.snippet && /^https?:\/\//i.test(item.url));
}

function wikipediaSource(item) {
  const title = textFromHtml(item.title);
  return {
    id: "wiki-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    title,
    source: "Wikipedia",
    type: "encyclopedia",
    snippet: textFromHtml(item.snippet || "").slice(0, 950),
    url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(title.replace(/ /g, "_"))
  };
}

function crossrefSources(data) {
  return (data?.message?.items || []).slice(0, 5).map((item, index) => {
    const title = textFromHtml(item.title?.[0] || "");
    if (!title) return null;
    const authors = (item.author || []).slice(0, 5)
      .map((author) => [author.given, author.family].filter(Boolean).join(" "))
      .filter(Boolean).join(", ");
    const year = item.published?.["date-parts"]?.[0]?.[0]
      || item.issued?.["date-parts"]?.[0]?.[0]
      || null;
    const publisher = textFromHtml(item.publisher || item["container-title"]?.[0] || "Crossref record");
    const abstract = textFromHtml(item.abstract || "");
    const doi = item.DOI ? "https://doi.org/" + item.DOI : item.URL;
    return {
      id: "crossref-" + (item.DOI || index),
      title,
      source: publisher,
      type: "scholarly",
      authors,
      year,
      snippet: (abstract || [authors, year, publisher].filter(Boolean).join(" · ")).slice(0, 1500),
      url: doi
    };
  }).filter(Boolean);
}

function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const position of (Array.isArray(positions) ? positions : [])) {
      if (Number.isInteger(position) && position >= 0 && position < 10000) {
        words[position] = word;
      }
    }
  }
  return words.filter(Boolean).join(" ").slice(0, 1700);
}

function openAlexSources(data) {
  return (data?.results || []).slice(0, 5).map((item) => {
    const title = textFromHtml(item.title || "");
    if (!title) return null;
    const authors = (item.authorships || []).slice(0, 4)
      .map((a) => a.author?.display_name).filter(Boolean).join(", ");
    const location = item.primary_location;
    const venue = location?.source?.display_name || "OpenAlex";
    return {
      id: "openalex-" + String(item.id || "").split("/").pop(),
      title,
      source: venue,
      type: "scholarly",
      authors,
      year: item.publication_year || null,
      snippet: reconstructAbstract(item.abstract_inverted_index) || [authors, item.publication_year, venue].filter(Boolean).join(" · "),
      url: item.doi || item.id
    };
  }).filter(Boolean);
}

function duckSources(data) {
  const out = [];
  if (data?.AbstractText && data?.AbstractURL) {
    out.push({
      id: "duck-abstract",
      title: textFromHtml(data.Heading || "Search summary"),
      source: textFromHtml(data.AbstractSource || "DuckDuckGo"),
      type: "web",
      snippet: textFromHtml(data.AbstractText).slice(0, 1400),
      url: data.AbstractURL
    });
  }
  const flatten = (items = []) => {
    for (const item of items) {
      if (item.Topics) flatten(item.Topics);
      else if (item.FirstURL && item.Text) out.push({
        id: "duck-" + out.length,
        title: textFromHtml(item.Text).split(" - ")[0].slice(0, 180),
        source: "DuckDuckGo related result",
        type: "web",
        snippet: textFromHtml(item.Text).slice(0, 1100),
        url: item.FirstURL
      });
    }
  };
  flatten(data?.RelatedTopics || []);
  return out;
}

export async function researchWeb(query, { limit = 8, signal } = {}) {
  if (signal?.aborted) throw signal.reason || new DOMException("Research cancelled.", "AbortError");
  const cleanQuery = String(query || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (cleanQuery.length < 3) throw new Error("Enter a more specific research subject.");
  const cacheKey = cleanQuery.toLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ...cached.result, cached: true };
  }

  const encoded = encodeURIComponent(cleanQuery);
  const endpoints = [
    fetchJson("https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=" + encoded + "&format=json&utf8=1&srlimit=4", signal),
    fetchJson("https://api.crossref.org/works?query.bibliographic=" + encoded + "&rows=5&sort=published&order=desc&select=DOI,title,author,published,issued,publisher,URL,container-title,abstract", signal),
    fetchJson("https://api.openalex.org/works?search=" + encoded + "&sort=publication_date:desc&per-page=5&select=id,doi,title,publication_year,authorships,primary_location,abstract_inverted_index", signal),
    fetchJson("https://api.duckduckgo.com/?q=" + encoded + "&format=json&no_redirect=1&no_html=1", signal),
    fetchHtml("https://html.duckduckgo.com/html/?q=" + encoded, signal)
  ];

  const results = await Promise.allSettled(endpoints);
  if (signal?.aborted) throw signal.reason || new DOMException("Research cancelled.", "AbortError");
  const sources = [];
  const failures = [];
  if (results[0].status === "fulfilled") {
    const rows = results[0].value?.query?.search || [];
    sources.push(...rows.map(wikipediaSource));
  } else failures.push("Wikipedia: " + results[0].reason.message);
  if (results[1].status === "fulfilled") sources.push(...crossrefSources(results[1].value));
  else failures.push("Crossref: " + results[1].reason.message);
  if (results[2].status === "fulfilled") sources.push(...openAlexSources(results[2].value));
  else failures.push("OpenAlex: " + results[2].reason.message);
  if (results[3].status === "fulfilled") sources.push(...duckSources(results[3].value));
  else failures.push("DuckDuckGo instant answers: " + results[3].reason.message);
  if (results[4].status === "fulfilled") sources.push(...duckHtmlSources(results[4].value));
  else failures.push("Web search: " + results[4].reason.message);

  const seen = new Set();
  const unique = sources.filter((source) => {
    if (!source.url || !/^https?:\/\//i.test(source.url)) return false;
    const key = source.url.toLowerCase().replace(/\/$/, "");
    if (seen.has(key)) return false;
    seen.add(key);
    return Boolean(source.title && source.snippet);
  }).slice(0, Math.max(1, Math.min(Number(limit) || 8, 12)));

  const result = {
    query: cleanQuery,
    researchedAt: new Date().toISOString(),
    sources: unique,
    sourceCount: unique.length,
    partial: failures.length > 0,
    notice: unique.length
      ? (failures.length ? "Some research providers were unavailable; results are partial." : "Results retrieved from public web and scholarly indexes.")
      : "No usable sources were returned. The local model can still draft from its learned knowledge, but current claims should be checked.",
    failures
  };
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}
