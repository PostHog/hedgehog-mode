"use client";
import NextError from "next/error";
import posthog from "posthog-js";
import { useEffect } from "react";

/** Errors in the root layout or first render, before autocapture's loaded. */
export default function GlobalError({ error }: { error: Error }) {
  useEffect(() => {
    posthog.captureException(error);
  }, [error]);
  return (
    <html>
      <body>
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
