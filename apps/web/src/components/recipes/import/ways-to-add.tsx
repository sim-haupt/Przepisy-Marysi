"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { handOverPhotos, type PhotoSource } from "@/lib/picked-photos";
import { useFileInput } from "../../photos/photo-picker";
import { OnlineOnlyNote } from "../../shell/connection-notice";
import { Icon, type IconName } from "../../ui/icon";
import { WaitingText } from "./waiting";

const PHOTOS_PATH = "/dodaj/zdjecia";

const CARD =
  "flex h-full w-full cursor-pointer items-center gap-4 rounded-card surface-card p-4 text-left transition-colors hover:bg-surface-card-hover active:bg-surface-card-hover @min-[40rem]:flex-col @min-[40rem]:items-start @min-[40rem]:p-6";

/** The four ways to add a recipe. Those with photographs open the camera or the gallery at once. */
export function WaysToAdd() {
  const router = useRouter();
  // The chosen files are only in memory, so the next page should be ready for them.
  useEffect(() => router.prefetch(PHOTOS_PATH), [router]);

  function collect(files: File[], source: PhotoSource) {
    handOverPhotos(files, source);
    router.push(PHOTOS_PATH);
  }
  const camera = useFileInput((files) => collect(files, "camera"), { camera: true });
  const gallery = useFileInput((files) => collect(files, "gallery"), {
    multiple: true,
  });

  return (
    <>
      <ul className="grid grid-cols-1 gap-3 @min-[40rem]:grid-cols-2 @min-[40rem]:gap-4">
        <li>
          <button type="button" className={CARD} onClick={camera.open}>
            <Way
              icon="camera"
              label="Zrób zdjęcie"
              description="Zrób zdjęcie przepisu z zeszytu lub książki."
            >
              <OnlineOnlyNote />
            </Way>
          </button>
        </li>
        <li>
          <button type="button" className={CARD} onClick={gallery.open}>
            <Way
              icon="photos"
              label="Wybierz zdjęcia"
              description="Wybierz jedno lub kilka zdjęć z telefonu."
            >
              <OnlineOnlyNote />
            </Way>
          </button>
        </li>
        <li>
          <Link href="/dodaj/tekst" className={CARD}>
            <Way icon="paste" label="Wklej tekst" description="Wklej skopiowany przepis.">
              <WaitingText />
              <OnlineOnlyNote />
            </Way>
          </Link>
        </li>
        <li>
          <Link href="/dodaj/recznie" className={CARD}>
            <Way
              icon="write"
              label="Wpisz ręcznie"
              description="Dodaj przepis samodzielnie."
            />
          </Link>
        </li>
      </ul>
      {camera.input}
      {gallery.input}
    </>
  );
}

function Way({
  icon,
  label,
  description,
  children,
}: {
  icon: IconName;
  label: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <>
      <span className="flex size-13 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
        <Icon name={icon} size="large" />
      </span>
      <span className="min-w-0 grow">
        <span className="block text-card font-medium">{label}</span>
        <span className="block text-small text-ink-secondary">{description}</span>
        {children}
      </span>
      <span className="text-ink-muted @max-[15rem]:hidden @min-[40rem]:hidden">
        <Icon name="open" />
      </span>
    </>
  );
}
