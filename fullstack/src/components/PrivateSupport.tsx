import { supportEmail } from "@/lib/support-email";

export function PrivateSupport() {
  const email = supportEmail(process.env.NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL);
  return (
    <>
      <p>
        You can withdraw from a trial at any time. In a supervised trial, speak privately with your facilitator.
        If private help is unavailable, stop and close the trial tabs without sharing results.
      </p>
      {email ? (
        <p>
          For private help, withdrawal or deletion requests, email{" "}
          <a className="break-all font-semibold text-accent-ink underline" href={`mailto:${email}`}>
            {email}
          </a>. This opens a blank draft. Nothing is sent automatically.
        </p>
      ) : (
        <p>No private email address is available here.</p>
      )}
      <p>Closing tabs won’t undo submissions. We may be unable to remove individual answers from aggregate counts.</p>
    </>
  );
}
