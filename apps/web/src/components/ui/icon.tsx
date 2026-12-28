import {
  ALargeSmall,
  Archive,
  ArrowDown,
  ArrowDownUp,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ClipboardPaste,
  Download,
  Ellipsis,
  Heart,
  ImagePlus,
  Images,
  Merge,
  LayoutGrid,
  LoaderCircle,
  type LucideIcon,
  Moon,
  NotebookPen,
  Pencil,
  Plus,
  RotateCw,
  RotateCwSquare,
  Search,
  SlidersHorizontal,
  Split,
  Smartphone,
  Sun,
  Tag,
  Trash2,
  TriangleAlert,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

/** One picture for each meaning. Add new icons here, not in components. */
const ICONS = {
  add: Plus,
  back: ArrowLeft,
  backup: Archive,
  camera: Camera,
  category: LayoutGrid,
  check: Check,
  close: X,
  dark: Moon,
  delete: Trash2,
  device: Smartphone,
  down: ArrowDown,
  download: Download,
  edit: Pencil,
  error: CircleAlert,
  expand: ChevronDown,
  favourite: Heart,
  filter: SlidersHorizontal,
  generate: ImagePlus,
  light: Sun,
  loading: LoaderCircle,
  merge: Merge,
  more: Ellipsis,
  open: ChevronRight,
  order: ArrowDownUp,
  paste: ClipboardPaste,
  photos: Images,
  previous: ChevronLeft,
  recipe: BookOpen,
  retry: RotateCw,
  rotate: RotateCwSquare,
  search: Search,
  split: Split,
  success: CircleCheck,
  tag: Tag,
  "text-size": ALargeSmall,
  up: ArrowUp,
  warning: TriangleAlert,
  write: NotebookPen,
  "zoom-in": ZoomIn,
  "zoom-out": ZoomOut,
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
