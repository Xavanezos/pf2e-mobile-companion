/** One choice of a toggle with suboptions (the sheet renders these as a select). */
export interface ToggleSuboptionView { value: string; label: string; selected: boolean; }
/** One roll-option toggle (Rage / Panache / stance …). */
export interface ToggleView {
  domain: string; option: string; itemId: string; label: string; checked: boolean; enabled: boolean;
  suboptions: ToggleSuboptionView[];
}
export type TogglesView = ToggleView[];

export interface RollOptionToggleLike {
  itemId?: string; label?: string; placement?: string; domain?: string; option?: string;
  checked?: boolean; enabled?: boolean; alwaysActive?: boolean;
  suboptions?: { value?: string; label?: string; selected?: boolean }[];
}
export interface TogglesActorLike {
  synthetics?: { toggles?: Record<string, Record<string, RollOptionToggleLike>> };
}
