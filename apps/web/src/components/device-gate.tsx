"use client";

import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { isNotAuthorized, useDeviceSession } from "@/lib/device-session";
import { OpeningMessage } from "./opening-message";
import { PrivateNotice } from "./private-notice";
import { Button } from "./ui/button";
import { ErrorMessage } from "./ui/feedback";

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
    <ErrorMessage
      action={
        <Button icon="retry" pending={isFetching} onClick={() => void refetch()}>
          Spróbuj ponownie
        </Button>
      }
    >
      {errorMessage(error)}
    </ErrorMessage>
  );
}
