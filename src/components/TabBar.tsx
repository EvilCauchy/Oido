import { route } from '../lib/router';
import { learnerName, snapshot, teacherMode } from '../lib/teacher';
import { newAnswers, updatedPacks } from '../lib/updates';
import { Chart, Gear, Home, Layers, Note, Person } from './icons';

/** First name only, so the tab label stays short. */
const tabName = (name: string) => {
  const first = name.split(/\s+/)[0] ?? '';
  return first.length > 0 && first.length <= 10 ? first : 'Learner';
};

export function TabBar() {
  const first = route.value.parts[0] ?? '';
  const teacher = teacherMode.value;
  // A "!" on a tab: new or changed lines in a pack she hasn't opened since, or a new answer.
  // In teacher mode, Notes shows one while she has notes waiting for an answer.
  const packsNews = !teacher && updatedPacks.value.size > 0;
  const notesNews = teacher
    ? (snapshot.value?.captures.some((c) => c.status === 'new') ?? false)
    : newAnswers.value > 0;
  const tabs = [
    teacher
      ? { path: '', label: tabName(learnerName.value), Icon: Person, match: ['', 'teacher', 'about'] }
      : { path: '', label: 'Today', Icon: Home, match: [''] },
    { path: 'packs', label: 'Packs', Icon: Layers, match: ['packs', 'verbs', 'words'], news: packsNews },
    {
      path: 'notes',
      label: 'Notes',
      Icon: Note,
      match: teacher ? ['notes', 'capture'] : ['notes', 'capture', 'about'],
      news: notesNews,
    },
    { path: 'progress', label: 'Progress', Icon: Chart, match: ['progress'] },
    { path: 'settings', label: 'Settings', Icon: Gear, match: ['settings'] },
  ];
  return (
    <div class="tabbar">
      <nav aria-label="Main">
        {tabs.map(({ path, label, Icon, match, news }) => (
          <a href={`#/${path}`} aria-current={match.includes(first) ? 'page' : undefined}>
            <span class="tab-icon">
              <Icon />
              {news && (
                <span class="news-dot" aria-hidden="true">
                  !
                </span>
              )}
            </span>
            {label}
            {news && <span class="sr-only"> (something new)</span>}
          </a>
        ))}
      </nav>
    </div>
  );
}
