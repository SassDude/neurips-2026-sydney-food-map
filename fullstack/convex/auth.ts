import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";
import Google from "@auth/core/providers/google";
import { cleanBoundedText, validateEmail } from "./validation";

// Password auth works immediately with zero third-party email/OAuth keys.
// 1-tap Google Sign-In activates automatically once AUTH_GOOGLE_ID and
// AUTH_GOOGLE_SECRET are set in Convex Dashboard -> Environment Variables.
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
    }),
    Google
  ]
});
