import {
  ALargeSmall,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  BookOpen,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ClipboardPaste,
  CloudOff,
  Download,
  Ellipsis,
  Heart,
  ImagePlus,
  Images,
  Merge,
  LayoutGrid,
  Lightbulb,
  LoaderCircle,
  type LucideIcon,
  Minus,
  Moon,
  NotebookPen,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCw,
  RotateCwSquare,
  Salad,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Split,
  Smartphone,
  Square,
  Sun,
  Tag,
  Timer,
  Trash2,
  TriangleAlert,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

/** One picture for each meaning. Add new icons here, not in components. */
const ICONS = {
  add: Plus,
  back: ChevronLeft,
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
  ingredients: Salad,
  light: Sun,
  less: Minus,
  loading: LoaderCircle,
  merge: Merge,
  more: Ellipsis,
  notes: NotebookPen,
  offline: CloudOff,
  open: ChevronRight,
  "next-step": SkipForward,
  order: ArrowDownUp,
  paste: ClipboardPaste,
  pause: Pause,
  photos: Images,
  play: Play,
  previous: ChevronLeft,
  "previous-step": SkipBack,
  print: Printer,
  read: Volume2,
  recipe: BookOpen,
  restore: ArchiveRestore,
  retry: RotateCw,
  rotate: RotateCwSquare,
  search: Search,
  split: Split,
  stop: Square,
  steps: ChefHat,
  success: CircleCheck,
  tag: Tag,
  "text-size": ALargeSmall,
  timer: Timer,
  tip: Lightbulb,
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

const SIZES = { small: "size-4.5", medium: "size-5.5", large: "size-6.5" };

/** Always hidden from screen readers. The text beside it, or a label, carries the meaning. */
export function Icon({ name, size = "medium", filled = false }: IconProps) {
  const Picture = ICONS[name];
  return (
    <Picture
      aria-hidden
      strokeWidth={1.5}
      fill={filled ? "currentColor" : "none"}
      className={`shrink-0 ${SIZES[size]} ${name === "loading" ? "motion-safe:animate-spin" : ""}`}
    />
  );
}
