import { profile } from '../lib/store';
import { route } from '../lib/router';
import { Chart, Gear, Home, Layers, Person } from './icons';

export function TabBar() {
  const first = route.value.parts[0] ?? '';
  const isAdmin = profile.value?.role === 'admin';
  const tabs = [
    { path: '', label: 'Today', Icon: Home, match: ['', 'capture'] },
    { path: 'packs', label: 'Packs', Icon: Layers, match: ['packs'] },
    { path: 'progress', label: 'Progress', Icon: Chart, match: ['progress'] },
    ...(isAdmin ? [{ path: 'teacher', label: 'Teacher', Icon: Person, match: ['teacher'] }] : []),
    { path: 'settings', label: 'Settings', Icon: Gear, match: ['settings'] },
  ];
  return (
    <div class="tabbar">
      <nav aria-label="Main">
        {tabs.map(({ path, label, Icon, match }) => (
          <a href={`#/${path}`} aria-current={match.includes(first) ? 'page' : undefined}>
            <Icon />
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}
