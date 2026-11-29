import React from 'react';
import { appStorage } from '../utils/storage.js';

/* ============================================================
   CRASH RECOVERY
   Without this, an exception thrown while drawing the app leaves a blank
   page, and since saved work is reloaded automatically the same crash can
   repeat on every visit with no way out for the person. This screen
   replaces a crashed app with: Try again, a downloadable backup of
   everything saved (so work isn't lost), and Start fresh (two clicks,
   clears the saved work).
   ============================================================ */
const SAVED_KEYS = ['cd_sts', 'cd_lib', 'cd_start', 'cd_instr', 'cd_canvas_size'];

export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, backupUrl: null, confirmReset: false, busy: false };
  }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) {
    console.error('Crochet Designer crashed:', error, info && info.componentStack);
  }
  prepareBackup = async () => {
    this.setState({ busy: true });
    const data = {};
    for (const key of SAVED_KEYS) {
      try { const r = await appStorage.get(key); if (r && r.value) data[key] = r.value; } catch (e) { /* nothing saved under this key */ }
    }
    const json = JSON.stringify({ app: 'crochet-designer-backup', savedAt: new Date().toISOString(), data }, null, 2);
    this.setState({ backupUrl: 'data:application/json;charset=utf-8,' + encodeURIComponent(json), busy: false });
  };
  startFresh = async () => {
    if (!this.state.confirmReset) { this.setState({ confirmReset: true }); return; }
    for (const key of SAVED_KEYS) await appStorage.remove(key);
    window.location.reload();
  };
  render() {
    if (!this.state.error) return this.props.children;
    const btn = { padding: '9px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 13.5, fontWeight: 600 };
    return (
      <div role="alert" style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f2f1ee', fontFamily: 'system-ui, sans-serif', color: '#1c1c1c', padding: 20, boxSizing: 'border-box' }}>
        <div style={{ maxWidth: 440, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 6px 30px rgba(0,0,0,.15)' }}>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Something went wrong</div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5, marginBottom: 16 }}>
            Crochet Designer hit an unexpected problem and stopped. Your pattern is still saved in this browser. Try again first; if it keeps happening, download a backup of your saved work and then start fresh.
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button onClick={() => this.setState({ error: null })} style={{ ...btn, background: '#1c1c1c', color: '#fff' }}>Try again</button>
            {this.state.backupUrl
              ? <a href={this.state.backupUrl} download="crochet-designer-backup.json" style={{ ...btn, background: '#e8e6e1', color: '#1c1c1c', textAlign: 'center', textDecoration: 'none' }}>&#11015; Download backup</a>
              : <button onClick={this.prepareBackup} disabled={this.state.busy} style={{ ...btn, background: '#e8e6e1', color: '#1c1c1c' }}>{this.state.busy ? 'Preparing…' : 'Back up my saved work'}</button>}
            <button onClick={this.startFresh} style={{ ...btn, background: this.state.confirmReset ? '#c0392b' : '#e8e6e1', color: this.state.confirmReset ? '#fff' : '#1c1c1c' }}>
              {this.state.confirmReset ? 'Click again to erase saved work and start fresh' : 'Start fresh'}
            </button>
          </div>
          <details style={{ marginTop: 14, fontSize: 11.5, color: '#666' }}>
            <summary style={{ cursor: 'pointer' }}>Technical details</summary>
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: '6px 0 0' }}>{String(this.state.error && this.state.error.message || this.state.error)}</pre>
          </details>
        </div>
      </div>
    );
  }
}
