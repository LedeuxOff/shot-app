/** Иконки — контурные SVG-пути (как в макетах). */
export const icons = {
  overview: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z',
  venue: 'M3 21h18M5 21V8l7-5 7 5v13M10 21v-6h4v6',
  menu: 'M6 3h12l-1.5 17a1 1 0 01-1 .9h-7a1 1 0 01-1-.9zM6.6 9h10.8',
  gifts: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2M18 14h2v2M14 18h2v2h4',
  events: 'M3.5 5h17v15.5h-17zM3.5 10h17M8 3v4M16 3v4',
  posts: 'M4 4h16v16H4zM4 15l4-4 4 4 3-3 5 5',
  reviews: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  finance: 'M3 6h18v12H3zM3 10h18M7 15h4',
  staff: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 11a3 3 0 100-6M22 21a6 6 0 00-5-5.9',
  bookings: 'M3 9h18M5 9v11M19 9v11M8 9V5h8v4',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  burger: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  chevrons: 'M8 9l4-4 4 4M8 15l4 4 4-4',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  scan: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16',
  download: 'M12 4v11M7 10l5 5 5-5M4 20h16',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5',
  glass: 'M5 4h14l-7 8zM12 12v8M8 20h8',
  plus: 'M12 5v14M5 12h14',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8h.01',
  shot: 'M7 6h10l-1.4 13a1 1 0 01-1 .9H9.4a1 1 0 01-1-.9zM7.6 11h8.8',
  soft: 'M7 3h10l-1 18H8zM7.4 8h9.2M14 3l2-2',
  wine: 'M8 3h8v5a4 4 0 01-8 0zM12 12v8M8.5 20h7',
  caret: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 18l-6-6 6-6',
  lock: 'M7 11h10a2 2 0 012 2v6a2 2 0 01-2 2H7a2 2 0 01-2-2v-6a2 2 0 012-2zM8 11V8a4 4 0 018 0v3',
  camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  pencil: 'M4 20h4L19 9l-4-4L4 16z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
} as const;

export type IconName = keyof typeof icons;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={icons[name]} />
    </svg>
  );
}
