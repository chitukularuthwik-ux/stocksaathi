import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarClock,
  LayoutDashboard,
  LogOut,
  Package,
  ReceiptIndianRupee,
  Settings,
  ShoppingCart,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

const PRIMARY_NAV = [
  { label: 'Overview', to: '/', icon: LayoutDashboard, end: true },
  { label: 'Products', to: '/products', icon: Package },
  { label: 'Suppliers', to: '/suppliers', icon: Truck },
  { label: 'Sales', to: '/sales', icon: ReceiptIndianRupee },
  { label: 'Purchases', to: '/purchases', icon: ShoppingCart },
  { label: 'Expiry', to: '/expiry', icon: CalendarClock },
];

const SECONDARY_NAV = [
  { label: 'AI Insights', to: '/ai-insights', icon: TrendingUp },
  { label: 'Notifications', to: '/notifications', icon: Bell },
  { label: 'Reports', to: '/reports', icon: BarChart3 },
  { label: 'Settings', to: '/settings', icon: Settings },
];

function BrandMark() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[18px] w-[18px]"
        aria-hidden="true"
      >
        <path
          d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const { shop, user, isAuthenticated, logout } = useAuth();
  const [avatarFailed, setAvatarFailed] = useState(false);

  const initials = (user?.name ?? '')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderNavLink = ({
    label,
    to,
    icon: Icon,
    end,
  }: {
    label: string;
    to: string;
    icon: typeof LayoutDashboard;
    end?: boolean;
  }) => (
    <NavLink
      key={to}
      to={to}
      end={end}
      onClick={onClose}
      className={({ isActive }) =>
        `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
          isActive
            ? 'bg-[#F0FDFA] text-[#0F766E]'
            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={`h-[18px] w-[18px] shrink-0 transition-colors ${
              isActive
                ? 'text-[#0F766E]'
                : 'text-slate-400 group-hover:text-slate-700'
            }`}
          />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
        <NavLink
          to="/"
          onClick={onClose}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <BrandMark />
          <span className="font-display text-[17px] font-bold tracking-tight text-slate-900">
            StockSaathi
          </span>
        </NavLink>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-5">
        <div className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
            Operations
          </p>
          {PRIMARY_NAV.map(renderNavLink)}
        </div>

        <div className="mt-7 space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
            Insights &amp; Shop
          </p>
          {SECONDARY_NAV.map(renderNavLink)}
        </div>
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-4">
        {shop && (
          <div className="mb-3 px-1">
            <p className="truncate text-xs font-semibold text-slate-900">
              {shop.name}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">
              {shop.address?.city || shop.address?.state
                ? [shop.address.city, shop.address.state].filter(Boolean).join(', ')
                : 'INR · IST'}
            </p>
          </div>
        )}

        {user && (
          <NavLink
            to="/settings"
            onClick={onClose}
            className="flex items-center gap-3 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-slate-50"
          >
            {user.avatarUrl && /^https?:\/\//i.test(user.avatarUrl) && !avatarFailed ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                {initials}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">
                {user.name}
              </p>
              <p className="truncate text-xs capitalize text-slate-500">
                {user.role}
              </p>
            </div>
          </NavLink>
        )}

        {isAuthenticated ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              logout();
            }}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-red-50 hover:border-red-200 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        ) : (
          <NavLink
            to="/login"
            onClick={onClose}
            className="mt-2 flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            Sign in / Register
          </NavLink>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:border-r lg:border-slate-200">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
