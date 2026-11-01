import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { configureUrlOf, getAddonCatalog, installAddon, type AddonCategory, type CatalogAddon } from '../lib/addons';
import { EMOJI_PRESETS, useStore } from '../lib/store';
import { errMsg } from '../lib/playback';
import { useUpdateState } from '../components/UpdateBanner';
import type { InstalledAddon } from '../lib/types';
import { initialOf } from './data';

type Tab = 'profiles' | 'addons' | 'settings';

/** La roue crantée : profils, addons et réglages, dans un panneau qui glisse depuis la droite */
export function Settings({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('profiles');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div className="vs-drawer-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()} data-nav-scope>
      <motion.aside
        className="vs-drawer"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 40, opacity: 0 }}
        transition={{ duration: 0.45, ease: [0.3, 0, 0.2, 1] }}
      >
        <header className="vs-drawer-head">
          <nav>
            {([['profiles', 'Profils'], ['addons', 'Addons'], ['settings', 'Réglages']] as const).map(([k, l]) => (
              <button key={k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)} data-nav-default={k === 'profiles' || undefined}>{l}</button>
            ))}
          </nav>
          <button className="vs-close" onClick={onClose} data-nav-back aria-label="Fermer">Fermer</button>
        </header>
        <div className="vs-drawer-body">
          {tab === 'profiles' && <Profiles onDone={onClose} />}
          {tab === 'addons' && <Addons />}
          {tab === 'settings' && <Preferences />}
        </div>
      </motion.aside>
    </motion.div>
  );
}

// ---------------------------------------------------------------- Profils

