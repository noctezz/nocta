import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, Shuffle } from 'lucide-react';
import { Card } from '../components/Card';
import { useProfile, useStore } from '../lib/store';
import { CHEFS, CHEFS_ITEMS, POPCORN, POPCORN_ITEMS, formatMinutes, minutesOf } from '../lib/cesoir';

type Cat = 'popcorn' | 'chefs';
type Len = 'all' | 'short';

const CATS: Record<Cat, { label: string; lead: string; items: typeof POPCORN_ITEMS; count: number }> = {
  popcorn: { label: 'Popcorn', lead: 'Des films sympas pour se poser sans se prendre la tête. 2 h maximum.', items: POPCORN_ITEMS, count: POPCORN.length },
  chefs: { label: 'Chefs-d’œuvre', lead: 'Des pépites de toutes les époques, du muet à aujourd’hui. 1 h 40 maximum.', items: CHEFS_ITEMS, count: CHEFS.length },
};

const KEY = 'nocta-cesoir';
const load = (): { cat: Cat; len: Len } => {
  try { return { cat: 'popcorn', len: 'all', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { cat: 'popcorn', len: 'all' }; }
};

/** « Ce soir » : des films qui tiennent dans une soirée courte, en deux catégories */
export function CeSoir() {
  const [view, setView] = useState(load);
  const profile = useProfile();
  const openDetail = useStore((s) => s.openDetail);
  const set = (v: Partial<typeof view>) => {
    const next = { ...view, ...v };
    setView(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* pas de stockage */ }
  };

  const cat = CATS[view.cat];
  const list = useMemo(
    () => cat.items.filter((m) => view.len === 'all' || (minutesOf(m.id) || 0) <= 90),
    [cat, view.len],
  );

  // Un film au hasard, de préférence pas encore vu
  const pick = () => {
    const fresh = list.filter((m) => !profile?.watched?.[m.id]);
    const pool = fresh.length ? fresh : list;
    const m = pool[Math.floor(Math.random() * pool.length)];
    if (m) openDetail({ type: 'movie', id: m.id, preview: m });
  };

  return (
    <div className="page page-padded cs-page">
      <header className="cs-head">
        <div>
          <h1 className="page-title">Ce soir</h1>
          <p className="cs-lead">Des films qui tiennent dans ta soirée. Pas une minute de trop.</p>
        </div>
        <button className="btn btn-white cs-pick" onClick={pick} disabled={!list.length}>
          <Shuffle size={18} /> Choisis pour moi
        </button>
      </header>

      <div className="cs-bar">
        <div className="sg-chips">
          {(Object.keys(CATS) as Cat[]).map((c) => (
            <button key={c} className={view.cat === c ? 'is-on' : ''} onClick={() => set({ cat: c })}>
              {CATS[c].label} <em>{CATS[c].count}</em>
            </button>
          ))}
        </div>
        <div className="sg-chips cs-len">
          <button className={view.len === 'all' ? 'is-on' : ''} onClick={() => set({ len: 'all' })}>Toutes durées</button>
          <button className={view.len === 'short' ? 'is-on' : ''} onClick={() => set({ len: 'short' })}><Clock size={14} /> 1 h 30 max</button>
        </div>
      </div>
      <p className="cs-cat-lead">{cat.lead}</p>

      {list.length === 0 ? (
        <div className="empty"><h3>Aucun film d’1 h 30 ou moins dans cette catégorie</h3></div>
      ) : (
        <div className="grid cs-grid" key={view.cat + view.len}>
          {list.map((m, i) => {
            const min = minutesOf(m.id);
            return (
              <motion.div
                key={m.id}
                className="cs-item"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.025, 0.45) }}
              >
                <Card item={m} />
                {min && <span className="cs-dur"><Clock size={12} /> {formatMinutes(min)}</span>}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
