'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, HeartHandshake, KeyRound, MapPin, ShieldCheck, Smartphone, UserRound, Siren } from 'lucide-react';

const items = [
  { href: '/personal', label: 'Overview', icon: ShieldCheck, exact: true },
  { href: '/devices', label: 'My Devices', icon: Smartphone },
  { href: '/devices/security', label: 'Device Security', icon: KeyRound, exact: true },
  { href: '/guardian', label: 'Family Circle', icon: HeartHandshake },
  { href: '/personal/emergency', label: 'Safety Centre', icon: Siren },
  { href: '/location', label: 'Location & Privacy', icon: MapPin },
  { href: '/alerts', label: 'Activity & Notifications', icon: Bell },
  { href: '/profile', label: 'Account & Security', icon: UserRound },
];

export default function PersonalAccountNav() {
  const pathname = usePathname();
  const normalizedPath = ({
    '/personal/devices': '/devices', '/personal/family': '/guardian', '/personal/safety': '/personal/emergency',
    '/personal/location': '/location', '/personal/privacy': '/location', '/personal/activity': '/alerts', '/personal/security': '/profile', '/personal/device-security': '/devices/security',
  } as Record<string, string>)[pathname] || pathname;
  return <>
    <nav aria-label="Personal account" className="personal-account-nav">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? normalizedPath === href : (normalizedPath === href || normalizedPath.startsWith(`${href}/`)) && !(href === '/devices' && normalizedPath === '/devices/security');
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`personal-account-nav-link${active ? ' is-active' : ''}`}>
          <Icon size={16} aria-hidden="true" /><span>{label}</span>
        </Link>;
      })}
    </nav>

  </>;
}
