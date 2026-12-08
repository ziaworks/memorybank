import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { readLinkToken } from "@/lib/emailLink";

declare module "next-auth" {
  interface User {
    firstName?: string;
    lastName?: string;
  }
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
  providers: [
    Google({ authorization: { params: { prompt: "select_account" } } }),
    // The emailed link (see lib/emailLink.ts). Only a valid, unexpired token signs in.
    Credentials({
      id: "email-link",
      credentials: { token: {} },
      async authorize(credentials) {
        const who = await readLinkToken(credentials?.token);
        if (!who) return null;
        return { id: who.email, name: `${who.firstName} ${who.lastName}`.trim(), ...who };
      },
    }),
  ],
  // Behind Vercel's proxy (including the memorybank.zia.works custom domain).
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  callbacks: {
    jwt({ token, profile, user, account }) {
      // `profile`, `user` and `account` are only present on the initial sign-in.
      if (account?.provider === "email-link") {
        token.firstName = user.firstName;
        token.lastName = user.lastName;
      } else if (profile) {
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
