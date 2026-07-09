/** Generic @UUID content-link handling shared by every enriched-HTML render site
 *  outside the journal (which routes journals/actors itself in journal/links.ts). */

export interface ContentDocView {
  name: string;
  descriptionHtml: string; // raw description — caller enriches
}

interface ClosestLike { closest?: (sel: string) => { getAttribute(n: string): string | null } | null }

/** Pure: the uuid of the nearest enriched content link above a click target. */
export function contentLinkUuid(target: ClosestLike | null): string | null {
  const el = target?.closest?.("a.content-link[data-uuid]");
  return el?.getAttribute("data-uuid") || null;
}

/** Resolve a uuid to name + description. Null when unresolvable (broken link,
 *  missing compendium) — the caller keeps its current behavior in that case. */
export async function resolveContentDoc(uuid: string): Promise<ContentDocView | null> {
  try {
    const doc: any = await (globalThis as any).fromUuid?.(uuid);
    if (!doc) return null;
    return {
      name: doc.name ?? "Unknown",
      descriptionHtml: doc.system?.description?.value ?? doc.text?.content ?? "",
    };
  } catch (err) {
    console.error("[pf2e-mobile] content link resolve failed", err);
    return null;
  }
}
