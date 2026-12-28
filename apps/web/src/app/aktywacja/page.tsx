import { ActivateDevice } from "@/components/activate-device";

/** Opened by a setup link. The address has to match ACTIVATION_PATH in packages/shared. */
export default function ActivationPage() {
  return <ActivateDevice />;
}
