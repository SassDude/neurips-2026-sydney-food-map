import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";

export const invitationColours = {
  berry: "#81234b",
  forest: "#145343",
  navy: "#20395f"
};

export type Invitation = {
  city: CitySlug;
  event: string;
  date: string;
  size: number;
  host?: string;
  theme?: keyof typeof invitationColours;
};

function dinnerDate(date: string) {
  return date ? new Date(date + "T12:00:00").toLocaleDateString("en-AU", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  }) : "Choose a date";
}

export function invitationText(dinner: Invitation, link: string) {
  return [
    "You’re invited to " + dinner.event,
    dinner.host && "Hosted by " + dinner.host,
    dinnerDate(dinner.date) + " · 7 pm local time · " + CITY_CONFIGS[dinner.city].name,
    "Tables of up to " + dinner.size + ". The organiser will confirm the venue.",
    "\nVote for your preferred cuisine on Where’s Good",
    link
  ].filter(Boolean).join("\n");
}

export function DinnerInvitation({ dinner, guest = false }: { dinner: Invitation; guest?: boolean }) {
  const Heading = guest ? "h1" : "h3";
  return <header data-theme={dinner.theme ?? "berry"}
    style={{ backgroundColor: invitationColours[dinner.theme ?? "berry"] }}
    className="rounded-2xl p-5 text-white [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/40 pb-3">
      <span className="font-display text-lg font-bold">Where’s Good</span>
      <span className="text-xs font-semibold uppercase tracking-widest">Dinner invitation</span>
    </div>
    <Heading className="mt-5 font-display text-3xl font-bold">{dinner.event.trim() || "Your dinner"}</Heading>
    {dinner.host && <p className="mt-1">Hosted by {dinner.host}</p>}
    <p className="mt-5 font-semibold">{dinnerDate(dinner.date)}</p>
    <p>{CITY_CONFIGS[dinner.city].name} · 7 pm local time · Tables up to {dinner.size}</p>
  </header>;
}