function Profiles({ onDone }: { onDone: () => void }) {
  const profiles = useStore((s) => s.profiles);
  const active = useStore((s) => s.activeProfileId);
  const selectProfile = useStore((s) => s.selectProfile);
  const upsert = useStore((s) => s.upsertProfile);
  const remove = useStore((s) => s.deleteProfile);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');

  const save = () => {
    const n = name.trim();
    if (!n) return;
    const p = profiles.find((x) => x.id === editing);
    upsert({ id: p?.id, name: n, avatar: p?.avatar || { kind: 'emoji', ...EMOJI_PRESETS[0] } });
    setEditing(null);
    setName('');
  };

  return (
    <div className="vs-pane">
      <p className="vs-pane-lead">Chaque profil garde sa propre progression et ses titres en cours.</p>
      <ul className="vs-profiles">
        {profiles.map((p) => (
          <li key={p.id} className={p.id === active ? 'is-on' : ''}>
            {editing === p.id ? (
              <form className="vs-inline" onSubmit={(e) => { e.preventDefault(); save(); }}>
                <input className="vs-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={20} />
                <button className="vs-link" type="submit">Enregistrer</button>
              </form>
            ) : (
              <>
                <button className="vs-profile-pick" onClick={() => { selectProfile(p.id); onDone(); }}>
                  <span className="vs-initial">{initialOf(p.name)}</span>
                  <span className="vs-profile-name">{p.name}</span>
                  {p.id === active && <em>En cours</em>}
                </button>
                <button className="vs-link" onClick={() => { setEditing(p.id); setName(p.name); }}>Renommer</button>
                {profiles.length > 1 && <button className="vs-link vs-danger" onClick={() => remove(p.id)}>Supprimer</button>}
              </>
            )}
          </li>
        ))}
      </ul>
      {editing === 'new' ? (
        <form className="vs-inline" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input className="vs-input" autoFocus placeholder="Nom du profil" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} />
          <button className="vs-link" type="submit">Créer</button>
        </form>
      ) : (
        <button className="vs-btn vs-btn-line vs-btn-sm" onClick={() => { setEditing('new'); setName(''); }}>Ajouter un profil</button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Addons

const resName = (r: unknown) => (typeof r === 'string' ? r : (r as { name: string }).name);
const RES_FR: Record<string, string> = { catalog: 'Catalogue', meta: 'Métadonnées', stream: 'Sources', subtitles: 'Sous-titres', addon_catalog: 'Addons' };
const CATS: { id: AddonCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'Tous' }, { id: 'stream', label: 'Sources' }, { id: 'subtitles', label: 'Sous-titres' },
  { id: 'catalog', label: 'Catalogues' }, { id: 'meta', label: 'Métadonnées' }, { id: 'other', label: 'Autres' },
];

function useInstall() {
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState<string | null>(null);
  const install = async (raw: string) => {
    if (!raw.trim()) return false;
    setBusy(raw);
    try {
      const { manifest, updated } = await installAddon(raw);
      toast(`${manifest.name} ${updated ? 'mis à jour' : 'installé'}`, 'success');
      return true;
    } catch (e) {
      toast(`Installation impossible : ${errMsg(e)}`, 'error');
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { install, busy };
}

function Addons() {
  const [view, setView] = useState<'mine' | 'discover'>('mine');
  return (
    <div className="vs-pane">
      <nav className="vs-subtabs">
        <button className={view === 'mine' ? 'is-on' : ''} onClick={() => setView('mine')}>Installés</button>
        <button className={view === 'discover' ? 'is-on' : ''} onClick={() => setView('discover')}>Découvrir</button>
      </nav>
      {view === 'mine' ? <Installed onDiscover={() => setView('discover')} /> : <Discover />}
    </div>
  );
}

function Installed({ onDiscover }: { onDiscover: () => void }) {
  const addons = useStore((s) => s.addons);
  const setAddons = useStore((s) => s.setAddons);
  const { install, busy } = useInstall();
  const [url, setUrl] = useState('');
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= addons.length) return;
    const next = addons.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setAddons(next);
  };
  const hasSources = addons.some((a) => (a.manifest.resources || []).some((r) => resName(r) === 'stream'));

  return (
    <>
      <p className="vs-pane-lead">
        Les addons Stremio : colle l'adresse d'un <code>manifest.json</code>, ou passe par <button className="vs-link" onClick={onDiscover}>Découvrir</button>.
        {!hasSources && <><br /><strong>Il faut au moins un addon de sources (Torrentio, Comet…) pour regarder.</strong></>}
      </p>
      <form className="vs-inline" onSubmit={async (e) => { e.preventDefault(); if (await install(url)) setUrl(''); }}>
        <input className="vs-input" placeholder="https://…/manifest.json  ou  stremio://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="vs-link" type="submit" disabled={!!busy}>{busy && busy === url ? 'Installation…' : 'Installer'}</button>
      </form>
      <ul className="vs-addons">
        {addons.map((a, i) => <AddonRow key={a.url} a={a} first={i === 0} last={i === addons.length - 1} onMove={(d) => move(i, d)} onRefresh={() => install(a.url)} onRemove={() => setAddons(addons.filter((x) => x.url !== a.url))} />)}
      </ul>
    </>
  );
}

function AddonRow({ a, first, last, onMove, onRefresh, onRemove }: {
  a: InstalledAddon; first: boolean; last: boolean; onMove: (d: number) => void; onRefresh: () => void; onRemove: () => void;
}) {
  const configurable = !!(a.manifest as { behaviorHints?: { configurable?: boolean } }).behaviorHints?.configurable;
  return (
    <li className="vs-addon">
      <div className="vs-addon-info">
        <strong>{a.manifest.name}</strong>
        <small>{(a.manifest.resources || []).map((r) => RES_FR[resName(r)] || resName(r)).join(' · ')}</small>
      </div>
      <div className="vs-addon-actions">
        <button className="vs-link" onClick={() => onMove(-1)} disabled={first} aria-label="Monter">↑</button>
        <button className="vs-link" onClick={() => onMove(1)} disabled={last} aria-label="Descendre">↓</button>
        {configurable && <button className="vs-link" onClick={() => window.nocta?.addons.openWindow(configureUrlOf(a.url))}>Configurer</button>}
        <button className="vs-link" onClick={onRefresh}>Actualiser</button>
        <button className="vs-link vs-danger" onClick={onRemove}>Retirer</button>
      </div>
    </li>
  );
}

function Discover() {
  const addons = useStore((s) => s.addons);
  const { install, busy } = useInstall();
  const [list, setList] = useState<CatalogAddon[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<AddonCategory | 'all'>('stream');
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    getAddonCatalog(addons)
      .then((l) => { if (alive) setList(l); })
      .catch((e) => { if (alive) { setError(errMsg(e)); setList([]); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const installed = useMemo(() => new Set(addons.map((a) => a.manifest.id)), [addons]);
  const shown = (list || []).filter((a) => (cat === 'all' || a.category === cat)
    && (!q.trim() || `${a.manifest.name} ${a.manifest.description || ''}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <>
      <p className="vs-pane-lead">Le catalogue officiel de Stremio. <strong>Configurer</strong> ouvre la page de l'addon : son bouton « Install » l'ajoute directement à Vesper.</p>
      <div className="vs-chips">
        {CATS.map((c) => <button key={c.id} className={cat === c.id ? 'is-on' : ''} onClick={() => setCat(c.id)}>{c.label}</button>)}
      </div>
      <input className="vs-input vs-input-wide" placeholder="Filtrer les addons…" value={q} onChange={(e) => setQ(e.target.value)} />
      {list === null && <p className="vs-quiet">Chargement du catalogue…</p>}
      {error && <p className="vs-quiet">{error}</p>}
      <ul className="vs-addons">
        {shown.map((a) => {
          const hints = a.manifest.behaviorHints || {};
          const needsConfig = !!hints.configurationRequired;
          const configurable = !!hints.configurable || needsConfig;
          return (
            <li key={a.manifest.id} className="vs-addon">
              <div className="vs-addon-info">
                <strong>{a.manifest.name}{a.official && <span className="vs-tag">Officiel</span>}</strong>
                {a.manifest.description && <small>{a.manifest.description}</small>}
              </div>
              <div className="vs-addon-actions">
                {installed.has(a.manifest.id) ? (
                  <span className="vs-quiet">Installé</span>
                ) : !needsConfig ? (
                  <button className="vs-link" disabled={!!busy} onClick={() => install(a.url)}>{busy === a.url ? 'Installation…' : 'Installer'}</button>
                ) : null}
                {configurable && <button className="vs-link" onClick={() => window.nocta?.addons.openWindow(configureUrlOf(a.url))}>Configurer</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------- Réglages

function Preferences() {
  const s = useStore((st) => st.settings);
  const update = useStore((st) => st.updateSettings);
  const [st, setSt] = useUpdateState();
  const [key, setKey] = useState(s.torboxKey || '');

  const Row = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
    <div className="vs-pref">
      <div><strong>{label}</strong>{hint && <small>{hint}</small>}</div>
      <div className="vs-pref-ctrl">{children}</div>
    </div>
  );
  const Choice = <T extends string | number>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) => (
    <div className="vs-choice">
      {options.map(([v, l]) => <button key={String(v)} className={value === v ? 'is-on' : ''} onClick={() => onPick(v)}>{l}</button>)}
    </div>
  );

  return (
    <div className="vs-pane">
      <p className="vs-pane-lead">Vesper lit toujours la version originale, avec les sous-titres français.</p>
      <Row label="Qualité maximale">
        <Choice value={s.maxResolution} options={[[2160, '4K'], [1080, '1080p'], [720, '720p']]} onPick={(v) => update({ maxResolution: v })} />
      </Row>
      <Row label="Sources 4K et HDR" hint="Inutiles sur la plupart des écrans, plus lourdes à charger">
        <Choice value={s.hideUhd !== false ? 'hide' : 'show'} options={[['hide', 'Masquées'], ['show', 'Autorisées']]} onPick={(v) => update({ hideUhd: v === 'hide' })} />
      </Row>
      <Row label="Épisode suivant" hint="Lancé tout seul à la fin d'un épisode">
        <Choice value={s.autoplayNext ? 'on' : 'off'} options={[['on', 'Automatique'], ['off', 'Manuel']]} onPick={(v) => update({ autoplayNext: v === 'on' })} />
      </Row>
      <Row label="Taille des sous-titres">
        <Choice value={s.subtitleSize < 95 ? 's' : s.subtitleSize > 110 ? 'l' : 'm'} options={[['s', 'Petite'], ['m', 'Moyenne'], ['l', 'Grande']]} onPick={(v) => update({ subtitleSize: v === 's' ? 85 : v === 'l' ? 125 : 100 })} />
      </Row>
      <Row label="Clé TorBox" hint="Facultatif : retire de TorBox les fichiers ouverts pour vérifier la VO et non retenus">
        <form className="vs-inline" onSubmit={(e) => { e.preventDefault(); update({ torboxKey: key.trim() || undefined }); }}>
          <input className="vs-input" type="password" placeholder="Clé API" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="vs-link" type="submit">Enregistrer</button>
        </form>
      </Row>
      {window.nocta?.update && <Row label="Version" hint={st ? `Vesper ${st.current}` : undefined}>
        {st?.state === 'available'
          ? <button className="vs-link" onClick={() => window.nocta?.update.install()}>Installer la {st.version}</button>
          : st?.state === 'downloading' || st?.state === 'installing'
            ? <span className="vs-quiet">Mise à jour en cours…</span>
            : <button className="vs-link" onClick={async () => { const r = await window.nocta?.update.check(); if (r) setSt(r); }}>{st?.state === 'latest' ? 'À jour · vérifier' : 'Vérifier'}</button>}
      </Row>}
    </div>
  );
}
