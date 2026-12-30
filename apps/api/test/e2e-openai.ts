import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import { type ImageRequest, paintedImage } from "./fake-image-api";
import { answer, refused, running, type SentRequest } from "./fake-openai";

/*
 * Stands in for OpenAI, for Resend and for the push services of browsers in the end-to-end tests, as a
 * server of its own. `GET /emails` returns the emails that would have been sent, and `GET /push/<id>` the
 * number of messages for one browser.
 *
 * For OpenAI, a test says beforehand
 * what the AI "reads" in its material:
 *
 *   PUT /answers/<code>  { "status": "running" | "down" } or { "status": "done", "text": "…" }
 *
 * The code is in the pasted text as "KOD-12345", or on the first photograph as 16 black and
 * white fields across the upper eighth of the page. Tests can so run at the same time.
 *
 * It also makes images of dishes: a plate in random colours. A recipe with "KOD-12345" in one of
 * its lines waits while the status is "running", and fails with "down" or "refused".
 */
const PORT = 4010;

type Instruction =
  | { status: "running" }
  | { status: "down" }
  | { status: "refused" }
  | { status: "painted" }
  | { status: "done"; text: string };

const emails: unknown[] = [];
/** How many messages arrived at each address of the stand-in for push services. */
const pushes = new Map<string, number>();
const instructions = new Map<string, Instruction>();
/** The code of the material that each response belongs to. */
const responses = new Map<string, string>();

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

async function readPhotoCode(url: string): Promise<string> {
  const [columns, rows] = [64, 32];
  const pixels = await sharp(Buffer.from(url.split(",")[1]!, "base64"))
    .greyscale()
    .resize(columns, rows, { fit: "fill" })
    .raw()
    .toBuffer();
  let code = 0;
  // The middle of each field, in the second of the four rows that the fields cover.
  for (let bit = 0; bit < 16; bit += 1) {
    if (pixels[columns + bit * 4 + 2]! < 128) code |= 1 << bit;
  }
  return String(code);
}

async function readCode({ input }: SentRequest): Promise<string> {
  const content = input[0]!.content;
  const image = content.find((part) => part.type === "input_image")?.image_url;
  if (image) return readPhotoCode(image);
  return readTextCode(content.map((part) => part.text).join(" "));
}

const readTextCode = (text: string) => /KOD-(\d+)/.exec(text)?.[1] ?? "";

/** Unlike a recognition, the request itself stays open until the image is finished. */
async function paint(request: IncomingMessage, body: ImageRequest) {
  const code = readTextCode(body.prompt);
  while (instructions.get(code)?.status === "running" && !request.socket.destroyed) {
    await sleep(100);
  }
  const status = instructions.get(code)?.status;
  if (status === "down") return refused(503, "overloaded");
  if (status === "refused") return refused(400, "moderation_blocked");
  return paintedImage(body);
}

async function handle(
  request: IncomingMessage,
): Promise<{ status: number; body: unknown }> {
  const [, resource, id = ""] = (request.url ?? "").split("/");
  if (resource === "health") return { status: 200, body: {} };
  if (resource === "push") {
    if (request.method === "POST") {
      pushes.set(id, (pushes.get(id) ?? 0) + 1);
      request.resume();
      return { status: 201, body: {} };
    }
    return { status: 200, body: pushes.get(id) ?? 0 };
  }
  const body = await readBody(request);
  if (resource === "emails") {
    if (request.method === "GET") return { status: 200, body: emails };
    emails.push(JSON.parse(body));
    return { status: 200, body: { id: randomUUID() } };
  }
  if (resource === "answers") {
    instructions.set(id, JSON.parse(body) as Instruction);
    return { status: 200, body: {} };
  }
  if (resource === "images") return paint(request, JSON.parse(body) as ImageRequest);
  if (request.method === "POST" && !id) {
    const code = await readCode(JSON.parse(body) as SentRequest);
    if (instructions.get(code)?.status === "down") return refused(503, "overloaded");
    const newId = `resp_${randomUUID()}`;
    responses.set(newId, code);
    return {
      status: 200,
      body: { id: newId, object: "response", status: "queued", output: [] },
    };
  }
  if (request.method === "GET") {
    const instruction = instructions.get(responses.get(id) ?? "");
    const reply = instruction?.status === "done" ? answer(instruction.text) : running;
    return {
      status: 200,
      body: { id, object: "response", ...(reply.body as object) },
    };
  }
  return { status: 200, body: { id, status: "cancelled", output: [] } };
}

createServer((request, response) => {
  void handle(request).then(({ status, body }) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
}).listen(PORT, "127.0.0.1");
