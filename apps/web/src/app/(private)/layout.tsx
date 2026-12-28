import type { ReactNode } from "react";
import { DeviceGate } from "@/components/device-gate";

/** Every page with recipes belongs in this folder. */
export default function PrivateLayout({ children }: { children: ReactNode }) {
  return <DeviceGate>{children}</DeviceGate>;
}
