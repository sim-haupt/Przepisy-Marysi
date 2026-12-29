import { expect, it, vi } from "vitest";
import { createAccessEmail } from "../src/lib/access-email";

const env = {
  ADMIN_EMAIL: "owner@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Przepisy <onboarding@resend.dev>",
  RESEND_BASE_URL: "https://api.resend.com",
};
const email = { name: "Maria", link: "https://przepisy.example/dostep#abc" };

it("sends the name and the link to the owner", async () => {
  const fetchMock = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(Response.json({ id: "1" })),
  );
  vi.stubGlobal("fetch", fetchMock);
  await createAccessEmail(env)!(email);

  const [url, options] = fetchMock.mock.calls[0]!;
  expect(url).toBe("https://api.resend.com/emails");
  const headers = new Headers(options.headers);
  expect(headers.get("authorization")).toBe("Bearer re_test");
  // Resend rejects requests without it.
  expect(headers.get("user-agent")).toBeTruthy();
  const body = JSON.parse(options.body as string) as Record<string, unknown>;
  expect(body).toMatchObject({
    from: env.EMAIL_FROM,
    to: ["owner@example.com"],
    subject: "Prośba o dostęp: Maria",
  });
  expect(body.text).toContain(email.link);
});

it("fails when the message is not accepted, and says why", async () => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(new Response("own address only", { status: 403 })),
  );
  await expect(createAccessEmail(env)!(email)).rejects.toThrow("403: own address only");
});

it.each(["ADMIN_EMAIL", "RESEND_API_KEY"])("sends nothing without %s", (name) => {
  expect(createAccessEmail({ ...env, [name]: undefined })).toBeUndefined();
});
