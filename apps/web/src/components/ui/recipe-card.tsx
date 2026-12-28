import Link from "next/link";
import { Icon } from "./icon";
import { RecipeImage } from "./recipe-image";
import { Skeleton } from "./feedback";

const CARD =
  "relative flex h-full flex-col gap-4 rounded-control border border-border bg-surface p-3 @min-[18rem]:flex-row";

/*
 * The card lies on its side when it is wide enough for its text, and stands upright
 * otherwise. The limit is in rem, so larger text also changes the layout.
 */
const PICTURE = "h-36 w-full shrink-0 overflow-hidden rounded-image @min-[18rem]:size-28";

const TEXTS =
  "flex min-w-0 flex-1 flex-col justify-center gap-2 px-1 pb-1 @min-[18rem]:p-0";

type RecipeCardProps = {
  title: string;
  href: string;
  category?: string | null;
  imageSrc?: string | null;
  isFavourite?: boolean;
  headingLevel?: 2 | 3;
};

/** The whole card is one link, named after the recipe. */
export function RecipeCard({
  title,
  href,
  category,
  imageSrc,
  isFavourite = false,
  headingLevel = 3,
}: RecipeCardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <article className="@container h-full">
      <div className={CARD}>
        <div className={PICTURE}>
          <RecipeImage title={title} src={imageSrc} />
        </div>
        <div className={TEXTS}>
          <Heading className="font-heading text-recipe font-semibold">
            <Link
              href={href}
              className="outline-none after:absolute after:inset-0 after:rounded-control hover:underline hover:decoration-2 hover:underline-offset-4 focus-visible:after:outline-3 focus-visible:after:outline-offset-3 focus-visible:after:outline-primary focus-visible:after:outline-solid"
            >
              {title}
            </Link>
          </Heading>
          {category && <p className="text-secondary text-text-secondary">{category}</p>}
          {isFavourite && (
            <p className="flex items-center gap-2 text-secondary font-bold text-primary">
              <Icon name="favourite" size="small" filled />
              Ulubiony
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

/** Has the shape of a card while recipes load. Put it beside a `LoadingIndicator`. */
export function RecipeCardSkeleton() {
  return (
    <div aria-hidden className="@container h-full">
      <div className={CARD}>
        <div className={PICTURE}>
          <Skeleton shape="fill" />
        </div>
        <div className={TEXTS}>
          <Skeleton />
          <Skeleton shape="short-line" />
        </div>
      </div>
    </div>
  );
}
