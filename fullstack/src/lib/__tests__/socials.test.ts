import { describe, expect, it } from "vitest";
import {
  getSocialLinkItems,
  hasAnySocials,
  normalizeAffiliation,
  normalizeGithubUrl,
  normalizeLinkedinUrl,
  normalizeSocialLinks,
  normalizeXHandle,
  sanitizeExternalUrl
} from "@/lib/socials";

describe("socials normalization & XSS safety", () => {
  it("normalizes X handles across @handle, bare handle, x.com, and twitter.com URLs", () => {
    expect(normalizeXHandle("@AliceML")).toBe("@AliceML");
    expect(normalizeXHandle("alice_ai")).toBe("@alice_ai");
    expect(normalizeXHandle("https://x.com/researcher_1?s=20")).toBe(
      "@researcher_1"
    );
    expect(normalizeXHandle("twitter.com/neurips_fan")).toBe("@neurips_fan");
    expect(normalizeXHandle("javascript:alert(1)")).toBeUndefined();
    expect(normalizeXHandle("   ")).toBeUndefined();
  });

  it("normalizes GitHub and LinkedIn handles or full URLs safely", () => {
    expect(normalizeGithubUrl("@octocat")).toBe("https://github.com/octocat");
    expect(normalizeGithubUrl("https://github.com/google-deepmind")).toBe(
      "https://github.com/google-deepmind"
    );
    expect(normalizeGithubUrl("https://evil.com/phish")).toBeUndefined();
    expect(normalizeGithubUrl("javascript:alert(1)")).toBeUndefined();

    expect(normalizeLinkedinUrl("jane-doe")).toBe(
      "https://www.linkedin.com/in/jane-doe"
    );
    expect(normalizeLinkedinUrl("/in/jane-doe/")).toBe(
      "https://www.linkedin.com/in/jane-doe"
    );
    expect(normalizeLinkedinUrl("https://www.linkedin.com/in/jane-doe")).toBe(
      "https://www.linkedin.com/in/jane-doe"
    );
    expect(normalizeLinkedinUrl("https://evil.example/in/jane")).toBeUndefined();
  });

  it("rejects dangerous URL schemes and accepts http/https or bare domain academic links", () => {
    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeExternalUrl("   JaVaScRiPt:alert(1)")).toBeUndefined();
    expect(sanitizeExternalUrl("data:text/html,<script>1</script>")).toBeUndefined();
    expect(sanitizeExternalUrl("vbscript:msgbox(1)")).toBeUndefined();
    expect(sanitizeExternalUrl("file:///etc/passwd")).toBeUndefined();
    expect(sanitizeExternalUrl("not a url")).toBeUndefined();

    expect(
      sanitizeExternalUrl("scholar.google.com/citations?user=xyz123")
    ).toBe("https://scholar.google.com/citations?user=xyz123");
    expect(sanitizeExternalUrl("https://arxiv.org/abs/2501.00001")).toBe(
      "https://arxiv.org/abs/2501.00001"
    );
  });

  it("detects academic & social platform labels accurately and truncates long affiliations", () => {
    const longAffil = "A".repeat(120);
    expect(normalizeAffiliation(longAffil)?.length).toBe(80);

    const normalized = normalizeSocialLinks({
      affiliation: "  Mila   Quebec AI Institute  ",
      xHandle: "alice_ml",
      scholarUrl: "scholar.google.com/citations?user=abc",
      githubUrl: "alice-dev",
      linkedinUrl: "alice-ml",
      websiteUrl: "huggingface.co/alice"
    });

    expect(normalized).toEqual({
      affiliation: "Mila Quebec AI Institute",
      xHandle: "@alice_ml",
      scholarUrl: "https://scholar.google.com/citations?user=abc",
      githubUrl: "https://github.com/alice-dev",
      linkedinUrl: "https://www.linkedin.com/in/alice-ml",
      websiteUrl: "https://huggingface.co/alice"
    });
    expect(hasAnySocials(normalized)).toBe(true);
    expect(hasAnySocials({})).toBe(false);

    const items = getSocialLinkItems(normalized);
    expect(items.map((i) => i.label)).toEqual([
      "Google Scholar",
      "@alice_ml",
      "GitHub",
      "LinkedIn",
      "Hugging Face"
    ]);

    expect(
      getSocialLinkItems({
        scholarUrl: "https://orcid.org/0000-0001-2345-6789",
        websiteUrl: "https://bsky.app/profile/alice.bsky.social"
      }).map((i) => i.label)
    ).toEqual(["ORCID", "Bluesky"]);

    expect(
      getSocialLinkItems({
        scholarUrl: "https://openreview.net/profile?id=~Alice_Demo"
      }).map((i) => i.label)
    ).toEqual(["OpenReview"]);

    expect(
      getSocialLinkItems({
        scholarUrl: "https://www.semanticscholar.org/author/Alice/123"
      }).map((i) => i.label)
    ).toEqual(["Semantic Scholar"]);
  });

  it("preserves and normalizes researchTrack without polluting when blank", () => {
    const withTrack = normalizeSocialLinks({
      affiliation: "MIT CSAIL",
      researchTrack: "  RL   &   Agents "
    });
    expect(withTrack).toEqual({
      affiliation: "MIT CSAIL",
      researchTrack: "RL & Agents"
    });
    expect(
      normalizeSocialLinks({ researchTrack: "   " })
    ).toBeUndefined();
  });

  it("uses hostname matching for scholar/website labels and rejects credentialed URLs", () => {
    expect(
      sanitizeExternalUrl("https://user:pass@alice.ai/profile")
    ).toBeUndefined();

    const scholarSpoof = getSocialLinkItems({
      scholarUrl: "https://evil.example/?scholar.google.com"
    });
    expect(scholarSpoof).toEqual([
      {
        key: "scholar",
        label: "Scholar",
        href: "https://evil.example/?scholar.google.com"
      }
    ]);

    expect(
      getSocialLinkItems({
        scholarUrl: "https://scholar.google.evil.com/citations?user=x"
      })[0]?.label
    ).toBe("Scholar");
    expect(
      getSocialLinkItems({
        scholarUrl: "https://scholar.google.com.au/citations?user=x"
      })[0]?.label
    ).toBe("Google Scholar");

    const websiteSpoof = getSocialLinkItems({
      websiteUrl: "https://evil.example/?huggingface.co=1"
    });
    expect(websiteSpoof).toEqual([
      {
        key: "website",
        label: "Website",
        href: "https://evil.example/?huggingface.co=1"
      }
    ]);
  });
});
