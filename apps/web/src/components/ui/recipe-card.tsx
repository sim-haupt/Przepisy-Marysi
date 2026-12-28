import Link from "next/link";
import type { ReactNode } from "react";
import { Skeleton } from "./feedback";
import { RecipeImage } from "./recipe-image";

/** Columns follow the text size, because their width is in rem: one to four of them. */
export const RECIPE_GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-6";

const CARD =
  "relative flex h-full flex-col rounded-control border border-border bg-surface p-3";

const PICTURE = "aspect-4/3 w-full overflow-hidden rounded-image";

type RecipeCardProps = {
  title: string;
  href: string;
  categories?: string[];
  imageSrc?: string | null;
  /** Other sizes of the same photograph. */
  imageSrcSet?: string;
  /** A control of its own, such as `FavouriteButton`. It does not open the recipe. */
  action?: ReactNode;
  headingLevel?: 2 | 3;
};

/** The whole card is one link, named after the recipe. Only `action` lies above it. */
export function RecipeCard({
  title,
  href,
  categories = [],
  imageSrc,
  imageSrcSet,
  action,
  headingLevel = 3,
}: RecipeCardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <article className={CARD}>
      <div className={PICTURE}>
        <RecipeImage
          title={title}
          src={imageSrc}
          srcSet={imageSrcSet}
          sizes="auto, (min-width: 40rem) 20rem, 100vw"
        />
      </div>
      <div className="flex grow flex-col gap-1 px-1 pt-4">
        <Heading className="font-heading text-recipe font-semibold">
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0 after:rounded-control hover:underline hover:decoration-2 hover:underline-offset-4 focus-visible:after:outline-3 focus-visible:after:outline-offset-3 focus-visible:after:outline-primary focus-visible:after:outline-solid"
          >
            {title}
          </Link>
        </Heading>
        {categories.length > 0 && (
          <p className="text-secondary text-text-secondary">{categories.join(", ")}</p>
        )}
        {action && (
          <div className="mt-auto -ml-3 pt-1">
            <div className="relative z-1 w-fit">{action}</div>
          </div>
        )}
      </div>
    </article>
  );
}

/** Has the shape of a card while recipes load. Put it beside a `LoadingIndicator`. */
export function RecipeCardSkeleton() {
  return (
    <div aria-hidden className={CARD}>
      <div className={PICTURE}>
        <Skeleton shape="fill" />
      </div>
      <div className="flex flex-col gap-3 px-1 pt-5 pb-3">
        <Skeleton />
        <Skeleton shape="short-line" />
      </div>
    </div>
  );
}
