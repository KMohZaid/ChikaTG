import { useState } from 'react'
import { cn } from '../../lib/utils'

interface AvatarProps {
  name: string
  src?: string | null
  thumbSrc?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES = {
  sm: 'size-8 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-14 text-base',
} as const

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'TG'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

export function Avatar({ name, src, thumbSrc, size = 'md', className }: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false)
  const displaySrc = !imgFailed ? src || thumbSrc : null

  if (displaySrc) {
    return (
      <img
        src={displaySrc}
        alt={name}
        onError={() => setImgFailed(true)}
        className={cn(
          'shrink-0 rounded-full object-cover ring-1 ring-primary-300/30',
          SIZE_CLASSES[size],
          className,
        )}
      />
    )
  }

  return (
    <div
      aria-label={name}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-secondary-200 font-semibold text-text-900 ring-1 ring-primary-300/30',
        SIZE_CLASSES[size],
        className,
      )}
    >
      {getInitials(name)}
    </div>
  )
}
