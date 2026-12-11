import type { Metadata } from "next";
import Link from "next/link";
import PageShell from "@/components/PageShell";

export const metadata: Metadata = {
  title: "Privacy Policy | MemoryBank",
  description: "What MemoryBank collects, where it is kept and how to have it removed.",
};

const CONTACT = "arlo.rosner@gmail.com";
const UPDATED = "December 9, 2026";

const link = "underline underline-offset-4 hover:text-orange-ink";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="label text-lg">{title}</h2>
      {children}
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <PageShell>
      <header className="text-center">
        <h1 className="title text-[clamp(2.4rem,7vw,4rem)] leading-[1.2]">Privacy Policy</h1>
        <p className="mt-2 text-sm">Last updated {UPDATED}</p>
      </header>

      {/* The column is centered; long text stays left-aligned so it is easy to read. */}
      <main className="mx-auto mt-8 w-full max-w-2xl space-y-8 text-base leading-relaxed [overflow-wrap:anywhere]">
        <p>
          MemoryBank is an invite-only site, run by ZiaWorks, where invited people share the photos,
          videos and files that hold their memories. This page explains what we collect and what we
          do with it.
        </p>

        <Section title="What we collect">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Your Google account basics</strong> when you sign in: name, email address and
              profile picture. We never see your Google password.
            </li>
            <li>
              <strong>If you sign in with email instead</strong>: the first name, last name and
              email address you type. Resend, an email service, delivers your sign-in link.
            </li>
            <li>
              <strong>When you sign up</strong>: your first name, last name, email address, phone
              number, and a signed copy of the{" "}
              <Link className={link} href="/release">
                MemoryBank Usage Terms
              </Link>
              .
            </li>
            <li>
              <strong>Your folder assignment</strong>: your first name, last name, email address,
              the Story you are assigned to, and when and by whom that was last changed.
            </li>
            <li>
              <strong>The files you add</strong>, including their names and any information stored
              inside them, such as the date or location recorded by your camera.
            </li>
          </ul>
        </Section>

        <Section title="Importing from Google Drive or Dropbox">
          <p>
            If you choose a file from Google Drive, MemoryBank gets access only to the files you
            pick. Your browser copies them into your MemoryBank folder. We do not store the access
            Google grants, and we cannot browse the rest of your Drive.
          </p>
          <p>
            If you choose a file from Dropbox, Dropbox gives us a temporary link to that file and
            our server copies it into your MemoryBank folder.
          </p>
        </Section>

        <Section title="How we use it">
          <p>
            We use this information only to sign you in, put your files in the right folder, show
            you what you have added, and work with those files as part of the MemoryBank project. We
            do not sell it and we do not use it for advertising.
          </p>
        </Section>

        <Section title="Where it is kept and who can see it">
          <p>
            Files and folder assignments are kept in a Google Drive folder controlled by the
            MemoryBank team. The website is hosted by Vercel, which processes requests and keeps
            technical logs. We use a cookie to keep you signed in, and no advertising or tracking
            cookies.
          </p>
          <p>
            The MemoryBank team can see the files and assignment details. If another user invited
            you as their friend or family, they can see your name, your email address, whether you
            have joined, and your files. No other users can see your files through this site. We do
            not share your information with anyone else, except the service providers named here or
            when the law requires it.
          </p>
        </Section>

        <Section title="Google user data">
          <p>
            MemoryBank&rsquo;s use of information received from Google APIs follows the{" "}
            <a
              className={link}
              href="https://developers.google.com/terms/api-services-user-data-policy"
            >
              Google API Services User Data Policy
            </a>
            , including its Limited Use requirements.
          </p>
        </Section>

        <Section title="Keeping and removing your information">
          <p>
            We keep your files and details for as long as the MemoryBank project needs them. Removing
            your access to the site does not by itself delete your files. To see, correct or delete
            your information, email{" "}
            <a className={link} href={`mailto:${CONTACT}`}>
              {CONTACT}
            </a>
            . You can also remove MemoryBank&rsquo;s access to your Google account at{" "}
            <a className={link} href="https://myaccount.google.com/permissions">
              myaccount.google.com/permissions
            </a>
            .
          </p>
        </Section>

        <Section title="Changes">
          <p>If this policy changes, we will update this page and the date above.</p>
        </Section>
      </main>

      <p className="mt-10 text-center">
        <Link href="/login" className={link}>
          Back to sign in
        </Link>
      </p>
    </PageShell>
  );
}
