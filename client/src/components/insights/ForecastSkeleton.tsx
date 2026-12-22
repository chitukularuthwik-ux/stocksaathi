export function ForecastSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading AI Insights">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-[112px] animate-pulse rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="h-3 w-24 rounded bg-slate-100" />
            <div className="mt-4 h-7 w-20 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-36 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="h-[390px] animate-pulse rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="mt-2 h-3 w-72 rounded bg-slate-100" />
          <div className="mt-6 h-[270px] rounded-lg bg-slate-50" />
        </div>
        <div className="h-[390px] animate-pulse rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div className="h-4 w-36 rounded bg-slate-200" />
          <div className="mt-6 space-y-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-14 rounded-lg bg-slate-50" />
            ))}
          </div>
        </div>
      </div>

      <div className="h-[260px] animate-pulse rounded-xl border border-slate-200 bg-white p-6">
        <div className="h-4 w-56 rounded bg-slate-200" />
        <div className="mt-5 space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-11 rounded bg-slate-50" />
          ))}
        </div>
      </div>
    </div>
  );
}
