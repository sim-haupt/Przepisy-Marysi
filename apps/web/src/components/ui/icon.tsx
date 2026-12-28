import {
  ALargeSmall,
  Archive,
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Ellipsis,
  Heart,
  LayoutGrid,
  LoaderCircle,
  type LucideIcon,
  Moon,
  Pencil,
  Plus,
  RotateCw,
  Search,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tag,
  Trash2,
  X,
} from "lucide-react";

/** One picture for each meaning. Add new icons here, not in components. */
const ICONS = {
  add: Plus,
  back: ArrowLeft,
  backup: Archive,
  category: LayoutGrid,
  check: Check,
  close: X,
  dark: Moon,
  delete: Trash2,
  device: Smartphone,
  edit: Pencil,
  error: CircleAlert,
  expand: ChevronDown,
  favourite: Heart,
  filter: SlidersHorizontal,
  light: Sun,
  loading: LoaderCircle,
  more: Ellipsis,
  open: ChevronRight,
  order: ArrowDownUp,
  recipe: BookOpen,
  retry: RotateCw,
  search: Search,
  success: CircleCheck,
  tag: Tag,
  "text-size": ALargeSmall,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

type IconProps = {
  name: IconName;
  size?: "small" | "medium" | "large";
  /** Fills the shape, for something that is switched on. */
  filled?: boolean;
};

const SIZES = { small: "size-5", medium: "size-6", large: "size-7" };

/** Always hidden from screen readers. The text beside it, or a label, carries the meaning. */
export function Icon({ name, size = "medium", filled = false }: IconProps) {
  const Picture = ICONS[name];
  return (
    <Picture
      aria-hidden
      strokeWidth={2}
      fill={filled ? "currentColor" : "none"}
      className={`shrink-0 ${SIZES[size]} ${name === "loading" ? "motion-safe:animate-spin" : ""}`}
    />
  );
}
