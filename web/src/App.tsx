import { Routes, Route, NavLink } from 'react-router-dom';
import PostsPage from './pages/PostsPage.tsx';
import TopicsPage from './pages/TopicsPage.tsx';
import SettingsPage from './pages/SettingsPage.tsx';
import './App.css';

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-inner">
          <span className="app-logo">✦ Post Maker</span>
          <nav className="app-nav">
            <NavLink to="/" end>Posts</NavLink>
            <NavLink to="/topics">Topics</NavLink>
            <NavLink to="/settings">Settings</NavLink>
          </nav>
        </div>
      </header>
      <main className="app-main">
        <Routes>
          <Route path="/" element={<PostsPage />} />
          <Route path="/topics" element={<TopicsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}
