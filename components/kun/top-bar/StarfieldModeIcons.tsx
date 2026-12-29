import type { ReactNode } from 'react'

interface StarfieldModeIconProps {
  className?: string
}

const StarfieldIconFrame = ({
  className,
  children
}: StarfieldModeIconProps & { children: ReactNode }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className={className}
  >
    {children}
  </svg>
)

/** Solid four-point sparkle drawn with a thin outline. */
const Sparkle = ({ d }: { d: string }) => (
  <path d={d} fill="currentColor" strokeWidth={0.8} />
)

/** Stars drawn over a card: the starfield covers the content. */
export const StarfieldOverlayIcon = ({ className }: StarfieldModeIconProps) => (
  <StarfieldIconFrame className={className}>
    <rect x="2.5" y="6" width="19" height="13" rx="2.5" />
    <Sparkle d="M10 8.3 L11.26 11.24 L14.2 12.5 L11.26 13.76 L10 16.7 L8.74 13.76 L5.8 12.5 L8.74 11.24 Z" />
    <Sparkle d="M17 7.8 L17.66 9.34 L19.2 10 L17.66 10.66 L17 12.2 L16.34 10.66 L14.8 10 L16.34 9.34 Z" />
    <Sparkle d="M19.5 1.5 L20.1 2.9 L21.5 3.5 L20.1 4.1 L19.5 5.5 L18.9 4.1 L17.5 3.5 L18.9 2.9 Z" />
  </StarfieldIconFrame>
)

/** Stars around a small card: the starfield stays behind the content. */
export const StarfieldBackgroundIcon = ({
  className
}: StarfieldModeIconProps) => (
  <StarfieldIconFrame className={className}>
    <rect x="7" y="9.5" width="10.5" height="8" rx="2" />
    <Sparkle d="M4.5 1.8 L5.46 4.04 L7.7 5 L5.46 5.96 L4.5 8.2 L3.54 5.96 L1.3 5 L3.54 4.04 Z" />
    <Sparkle d="M20 16.4 L20.78 18.22 L22.6 19 L20.78 19.78 L20 21.6 L19.22 19.78 L17.4 19 L19.22 18.22 Z" />
    <Sparkle d="M19.5 2.7 L20.04 3.96 L21.3 4.5 L20.04 5.04 L19.5 6.3 L18.96 5.04 L17.7 4.5 L18.96 3.96 Z" />
    <Sparkle d="M3.5 17.9 L3.98 19.02 L5.1 19.5 L3.98 19.98 L3.5 21.1 L3.02 19.98 L1.9 19.5 L3.02 19.02 Z" />
  </StarfieldIconFrame>
)

/** Hollow sparkle with a slash: the starfield is off. */
export const StarfieldOffIcon = ({ className }: StarfieldModeIconProps) => (
  <StarfieldIconFrame className={className}>
    <path
      d="M12 4.5 L14.25 9.75 L19.5 12 L14.25 14.25 L12 19.5 L9.75 14.25 L4.5 12 L9.75 9.75 Z"
      fill="none"
      strokeWidth={1.8}
    />
    <path d="m3 3 18 18" />
  </StarfieldIconFrame>
)
