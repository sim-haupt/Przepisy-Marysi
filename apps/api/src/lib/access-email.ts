import type { Env } from "../env";

export interface AccessEmail {
  /** What the person who asks has entered. */
  name: string;
  /** Opens the page that grants access. */
  link: string;
}

/** Rejects when the message was not accepted. */
export type SendAccessEmail = (email: AccessEmail) => Promise<void>;

const TIMEOUT_MS = 10_000;

/** Sends requests for access to the owner through resend.com, or nothing without its settings. */
export function createAccessEmail(
  env: Pick<Env, "ADMIN_EMAIL" | "RESEND_API_KEY" | "EMAIL_FROM" | "RESEND_BASE_URL">,
): SendAccessEmail | undefined {
  const { ADMIN_EMAIL, RESEND_API_KEY, EMAIL_FROM, RESEND_BASE_URL } = env;
  if (!ADMIN_EMAIL || !RESEND_API_KEY) return undefined;

  return async ({ name, link }) => {
    // Plain HTTPS, because Railway blocks SMTP on its smaller plans.
    const response = await fetch(`${RESEND_BASE_URL}/emails`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${RESEND_API_KEY}`,
        "content-type": "application/json",
        // Required by Resend.
        "user-agent": "cookbook-api/1.0",
      },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [ADMIN_EMAIL],
        subject: `Prośba o dostęp: ${name}`,
        text: accessEmailText({ name, link }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The answer explains what is wrong, such as an address that is not allowed.
    if (!response.ok) {
      const reason = (await response.text()).slice(0, 500);
      throw new Error(`Resend answered with ${response.status}: ${reason}`);
    }
  };
}

/** Plain text, so that nothing in the name can become a link or a picture. */
export function accessEmailText({ name, link }: AccessEmail): string {
  return `Ktoś prosi o dostęp do książki kucharskiej.

Imię: ${name}

Aby zezwolić na dostęp, otwórz ten link i naciśnij przycisk:
${link}

Link działa przez 7 dni. Jeśli nie znasz tej osoby, po prostu nic nie rób.
`;
}
