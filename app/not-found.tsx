import Link from "next/link";

export default function NotFound() {
  return (
    <div className="glass-card mx-auto max-w-lg rounded-3xl p-6 text-center sm:p-8">
      <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        This MediBank view does not exist. Return to the district network to
        inspect facilities and transfer proposals.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[var(--btn-primary-bg)] px-5 text-xs font-semibold text-[var(--btn-primary-text)]"
      >
        Return to Network
      </Link>
    </div>
  );
}
