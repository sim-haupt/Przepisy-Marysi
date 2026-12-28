import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { createDishPainter } from "../src/dish-images/dish-painter";

type Reply = { status: number; body: unknown };

/** What the tests look at in a request. */
export type ImageRequest = { model: string; prompt: string; size: string };

export const refusedImage = (status: number, code: string): Reply => ({
  status,
  body: { error: { message: "No", type: "error", code, param: null } },
});

/** An answer with an image of its own colours, in the size of the request. */
export async function paintedImage({ size }: Pick<ImageRequest, "size">): Promise<Reply> {
  const [width, height] = size.split("x").map(Number) as [number, number];
  const colour = () => Array.from({ length: 3 }, () => Math.floor(Math.random() * 256));
  // A dish on a white plate, so that people can see that something was made.
  const [table, dish, plate] = [colour(), colour(), [250, 250, 245]] as const;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const distance = Math.hypot(x - width / 2, y - height / 2) / height;
      const fill = distance < 0.25 ? dish : distance < 0.38 ? plate : table;
      pixels.set(fill, (y * width + x) * 3);
    }
  }
  const file = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 95 })
    .toBuffer();
  return {
    status: 200,
    body: {
      created: 1,
      data: [{ b64_json: file.toString("base64") }],
      usage: { input_tokens: 300, output_tokens: 1500 },
    },
  };
}

/** Speaks the part of the Image API that the painter uses. Tests run the real SDK with it. */
export async function startFakeImageApi() {
  const fake = {
    requests: [] as ImageRequest[],
    /** How many requests were given up before they had an answer. */
    aborted: 0,
    onRequest: (request: ImageRequest): Promise<Reply> | Reply => paintedImage(request),
  };
  const server = createServer((request, response) => {
    response.on("close", () => {
      if (!response.writableEnded) fake.aborted += 1;
    });
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString()) as ImageRequest;
      fake.requests.push(body);
      const reply = await fake.onRequest(body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return Object.assign(fake, {
    painter: createDishPainter(
      {
        OPENAI_API_KEY: "sk-test-secret",
        OPENAI_IMAGE_MODEL: "test-image-model",
        OPENAI_IMAGE_QUALITY: "low",
      },
      { baseURL: `http://127.0.0.1:${port}` },
    ),
    reset() {
      fake.requests.length = 0;
      fake.aborted = 0;
      fake.onRequest = paintedImage;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  });
}

export type FakeImageApi = Awaited<ReturnType<typeof startFakeImageApi>>;
