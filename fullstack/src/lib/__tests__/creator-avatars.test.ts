import { describe, expect, it } from "vitest";
import {
  detectAllowedImageMime,
  extractInstagramOgImage,
  extractTikTokEmbedAvatar,
  getBundledCreatorAvatarPath,
  getCreatorAvatarUrl,
  isValidInstagramHandle,
  isValidTikTokHandle,
  resolveCatalogCreatorPlatforms,
  resolveVenueRecommenders
} from "@/lib/creator-avatars";

describe("creator-avatars — Instagram & TikTok PFPs & platform resolution", () => {
  it("resolves bundled Instagram creator avatars to static local paths", () => {
    expect(getCreatorAvatarUrl("@broadsheet_syd", "instagram")).toBe(
      "/avatars/instagram/broadsheet_syd.jpg"
    );
    expect(getCreatorAvatarUrl("concreteplayground", "instagram")).toBe(
      "/avatars/instagram/concreteplayground.jpg"
    );
    expect(getCreatorAvatarUrl("@broadsheet_melb", "instagram")).toBe(
      "/avatars/instagram/broadsheet_melb.jpg"
    );
    expect(getCreatorAvatarUrl("@dinewithcarmen", "instagram")).toBe(
      "/avatars/instagram/dinewithcarmen.jpg"
    );
    expect(getCreatorAvatarUrl("@gimlet.melbourne", "instagram")).toBe(
      "/avatars/instagram/gimlet.melbourne.jpg"
    );
    expect(getCreatorAvatarUrl("@marketlane", "instagram")).toBe(
      "/avatars/instagram/marketlane.jpg"
    );
    // Cross-platform fallback for dual IG+TikTok catalog creators
    expect(getBundledCreatorAvatarPath("@dinewithcarmen", "tiktok")).toBe(
      "/avatars/instagram/dinewithcarmen.jpg"
    );
    expect(getCreatorAvatarUrl("@eatswithmarie", "instagram")).toBe(
      "/avatars/tiktok/eatswithmarie.jpg"
    );
  });

  it("resolves bundled TikTok creator avatars to static local paths", () => {
    expect(getCreatorAvatarUrl("@sydneyfoodboy", "tiktok")).toBe(
      "/avatars/tiktok/sydneyfoodboy.jpg"
    );
    expect(getCreatorAvatarUrl("@kimmyyliew", "tiktok")).toBe(
      "/avatars/tiktok/kimmyyliew.jpg"
    );
    expect(getCreatorAvatarUrl("@eatswithclaire", "tiktok")).toBe(
      "/avatars/tiktok/eatswithclaire.jpg"
    );
    expect(getCreatorAvatarUrl("@eat.withlexi", "tiktok")).toBe(
      "/avatars/tiktok/eat.withlexi.jpg"
    );
    expect(getCreatorAvatarUrl("@eatswithmarie", "tiktok")).toBe(
      "/avatars/tiktok/eatswithmarie.jpg"
    );
    expect(getCreatorAvatarUrl("@melbfoodieee", "tiktok")).toBe(
      "/avatars/tiktok/melbfoodieee.jpg"
    );
  });

  it("routes unbundled valid Instagram/TikTok handles to /api/creator-avatar and rejects unsafe handles", () => {
    expect(getCreatorAvatarUrl("@Some.New_Creator", "instagram")).toBe(
      "/api/creator-avatar?platform=instagram&handle=some.new_creator"
    );
    expect(getCreatorAvatarUrl("@Some.New_TikTok", "tiktok")).toBe(
      "/api/creator-avatar?platform=tiktok&handle=some.new_tiktok"
    );
    expect(isValidInstagramHandle("broadsheet_syd")).toBe(true);
    expect(isValidInstagramHandle("@gimlet.melbourne")).toBe(true);
    expect(isValidTikTokHandle("@eat.withlexi")).toBe(true);
    expect(isValidInstagramHandle("../etc/passwd")).toBe(false);
    expect(isValidTikTokHandle("../etc/passwd")).toBe(false);
    expect(isValidInstagramHandle("bad..dots")).toBe(false);
    expect(isValidInstagramHandle("bad/slash")).toBe(false);
    expect(getCreatorAvatarUrl("../etc/passwd", "instagram")).toBe("");
    expect(getCreatorAvatarUrl("../etc/passwd", "tiktok")).toBe("");
    expect(getCreatorAvatarUrl("@justiinqin", "x")).toBe(
      "https://unavatar.io/x/justiinqin?fallback=false"
    );
  });

  it("extracts Instagram og:image safely across attribute ordering, entity decoding, and CDN allowlist", () => {
    const htmlNormal =
      '<meta property="og:image" content="https://scontent.cdninstagram.com/v/t51.2885-19/123_n.jpg?a=1&amp;b=2" />';
    expect(extractInstagramOgImage(htmlNormal)).toBe(
      "https://scontent.cdninstagram.com/v/t51.2885-19/123_n.jpg?a=1&b=2"
    );

    const htmlReversed =
      "<meta content='https://scontent-syd2-1.xx.fbcdn.net/v/t51.2885-19/456_n.jpg?oh=abc&#038;oe=123' property='og:image' />";
    expect(extractInstagramOgImage(htmlReversed)).toBe(
      "https://scontent-syd2-1.xx.fbcdn.net/v/t51.2885-19/456_n.jpg?oh=abc&oe=123"
    );

    expect(
      extractInstagramOgImage('<meta property="og:image" content="" />')
    ).toBeNull();
    expect(
      extractInstagramOgImage(
        '<meta property="og:image" content="https://evil.example/avatar.jpg" />'
      )
    ).toBeNull();
    expect(
      extractInstagramOgImage(
        '<meta property="og:image" content="http://scontent.cdninstagram.com/avatar.jpg" />'
      )
    ).toBeNull();
  });

  it("extracts TikTok embed avatar safely across JSON, DOM img fallback, and CDN allowlist", () => {
    const embedJson =
      '{"avatarThumbUrl":"https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/abc.jpeg?dr=14579\\u0026x-expires=1796774400"}';
    expect(extractTikTokEmbedAvatar(embedJson)).toBe(
      "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/abc.jpeg?dr=14579&x-expires=1796774400"
    );

    const embedImgFallback =
      '<img src="https://p19-common-sign.tiktokcdn.com/av.jpg?a=1&amp;b=2" alt="" data-e2e="creator-profile-userInfo-Avatar" />';
    expect(extractTikTokEmbedAvatar(embedImgFallback)).toBe(
      "https://p19-common-sign.tiktokcdn.com/av.jpg?a=1&b=2"
    );

    expect(
      extractTikTokEmbedAvatar(
        '{"avatarThumbUrl":"http://p16-common-sign.tiktokcdn.com/av.jpg"}'
      )
    ).toBeNull();
    expect(
      extractTikTokEmbedAvatar(
        '{"avatarThumbUrl":"https://evil.example/av.jpg"}'
      )
    ).toBeNull();
  });

  it("validates JPEG, PNG, and WebP magic bytes and rejects SVG/HTML/empty", () => {
    expect(detectAllowedImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      "image/jpeg"
    );
    expect(
      detectAllowedImageMime(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
      )
    ).toBe("image/png");
    expect(
      detectAllowedImageMime(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50
        ])
      )
    ).toBe("image/webp");
    expect(
      detectAllowedImageMime(new TextEncoder().encode("<svg></svg>"))
    ).toBeNull();
    expect(
      detectAllowedImageMime(new TextEncoder().encode("<html>nope</html>"))
    ).toBeNull();
    expect(detectAllowedImageMime(new Uint8Array([]))).toBeNull();
  });

  it("preserves Instagram/TikTok platforms over empty-URL handles and aggregates multi-venue creators", () => {
    const recs = resolveVenueRecommenders({
      handles: [
        { handle: "@dinewithcarmen", url: "" },
        { handle: "@p0stman.pat", url: "https://www.tiktok.com/@p0stman.pat/collection/melb-1" }
      ],
      creators: [
        { handle: "@dinewithcarmen", platform: "tiktok", url: "" },
        { handle: "@dinewithcarmen", platform: "instagram", url: "" },
        { handle: "@dinewithcarmen", platform: "x", url: "" },
        { handle: "@broadsheet_melb", platform: "instagram", url: "" }
      ]
    });

    expect(recs).toEqual([
      { handle: "@dinewithcarmen", platform: "instagram", url: undefined },
      { handle: "@broadsheet_melb", platform: "instagram", url: undefined },
      {
        handle: "@p0stman.pat",
        platform: "tiktok",
        url: "https://www.tiktok.com/@p0stman.pat/collection/melb-1"
      }
    ]);

    const catalogPlatforms = resolveCatalogCreatorPlatforms([
      {
        handles: [{ handle: "@melbfoodieee", url: "" }],
        creators: [{ handle: "@melbfoodieee", platform: "tiktok", url: "" }]
      },
      {
        handles: [{ handle: "@melbfoodieee", url: "" }],
        creators: [{ handle: "@melbfoodieee", platform: "instagram", url: "" }]
      },
      {
        handles: [
          {
            handle: "@justiinqin",
            url: "https://x.com/justiinqin/status/2124685139066118554"
          }
        ],
        creators: []
      }
    ]);
    expect(catalogPlatforms.get("melbfoodieee")).toBe("instagram");
    expect(catalogPlatforms.get("justiinqin")).toBe("x");
  });
});
