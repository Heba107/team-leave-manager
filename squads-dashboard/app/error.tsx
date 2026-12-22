"use client";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded-md border border-line-soft bg-surface p-4">
      <h1 className="font-bold">Something went wrong</h1>
      <p className="text-ink-subtle">{error.message || "The data couldn't be loaded."}</p>
      <button onClick={reset} className="mt-3 rounded-sm bg-teal px-4 py-2 font-medium">Try again</button>
    </div>
  );
}
