import { RoundButton } from "./button";
import { Icon } from "./icon";

type FavouriteButtonProps = {
  title: string;
  isFavourite: boolean;
  onToggle: () => void;
  /** Lies on a photograph. */
  onPhoto?: boolean;
};

/** The name changes together with the heart, so the state never depends on the picture. */
export function FavouriteButton({
  title,
  isFavourite,
  onToggle,
  onPhoto,
}: FavouriteButtonProps) {
  return (
    <RoundButton
      label={`${isFavourite ? "Ulubiony" : "Do ulubionych"}: ${title}`}
      onPhoto={onPhoto}
      onClick={onToggle}
    >
      <span
        key={String(isFavourite)}
        className={isFavourite ? "text-accent-text motion-safe:animate-appear" : ""}
      >
        <Icon name="favourite" filled={isFavourite} />
      </span>
    </RoundButton>
  );
}
