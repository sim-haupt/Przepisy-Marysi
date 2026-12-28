import { Icon } from "./icon";

type FavouriteButtonProps = {
  title: string;
  isFavourite: boolean;
  onToggle: () => void;
};

/** The words change together with the heart, so the state never depends on the picture. */
export function FavouriteButton({ title, isFavourite, onToggle }: FavouriteButtonProps) {
  const label = isFavourite ? "Ulubiony" : "Do ulubionych";
  return (
    <button
      type="button"
      aria-label={`${label}: ${title}`}
      onClick={onToggle}
      className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-left text-secondary font-bold text-primary transition-colors hover:bg-soft"
    >
      <Icon name="favourite" filled={isFavourite} />
      {label}
    </button>
  );
}
