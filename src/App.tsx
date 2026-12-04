import { useEffect } from 'react';
import { useRoute, go } from './app/router';
import { useApp } from './app/state';
import { useBackgroundHandling } from './app/hooks';
import { restoring } from './data/backup';
import Dashboard from './pages/Dashboard';
import Onboarding from './pages/Onboarding';
import VoiceTest from './pages/VoiceTest';
import Profile from './pages/Profile';
import FreeTraining from './pages/FreeTraining';
import Exercises from './pages/Exercises';
import ExercisePage from './pages/ExercisePage';
import SessionPage from './pages/SessionPage';
import Songs from './pages/Songs';
import SongDetail from './pages/SongDetail';
import Finder from './pages/Finder';
import Recordings from './pages/Recordings';
import Progress from './pages/Progress';
import Theory from './pages/Theory';
import Settings from './pages/Settings';
import More from './pages/More';
import Help from './pages/Help';

const NAV = [
  { path: '', icon: '🏠', label: 'Start', match: ['', 'profile', 'progress'] },
  { path: 'training', icon: '🎤', label: 'Training', match: ['training', 'free', 'exercise', 'session', 'test'] },
  { path: 'songs', icon: '🎵', label: 'Songs', match: ['songs', 'song', 'finder'] },
  { path: 'recordings', icon: '⏺', label: 'Aufnahmen', match: ['recordings'] },
  { path: 'more', icon: '☰', label: 'Mehr', match: ['more', 'theory', 'settings', 'help'] },
];

export default function App() {
  const route = useRoute();
  const { ready, settings, toast } = useApp();
  useBackgroundHandling(toast);

  useEffect(() => {
    if (restoring) return;
    if (ready && !settings.onboardingDone && route[0] !== 'onboarding' && route[0] !== 'help') go('onboarding');
  }, [ready, settings.onboardingDone, route]);

  if (!ready) return <div className="app center muted" style={{ paddingTop: 80 }}>Lade …</div>;

  const [p0, p1] = route;
  let page;
  switch (p0 ?? '') {
    case '':
      page = <Dashboard />;
      break;
    case 'onboarding':
      page = <Onboarding />;
      break;
    case 'test':
      page = <VoiceTest />;
      break;
    case 'profile':
      page = <Profile />;
      break;
    case 'free':
      page = <FreeTraining />;
      break;
    case 'training':
      page = <Exercises />;
      break;
    case 'exercise':
      page = <ExercisePage id={p1} key={p1} />;
      break;
    case 'session':
      page = <SessionPage />;
      break;
    case 'songs':
      page = <Songs />;
      break;
    case 'song':
      page = <SongDetail id={p1} key={p1} />;
      break;
    case 'finder':
      page = <Finder />;
      break;
    case 'recordings':
      page = <Recordings />;
      break;
    case 'progress':
      page = <Progress />;
      break;
    case 'theory':
      page = <Theory topic={p1} />;
      break;
    case 'settings':
      page = <Settings />;
      break;
    case 'more':
      page = <More />;
      break;
    case 'help':
      page = <Help />;
      break;
    default:
      page = <Dashboard />;
  }

  return (
    <>
      <main className="app">{page}</main>
      {p0 !== 'onboarding' && (
        <nav className="nav" aria-label="Hauptnavigation">
          {NAV.map((n) => (
            <a key={n.path} href={`#/${n.path}`} className={n.match.includes(p0 ?? '') ? 'active' : ''}>
              <span className="ni" aria-hidden>
                {n.icon}
              </span>
              {n.label}
            </a>
          ))}
        </nav>
      )}
    </>
  );
}
