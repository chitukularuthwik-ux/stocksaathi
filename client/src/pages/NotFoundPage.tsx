import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <p className="font-mono text-sm font-medium text-[#0F766E]">404</p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-slate-500">The page you requested does not exist inside StockSaathi.</p>
      <Link to="/" className="mt-6 inline-flex h-10 items-center rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]">Back to Overview</Link>
    </div>
  );
}
