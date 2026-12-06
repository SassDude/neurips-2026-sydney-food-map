import { NextResponse } from "next/server";

export interface AutoPulledVideo {
  videoId: string;
  title: string;
  author: string;
  url: string;
  embedUrl: string;
  thumbnailUrl: string;
}

/**
 * Auto-pulls verified playable food review videos for any Sydney restaurant on demand.
 * Verifies each candidate via YouTube's public oEmbed endpoint so off-topic videos
 * are filtered out and only real restaurant reviews are embedded.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = (searchParams.get("name") || "").trim();
  const neighborhood = (searchParams.get("neighborhood") || "Sydney").trim();

  if (!name || name.length < 2) {
    return NextResponse.json({ videos: [] });
  }

  try {
    const query = `${name} ${neighborhood} Sydney food review`;
    const resp = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        },
        signal: AbortSignal.timeout(7000)
      }
    );

    if (!resp.ok) {
      return NextResponse.json({ videos: [] });
    }

    const html = await resp.text();
    const candidates: string[] = [];
    const regex = /"videoId":"([A-Za-z0-9_-]{11})"/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      if (!candidates.includes(m[1])) {
        candidates.push(m[1]);
      }
      if (candidates.length >= 5) break;
    }

    const stop = new Set([
      "the",
      "and",
      "bar",
      "grill",
      "sydney",
      "haymarket",
      "surry",
      "hills",
      "darling",
      "restaurant",
      "eatery",
      "cafe",
      "coffee",
      "bakery"
    ]);
    const rawTokens = name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    const tokens = rawTokens.filter((t) => !stop.has(t));
    const matchTokens = tokens.length > 0 ? tokens : rawTokens;

    const videos: AutoPulledVideo[] = [];
    for (const vid of candidates) {
      try {
        const oResp = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${vid}&format=json`,
          { signal: AbortSignal.timeout(4000) }
        );
        if (!oResp.ok) continue;
        const meta = (await oResp.json()) as {
          title?: string;
          author_name?: string;
        };
        const title = (meta.title || "").trim();
        const low = title.toLowerCase();
        if (matchTokens.some((tok) => low.includes(tok))) {
          videos.push({
            videoId: vid,
            title: title.replace(/\u2014/g, " - ").replace(/\u2013/g, "-"),
            author: meta.author_name || "YouTube Creator",
            url: `https://www.youtube.com/watch?v=${vid}`,
            embedUrl: `https://www.youtube-nocookie.com/embed/${vid}`,
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`
          });
          if (videos.length >= 2) break;
        }
      } catch {
        continue;
      }
    }

    return NextResponse.json(
      { videos },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200"
        }
      }
    );
  } catch {
    return NextResponse.json({ videos: [] });
  }
}
