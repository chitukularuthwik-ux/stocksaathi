export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard data">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200/80" />
            <div className="mt-3 h-7 w-32 animate-pulse rounded bg-slate-200" />
            <div className="mt-2.5 h-3 w-28 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="h-4 w-36 animate-pulse rounded bg-slate-200" />
          <div className="mt-2 h-3 w-52 animate-pulse rounded bg-slate-100" />
          <div className="mt-6 h-[240px] w-full animate-pulse rounded-lg bg-slate-100" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
          <div className="mt-2 h-3 w-44 animate-pulse rounded bg-slate-100" />
          <div className="mt-6 h-[240px] w-full animate-pulse rounded-lg bg-slate-100" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="h-4 w-36 animate-pulse rounded bg-slate-200" />
            <div className="mt-5 space-y-4">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-4">
                  <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
                  <div className="h-4 w-16 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
