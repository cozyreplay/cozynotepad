import type { ButtonHTMLAttributes } from "react";

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="rounded-md px-2.5 py-1 hover:bg-line focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 aria-pressed:bg-line aria-pressed:text-accent"
      {...props}
    />
  );
}
