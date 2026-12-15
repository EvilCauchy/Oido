import { route } from '../lib/router';
import { learnerName, teacherMode } from '../lib/teacher';
import { Chart, Gear, Home, Layers, Note, Person } from './icons';

/** First name only, so the tab label stays short. */
const tabName = (name: string) => {
  const first = name.split(/\s+/)[0] ?? '';
  return first.length > 0 && first.length <= 10 ? first : 'Learner';
};

export function TabBar() {
  const first = route.value.parts[0] ?? '';
  const teacher = teacherMode.value;
  const tabs = [
    teacher
      ? { path: '', label: tabName(learnerName.value), Icon: Person, match: ['', 'teacher', 'about'] }
      : { path: '', label: 'Today', Icon: Home, match: [''] },
    { path: 'packs', label: 'Packs', Icon: Layers, match: ['packs', 'verbs'] },
    {
      path: 'notes',
      label: 'Notes',
      Icon: Note,
      match: teacher ? ['notes', 'capture'] : ['notes', 'capture', 'about'],
    },
    { path: 'progress', label: 'Progress', Icon: Chart, match: ['progress'] },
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
