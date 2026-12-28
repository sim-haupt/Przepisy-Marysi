import Link from "next/link";
import type { ReactNode } from "react";
import { Skeleton } from "./feedback";
import { RecipeImage } from "./recipe-image";

/*
 * There is one card with two arrangements. "wide" is for the collection on a phone: a large
 * photograph with the name below it. "compact" is for several columns: the name above the
 * photograph and the category on it. "adaptive" is wide in one column and compact in more.
 *
 * All widths are in rem, so larger text gives fewer columns. The list needs an ancestor with
 * `@container`.
 */
type CardLayout = "adaptive" | "compact";

export const RECIPE_GRID: Record<CardLayout, string> = {
  // Two columns from 30rem, which is where the card changes too.
  adaptive:
    "grid grid-cols-1 gap-4 @min-[30rem]:grid-cols-2 @min-[44rem]:gap-5 @min-[50rem]:grid-cols-3 @min-[68rem]:grid-cols-4",
  // Two columns also on a phone 320 px wide.
  compact:
    "grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.25rem),1fr))] gap-3 @min-[30rem]:grid-cols-2 @min-[30rem]:gap-4 @min-[44rem]:gap-5 @min-[50rem]:grid-cols-3 @min-[68rem]:grid-cols-4",
};

const CARD =
  "relative flex h-full flex-col surface-default overflow-hidden rounded-card transition-colors";

const PICTURE: Record<CardLayout, string> = {
  adaptive:
    "aspect-[1.6] w-full overflow-hidden @min-[30rem]:order-2 @min-[30rem]:mx-2 @min-[30rem]:mb-2 @min-[30rem]:aspect-[1.9] @min-[30rem]:w-auto @min-[30rem]:rounded-tile",
  compact:
    "order-2 mx-2 mb-2 aspect-[1.15] overflow-hidden rounded-tile @min-[30rem]:aspect-[1.9]",
};

const TEXT: Record<CardLayout, string> = {
  adaptive:
    "flex grow flex-col gap-0.5 bg-surface-strong px-5 pt-3.5 pb-4 @min-[30rem]:min-h-15 @min-[30rem]:bg-transparent @min-[30rem]:px-4 @min-[30rem]:pt-3.5 @min-[30rem]:pb-2.5",
  compact:
    "flex min-h-15 grow flex-col px-3 pt-3.5 pb-2 @min-[30rem]:px-4 @min-[30rem]:pb-2.5",
};

/* Leaves room for the round button in the corner. Longer names use the whole width below it. */
const CORNER = "before:float-right before:h-10 before:w-10 before:content-['']";
const TITLE: Record<CardLayout, string> = {
  adaptive: `text-card font-medium before:hidden @min-[30rem]:font-normal @min-[30rem]:before:block ${CORNER}`,
  compact: `text-chip leading-tight @min-[22rem]:text-control font-normal @min-[30rem]:text-card ${CORNER}`,
};

const PILL =
  "surface-photo w-fit max-w-full truncate rounded-full px-3 py-1 text-small text-ink";
const CATEGORY: Record<CardLayout, string> = {
  adaptive:
    "text-small text-ink-secondary @min-[30rem]:absolute @min-[30rem]:bottom-4 @min-[30rem]:left-4 @min-[30rem]:max-w-[calc(100%-2rem)] @min-[30rem]:truncate @min-[30rem]:rounded-full @min-[30rem]:border @min-[30rem]:border-border @min-[30rem]:bg-surface-photo @min-[30rem]:px-3 @min-[30rem]:py-1 @min-[30rem]:text-ink",
  compact: `absolute bottom-3.5 left-3.5 max-w-[calc(100%-1.75rem)] ${PILL}`,
};

type RecipeCardProps = {
  title: string;
  href: string;
  layout?: CardLayout;
  categories?: string[];
  imageSrc?: string | null;
  /** Other sizes of the same photograph. */
  imageSrcSet?: string;
  /** A round control in the upper right corner. It does not open the recipe. */
  action?: ReactNode;
  /** Why the action has failed. */
  error?: ReactNode;
  headingLevel?: 2 | 3;
};

/** The whole card is one link, named after the recipe. Only `action` lies above it. */
export function RecipeCard({
  title,
  href,
  layout = "adaptive",
  categories = [],
  imageSrc,
  imageSrcSet,
  action,
  error,
  headingLevel = 3,
}: RecipeCardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <article className={`${CARD} hover:bg-surface-elevated`}>
      <div className={PICTURE[layout]}>
        <RecipeImage
          title={title}
          src={imageSrc}
          srcSet={imageSrcSet}
          sizes="auto, (min-width: 32rem) 20rem, 100vw"
        />
      </div>
      <div className={TEXT[layout]}>
        <Heading className={`${TITLE[layout]} text-wrap hyphens-auto`}>
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-accent focus-visible:after:outline-solid"
          >
            {title}
          </Link>
        </Heading>
        {categories.length > 0 && (
          <p className={CATEGORY[layout]}>{categories.join(", ")}</p>
        )}
        {error}
      </div>
      {action && <div className="absolute top-2 right-2 z-1">{action}</div>}
    </article>
  );
}

/** Has the shape of a card while recipes load. Put it beside a `LoadingIndicator`. */
export function RecipeCardSkeleton({ layout = "adaptive" }: { layout?: CardLayout }) {
  return (
    <div aria-hidden className={CARD}>
      <div className={PICTURE[layout]}>
        <Skeleton shape="fill" />
      </div>
      <div className={`${TEXT[layout]} gap-2`}>
        <Skeleton shape="short-line" />
      </div>
    </div>
  );
}
