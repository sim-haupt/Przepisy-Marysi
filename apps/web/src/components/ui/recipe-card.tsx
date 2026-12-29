import Link from "next/link";
import type { ReactNode } from "react";
import { CategoryPill } from "./chips";
import { Skeleton } from "./feedback";
import { RecipeImage } from "./recipe-image";

/*
 * There is one card: the photograph, below it the name, and below that the categories. "adaptive"
 * is for the collection, with one wide column on a phone. "compact" is for favourites, with two
 * columns also on a phone and room for longer names.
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

const CARD = "relative flex h-full flex-col overflow-hidden rounded-card surface-card";

const PICTURE: Record<CardLayout, string> = {
  adaptive: "aspect-video w-full shrink-0 overflow-hidden",
  compact: "aspect-10/7 w-full shrink-0 overflow-hidden @min-[30rem]:aspect-video",
};

const TEXT: Record<CardLayout, string> = {
  adaptive: "flex grow flex-col gap-1 px-5 pt-3 pb-4 @min-[30rem]:px-4",
  compact:
    // Room for two lines of the name, so that short and long names give cards of one height.
    "flex min-h-23 grow flex-col gap-1 px-3 pt-2.5 pb-3 @min-[30rem]:min-h-26 @min-[30rem]:px-4 @min-[30rem]:pb-4",
};

const TITLE: Record<CardLayout, string> = {
  adaptive: "text-card font-medium",
  compact:
    "text-chip leading-tight font-medium @min-[22rem]:text-control @min-[22rem]:leading-tight @min-[30rem]:text-card",
};

const PILLS: Record<CardLayout, string> = {
  adaptive: "",
  // The longest word of the predefined categories, "wegetariańskie", needs this room.
  compact: "-mx-1.5 @min-[30rem]:mx-0",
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
  /** A short remark about this recipe. */
  note?: string;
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
  note,
  error,
  headingLevel = 3,
}: RecipeCardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <article className={`${CARD} transition-colors hover:bg-surface-card-hover`}>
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
          <ul className={`mt-1 flex flex-wrap gap-1.5 ${PILLS[layout]}`}>
            {categories.map((category) => (
              <li key={category} className="flex max-w-full">
                <CategoryPill size="small">{category}</CategoryPill>
              </li>
            ))}
          </ul>
        )}
        {note && <p className="text-small text-accent-text">{note}</p>}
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
        <Skeleton />
        <Skeleton shape="short-line" />
      </div>
    </div>
  );
}
