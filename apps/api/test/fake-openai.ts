import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { createRecipeReader } from "../src/recognition/recipe-reader";

type Reply = { status: number; body: unknown };

/** What the tests look at in a request. */
export type SentRequest = {
  model: string;
  instructions: string;
  background: boolean;
  store: boolean;
  input: { content: Record<string, string>[] }[];
  text: { format: { type: string; strict: boolean; schema: Record<string, unknown> } };
};

export const refused = (status: number, code: string): Reply => ({
  status,
  body: { error: { message: "No", type: "error", code, param: null } },
});

/** A finished response of the model. */
export const answer = (text: string, changes: object = {}): Reply => ({
  status: 200,
  body: {
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text }] }],
    usage: { input_tokens: 10, output_tokens: 20 },
    ...changes,
  },
});

export const running: Reply = {
  status: 200,
  body: { status: "in_progress", output: [] },
};

/**
 * Speaks the part of the Responses API that the reader uses, so that tests run the real SDK
 * without a key, costs or a connection.
 */
export async function startFakeOpenAI() {
  const fake = {
    submitted: [] as { key: string | undefined; request: SentRequest; id: string }[],
    fetched: [] as string[],
    deleted: [] as string[],
    cancelled: [] as string[],
    /** Answers the submission. Null accepts it. */
    onSubmit: (): Reply | null => null,
    onFetch: (): Reply => running,
  };

  const server = createServer((request, response) => {
    void handle(request).then(({ status, body }) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    });
  });

  async function handle(request: IncomingMessage): Promise<Reply> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const [, , id = "", action] = (request.url ?? "").split("/");
    if (request.method === "GET") {
      fake.fetched.push(id);
      const { status, body } = fake.onFetch();
      return { status, body: { id, object: "response", ...(body as object) } };
    }
    if (request.method === "DELETE") {
      fake.deleted.push(id);
      return { status: 200, body: {} };
    }
    if (action === "cancel") {
      fake.cancelled.push(id);
      return { status: 200, body: { id, status: "cancelled", output: [] } };
    }
    const newId = `resp_${randomUUID()}`;
    fake.submitted.push({
      id: newId,
      key: request.headers["idempotency-key"] as string | undefined,
      request: JSON.parse(Buffer.concat(chunks).toString()) as SentRequest,
    });
    return (
      fake.onSubmit() ?? {
        status: 200,
        body: { id: newId, object: "response", status: "queued", output: [] },
      }
    );
  }

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return Object.assign(fake, {
    reader: createRecipeReader(
      {
        OPENAI_API_KEY: "sk-test-secret",
        OPENAI_MODEL: "test-model",
        OPENAI_REASONING_EFFORT: "low",
      },
      { baseURL: `http://127.0.0.1:${port}` },
    ),
    reset() {
      fake.submitted.length = 0;
      fake.fetched.length = 0;
      fake.deleted.length = 0;
      fake.cancelled.length = 0;
      fake.onSubmit = () => null;
      fake.onFetch = () => running;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  });
}

export type FakeOpenAI = Awaited<ReturnType<typeof startFakeOpenAI>>;
