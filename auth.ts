import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

declare module "next-auth" {
  interface Session {
    user: {
      email: string;
      name?: string | null;
      image?: string | null;
      firstName: string;
      lastName: string;
    };
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    firstName?: string;
    lastName?: string;
  }
}

function splitName(full?: string | null): [string, string] {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ["", ""];
  if (parts.length === 1) return [parts[0], ""];
  return [parts[0], parts.slice(1).join(" ")];
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Always show Google's account chooser. Otherwise signing out and back in
  // silently returns to the same account.
  providers: [Google({ authorization: { params: { prompt: "select_account" } } })],
  // Behind Vercel's proxy (including the memorybank.zia.works custom domain).
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  callbacks: {
    jwt({ token, profile }) {
      // `profile` is only present on the initial sign-in.
      if (profile) {
        const [fallbackFirst, fallbackLast] = splitName(profile.name);
        token.firstName = (profile.given_name as string | undefined) || fallbackFirst;
        token.lastName = (profile.family_name as string | undefined) || fallbackLast;
      }
      return token;
    },
    session({ session, token }) {
      const [fallbackFirst, fallbackLast] = splitName(session.user?.name);
      session.user.firstName = token.firstName || fallbackFirst;
      session.user.lastName = token.lastName || fallbackLast;
      return session;
    },
  },
});
