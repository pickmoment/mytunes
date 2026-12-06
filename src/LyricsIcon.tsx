export default function LyricsIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="lyrics-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="2.75"
        y="3.75"
        width="18.5"
        height="16.5"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M8.75 8H16.75M8.75 16H15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity=".55"
      />
      <path
        d="M9 12H17"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M5.5 10.25L7.5 12L5.5 13.75V10.25Z" fill="currentColor" />
    </svg>
  );
}
