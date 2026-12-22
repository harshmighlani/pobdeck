import {
  Banknote,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Car,
  ChartColumn,
  Check,
  CircleAlert,
  Clock,
  CloudSun,
  Code,
  Cpu,
  Dumbbell,
  Eye,
  Flame,
  Gamepad2,
  Gift,
  HeartPulse,
  House,
  Image,
  Leaf,
  Link,
  ListChecks,
  Lock,
  Mail,
  Moon,
  Music,
  NotebookPen,
  Package,
  PawPrint,
  Phone,
  Plane,
  ShoppingCart,
  Smile,
  Sparkles,
  Star,
  Sun,
  Tag,
  Target,
  Trophy,
  Users,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { LabelColour } from '../shared/colours.js'
import type { IconName } from '../shared/icons.js'

const ICONS: Record<IconName, LucideIcon> = {
  home: House,
  family: Users,
  work: BriefcaseBusiness,
  money: Banknote,
  fun: Smile,
  health: HeartPulse,
  fitness: Dumbbell,
  food: Utensils,
  travel: Plane,
  car: Car,
  shopping: ShoppingCart,
  parcel: Package,
  pet: PawPrint,
  garden: Leaf,
  gift: Gift,
  music: Music,
  book: BookOpen,
  game: Gamepad2,
  trophy: Trophy,
  calendar: CalendarDays,
  clock: Clock,
  bell: Bell,
  alert: CircleAlert,
  eye: Eye,
  check: Check,
  list: ListChecks,
  note: NotebookPen,
  mail: Mail,
  phone: Phone,
  picture: Image,
  chart: ChartColumn,
  target: Target,
  flame: Flame,
  star: Star,
  sparkles: Sparkles,
  sun: Sun,
  moon: Moon,
  weather: CloudSun,
  link: Link,
  code: Code,
  device: Cpu,
  lock: Lock,
  tag: Tag,
}

/** Decoration only. The words beside it say what it means. */
export function Icon({ name }: { name: IconName }) {
  const Drawing = ICONS[name]
  return <Drawing className="deck-icon" aria-hidden="true" />
}

/** A short status or category, with a coloured background. */
export function Pill({
  colour,
  icon,
  children,
}: {
  colour: LabelColour
  icon?: IconName
  children: ReactNode
}) {
  return (
    <span className="pds-badge deck-pill" data-colour={colour}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  )
}

/** The heading of a widget, or of a group inside one. */
export function Heading({
  level = 2,
  icon,
  colour = 'blue',
  count,
  children,
}: {
  level?: 2 | 3
  icon?: IconName | undefined
  colour?: LabelColour | undefined
  count?: number | undefined
  children: ReactNode
}) {
  const Tag = level === 2 ? 'h2' : 'h3'
  return (
    <div className="deck-heading">
      {icon && (
        <span className="deck-icon-tile" data-colour={colour}>
          <Icon name={icon} />
        </span>
      )}
      <Tag className="pds-card-title min-w-0 flex-1 break-words">{children}</Tag>
      {count !== undefined && <Pill colour={colour}>{count}</Pill>}
    </div>
  )
}
