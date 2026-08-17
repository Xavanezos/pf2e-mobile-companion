// The macro library behind the picker: what a player may put on their hotbar —
// world macros they can see, plus every visible compendium pack of macros. Pure
// mappers over structural shapes, with thin guarded live wrappers, same contract
// as hotbar.ts.

/** One pickable macro (world or compendium), keyed by document uuid. */
export interface MacroPickEntry {
  uuid: string;
  name: string;
  img: string | null;
}

export interface MacroPackSection {
  label: string;
  entries: MacroPickEntry[];
}

export interface MacroLibrary {
  world: MacroPickEntry[];
  packs: MacroPackSection[];
}

interface WorldMacroLike {
  id?: string;
  name?: string;
  img?: string | null;
  visible?: boolean;
  _stats?: { compendiumSource?: string | null };
  flags?: { core?: { sourceId?: string | null } };
}

interface PackIndexRowLike {
  uuid?: string;
  name?: string;
  img?: string | null;
}

const byName = (a: MacroPickEntry, b: MacroPickEntry) => a.name.localeCompare(b.name);

/** Pure: visible world macros → picker entries (`Macro.<id>` uuids), name-sorted. */
export function mapWorldMacros(macros: WorldMacroLike[]): MacroPickEntry[] {
  return macros
    .filter((m) => m.id && m.visible !== false)
    .map((m) => ({ uuid: `Macro.${m.id}`, name: m.name ?? "", img: m.img ?? null }))
    .sort(byName);
}

/** Pure: a compendium pack's index rows → picker entries, name-sorted. Rows carry
 *  their full uuid in the index (Foundry v11+); rows without one are unusable. */
export function mapPackIndex(rows: PackIndexRowLike[]): MacroPickEntry[] {
  return rows
    .filter((r) => !!r.uuid)
    .map((r) => ({ uuid: r.uuid!, name: r.name ?? "", img: r.img ?? null }))
    .sort(byName);
}

/** Pure: lowest free hotbar slot (1–50), or null when the bar is full. */
export function firstFreeHotbarSlot(hotbar: Record<number | string, string>): number | null {
  const taken = new Set(Object.keys(hotbar ?? {}).map(Number));
  for (let slot = 1; slot <= 50; slot++) {
    if (!taken.has(slot)) return slot;
  }
  return null;
}

/** Pure: the world macro already imported from a compendium entry, if any —
 *  matched on the import source Foundry stamps (`_stats.compendiumSource`, or the
 *  pre-v12 `core.sourceId` flag). Reusing it keeps repeat adds from piling up
 *  duplicate world macros. */
export function findImportedCopy<T extends WorldMacroLike>(macros: T[], compendiumUuid: string): T | null {
  return (
    macros.find(
      (m) => (m._stats?.compendiumSource ?? m.flags?.core?.sourceId) === compendiumUuid,
    ) ?? null
  );
}

/** Live: the full pickable library — visible world macros plus each visible
 *  Macro-type compendium pack (index fetch is lazy but cached by Foundry). */
export async function listMacroLibrary(): Promise<MacroLibrary> {
  const g = game as any;
  const world = mapWorldMacros((g?.macros?.contents ?? []) as WorldMacroLike[]);
  const packs: MacroPackSection[] = [];
  for (const pack of g?.packs ?? []) {
    if (pack?.metadata?.type !== "Macro" || pack?.visible === false) continue;
    try {
      const index = await pack.getIndex();
      const entries = mapPackIndex([...index] as PackIndexRowLike[]);
      if (entries.length) packs.push({ label: pack.metadata?.label ?? pack.collection ?? "Compendium", entries });
    } catch (err) {
      console.warn("[pf2e-mobile] macro pack index failed", pack?.collection, err);
    }
  }
  return { world, packs };
}

/** Live, guarded: put a macro on the player's hotbar. World macros are assigned
 *  directly; compendium macros are imported once (reusing a prior import) — the
 *  hotbar can only hold world documents. False + toast when the bar is full, the
 *  uuid is dead, or the player may not create macros. */
export async function addMacroToHotbar(uuid: string): Promise<boolean> {
  try {
    const g = game as any;
    const slot = firstFreeHotbarSlot(g?.user?.hotbar ?? {});
    if (slot === null) {
      (ui as any)?.notifications?.warn?.("Your hotbar is full — remove a macro first.");
      return false;
    }
    let macro: any = await (globalThis as any).fromUuid?.(uuid);
    if (!macro) throw new Error(`macro ${uuid} not found`);
    if (macro.pack) {
      const existing = findImportedCopy((g?.macros?.contents ?? []) as WorldMacroLike[], uuid);
      macro = existing ?? (await macro.constructor.create(g.macros.fromCompendium(macro)));
      if (!macro) {
        (ui as any)?.notifications?.warn?.("You don't have permission to import macros.");
        return false;
      }
    }
    await g.user.assignHotbarMacro(macro, slot);
    return true;
  } catch (err) {
    console.error("[pf2e-mobile] addMacroToHotbar failed", err);
    (ui as any)?.notifications?.error?.("Couldn't add the macro — see console.");
    return false;
  }
}

/** Live, guarded: clear a hotbar slot. */
export async function removeMacroFromHotbar(slot: number): Promise<void> {
  try {
    await (game as any)?.user?.assignHotbarMacro?.(null, slot);
  } catch (err) {
    console.error("[pf2e-mobile] removeMacroFromHotbar failed", err);
    (ui as any)?.notifications?.error?.("Couldn't remove the macro — see console.");
  }
}
