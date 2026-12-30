import '@fontsource-variable/figtree';
import '@fontsource-variable/geist-mono';
import './styles.css';
import { Component, type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.tsx';
import { db, loadDB } from './data.ts';
import { setCharaNames } from './lib/conditions.ts';

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="fatal"><h1>This Page Hit an Error</h1><p>{this.state.err.message}</p><button type="button" className="btn" onClick={() => { location.hash = '#/'; location.reload(); }}>Back to Home</button></div>;
  }
}

const root = createRoot(document.getElementById('root')!);
root.render(<div className="fatal"><p>Loading game data…</p></div>);
loadDB().then(
  () => {
    setCharaNames(db.meta.charas);
    root.render(<StrictMode><Boundary><HashRouter><App /></HashRouter></Boundary></StrictMode>);
  },
  (e: Error) => root.render(<div className="fatal"><h1>No Game Data Found</h1><p>{e.message}</p><p>Run <code>sync.bat</code> in the Umadex folder to read it from your installed game, then reload.</p></div>),
);
