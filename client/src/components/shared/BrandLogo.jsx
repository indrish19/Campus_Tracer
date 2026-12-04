export default function BrandLogo({ className = 'w-7 h-7', ...props }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        d="M16 2C10.201 2 5.5 6.701 5.5 12.5C5.5 19.875 16 30 16 30C16 30 26.5 19.875 26.5 12.5C26.5 6.701 21.799 2 16 2Z"
        fill="#e11d48"
      />
      <line
        x1="16"
        y1="6"
        x2="16"
        y2="9.2"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle
        cx="16"
        cy="12.5"
        r="3.3"
        fill="#e11d48"
        stroke="#ffffff"
        strokeWidth="2.2"
      />
      <line
        x1="16"
        y1="15.8"
        x2="16"
        y2="19.5"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
