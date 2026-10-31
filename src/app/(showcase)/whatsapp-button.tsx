// The public "reach the family" button. Renders nothing when no WhatsApp
// number is configured — never a dead link (ticket 02's rule).
export function WhatsAppButton({
  url,
  label,
  className,
}: {
  url: string | null;
  label: string;
  className?: string;
}) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={
        className ??
        "inline-flex w-fit items-center justify-center gap-2 rounded-full bg-[#111111] px-6 py-3 font-bold text-white transition-opacity hover:opacity-85"
      }
    >
      {label}
      <span aria-hidden className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold">
        →
      </span>
    </a>
  );
}
