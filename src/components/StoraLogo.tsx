interface StoraLogoProps {
  size?: number;
  className?: string;
}

export function StoraLogo({size = 32, className = ''}: StoraLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect x="6" y="6" width="88" height="88" rx="22" fill="#0A0A0A" />
      <path
        d="M27 30C27 27.2386 29.2386 25 32 25H68C70.7614 25 73 27.2386 73 30L78 44C78 48.9706 73.9706 53 69 53C64.8648 53 61.3752 50.214 60.3204 46.4167C59.2656 50.214 55.776 53 51.6408 53H48.3592C44.224 53 40.7344 50.214 39.6796 46.4167C38.6248 50.214 35.1352 53 31 53C26.0294 53 22 48.9706 22 44L27 30Z"
        fill="#FFFFFF"
      />
      <path d="M35 28H42L39 42H29L35 28Z" fill="#0A0A0A" />
      <path d="M58 28H65L71 42H61L58 28Z" fill="#0A0A0A" />
      <path
        d="M28 50H72V64C72 69.5228 67.5228 74 62 74H40L30 82V74C28.8954 74 28 73.1046 28 72V50Z"
        stroke="#FFFFFF"
        strokeWidth="6.5"
        strokeLinejoin="round"
      />
      <circle cx="40" cy="62" r="3.5" fill="#FFFFFF" />
      <circle cx="50" cy="62" r="3.5" fill="#FFFFFF" />
      <circle cx="60" cy="62" r="3.5" fill="#FFFFFF" />
    </svg>
  );
}
