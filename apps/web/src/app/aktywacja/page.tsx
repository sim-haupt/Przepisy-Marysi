import { ActivateDevice } from "@/components/activate-device";
import { StandalonePage } from "@/components/ui/page";

/** Opened by a setup link. The address has to match ACTIVATION_PATH in packages/shared. */
export default function ActivationPage() {
  return (
    <StandalonePage>
      <ActivateDevice />
    </StandalonePage>
  );
}
