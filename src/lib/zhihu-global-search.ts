import crypto from "crypto";

export interface GlobalSearchResultItem {
  id: string;
  title: string;
  url: string;
  snippet: string;
  host: string;
  publishTime?: string;
}

const MARKET_AUTHORITY_HOSTS: Record<string, string[]> = {
  US: ["fda.gov", "ftc.gov", "cpsc.gov", "fcc.gov"],
  UK: ["asa.org.uk", "gov.uk"],
  EU: ["ec.europa.eu", "echa.europa.eu"],
  ME: ["sfda.gov.sa", "moiat.gov.ae"],
};

// In-memory 15-minute cache to protect daily quota
const cache = new Map<string, { expiresAt: number; data: GlobalSearchResultItem[] }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function buildZhihuAuthHeaders(): Record<string, string> {
  const accessKey = process.env.ZHIHU_ACCESS_KEY || "";
  const accessSecret = process.env.ZHIHU_ACCESS_SECRET || "";
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = crypto
    .createHmac("sha256", accessSecret)
    .update(`${accessKey}${timestamp}`)
    .digest("hex");

  return {
    Authorization: `Bearer ${accessKey}`,
    "X-Request-Timestamp": timestamp,
    "X-Request-Signature": signature,
    "Content-Type": "application/json",
  };
}

export async function fetchComplianceGlobalSearch(params: {
  market: string;
  categoryKeywords: string;
  minPublishTimestamp?: number;
}): Promise<GlobalSearchResultItem[]> {
  const hosts = MARKET_AUTHORITY_HOSTS[params.market.toUpperCase()] || MARKET_AUTHORITY_HOSTS.US;
  const hostFilter = hosts.map((h) => `host=="${h}"`).join(" OR ");
  const minTs = params.minPublishTimestamp ?? Math.floor(Date.now() / 86400_000) * 86400 - 365 * 24 * 3600;
  const filterExpr = `(${hostFilter}) AND publish_time>=${minTs}`;

  const cacheKey = `${params.market}:${params.categoryKeywords}:${minTs}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  if (!process.env.ZHIHU_ACCESS_KEY || !process.env.ZHIHU_ACCESS_SECRET) {
    return [];
  }

  const url = new URL("https://open.zhihu.com/api/v1/content/global_search");
  url.searchParams.set("query", params.categoryKeywords);
  url.searchParams.set("Filter", filterExpr);
  url.searchParams.set("limit", "5");

  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
      redirect: "error",
      headers: buildZhihuAuthHeaders(),
    });
    if (!res.ok) return [];

    const json = await res.json();
    const items: GlobalSearchResultItem[] = (Array.isArray(json.data) ? json.data : []).map((item: Record<string, unknown>, idx: number) => {
      const rawUrl = String(item.url || "");
      const parsedHost = (() => {
        try {
          return new URL(rawUrl).hostname;
        } catch {
          return "";
        }
      })();
      return {
        id: String(item.id || `gs-${idx}`),
        title: String(item.title || ""),
        url: rawUrl,
        snippet: String(item.snippet || item.content || ""),
        host: parsedHost,
        publishTime: item.publish_time ? String(item.publish_time) : undefined,
      };
    });

    const verifiedHosts = items.filter(item => {
      try {
        const url = new URL(item.url);
        return url.protocol === 'https:' && !url.username && !url.password && hosts.some(host => item.host === host || item.host.endsWith(`.${host}`));
      } catch { return false; }
    });
    for (const [key, entry] of cache) if (entry.expiresAt <= Date.now()) cache.delete(key);
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: verifiedHosts });
    return verifiedHosts;
  } catch {
    return [];
  }
}
