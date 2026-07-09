import { afterEach, describe, expect, it, vi } from "vitest";
import { contentLinkUuid, resolveContentDoc } from "../src/foundry/contentLinks";

function fakeTarget(found: { uuid?: string | null } | null) {
  return {
    closest: (sel: string) => {
      expect(sel).toBe("a.content-link[data-uuid]");
      return found ? { getAttribute: (n: string) => (n === "data-uuid" ? found.uuid ?? null : null) } : null;
    },
  };
}

describe("contentLinkUuid", () => {
  it("returns the uuid of the nearest content link", () => {
    expect(contentLinkUuid(fakeTarget({ uuid: "Compendium.pf2e.feats-srd.Item.abc" })))
      .toBe("Compendium.pf2e.feats-srd.Item.abc");
  });
  it("returns null when no content link is in the ancestry", () => {
    expect(contentLinkUuid(fakeTarget(null))).toBeNull();
  });
  it("returns null for a link without a uuid and for a null target", () => {
    expect(contentLinkUuid(fakeTarget({ uuid: null }))).toBeNull();
    expect(contentLinkUuid(null)).toBeNull();
  });
});

describe("resolveContentDoc", () => {
  afterEach(() => { delete (globalThis as any).fromUuid; });

  it("resolves name + description from an item-like doc", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({
      name: "Diverse Lore", system: { description: { value: "<p>desc</p>" } },
    });
    expect(await resolveContentDoc("uuid")).toEqual({ name: "Diverse Lore", descriptionHtml: "<p>desc</p>" });
  });
  it("falls back to empty description and 'Unknown' name", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({});
    expect(await resolveContentDoc("uuid")).toEqual({ name: "Unknown", descriptionHtml: "" });
  });
  it("returns null when the doc is missing or fromUuid throws", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue(null);
    expect(await resolveContentDoc("uuid")).toBeNull();
    (globalThis as any).fromUuid = vi.fn().mockRejectedValue(new Error("boom"));
    expect(await resolveContentDoc("uuid")).toBeNull();
  });
});
