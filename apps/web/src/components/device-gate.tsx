"use client";

import { CircleAlert, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { isNotAuthorized, useDeviceSession } from "@/lib/device-session";
import { Button } from "./button";
import { OpeningMessage } from "./opening-message";
import { PrivateNotice } from "./private-notice";

/**
 * Shows the cookbook on an authorized device and a short notice on any other. This is only
 * about what is on the screen: the API protects the recipes themselves.
 */
export function DeviceGate({ children }: { children: ReactNode }) {
  const { data, error, isFetching, refetch } = useDeviceSession();

  if (isNotAuthorized(error)) return <PrivateNotice />;
  // Once open, the cookbook stays open while the connection is lost.
  if (data) return children;
  if (!error) return <OpeningMessage />;

  return (
    <div className="flex flex-col items-start gap-5">
      <p role="alert" className="flex items-start gap-3">
        <CircleAlert aria-hidden className="mt-0.5 size-7 shrink-0 text-accent" />
        {errorMessage(error)}
      </p>
      <Button disabled={isFetching} onClick={() => void refetch()}>
        <RotateCw aria-hidden className="size-6" />
        Spróbuj ponownie
      </Button>
    </div>
  );
}
