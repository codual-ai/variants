/** The Codual Variants mark: one point branching three ways. */
export function Mark({ size }: { readonly size: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    >
      <path d="M12 5 5 18M12 5v13M12 5l7 13" />
      <circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}
