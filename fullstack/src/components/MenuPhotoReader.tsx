"use client";

import { useEffect, useRef, useState } from "react";
import type { Worker } from "tesseract.js";
import type { Venue } from "@/lib/types";
import {
  menuPrice, menuStorageKey, menuToday, reviewMenuText, readMenuHistory, updateMenuHistory, validMenuDate,
  type MenuSnapshot
} from "@/lib/menu-import";

const field = "mt-1 block w-full min-w-0 rounded-lg border border-line-strong bg-surface p-2 text-base text-ink";
const button = "min-h-[44px] rounded-lg bg-ink px-3 text-sm font-semibold text-white disabled:opacity-40";

export function MenuPhotoReader({ venue }: { venue: Venue }) {
  const storageKey = menuStorageKey(venue);
  return <Reader key={storageKey} storageKey={storageKey} />;
}

function Reader({ storageKey }: { storageKey: string }) {
  const [history, setHistory] = useState<MenuSnapshot[]>([]);
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState("");
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [text, setText] = useState("");
  const [date, setDate] = useState("");
  const [credit, setCredit] = useState("");
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const worker = useRef<Worker | null>(null);
  const active = useRef(false);
  const { items, skipped, duplicates, conflicts } = reviewMenuText(text);
  const dateValid = validMenuDate(date);

  useEffect(() => {
    active.current = true;
    try {
      setHistory(readMenuHistory(storageKey));
    } catch {
      setMessage("Could not read this browser’s menu history.");
    }
    return () => {
      active.current = false;
      void worker.current?.terminate();
      worker.current = null;
    };
  }, [storageKey]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function clearPhoto() {
    setPhoto(undefined);
    setPreview("");
    setAllowed(false);
    setScanned(false);
    setMessage("");
    if (input.current) input.current.value = "";
  }

  async function scan() {
    if (!allowed || !photo || busy || scanned) return;
    setBusy(true);
    setMessage("Reading photo on this device…");
    try {
      const { createWorker, OEM } = await import("tesseract.js");
      if (!active.current) return;
      // v7 can report language initialization failures only via errorHandler.
      const reader = await new Promise<Worker>((resolve, reject) => {
        createWorker("eng", OEM.LSTM_ONLY, {
          workerPath: "/ocr/worker.min.js",
          workerBlobURL: false,
          corePath: "/ocr/tesseract-core-lstm.wasm.js",
          langPath: "/ocr",
          errorHandler: reject
        }).then(resolve, reject);
      });
      worker.current = reader;
      if (!active.current) return;
      const { data } = await reader.recognize(photo);
      const result = data.text.trim();
      if (!result) {
        setMessage("No text detected. Try a clearer photo or type the menu.");
        return;
      }
      setText(old => old.trim() ? old.trimEnd() + "\n" + result : result);
      setScanned(true);
      const score = Number.isFinite(data.confidence) && data.confidence >= 0 && data.confidence <= 100
        ? `OCR confidence for this photo: ${Math.round(data.confidence)}/100.`
        : "OCR confidence unavailable.";
      setMessage(`${score} Check each dish and price against the photo.`);
    } catch {
      setMessage("Could not read the photo. Try again or enter the menu by hand.");
    } finally {
      void worker.current?.terminate();
      worker.current = null;
      setBusy(false);
    }
  }

  function update(action: Parameters<typeof updateMenuHistory>[1]) {
    try {
      setHistory(updateMenuHistory(storageKey, action));
      if ("save" in action) {
        setText("");
        setDate("");
        setCredit("");
        clearPhoto();
        setMessage("Menu saved in this browser.");
      } else setMessage("Snapshot deleted.");
    } catch {
      setMessage("Could not update local history. Check browser storage and your entries.");
    }
  }

  return (
    <details className="rounded-xl border border-line-strong bg-surface p-3 text-sm text-ink">
      <summary className="cursor-pointer font-semibold">Menu photo reader · {history.length} saved</summary>
      <div className="mt-3 space-y-3">
        <p>Use only photos you own or have permission to use. Photos stay on this device. Confirmed menus are visible to anyone using this browser.</p>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <label className="block">Menu photo
            <input type="file" ref={input} className="mt-1 block w-full" accept="image/jpeg,image/png,image/webp"
              onChange={event => {
                const file = event.target.files?.[0];
                clearPhoto();
                if (!file) return;
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                  setMessage("Choose a JPEG, PNG or WebP photo.");
                  return;
                }
                setPhoto(file);
              }} />
          </label>
          {photo && <>
            {preview && <img src={preview} alt="Selected menu for review" className="w-full rounded-lg" />}
            <label className="block"><input type="checkbox" checked={allowed} onChange={event => setAllowed(event.target.checked)} /> I have permission to use this photo.</label>
            <p>Scanning loads Tesseract and English language data from this site. Text is added to the draft below.</p>
            <button type="button" className={button} disabled={!allowed || scanned} onClick={scan}>{scanned ? "Added to draft" : "Load reader and scan locally"}</button>
            <button type="button" className="ml-2 min-h-[44px] underline" onClick={clearPhoto}>Remove photo</button>
          </>}
          <p role="status">{message}</p>
          <label className="block">Menu draft · type or paste one dish and price per line
            <textarea className={field} rows={5} value={text} spellCheck={false} onChange={event => setText(event.target.value)} />
          </label>
          {skipped.length > 0 && <p className="break-words">Skipped lines · correct in the draft to include them<br />{skipped.join(" · ")}</p>}
          {duplicates.length > 0 && <p className="break-words">Repeated lines counted once · {duplicates.join(" · ")}</p>}
          {conflicts.length > 0 && <p role="alert" className="break-words">Different prices for {conflicts.join(", ")}. Add serving sizes or correct the draft before saving.</p>}
          {items.length > 0 && <MenuItems items={items} />}
          <label className="block">Date seen
            <input className={field} type="date" max={menuToday()} aria-invalid={!!date && !dateValid} value={date} onChange={event => setDate(event.target.value)} />
          </label>
          {date && !dateValid && <p role="alert">Choose today or an earlier date in Sydney or Melbourne.</p>}
          <label className="block">Source or photo credit
            <input className={field} value={credit} onChange={event => setCredit(event.target.value)} />
          </label>
          <button type="button" className={button} disabled={!items.length || conflicts.length > 0 || !dateValid || !credit.trim()}
            onClick={() => update({ save: { items, date, attribution: credit } })}>
            Confirm and save {items.length} reviewed {items.length === 1 ? "item" : "items"}
          </button>
        </fieldset>
        <h4 className="font-semibold">Local menu history</h4>
        {!history.length && <p>No snapshots saved here.</p>}
        {history.map((entry, index) => (
          <details key={entry.id} className="break-words border-t border-line-strong pt-2">
            <summary className="cursor-pointer">{entry.date} · {entry.attribution} · {entry.items.length} saved</summary>
            <MenuItems items={entry.items} />
            {index < history.length - 1 && <p>Compared with {history[index + 1].date} · {entry.changes.join(" · ") || "No changes"}</p>}
            <button type="button" className="min-h-[44px] underline" onClick={() => update({ deleteId: entry.id })}>Delete snapshot</button>
          </details>
        ))}
      </div>
    </details>
  );
}

function MenuItems({ items }: Pick<MenuSnapshot, "items">) {
  return <ul className="my-2 space-y-1">
    {items.map((item, index) => (
      <li className="flex justify-between gap-2" key={index}>
        <span className="min-w-0 break-words">{item.name}</span>
        <span className="tabular-nums">{menuPrice(item.cents)}</span>
      </li>
    ))}
  </ul>;
}
