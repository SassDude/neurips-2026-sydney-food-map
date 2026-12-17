import { useState } from "react";
import type { Venue } from "@/lib/types";

type Spot = Pick<Venue, "id" | "name" | "neighborhood" | "cuisine" | "price">;

// Aggregate actions within this tab only. Never store link or venue data.
function countAction(action: "open" | "save") {
  try {
    const key = `wg:shortlist:v1:${action}`;
    const count = Number(sessionStorage.getItem(key));
    sessionStorage.setItem(key, String(Number.isSafeInteger(count) && count >= 0 ? count + 1 : 1));
  } catch {
    // Storage is optional.
  }
}

export function ShortlistRecipient({ ids, venues, savedIds, account, onOpen, onSave }: {
  ids: readonly string[];
  venues: readonly Spot[];
  savedIds: ReadonlySet<string>;
  account: boolean;
  onOpen: (id: string) => void;
  onSave: () => Promise<boolean>;
}) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const remaining = ids.filter(id => !savedIds.has(id)).length;

  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      if (await onSave()) countAction("save");
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-w-0 flex-1 basis-72 space-y-1">
      <p>Saving adds spots to {account ? "your account" : "this device"} only. The shared list stays unchanged.</p>
      <details>
        <summary className="cursor-pointer py-3 underline">Compare spots in shared order</summary>
        <ul className="max-h-[35dvh] overflow-y-auto">
          {ids.map(id => {
            const spot = venues.find(v => v.id === id);
            if (!spot) return null;
            return (
              <li key={id}>
                <button type="button" className="block min-h-[44px] w-full rounded-lg px-2 py-1 text-left hover:bg-surface"
                  onClick={() => {
                    onOpen(id);
                    countAction("open");
                  }}>
                  <strong>{spot.name}</strong>{savedIds.has(id) && " · Saved"}
                  <span className="block font-normal">
                    {[spot.neighborhood, spot.cuisine, spot.price].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>
      <button type="button" disabled={saving || !remaining} onClick={save}
        className="btn-press min-h-[44px] rounded-full bg-matcha px-3 py-1 font-bold text-white disabled:opacity-70">
        {saving ? "Saving…" : remaining === 0 ? "All spots saved" :
          `Save ${remaining}${remaining < ids.length ? " remaining" : ""} spot${remaining === 1 ? "" : "s"}`}
      </button>
      {failed && remaining > 0 && <p role="alert">Some spots couldn’t be saved. Try again.</p>}
    </div>
  );
}
