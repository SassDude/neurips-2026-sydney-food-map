import { GuestBallot } from "./GuestBallot";

export const metadata = { title: "Choose dinner", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function VotePage({ params }: { params: Promise<{ id: string }> }) {
  return <GuestBallot id={(await params).id} />;
}
