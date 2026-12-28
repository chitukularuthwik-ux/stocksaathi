import { Link, useLocation } from 'react-router-dom';
import { Menu, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface NavbarProps {
  onOpenMenu: () => void;
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/products': 'Products',
  '/suppliers': 'Suppliers',
  '/sales': 'Sales',
  '/purchases': 'Purchases',
  '/expiry': 'Expiry',
  '/ai-insights': 'AI Insights',
  '/notifications': 'Notifications',
  '/reports': 'Reports',
  '/settings': 'Settings',
};

export function Navbar({ onOpenMenu }: NavbarProps) {
  const location = useLocation();
  const { user } = useAuth();
  const currentTitle = ROUTE_TITLES[location.pathname] ?? 'Not Found';

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          <Link
            to="/"
            className="hidden whitespace-nowrap font-medium text-slate-500 transition-colors hover:text-slate-900 sm:inline"
          >
            StockSaathi
          </Link>
          <span aria-hidden="true" className="hidden text-slate-300 sm:inline">
            /
          </span>
          <span className="truncate font-semibold text-slate-900">
            {currentTitle}
          </span>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-4">
        <span className="hidden whitespace-nowrap text-xs text-slate-500 md:inline">
          IST (UTC+5:30)
          {user && (
            <>
              <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
              <span className="capitalize text-slate-700">{user.role} view</span>
            </>
          )}
        </span>
        <Link
          to="/sales?new=1"
          className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
        >
          <Plus className="h-4 w-4 shrink-0" />
          New Sale
        </Link>
      </div>
    </header>
  );
}
