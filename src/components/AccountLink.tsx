import Link from "next/link";
import { IconUser } from "@/components/icons";
import { currentUser } from "@/lib/auth/session";

const initial = (name: string) => (Array.from(name.trim())[0] ?? "?").toUpperCase();

/** The header's account control: your initial, to settings, or "Sign in". Reads the session: render inside Suspense. */
export async function AccountLink() {
  const user = await currentUser();
  if (!user) {
    // Phones: a 44px circle like the signed-in initial, so the header fits at 360px. Wider: the words.
    return (
      <Link
        href="/signin"
        className="inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap rounded-full text-[0.9375rem] font-semibold text-accent transition-colors duration-200 ease-brand hover:text-ink max-sm:bg-cloud max-sm:hover:bg-accent max-sm:hover:text-accent-ink sm:px-4"
      >
        <IconUser className="sm:hidden" />
        <span className="max-sm:sr-only">Sign in</span>
      </Link>
    );
  }
  return (
    <Link
      href="/settings"
      title={user.name}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-cloud text-base font-bold text-accent transition-colors duration-200 ease-brand hover:bg-accent hover:text-accent-ink"
    >
      <span aria-hidden="true">{initial(user.name)}</span>
      <span className="sr-only">Account: {user.name}</span>
    </Link>
  );
}
