import lottie from 'lottie-web'
import { useEffect, useRef } from 'react'
import type { CustomEmojiMedia } from '../../telegram/unreads'

interface ReactionEmojiBadgeProps {
  emoji: string
  media?: CustomEmojiMedia
}

const EMOJI_FONT_STYLE = {
  fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
} as const

export function ReactionEmojiBadge({ emoji, media }: ReactionEmojiBadgeProps) {
  const lottieContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!media || media.kind !== 'lottie' || !lottieContainerRef.current) return

    const anim = lottie.loadAnimation({
      container: lottieContainerRef.current,
      renderer: 'svg',
      loop: true,
      autoplay: true,
      animationData: media.animationData,
    })

    return () => {
      anim.destroy()
    }
  }, [media])

  if (media?.kind === 'lottie') {
    return (
      <div
        ref={lottieContainerRef}
        aria-label={media.fallbackEmoji}
        className="size-5 shrink-0"
      />
    )
  }

  if (media?.kind === 'video') {
    return (
      <video
        src={media.url}
        autoPlay
        loop
        muted
        playsInline
        aria-label={media.fallbackEmoji}
        className="size-5 shrink-0 object-contain"
      />
    )
  }

  if (media?.kind === 'image') {
    return (
      <img
        src={media.url}
        alt={media.fallbackEmoji}
        className="size-5 shrink-0 object-contain"
      />
    )
  }

  return (
    <span className="inline-block text-base leading-none" style={EMOJI_FONT_STYLE}>
      {emoji}
    </span>
  )
}
