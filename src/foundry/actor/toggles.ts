import type { TogglesActorLike, TogglesView } from "./types";
import { loc } from "../i18n";

/** Pure: flatten `actor.synthetics.toggles[domain][option]` (mirrors the sheet's
 *  `actor/sheet/base.ts:149-153`) to the toggles of one sheet placement — "actions"
 *  for the combat strip, "spellcasting" for the Spells tab. An `alwaysActive` toggle
 *  is checked-but-disabled (always on, not user-changeable). Labels are localized
 *  the way the sheet's template does it. */
export function buildTogglesView(actor: TogglesActorLike, placement = "actions"): TogglesView {
  const domains = actor.synthetics?.toggles ?? {};
  const out: TogglesView = [];
  for (const byOption of Object.values(domains)) {
    for (const t of Object.values(byOption ?? {})) {
      if ((t.placement ?? "actions") !== placement) continue;
      out.push({
        domain: t.domain ?? "",
        option: t.option ?? "",
        itemId: t.itemId ?? "",
        label: loc(t.label ?? ""),
        checked: !!t.checked,
        enabled: t.alwaysActive ? false : t.enabled !== false,
        suboptions: (t.suboptions ?? []).map((s) => ({ value: s.value ?? "", label: loc(s.label ?? ""), selected: !!s.selected })),
      });
    }
  }
  return out;
}

interface ToggleActor {
  toggleRollOption(domain: string, option: string, itemId: string | null, value: boolean, suboption: string | null): Promise<unknown>;
}

/** Guarded: flip a roll-option toggle or change its suboption (mirrors the sheet
 *  handler `sheet/base.ts:472`, which always sends the select's current value along
 *  — mergeable toggles need it to update every rule sharing the option).
 *  Never throws into React — a failure surfaces via Foundry's toast. */
export function setToggle(
  actorId: string, domain: string, option: string, itemId: string, value: boolean, suboption: string | null = null,
): Promise<void> {
  return (async () => {
    try {
      const actor = (game as any)?.actors?.get(actorId) as ToggleActor | undefined;
      if (!actor?.toggleRollOption) throw new Error(`actor ${actorId} cannot toggle`);
      await actor.toggleRollOption(domain, option, itemId || null, value, suboption);
    } catch (err) {
      console.error("[pf2e-mobile] setToggle failed", err);
      (ui as any)?.notifications?.error?.("Toggle failed — see console.");
    }
  })();
}
