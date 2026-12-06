import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";
import { cleanBoundedText, validateEmail } from "./validation";

// Password auth works immediately with zero third-party email/OAuth keys.
// You can add Google or GitHub OAuth providers here anytime via @auth/core/providers/*.
// NOTE: Configure an external transactional email provider (`verify` + `reset`) in production
// to enforce mailbox ownership verification before preventing pre-registration reservation.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        const email = validateEmail(params.email);
        const fallbackName = email.split("@")[0] || "Member";
        const rawName =
          typeof params.name === "string" && params.name.trim()
            ? params.name
            : fallbackName;
        const name = cleanBoundedText(rawName, 80, "Display name", 1);
        return { email, name };
      }
    })
  ]
});
