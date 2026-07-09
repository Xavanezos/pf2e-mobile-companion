import { useEffect, useState, type MouseEvent } from "react";
import { Modal } from "./parts/Modal";
import { enrichHtml } from "../../foundry/enrich";
import { contentLinkUuid, resolveContentDoc } from "../../foundry/contentLinks";

/** Popup for a tapped @UUID reference: the document's name + enriched description.
 *  Content links inside the description navigate this modal in place. */
export function ContentLinkModal({ uuid, onClose }: { uuid: string; onClose: () => void }) {
  const [current, setCurrent] = useState(uuid);
  const [name, setName] = useState("…");
  const [html, setHtml] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    void resolveContentDoc(current).then(async (doc) => {
      if (!alive) return;
      setName(doc?.name ?? "Not found");
      const enriched = doc?.descriptionHtml ? await enrichHtml(doc.descriptionHtml) : "";
      if (!alive) return;
      setHtml(enriched);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [current]);

  const onClick = (e: MouseEvent) => {
    const next = contentLinkUuid(e.target as Element);
    if (next) { e.preventDefault(); setCurrent(next); }
  };

  return (
    <Modal title={name} onClose={onClose}>
      {html ? (
        <div
          onClick={onClick}
          className="text-sm leading-relaxed text-zinc-200 [&_a]:text-indigo-300 [&_h1]:font-bold [&_h2]:font-bold [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className="text-sm text-zinc-500">{loaded ? "No description." : "Loading…"}</div>
      )}
    </Modal>
  );
}
