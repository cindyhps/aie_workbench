"use client";

import { useEffect, useState } from "react";

const SHOW_MS = 3000;

/** A short status message that hides itself after three seconds. Returns the message and its setter. */
export function useToast() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), SHOW_MS);
    return () => clearTimeout(timer);
  }, [message]);
  return [message, setMessage] as const;
}

export function Toast({ message }: { message: string }) {
  return message ? (
    <div className="toast" role="status">
      {message}
    </div>
  ) : null;
}
