"use client";

import { useEffect, useState } from "react";
import { invitationColours, type Invitation } from "./DinnerInvitation";

type Template = Required<Pick<Invitation, "host" | "theme">>;
type Props = Template & {
  city: Invitation["city"];
  disabled?: boolean;
  onApply?: (template: Template) => void;
};

const button = "min-h-11 rounded-full border border-line-strong px-4 py-2 font-semibold hover:bg-subtle disabled:opacity-50";

function readTemplates(key: string): Template[] {
  const entries = JSON.parse(localStorage.getItem(key) ?? "[]");
  if (!Array.isArray(entries)) throw new Error();
  return entries.map(item => {
    if (typeof item?.host !== "string" || !item.host.trim() || item.host.length > 60 ||
      typeof item.theme !== "string" || !Object.hasOwn(invitationColours, item.theme)) throw new Error();
    return { host: item.host.trim(), theme: item.theme };
  });
}

function matches(a: Template, b: Template) {
  return a.host === b.host && a.theme === b.theme;
}

export function HostTemplates({ city, host, theme, disabled, onApply }: Props) {
  const key = "wg:host-templates:v1:" + city;
  const [templates, setTemplates] = useState<Template[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const current = { host: host.trim(), theme };
  const saved = templates.some(item => matches(item, current));

  useEffect(() => {
    try {
      setTemplates(readTemplates(key));
    } catch {
      setError("Could not load host templates from this browser.");
    }
  }, [key]);

  function update(action: "save" | "delete", template: Template) {
    setMessage("");
    try {
      const others = readTemplates(key).filter(item => !matches(item, template));
      const next = action === "save" ? [template, ...others] : others;
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setTemplates(next);
      setError("");
      setMessage(action === "save" ? "Host template saved." : "Host template deleted.");
    } catch {
      setError("Could not " + action + " the template in this browser.");
    }
  }

  return <fieldset disabled={disabled} className="min-w-0 space-y-2 rounded-xl border border-line-strong p-3">
    <legend className="px-1 font-bold">Host templates</legend>
    <p>Reuse a host name and invitation colour for this city in this browser.
      {!onApply && " Choose New event to apply a saved template."}</p>
    <button type="button" className={button} disabled={!current.host || saved}
      onClick={() => update("save", current)}>{saved ? "Template saved" : "Save template"}</button>
    {onApply && templates.length > 0 && <ul>
      {templates.map(item => <li key={item.theme + item.host}
        className="flex flex-wrap items-center gap-2 border-t border-line py-2">
        <span className="mr-auto rounded-xl px-3 py-2 text-white [overflow-wrap:anywhere]"
          style={{ backgroundColor: invitationColours[item.theme] }}>{item.host} · {item.theme}</span>
        <button type="button" className={button} aria-label={`Apply template for ${item.host}, ${item.theme}`}
          onClick={() => {
            onApply(item);
            setMessage("Applied to the invitation preview.");
          }}>Apply</button>
        <button type="button" className={button} aria-label={`Delete template for ${item.host}, ${item.theme}`}
          onClick={() => update("delete", item)}>Delete</button>
      </li>)}
    </ul>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
