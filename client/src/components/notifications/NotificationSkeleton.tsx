export function NotificationSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading notifications">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100" />
            <div className="mt-3 h-7 w-16 animate-pulse rounded bg-slate-200/80" />
            <div className="mt-2.5 h-3 w-36 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="h-4 w-44 animate-pulse rounded bg-slate-200/80" />
            <div className="h-3 w-64 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-100" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-start justify-between gap-4 px-6 py-4">
              <div className="space-y-2">
                <div className="h-4 w-56 animate-pulse rounded bg-slate-200/80" />
                <div className="h-3 w-80 max-w-full animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-40 animate-pulse rounded bg-slate-100" />
              </div>
              <div className="h-8 w-24 shrink-0 animate-pulse rounded-lg bg-slate-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
