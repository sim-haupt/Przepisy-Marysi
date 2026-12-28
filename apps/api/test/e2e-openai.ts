import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import sharp from "sharp";
import { answer, refused, running, type SentRequest } from "./fake-openai";

/*
 * Stands in for OpenAI in the end-to-end tests, as a server of its own. A test says beforehand
 * what the AI "reads" in its material:
 *
 *   PUT /answers/<code>  { "status": "running" | "down" } or { "status": "done", "text": "…" }
 *
 * The code is in the pasted text as "KOD-12345", or on the first photograph as 16 black and
 * white fields across the upper eighth of the page. Tests can so run at the same time.
 */
const PORT = 4010;

type Instruction =
  { status: "running" } | { status: "down" } | { status: "done"; text: string };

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
  return /KOD-(\d+)/.exec(content.map((part) => part.text).join(" "))?.[1] ?? "";
}

async function handle(
  request: IncomingMessage,
): Promise<{ status: number; body: unknown }> {
  const [, resource, id = ""] = (request.url ?? "").split("/");
  if (resource === "health") return { status: 200, body: {} };
  const body = await readBody(request);
  if (resource === "answers") {
    instructions.set(id, JSON.parse(body) as Instruction);
    return { status: 200, body: {} };
  }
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
