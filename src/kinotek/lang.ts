// KinoteK : la langue originale de chaque film, déduite de son pays dans la Cinémathèque.
// Un film français se lance en français (sans sous-titres), un film américain en anglais avec des
// sous-titres français, un film japonais en japonais avec des sous-titres français, etc.
import data from '../lib/cinematheque.json';

/** Langues parlées dans le cinéma de chaque pays (codes ISO 639-1 et 639-2, la première d'abord) */
const LANGS: Record<string, string[]> = {
  fr: ['fr'], be: ['fr', 'nl'], ch: ['de', 'fr', 'it', 'gsw'], lu: ['lb', 'fr', 'de'],
  gb: ['en'], us: ['en'], ie: ['en', 'ga'], au: ['en'], nz: ['en', 'mi'], ca: ['en', 'fr'],
  it: ['it'], es: ['es', 'ca', 'eu', 'gl'], pt: ['pt'], gr: ['el'],
  se: ['sv'], dk: ['da'], no: ['no', 'nb', 'nn'], fi: ['fi', 'sv'], is: ['is'],
  de: ['de'], at: ['de'], pl: ['pl'], cz: ['cs', 'sk'], sk: ['sk', 'cs'], hu: ['hu'],
  ru: ['ru'], ua: ['uk', 'ru'], ge: ['ka', 'ru'], am: ['hy', 'ru'], ro: ['ro'], bg: ['bg'],
  rs: ['sr', 'hr', 'bs', 'sh'], hr: ['hr', 'sr', 'sh'], ba: ['bs', 'sr', 'hr', 'sh'], si: ['sl'], mk: ['mk'],
  lt: ['lt'], lv: ['lv'], ee: ['et'],
  mx: ['es'], ar: ['es'], cl: ['es'], co: ['es'], pe: ['es', 'qu'], uy: ['es'], ve: ['es'], bo: ['es', 'qu', 'ay'],
  cu: ['es'], py: ['es', 'gn'], gt: ['es'], do: ['es'], ec: ['es'], cr: ['es'], pa: ['es'], br: ['pt'], ht: ['fr', 'ht'],
  jp: ['ja'], kr: ['ko'], cn: ['zh', 'cmn', 'yue'], hk: ['yue', 'zh', 'cmn'], tw: ['zh', 'cmn', 'nan'], mn: ['mn'],
  in: ['hi', 'ta', 'te', 'ml', 'bn', 'kn', 'mr', 'pa', 'ur'], pk: ['ur', 'pa'], bd: ['bn'], lk: ['si', 'ta'], np: ['ne'], bt: ['dz'],
  th: ['th'], ph: ['tl', 'fil'], id: ['id', 'jv'], vn: ['vi'], my: ['ms', 'zh'], sg: ['en', 'zh', 'ms'], kh: ['km'],
  ir: ['fa'], tr: ['tr', 'ku'], il: ['he', 'ar'], ps: ['ar'], lb: ['ar', 'fr'], sy: ['ar'], iq: ['ar', 'ku'], sa: ['ar'], jo: ['ar'],
  af: ['fa', 'ps'], kz: ['kk', 'ru'], kg: ['ky', 'ru'],
  eg: ['ar'], ma: ['ar', 'fr', 'ber'], dz: ['ar', 'fr', 'ber'], tn: ['ar', 'fr'], sd: ['ar'], td: ['ar', 'fr'], mr: ['ar', 'fr'],
  sn: ['wo', 'fr'], ml: ['bm', 'fr'], bf: ['mos', 'dyu', 'fr'], ci: ['fr'], cm: ['fr', 'en'], cd: ['fr', 'ln'], rw: ['rw', 'fr', 'en'],
  ng: ['en', 'yo', 'ig', 'ha'], gh: ['en', 'tw', 'ak'], et: ['am'], ke: ['sw', 'en'], za: ['en', 'af', 'zu', 'xh'], ls: ['st'], vu: ['bi'],
};

/** Équivalents à trois lettres des codes à deux lettres (pistes audio des fichiers) */
const ISO3: Record<string, string[]> = {
  fr: ['fre', 'fra'], nl: ['dut', 'nld'], de: ['ger', 'deu'], it: ['ita'], en: ['eng'], ga: ['gle'], mi: ['mao', 'mri'],
  es: ['spa'], ca: ['cat'], eu: ['baq', 'eus'], gl: ['glg'], pt: ['por'], el: ['gre', 'ell'], sv: ['swe'], da: ['dan'],
  no: ['nor'], nb: ['nob'], nn: ['nno'], fi: ['fin'], is: ['ice', 'isl'], pl: ['pol'], cs: ['cze', 'ces'], sk: ['slo', 'slk'],
  hu: ['hun'], ru: ['rus'], uk: ['ukr'], ka: ['geo', 'kat'], hy: ['arm', 'hye'], ro: ['rum', 'ron'], bg: ['bul'],
  sr: ['srp', 'scc'], hr: ['hrv', 'scr'], bs: ['bos'], sh: ['hbs'], sl: ['slv'], mk: ['mac', 'mkd'], lt: ['lit'], lv: ['lav'],
  et: ['est'], qu: ['que'], ay: ['aym'], gn: ['grn'], ht: ['hat'], ja: ['jpn'], ko: ['kor'], zh: ['chi', 'zho'], mn: ['mon'],
  hi: ['hin'], ta: ['tam'], te: ['tel'], ml: ['mal'], bn: ['ben'], kn: ['kan'], mr: ['mar'], pa: ['pan'], ur: ['urd'],
  si: ['sin'], ne: ['nep'], dz: ['dzo'], th: ['tha'], tl: ['tgl'], id: ['ind'], jv: ['jav'], vi: ['vie'], ms: ['may', 'msa'],
  km: ['khm'], fa: ['per', 'fas'], tr: ['tur'], ku: ['kur'], he: ['heb'], ar: ['ara'], ps: ['pus'], kk: ['kaz'], ky: ['kir'],
  wo: ['wol'], bm: ['bam'], ln: ['lin'], rw: ['kin'], yo: ['yor'], ig: ['ibo'], ha: ['hau'], tw: ['twi'], ak: ['aka'],
  am: ['amh'], sw: ['swa'], af: ['afr'], zu: ['zul'], xh: ['xho'], st: ['sot'], bi: ['bis'], lb: ['ltz'],
};

const countryOf = new Map<string, string>();
for (const c of data as unknown as { code: string; tiers: [string, string, number][][] }[]) {
  for (const t of c.tiers) for (const f of t) countryOf.set(f[0], c.code);
}

const expand = (codes: string[]) => [...new Set(codes.flatMap((c) => [c, ...(ISO3[c] || [])]))];
export const isFrench = (l: string) => /^(fr|fre|fra|french)$/i.test(l);
const UND = /^(und|unk|mis|zxx|)$/i;
const norm = (l: string) => l.trim().toLowerCase().split(/[-_]/)[0];

/** Langues originales possibles d'un film (codes à 2 et 3 lettres), d'après son pays */
export function originalLangs(id: string): string[] {
  return expand(LANGS[countryOf.get(id) || ''] || ['en']);
}

/** Le cinéma de ce pays est-il d'abord francophone ? (pour classer les sources avant vérification) */
export function frenchFirst(id: string): boolean {
  return (LANGS[countryOf.get(id) || ''] || [])[0] === 'fr';
}

/** Langues réelles d'une source (pistes audio du fichier), sans les pistes non renseignées */
export function audioOf(audioLangs: string[] | undefined): string[] {
  return (audioLangs || []).map(norm).filter((l) => !UND.test(l));
}
