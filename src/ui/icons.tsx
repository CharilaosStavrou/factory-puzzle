import type { ReactNode, SVGProps } from 'react'

const icon = (children: ReactNode, filled = false) =>
  function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="1em"
        height="1em"
        aria-hidden="true"
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
      >
        {children}
      </svg>
    )
  }

export const PlayIcon = icon(
  <path d="M7 4.6c0-1 1-1.6 1.9-1.1l11 6.9c.8.5.8 1.7 0 2.2l-11 6.9c-.9.5-1.9-.1-1.9-1.1z" transform="translate(-.6 .5)" />,
  true,
)
export const StopIcon = icon(<rect x="5.5" y="5.5" width="13" height="13" rx="2" />, true)
export const UndoIcon = icon(<path d="M8 5 4 9l4 4M4.5 9H14a5.5 5.5 0 0 1 0 11h-3" />)
export const RedoIcon = icon(<path d="m16 5 4 4-4 4M19.5 9H10a5.5 5.5 0 0 0 0 11h3" />)
export const RotateIcon = icon(<path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v4.5h-4.5" />)
export const TrashIcon = icon(<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5" />)
export const SoundIcon = icon(<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />)
export const MuteIcon = icon(<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />)
export const GearIcon = icon(
  <>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" />
  </>,
)
export const CoinIcon = icon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v9M14.5 9.3c-.6-.8-1.5-1.1-2.5-1.1-1.5 0-2.5.8-2.5 1.9 0 2.7 5.2 1.2 5.2 3.9 0 1.1-1.2 1.9-2.7 1.9-1.1 0-2.1-.4-2.7-1.2" />
  </>,
)
export const FloorIcon = icon(<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />)
export const BoxIcon = icon(<path d="M4 8h16v12H4zM3 4.5h18V8H3zM10 12h4" />)
export const ClockIcon = icon(
  <>
    <circle cx="12" cy="13" r="7.8" />
    <path d="M12 8.5V13l3 2M9.5 2.5h5" />
  </>,
)
export const SkipIcon = icon(<path d="M5 5.5v13l8-6.5zM13 5.5v13l6-5V18.5M19 5.5V12" />)
export const CheckIcon = icon(<path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth={3} />)
export const CrossIcon = icon(<path d="m6 6 12 12M18 6 6 18" strokeWidth={3} />)
export const WarnIcon = icon(<path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.1" />)
export const StarIcon = icon(<path d="M12 2.6l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.2l-5.8 3.2 1.3-6.5L2.7 9.4l6.5-.8z" strokeWidth={1.6} />)
export const StarFull = icon(<path d="M12 2.6l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.2l-5.8 3.2 1.3-6.5L2.7 9.4l6.5-.8z" />, true)
export const CopyIcon = icon(<path d="M9 9h11v11H9zM5.5 15H4V4h11v1.5" />)
export const CrateIcon = icon(<path d="M5 9h14v11H5zM3 5h18v4H3zM9 5v15M15 5v15" />)
export const SheetIcon = icon(<path d="M3 13.5 9 8h12l-6 5.5zM3 13.5v2.5h12v-2.5M15 16l6-5.5V8" />)
export const MapIcon = icon(<path d="M4 5h5v5H4zM15 14h5v5h-5zM9 7.5h4.5a2 2 0 0 1 2 2V14" />)
export const BulbIcon = icon(<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.7.6-1 1.2-1 2v1.5h-5v-1.5c0-.8-.3-1.4-1-2z" />)
export const HomeIcon = icon(<path d="M4 11.5 12 4l8 7.5M6 10v9.5h4.5V14h3v5.5H18V10" />)
export const PencilIcon = icon(<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5" />)
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" strokeWidth={3} />)
export const MinusIcon = icon(<path d="M5 12h14" strokeWidth={3} />)
export const TicketIcon = icon(<path d="M5 3.5h14v17l-2.4-1.6-2.3 1.6-2.3-1.6-2.3 1.6-2.3-1.6L5 20.5zM9 8.5h6M9 12.5h6" />)
export const TrayIcon = icon(<path d="M3.5 13v6.5h17V13M3.5 13h5l1.5 2.5h4l1.5-2.5h5M12 3v7M9 7.5l3 3 3-3" />)
export const AisleIcon = icon(<path d="M4 4h16v16H4zM4 12l8-8M4 20 20 4M12 20l8-8" />)
export const CalendarIcon = icon(<path d="M4 6h16v14H4zM4 10.5h16M8.5 3v4M15.5 3v4M8 14.5h3M13.5 14.5h2.5" />)
export const ShareIcon = icon(<path d="M12 14V3.5M8 7l4-4 4 4M7 11H5v9.5h14V11h-2" />)
export const SaveIcon = icon(<path d="M12 4v10.5M8 11l4 4 4-4M5 16v4h14v-4" />)
export const WrenchIcon = icon(<path d="M20 7.5a5 5 0 0 1-6.6 4.7L6.5 19a1.8 1.8 0 0 1-2.6-2.6l6.9-6.9A5 5 0 0 1 16.5 3L14 6l1 3 3 1z" />)
export const CupIcon = icon(<path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 9.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2M12 3v2" />)
export const LockIcon = icon(<path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />)
