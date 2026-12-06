import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";

// Password auth works immediately with zero third-party email/OAuth keys.
// You can add Google or GitHub OAuth providers here anytime via @auth/core/providers/*.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        const email = String(params.email || "").trim().toLowerCase();
        const name = String(params.name || "").trim() || email.split("@")[0] || "Member";
        return { email, name };
      }
    })
  ]
});
