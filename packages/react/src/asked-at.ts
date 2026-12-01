/** When something was asked, as the person's own system writes it: "Nov 30, 2:11 PM", with the year if it isn't this one. */
export function askedAt(time: number, now = new Date()): string {
  const date = new Date(time);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const }),
  }).format(date);
}
