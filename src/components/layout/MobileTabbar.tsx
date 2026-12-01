import {
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Users,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { useUiStore } from '@/app/store/ui-store';
import { useSession } from '@/app/session/SessionContext';
export function MobileTabbar() {
  const session = useSession();
  const platform =
    useLocation().pathname.startsWith('/superadmin') &&
    session.hasPermission('tenants.read');
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const items = platform
    ? [
        { to: '/superadmin/klanten', label: 'Klanten', icon: Users },
        { to: '/superadmin/invoices', label: 'Facturatie', icon: CreditCard },
      ]
    : [
        { to: '/dashboard', label: 'Werk', icon: LayoutDashboard },
        { to: '/projecten', label: 'Projecten', icon: FolderKanban },
      ];
  return (
    <nav className="mobile-tabbar" aria-label="Mobiele hoofdnavigatie">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            cn('mobile-tab', isActive && 'mobile-tab-active')
          }
        >
          <Icon size={20} />
          <span>{label}</span>
        </NavLink>
      ))}
      <button type="button" className="mobile-tab" onClick={toggleSidebar}>
        <Menu size={20} />
        <span>Meer</span>
      </button>
    </nav>
  );
}
