import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { enrichHtml } from "../../foundry/enrich";
import { contentLinkUuid } from "../../foundry/contentLinks";
import { ContentLinkModal } from "./ContentLinkModal";
import type { CharacterView } from "../../foundry/actor/types";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-3 py-2">
      <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-zinc-500">{title}</h3>
      {children}
    </section>
  );
}

/** Enriches raw bio HTML lazily (same pattern as DetailModal) and reports
 *  content-link taps to the caller so links are navigable, same as elsewhere. */
function Prose({ raw, onLink }: { raw: string; onLink: (uuid: string) => void }) {
  const [html, setHtml] = useState(raw);
  useEffect(() => {
    let alive = true;
    enrichHtml(raw).then((h) => { if (alive) setHtml(h); });
    return () => { alive = false; };
  }, [raw]);
  const onClick = (e: MouseEvent) => {
    const uuid = contentLinkUuid(e.target as Element);
    if (uuid) { e.preventDefault(); onLink(uuid); }
  };
  return (
    <div
      onClick={onClick}
      className="text-sm leading-relaxed text-zinc-300 [&_a]:text-indigo-300"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Prose only — lineage/languages live in Vitals, proficiencies in the Profs tab. */
export function BioPanel({ view }: { view: CharacterView }) {
  const b = view.bio;
  const [linkUuid, setLinkUuid] = useState<string | null>(null);
  if (!b.appearance && !b.backstory) {
    return <div className="p-4 text-sm text-zinc-500">No biography.</div>;
  }
  return (
    <div className="divide-y divide-zinc-800">
      {b.appearance && (
        <Section title="Appearance"><Prose raw={b.appearance} onLink={setLinkUuid} /></Section>
      )}
      {b.backstory && (
        <Section title="Backstory"><Prose raw={b.backstory} onLink={setLinkUuid} /></Section>
      )}
      {linkUuid && <ContentLinkModal uuid={linkUuid} onClose={() => setLinkUuid(null)} />}
    </div>
  );
}
