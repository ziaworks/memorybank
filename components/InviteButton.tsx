"use client";

import { useState } from "react";
import { messageOf, postJson } from "@/components/ui";

/** Sends the invitation email to someone who has been added. */
export default function InviteButton({
  email,
  className,
  endpoint = "/api/admin/invite",
  label = "Send invite email",
}: {
  email: string;
  className: string;
  endpoint?: string;
  label?: string;
}) {
  const [state, setState] = useState<"ready" | "sending" | "sent">("ready");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    setState("sending");
    try {
      await postJson(endpoint, { email });
      setState("sent");
    } catch (err) {
      setError(messageOf(err));
      setState("ready");
    }
  }

  return (
    <>
      <button type="button" onClick={send} disabled={state !== "ready"} className={className}>
        {state === "sending" ? "Sending…" : state === "sent" ? "Invite sent ✓" : label}
      </button>
      {error && (
        <span role="alert" className="block text-sm text-danger">
          {error}
        </span>
      )}
    </>
  );
}
