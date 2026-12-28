import type { ReactNode } from "react";
import { DeviceGate } from "@/components/device-gate";
import { AppShell } from "@/components/shell/app-shell";

/** Every page with recipes belongs in this folder. */
export default function PrivateLayout({ children }: { children: ReactNode }) {
  return (
    <DeviceGate>
      <AppShell>{children}</AppShell>
    </DeviceGate>
  );
}
