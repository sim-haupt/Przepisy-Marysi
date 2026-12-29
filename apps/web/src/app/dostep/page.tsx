import { GrantAccess } from "@/components/grant-access";
import { StandalonePage } from "@/components/ui/page";

/** Opened by the link in the email. The address has to match GRANT_PATH in packages/shared. */
export default function GrantAccessPage() {
  return (
    <StandalonePage>
      <GrantAccess />
    </StandalonePage>
  );
}
