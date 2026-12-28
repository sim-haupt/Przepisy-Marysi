import type { Media } from "@przepisy/database";
import type { Photo, PhotoRotation } from "@przepisy/shared";

/** What the web app learns about a photograph. Storage keys and fingerprints stay here. */
export function toPhoto(media: Media): Photo {
  // Of a small photograph, several copies can have the same size.
  const byWidth = new Map(
    media.variants
      .filter((variant) => variant.kind !== "RECOGNITION")
      .map((variant) => [variant.width, variant]),
  );
  return {
    id: media.id,
    role: media.role,
    rotation: media.rotation as PhotoRotation,
    images: [...byWidth.values()]
      .sort((a, b) => a.width - b.width)
      .map(({ id, width, height }) => ({
        url: `/photos/${media.id}/images/${id}`,
        width,
        height,
      })),
    originalUrl: `/photos/${media.id}/original`,
  };
}
