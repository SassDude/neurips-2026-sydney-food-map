/**
 * Set NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL before building to a single monitored
 * role mailbox approved for private requests. The address is public in the
 * client bundle. Omit it to disable email support. Never put credentials here.
 */
export function supportEmail(email: string | undefined) {
  if (!email || email.length > 254 || /[^a-z0-9@._+-]/i.test(email)) return null;
  const [local, domain, extra] = email.split("@");
  if (!local || local.length > 64 || !domain || extra !== undefined) return null;
  if (!/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/i.test(local)) return null;
  const labels = domain.split(".");
  if (labels.length < 2 || !/^[a-z]{2,63}$/i.test(labels.at(-1)!)) return null;
  return labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    ? email : null;
}
