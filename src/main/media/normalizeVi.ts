import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export interface PronDictEntry {
  term: string;
  spoken: string;
  caseSensitive?: boolean;
  pos?: string;
  notes?: string;
}

export interface NumberStyleOptions {
  four: 'tu' | 'bon';
  zeroTen: 'linh' | 'le';
  thousand: 'nghin' | 'ngan';
}

export interface PronDict {
  entries: PronDictEntry[];
  letters: Record<string, string>;
  digits: Record<string, string>;
  units: Array<{ symbol: string; spoken: string }>;
}

export interface NormalizeViContext {
  dict?: PronDict;
  globalOverrides?: PronDictEntry[];
  projectOverrides?: PronDictEntry[];
  lang?: 'vi' | 'en';
  englishMode?: 'auto_english' | 'vietnamese_phonetic';
  numberStyle?: Partial<NumberStyleOptions>;
  hashtagMode?: 'speak' | 'strip';
}

export interface UnresolvedTerm {
  term: string;
  index: number;
  kind: 'guessed_acronym' | 'unknown_word';
}

export interface NormalizeTraceItem {
  from: string;
  to: string;
  rule: string;
}

export interface NormalizeViResult {
  spokenText: string;
  displayTokens: string[];
  spokenWordCounts: number[];
  unresolved: UnresolvedTerm[];
  trace: NormalizeTraceItem[];
}

const DEFAULT_NUMBER_STYLE: NumberStyleOptions = {
  four: 'tu',
  zeroTen: 'linh',
  thousand: 'nghin',
};

const COMMON_DOMAIN_TLDS: Readonly<Record<string, string>> = {
  vn: 'vê en',
  com: 'com',
  net: 'nét',
  org: 'o rờ gờ',
  io: 'ai âu',
  ai: 'ây ai',
  edu: 'i đi diu',
  gov: 'gốp',
  info: 'in-phô',
};

const EMAIL_LOCAL_FALLBACK: Readonly<Record<string, string>> = {
  info: 'in-phô',
  admin: 'át-min',
  support: 'sắp-pót',
  contact: 'con-tắc',
  sales: 'xây',
  hello: 'hê-lô',
};

// Common Vietnamese/loan words or upper words that should NOT be flagged as English/acronym unresolved.
const VI_SAFE_WORDS = new Set([
  'ai', 'an', 'anh', 'ao', 'ba', 'ban', 'bao', 'bay', 'be', 'ben', 'bi', 'binh',
  'bo', 'bon', 'bui', 'ca', 'cac', 'cai', 'cam', 'can', 'cao', 'cap', 'cat', 'cau',
  'cay', 'cha', 'chat', 'chau', 'che', 'chi', 'chia', 'chinh', 'cho', 'chon', 'chu',
  'chua', 'chuc', 'chung', 'chuyen', 'co', 'con', 'cong', 'cu', 'cua', 'cuc', 'cung',
  'cuoi', 'da', 'dac', 'dai', 'dam', 'dan', 'dang', 'danh', 'dao', 'dat', 'dau', 'day',
  'de', 'dem', 'den', 'dep', 'di', 'dia', 'dieu', 'dinh', 'do', 'doc', 'doi', 'don',
  'dong', 'du', 'dua', 'duc', 'dung', 'duoc', 'duoi', 'duong', 'em', 'ga', 'gan', 'gap',
  'ghe', 'ghep', 'ghi', 'ghim', 'gia', 'giai', 'giam', 'gian', 'giao', 'giay', 'gio', 'gioi', 'giup', 'giu', 'goi',
  'gom', 'gon', 'gu', 'ha', 'hai', 'han', 'hang', 'hao', 'hay', 'he', 'het', 'hien',
  'hieu', 'hinh', 'hoa', 'hoac', 'hoan', 'hoc', 'hoi', 'hom', 'hon', 'hop', 'huong',
  'it', 'ke', 'kem', 'ket', 'kha', 'khac', 'khach', 'khang', 'khao', 'khi', 'kho',
  'khoa', 'khoang', 'khoe', 'khoi', 'khong', 'khu', 'khuyen', 'ki', 'kiem', 'kien',
  'kim', 'kinh', 'ky', 'la', 'lai', 'lam', 'lan', 'lang', 'lanh', 'lao', 'lap', 'lat',
  'lau', 'lay', 'le', 'len', 'lich', 'lien', 'lieu', 'linh', 'lo', 'loa', 'loai', 'loc',
  'loi', 'lon', 'long', 'lop', 'luat', 'luc', 'luon', 'luong', 'luot', 'luu', 'ly',
  'ma', 'mai', 'man', 'mang', 'manh', 'mat', 'mau', 'may', 'me', 'mem', 'men', 'met',
  'mien', 'minh', 'mo', 'moi', 'mon', 'mong', 'mot', 'mua', 'muc', 'mui', 'muon', 'muoi',
  'my', 'na', 'nam', 'nang', 'nao', 'nay', 'nen', 'neu', 'nga', 'ngan', 'ngang', 'ngay',
  'nghe', 'nghi', 'nghien', 'nghin', 'ngo', 'ngoi', 'ngon', 'ngu', 'ngung', 'nguoi',
  'nha', 'nhan', 'nhanh', 'nhat', 'nhe', 'nhieu', 'nho', 'nhom', 'nhu', 'nhung', 'nhuoc',
  'nien', 'no', 'noi', 'non', 'nong', 'nu', 'nuoc', 'o', 'on', 'ong', 'pha', 'phai',
  'pham', 'phan', 'phap', 'phat', 'phe', 'phi', 'phien', 'phim', 'pho', 'phong', 'phu',
  'phuc', 'phung', 'phuong', 'phut', 'qua', 'quan', 'quang', 'quay', 'que', 'quen',
  'quet', 'quoc', 'quy', 'quyen', 'ra', 'rang', 'rat', 're', 'ren', 'rieng', 'ro',
  'roi', 'rong', 'ru', 'ruoi', 'rut', 'sach', 'sai', 'san', 'sang', 'sao', 'sat', 'sau',
  'se', 'sen', 'si', 'sinh', 'so', 'soc', 'soi', 'song', 'su', 'sua', 'suc', 'sung',
  'suot', 'ta', 'tac', 'tai', 'tam', 'tan', 'tang', 'tao', 'tap', 'tat', 'tay', 'te',
  'ten', 'tet', 'tha', 'tham', 'than', 'thang', 'thanh', 'thao', 'thap', 'that', 'thay',
  'the', 'them', 'theo', 'thi', 'thich', 'thiet', 'thieu', 'thinh', 'tho', 'thoi', 'thon',
  'thong', 'thu', 'thua', 'thuan', 'thuc', 'thue', 'thung', 'thuoc', 'thuong', 'thuy',
  'ti', 'tich', 'tien', 'tiep', 'tiet', 'tieu', 'tim', 'tin', 'tinh', 'to', 'toa', 'toan',
  'toc', 'toi', 'ton', 'tong', 'top', 'tot', 'tra', 'trach', 'trai', 'tram', 'tran',
  'trang', 'tranh', 'trao', 'tre', 'tren', 'tri', 'trieu', 'trinh', 'trong', 'tru',
  'truc', 'trung', 'truoc', 'truong', 'tu', 'tuan', 'tuc', 'tui', 'tung', 'tuoi', 'tuong',
  'tuy', 'tuyen', 'ty', 'uong', 'uu', 'va', 'vai', 'van', 'vang', 'vao', 'vat', 'vay',
  've', 'ven', 'vi', 'viec', 'vien', 'viet', 'vinh', 'vo', 'voi', 'von', 'vong', 'vu',
  'vua', 'vui', 'vung', 'vuong', 'vuot', 'xa', 'xach', 'xanh', 'xau', 'xay', 'xe', 'xem',
  'xen', 'xet', 'xi', 'xin', 'xinh', 'xo', 'xoa', 'xong', 'xu', 'xuat', 'xuc', 'xung',
  'xuong', 'y', 'yeu',
]);

let cachedBuiltInDict: PronDict | null = null;

function resolvePronunciationDir(): string {
  const packagedDir = process.resourcesPath
    ? path.join(process.resourcesPath, 'pronunciation')
    : '';
  if (packagedDir && existsSync(packagedDir)) {
    return packagedDir;
  }
  const resDir = path.resolve(process.cwd(), 'resources', 'pronunciation');
  if (existsSync(resDir)) {
    return resDir;
  }
  return path.resolve(process.cwd(), 'agent-spec', 'templates', 'pronunciation');
}

export function loadBuiltInPronDict(): PronDict {
  if (cachedBuiltInDict) return cachedBuiltInDict;

  const dir = resolvePronunciationDir();
  const acronymsRaw = JSON.parse(
    readFileSync(path.join(dir, 'vi-acronyms.json'), 'utf8'),
  ) as { entries: PronDictEntry[] };
  const lettersRaw = JSON.parse(
    readFileSync(path.join(dir, 'vi-letters.json'), 'utf8'),
  ) as { letters: Record<string, string>; digits: Record<string, string> };
  const unitsRaw = JSON.parse(
    readFileSync(path.join(dir, 'vi-units.json'), 'utf8'),
  ) as { units: Array<{ symbol: string; spoken: string }> };

  cachedBuiltInDict = {
    entries: acronymsRaw.entries,
    letters: lettersRaw.letters,
    digits: lettersRaw.digits,
    units: unitsRaw.units,
  };
  return cachedBuiltInDict;
}

/**
 * Merges dictionaries in ascending priority: built-in < global < project.
 */
export function mergePronDict(
  base: PronDict,
  globalOverrides: readonly PronDictEntry[] = [],
  projectOverrides: readonly PronDictEntry[] = [],
): PronDict {
  const map = new Map<string, PronDictEntry>();
  const keyFor = (e: PronDictEntry): string =>
    `${e.caseSensitive ? 'S' : 'I'}:${e.caseSensitive ? e.term : e.term.toLowerCase()}`;

  for (const entry of base.entries) {
    map.set(keyFor(entry), entry);
  }
  for (const entry of globalOverrides) {
    // Also override opposite sensitivity for same literal term if user overrides explicitly.
    const altKey = `${entry.caseSensitive ? 'I' : 'S'}:${entry.caseSensitive ? entry.term.toLowerCase() : entry.term}`;
    map.delete(altKey);
    map.set(keyFor(entry), entry);
  }
  for (const entry of projectOverrides) {
    const altKey = `${entry.caseSensitive ? 'I' : 'S'}:${entry.caseSensitive ? entry.term.toLowerCase() : entry.term}`;
    map.delete(altKey);
    map.set(keyFor(entry), entry);
  }

  return {
    ...base,
    entries: Array.from(map.values()),
  };
}

const ONES_VI = ['', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readTwoDigitsVi(tens: number, ones: number, style: NumberStyleOptions): string {
  if (tens === 0) {
    return ONES_VI[ones] ?? '';
  }
  if (tens === 1) {
    if (ones === 0) return 'mười';
    if (ones === 5) return 'mười lăm';
    return `mười ${ONES_VI[ones]}`;
  }
  const tensWord = `${ONES_VI[tens]} mươi`;
  if (ones === 0) return tensWord;
  if (ones === 1) return `${tensWord} mốt`;
  if (ones === 4) return `${tensWord} ${style.four === 'bon' ? 'bốn' : 'tư'}`;
  if (ones === 5) return `${tensWord} lăm`;
  return `${tensWord} ${ONES_VI[ones]}`;
}

function readThreeDigitsVi(
  num: number,
  style: NumberStyleOptions,
  forceLeadingZeroHundreds: boolean,
): string {
  const hundreds = Math.floor(num / 100);
  const rem = num % 100;
  const tens = Math.floor(rem / 10);
  const ones = rem % 10;
  const parts: string[] = [];

  if (hundreds > 0 || forceLeadingZeroHundreds) {
    parts.push(`${hundreds === 0 ? 'không' : ONES_VI[hundreds]} trăm`);
  }

  if (rem === 0) {
    return parts.join(' ');
  }

  if (tens === 0 && (hundreds > 0 || forceLeadingZeroHundreds)) {
    parts.push(style.zeroTen === 'le' ? 'lẻ' : 'linh');
    parts.push(ONES_VI[ones] ?? '');
    return parts.join(' ');
  }

  parts.push(readTwoDigitsVi(tens, ones, style));
  return parts.join(' ');
}

export function readDigitsIndividually(rawDigits: string, digitsMap: Record<string, string>): string {
  return rawDigits
    .split('')
    .map((ch) => digitsMap[ch] ?? ch)
    .join(' ');
}

export function numberToVietnameseWords(
  rawInput: number | string,
  style: NumberStyleOptions = DEFAULT_NUMBER_STYLE,
  digitsMap: Record<string, string> = {
    '0': 'không', '1': 'một', '2': 'hai', '3': 'ba', '4': 'bốn',
    '5': 'năm', '6': 'sáu', '7': 'bảy', '8': 'tám', '9': 'chín',
  },
): string {
  const str = String(rawInput).replace(/[^\d-]/g, '');
  if (!str) return '';
  if (str.startsWith('-')) {
    return `âm ${numberToVietnameseWords(str.slice(1), style, digitsMap)}`;
  }

  // Strip leading zeros except single "0".
  const clean = str.replace(/^0+(?=\d)/, '');
  if (clean === '0') return 'không';

  if (clean.length > 12) {
    return readDigitsIndividually(clean, digitsMap);
  }

  const num = Number(clean);
  if (!Number.isFinite(num) || num > 999_999_999_999) {
    return readDigitsIndividually(clean, digitsMap);
  }

  const scales = [
    '',
    style.thousand === 'ngan' ? 'ngàn' : 'nghìn',
    'triệu',
    'tỷ',
  ];

  const groups: number[] = [];
  let n = num;
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const parts: string[] = [];
  const topIdx = groups.length - 1;
  for (let i = topIdx; i >= 0; i--) {
    const groupVal = groups[i]!;
    if (groupVal === 0) continue;
    const isTop = i === topIdx;
    const chunk = readThreeDigitsVi(groupVal, style, !isTop);
    const scale = scales[i] ?? '';
    parts.push(scale ? `${chunk} ${scale}` : chunk);
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function parseFormattedNumberToken(raw: string): { isInt: boolean; intStr: string; fracStr?: string } | null {
  const s = raw.trim();
  if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    return { isInt: true, intStr: s.replace(/\./g, '') };
  }
  if (/^\d{1,3}(?:,\d{3})+$/.test(s)) {
    return { isInt: true, intStr: s.replace(/,/g, '') };
  }
  const decVi = /^(\d+),(\d{1,4})$/.exec(s);
  if (decVi) {
    return { isInt: false, intStr: decVi[1]!, fracStr: decVi[2]! };
  }
  const decEn = /^(\d+)\.(\d{1,2})$/.exec(s);
  if (decEn) {
    return { isInt: false, intStr: decEn[1]!, fracStr: decEn[2]! };
  }
  if (/^\d+$/.test(s)) {
    return { isInt: true, intStr: s };
  }
  return null;
}

function readNumericValueVi(
  raw: string,
  style: NumberStyleOptions,
  digitsMap: Record<string, string>,
): string {
  const parsed = parseFormattedNumberToken(raw);
  if (!parsed) return raw;
  if (parsed.isInt) {
    return numberToVietnameseWords(parsed.intStr, style, digitsMap);
  }
  const intWords = numberToVietnameseWords(parsed.intStr, style, digitsMap);
  const fracRaw = parsed.fracStr ?? '';
  const fracWords =
    fracRaw.length > 1 && fracRaw.startsWith('0')
      ? readDigitsIndividually(fracRaw, digitsMap)
      : numberToVietnameseWords(fracRaw, style, digitsMap);
  return `${intWords} phẩy ${fracWords}`;
}

function stripVietnameseTones(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function isLikelyVietnameseWord(token: string): boolean {
  for (let i = 0; i < token.length; i += 1) {
    if (token.charCodeAt(i) > 127) return true; // Has Vietnamese diacritics
  }
  return VI_SAFE_WORDS.has(token.toLowerCase());
}

function spellAlphanumericToken(token: string, dict: PronDict): string {
  return token
    .split('')
    .map((ch) => {
      const upper = ch.toUpperCase();
      if (dict.letters[upper]) return dict.letters[upper];
      if (dict.digits[ch]) return dict.digits[ch];
      return ch;
    })
    .join(' ');
}

function lookupDictEntry(
  token: string,
  dict: PronDict,
): PronDictEntry | undefined {
  // Exact case-sensitive first
  const exactSensitive = dict.entries.find(
    (e) => e.caseSensitive && e.term === token,
  );
  if (exactSensitive) return exactSensitive;

  // Pluralized ALL-CAPS acronym (e.g., APIs, CRMs)
  const pluralMatch = /^([A-Z]{2,6})s$/.exec(token);
  if (pluralMatch) {
    const base = pluralMatch[1]!;
    const baseEntry = dict.entries.find((e) => e.term === base);
    if (baseEntry) return baseEntry;
  }

  // Case-insensitive match
  const lower = token.toLowerCase();
  return dict.entries.find(
    (e) => !e.caseSensitive && e.term.toLowerCase() === lower,
  );
}

function normalizeUrlOrEmailSegment(
  seg: string,
  dict: PronDict,
  isEmailLocal: boolean,
): string {
  const dictHit = lookupDictEntry(seg, dict);
  if (dictHit) return dictHit.spoken;

  const lower = seg.toLowerCase();
  if (isEmailLocal && EMAIL_LOCAL_FALLBACK[lower]) {
    return EMAIL_LOCAL_FALLBACK[lower]!;
  }
  if (COMMON_DOMAIN_TLDS[lower]) {
    return COMMON_DOMAIN_TLDS[lower]!;
  }
  if (/^\d+$/.test(seg)) {
    return numberToVietnameseWords(seg, DEFAULT_NUMBER_STYLE, dict.digits);
  }
  // Short pronounceable lowercase slug words stay readable without letter-by-letter spelling.
  if (/^[a-z]{2,8}$/.test(lower)) {
    return lower;
  }
  return spellAlphanumericToken(seg, dict);
}

function speakUrl(rawUrl: string, dict: PronDict): string {
  const stripped = rawUrl
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
  const slashParts = stripped.split('/').filter(Boolean);
  if (slashParts.length === 0) return '';

  const speakPart = (part: string, allowDomainTlds: boolean): string => {
    const dotParts = part.split('.').filter(Boolean);
    return dotParts
      .map((dp, idx) => {
        if (allowDomainTlds && idx === dotParts.length - 1 && COMMON_DOMAIN_TLDS[dp.toLowerCase()]) {
          return COMMON_DOMAIN_TLDS[dp.toLowerCase()]!;
        }
        const hyphenParts = dp.split('-').filter(Boolean);
        if (hyphenParts.length > 1) {
          return hyphenParts
            .map((hp) => normalizeUrlOrEmailSegment(hp, dict, false))
            .join(' gạch ngang ');
        }
        const underParts = dp.split('_').filter(Boolean);
        if (underParts.length > 1) {
          return underParts
            .map((up) => normalizeUrlOrEmailSegment(up, dict, false))
            .join(' gạch dưới ');
        }
        return normalizeUrlOrEmailSegment(dp, dict, false);
      })
      .join(' chấm ');
  };

  const [host, ...paths] = slashParts;
  const spokenHost = speakPart(host!, true);
  if (paths.length === 0) return spokenHost;
  const spokenPaths = paths.map((p) => speakPart(p, false)).join(' gạch chéo ');
  return `${spokenHost} gạch chéo ${spokenPaths}`;
}

function speakEmail(rawEmail: string, dict: PronDict): string {
  const [local, domain] = rawEmail.split('@');
  if (!local || !domain) return rawEmail;
  const localSpoken = local
    .split('.')
    .filter(Boolean)
    .map((p) => normalizeUrlOrEmailSegment(p, dict, true))
    .join(' chấm ');
  const domainSpoken = speakUrl(domain, dict);
  return `${localSpoken} a còng ${domainSpoken}`;
}

function isMostlyUppercaseSentence(text: string): boolean {
  let letters = 0;
  let upper = 0;
  for (const ch of text) {
    if (/\p{L}/u.test(ch)) {
      letters++;
      if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) {
        upper++;
      }
    }
  }
  return letters >= 6 && upper / letters >= 0.7;
}

/**
 * Pure deterministic Vietnamese text normalizer preparing natural spoken text
 * for TTS engines while preserving original display tokens and word counts.
 */
export function normalizeVi(
  text: string,
  ctx: NormalizeViContext = {},
): NormalizeViResult {
  const baseDict = ctx.dict ?? loadBuiltInPronDict();
  const dict = mergePronDict(baseDict, ctx.globalOverrides, ctx.projectOverrides);
  const style: NumberStyleOptions = {
    ...DEFAULT_NUMBER_STYLE,
    ...ctx.numberStyle,
  };
  const trace: NormalizeTraceItem[] = [];
  const unresolved: UnresolvedTerm[] = [];

  // Step 1: Unicode NFC, normalize smart quotes/dashes/ellipsis/spaces, strip decorative symbols.
  let working = text
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/[★☆✓✔➜➤•▪▫◆◇►▶]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!working) {
    return { spokenText: '', displayTokens: [], spokenWordCounts: [], unresolved: [], trace: [] };
  }

  const displayTokens = working.split(/\s+/).filter(Boolean);

  // Step 5.3 context check: ALL-CAPS sentence (>= 70% uppercase letters)
  const mostlyCaps = isMostlyUppercaseSentence(working);
  if (mostlyCaps) {
    const before = working;
    working = working.toLowerCase();
    trace.push({ from: before, to: working, rule: 'context-uppercase-sentence' });
  }

  // Protected placeholders using PUA codepoints (\uE010..\uE019) so neither \d nor \p{L} matches them.
  const encodePuaIdx = (n: number): string =>
    String(n)
      .split('')
      .map((d) => String.fromCharCode(0xe010 + Number(d)))
      .join('');
  const decodePuaIdx = (s: string): number =>
    Number(
      s
        .split('')
        .map((c) => String(c.charCodeAt(0) - 0xe010))
        .join(''),
    );

  const protectedChunks: string[] = [];
  const stash = (spoken: string, from: string, rule: string): string => {
    const idx = protectedChunks.length;
    protectedChunks.push(spoken);
    trace.push({ from, to: spoken, rule });
    return ` \uE000${encodePuaIdx(idx)}\uE001 `;
  };

  // Step 3: URLs and Emails
  working = working.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    (m) => stash(speakEmail(m, dict), m, 'email'),
  );
  working = working.replace(
    /(?:https?:\/\/|www\.)[^\s,;!?)]+/gi,
    (m) => stash(speakUrl(m, dict), m, 'url'),
  );

  // Step 4: Phone numbers (+84, 1800/1900 xxxx, 9-11 digits)
  working = working.replace(
    /(?<!\d)(?:\+84[\s.-]?(?:\d[\s.-]?){8,10}|(?:1800|1900)(?:[\s.-]?\d){4,6}|0(?:3|5|7|8|9)\d(?:[\s.-]?\d){7,8})(?!\d)/g,
    (m) => {
      const hasPlus84 = m.trim().startsWith('+84');
      const digitsOnly = m.replace(/\D/g, '');
      const spoken = hasPlus84
        ? `cộng tám mươi tư ${readDigitsIndividually(digitsOnly.slice(2), dict.digits)}`
        : readDigitsIndividually(digitsOnly, dict.digits);
      return stash(spoken, m, 'phone');
    },
  );

  // Step 5: Currency (3.990.000đ / ₫ / VND / đồng, $99, 99k, 1,5 triệu, 1tr5, 2 tỷ)
  working = working.replace(
    /(?:\$|USD\s*)(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\b/gi,
    (m, num) => stash(`${readNumericValueVi(num, style, dict.digits)} đô la`, m, 'currency-usd'),
  );
  working = working.replace(
    /\b(\d+)\s*tr\s*(\d)\b/gi,
    (m, major, minor) => {
      const majorWords = numberToVietnameseWords(major, style, dict.digits);
      const minorWord = minor === '5' ? 'rưỡi' : (dict.digits[minor] ?? minor);
      return stash(`${majorWords} triệu ${minorWord}`, m, 'currency-tr-short');
    },
  );
  working = working.replace(
    /(?<![\p{L}\d])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(?:triệu|tỷ)(?![\p{L}\d])/giu,
    (m, num) => {
      const unit = /tỷ/i.test(m) ? 'tỷ' : 'triệu';
      return stash(`${readNumericValueVi(num, style, dict.digits)} ${unit}`, m, 'currency-scale');
    },
  );
  working = working.replace(
    /(?<![\p{L}\d])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(?:₫|đ|vnđ|vnd|đồng)(?![\p{L}\d])/giu,
    (m, num) => stash(`${readNumericValueVi(num, style, dict.digits)} đồng`, m, 'currency-vnd'),
  );
  working = working.replace(
    /(?<![\p{L}\d])(\d{1,3}(?:[.,]\d{3})+|\d+)\s*k(?![\p{L}\d])/giu,
    (m, num) => {
      const kUnit = style.thousand === 'ngan' ? 'ngàn' : 'nghìn';
      return stash(`${readNumericValueVi(num, style, dict.digits)} ${kUnit}`, m, 'currency-k');
    },
  );

  // Step 7a: Dates & Times before generic numbers/units (30/11/2026, 30/11, 11/2026, 24/7, 8h-17h, 8h30, 20h, 8:30)
  working = working.replace(/\b24\/7\b/g, (m) => stash('hai mươi tư trên bảy', m, 'time-24-7'));
  working = working.replace(
    /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g,
    (m, d, mo, y) =>
      stash(
        `ngày ${numberToVietnameseWords(d, style, dict.digits)} tháng ${numberToVietnameseWords(mo, style, dict.digits)} năm ${numberToVietnameseWords(y, style, dict.digits)}`,
        m,
        'date-dmy',
      ),
  );
  working = working.replace(
    /\b(\d{1,2})\/(\d{4})\b/g,
    (m, mo, y) =>
      stash(
        `tháng ${numberToVietnameseWords(mo, style, dict.digits)} năm ${numberToVietnameseWords(y, style, dict.digits)}`,
        m,
        'date-my',
      ),
  );
  working = working.replace(
    /\b(\d{1,2})\/(\d{1,2})\b/g,
    (m, d, mo) =>
      stash(
        `ngày ${numberToVietnameseWords(d, style, dict.digits)} tháng ${numberToVietnameseWords(mo, style, dict.digits)}`,
        m,
        'date-dm',
      ),
  );
  working = working.replace(
    /\b(\d{1,2})h\s*-\s*(\d{1,2})h\b/gi,
    (m, h1, h2) =>
      stash(
        `từ ${numberToVietnameseWords(h1, style, dict.digits)} giờ đến ${numberToVietnameseWords(h2, style, dict.digits)} giờ`,
        m,
        'time-range',
      ),
  );
  working = working.replace(
    /\b(\d{1,2})(?:h|:)(\d{2})\b/gi,
    (m, h, min) => {
      const minSpoken =
        min === '00'
          ? ''
          : min.startsWith('0')
            ? ` không ${dict.digits[min[1]!]}`
            : ` ${numberToVietnameseWords(min, style, dict.digits)}`;
      return stash(`${numberToVietnameseWords(h, style, dict.digits)} giờ${minSpoken}`, m, 'time-hm');
    },
  );
  working = working.replace(
    /(?<![\p{L}\d])(\d{1,2})h(?![\p{L}\d])/giu,
    (m, h) => stash(`${numberToVietnameseWords(h, style, dict.digits)} giờ`, m, 'time-h'),
  );

  // Step 6: Dimensions (30x40 cm), Percentages, and Units from vi-units.json
  const sortedUnits = [...dict.units].sort((a, b) => b.symbol.length - a.symbol.length);
  const unitAlt = sortedUnits
    .map((u) => u.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  if (unitAlt) {
    const dimRegex = new RegExp(
      `(?<![\\p{L}\\d])(\\d+(?:[.,]\\d+)?)\\s*[x×]\\s*(\\d+(?:[.,]\\d+)?)\\s*(${unitAlt})(?![\\p{L}\\d])`,
      'gu',
    );
    working = working.replace(dimRegex, (m, a, b, sym) => {
      const unitEntry = sortedUnits.find((u) => u.symbol.toLowerCase() === sym.toLowerCase());
      const spokenUnit = unitEntry?.spoken ?? sym;
      return stash(
        `${readNumericValueVi(a, style, dict.digits)} nhân ${readNumericValueVi(b, style, dict.digits)} ${spokenUnit}`,
        m,
        'dimension-unit',
      );
    });

    const numUnitRegex = new RegExp(
      `(?<![\\p{L}\\d])(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d{1,4})?)\\s*(${unitAlt})(?![\\p{L}\\d])`,
      'gu',
    );
    working = working.replace(numUnitRegex, (m, num, sym) => {
      const unitEntry = sortedUnits.find((u) => u.symbol === sym) ??
        sortedUnits.find((u) => u.symbol.toLowerCase() === sym.toLowerCase());
      if (!unitEntry) return m;
      return stash(
        `${readNumericValueVi(num, style, dict.digits)} ${unitEntry.spoken}`,
        m,
        'unit',
      );
    });
  }

  // Step 5.4: Big-O complexity notations in CS/IT narration (e.g. Big-O, O(1), O(log n), O(n log n), O(n^2), O log n)
  working = working.replace(
    /\bBig[\s-]*O\b/gi,
    (m) => {
      const override = lookupDictEntry(m, dict);
      // Guard against invalid Vietnamese "-ic" syllable (e.g. "bíc" -> sea-g2p spells out "bí-sê").
      const spoken =
        override?.spoken && !/[iíìỉĩị]c\b/i.test(override.spoken)
          ? override.spoken
          : 'bích ô';
      return stash(spoken, m, 'big-o');
    },
  );
  working = working.replace(
    /\bO\(\s*1\s*\)/g,
    (m) => stash('ô một', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*([nN])\s*log\s*\1\s*\)|\bO\s+([nN])\s+log\s+\2\b/g,
    (m) => stash('ô en lốc en', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*log\s*[nN]\s*\)|\bO\s+log\s+[nN]\b/g,
    (m) => stash('ô lốc en', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[nN]\s*(?:\^\s*2|²)\s*\)|\bO\s+[nN]\s*(?:\^\s*2|²)\b/g,
    (m) => stash('ô en bình phương', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[nN]\s*(?:\^\s*3|³)\s*\)|\bO\s+[nN]\s*(?:\^\s*3|³)\b/g,
    (m) => stash('ô en lập phương', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*2\s*\^\s*[nN]\s*\)/g,
    (m) => stash('ô hai mũ en', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*\(\s*[vV]\s*\+\s*[eE]\s*\)\s*log\s*[vV]\s*\)/g,
    (m) => stash('ô vi cộng i lốc vi', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[vV]\s*\+\s*[eE]\s*log\s*[vV]\s*\)/g,
    (m) => stash('ô vi cộng i lốc vi', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[eE]\s*log\s*[vV]\s*\)/g,
    (m) => stash('ô i lốc vi', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[vV]\s*log\s*[vV]\s*\)/g,
    (m) => stash('ô vi lốc vi', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[vV]\s*(?:\^\s*2|²)\s*\)/g,
    (m) => stash('ô vi bình phương', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[vV]\s*\+\s*[eE]\s*\)/g,
    (m) => stash('ô vi cộng i', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[vV]\s*\)/g,
    (m) => stash('ô vi', m, 'big-o'),
  );
  working = working.replace(
    /\bO\(\s*[nN]\s*\)/g,
    (m) => stash('ô en', m, 'big-o'),
  );

  // Step 5.5 context: room/floor/ordinal numbers ("phòng 302", "thứ 2", "lần 1", "số 1", "Top 10")
  working = working.replace(
    /(?<![\p{L}\d])(phòng)\s+(\d{2,4})(?![\p{L}\d])/giu,
    (m, prefix, digits) =>
      stash(`${prefix.toLowerCase()} ${readDigitsIndividually(digits, dict.digits)}`, m, 'context-room'),
  );
  working = working.replace(
    /(?<![\p{L}\d])(thứ|lần|số|tầng)\s+(\d+)(?![\p{L}\d])/giu,
    (m, prefix, num) =>
      stash(
        `${prefix.toLowerCase()} ${numberToVietnameseWords(num, style, dict.digits)}`,
        m,
        'context-ordinal',
      ),
  );
  working = working.replace(
    /(?<![\p{L}\d])(top)\s+(\d+)(?![\p{L}\d])/giu,
    (m, _top, num) =>
      stash(`tốp ${numberToVietnameseWords(num, style, dict.digits)}`, m, 'context-top'),
  );

  // Step 9a: Multi-word dictionary phrases (longest-first) BEFORE single-token / number pass
  const multiWordEntries = dict.entries
    .filter((e) => /[\s&/-]/.test(e.term))
    .sort((a, b) => b.term.length - a.term.length);

  for (const entry of multiWordEntries) {
    const escaped = entry.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const flags = entry.caseSensitive ? 'gu' : 'giu';
    const re = new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, flags);
    working = working.replace(re, (m) => stash(entry.spoken, m, 'dict-phrase'));
  }

  // Step 6.5: Alphanumeric product codes / tokens like 4G, 5G, H2O, A12-B (after dict phrases like B2B)
  working = working.replace(
    /\b([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)\b/g,
    (m) => {
      const hit = lookupDictEntry(m, dict);
      if (hit) return stash(hit.spoken, m, 'dict-hyphen');
      if (/\d/.test(m) && /[A-Za-z]/.test(m)) {
        const spoken = m
          .split('-')
          .map((seg) => spellAlphanumericToken(seg, dict))
          .join(' ');
        return stash(spoken, m, 'code-hyphen');
      }
      return m;
    },
  );

  // Step 8: Remaining standalone numbers (ranges, decimals, integers)
  working = working.replace(
    /\b(\d+)\s*-\s*(\d+)\b/g,
    (m, a, b) =>
      stash(
        `${numberToVietnameseWords(a, style, dict.digits)} đến ${numberToVietnameseWords(b, style, dict.digits)}`,
        m,
        'number-range',
      ),
  );
  working = working.replace(
    /\b(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,4})?)\b/g,
    (m) => stash(readNumericValueVi(m, style, dict.digits), m, 'number'),
  );

  // Step 9b + Step 10: Single tokens (dict lookup, alphanumeric tokens like 4G/H2O, uppercase acronyms, unknown mixed-case words)
  const rawParts = working.split(/\s+/).filter(Boolean);
  const resolvedParts: string[] = [];
  let tokenIndex = 0;

  for (const part of rawParts) {
    const stashMatch = /^\uE000([\uE010-\uE019]+)\uE001$/.exec(part);
    if (stashMatch) {
      resolvedParts.push(protectedChunks[decodePuaIdx(stashMatch[1]!)] ?? '');
      continue;
    }

    const punctMatch = /^([("'[{<«]*)(.*?)([)"'\]}>».,!?;:…]*)$/.exec(part);
    const leading = punctMatch?.[1] ?? '';
    const core = punctMatch?.[2] ?? part;
    const trailing = punctMatch?.[3] ?? '';

    if (!core) {
      if (part === '...' || part === ',') resolvedParts.push(part);
      continue;
    }

    // Handle hashtags (#tag)
    if (core.startsWith('#') && core.length > 1) {
      const tagBody = core.slice(1);
      if (ctx.hashtagMode === 'strip') continue;
      resolvedParts.push(`hát-tách ${tagBody}`);
      tokenIndex++;
      continue;
    }

    // Handle remaining symbols (&, +, /)
    if (core === '&') {
      resolvedParts.push('và');
      continue;
    }
    if (core === '+') {
      resolvedParts.push('cộng');
      continue;
    }
    if (core.includes('/') && !core.includes('\uE000')) {
      const slashSubs = core.split('/').filter(Boolean);
      if (slashSubs.length === 2) {
        const aHit = lookupDictEntry(slashSubs[0]!, dict);
        const bHit = lookupDictEntry(slashSubs[1]!, dict);
        if (aHit && bHit) {
          resolvedParts.push(`${aHit.spoken} ${bHit.spoken}`);
          tokenIndex++;
          continue;
        }
        resolvedParts.push(`${slashSubs[0]} hoặc ${slashSubs[1]}`);
        tokenIndex++;
        continue;
      }
    }

    // Direct dictionary lookup
    const dictEntry = lookupDictEntry(core, dict);
    if (dictEntry) {
      trace.push({ from: core, to: dictEntry.spoken, rule: 'dict-acronym' });
      const keepTrailing = trailing === ',' || trailing === '.' || trailing === '?' ? trailing : '';
      resolvedParts.push(`${leading}${dictEntry.spoken}${keepTrailing}`);
      tokenIndex++;
      continue;
    }

    // Alphanumeric short codes like 4G, 5G, H2O
    if (/^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9]{2,8}$/.test(core)) {
      const spoken = spellAlphanumericToken(core, dict);
      trace.push({ from: core, to: spoken, rule: 'alphanumeric-spell' });
      resolvedParts.push(`${leading}${spoken}${trailing === ',' ? ',' : ''}`);
      tokenIndex++;
      continue;
    }

    // Unknown ALL-CAPS 2-5 ASCII acronym -> spell out + mark unresolved guess
    if (/^[A-Z]{2,5}$/.test(core) && !isLikelyVietnameseWord(core)) {
      const spoken = spellAlphanumericToken(core, dict);
      trace.push({ from: core, to: spoken, rule: 'guessed-acronym' });
      unresolved.push({ term: core, index: tokenIndex, kind: 'guessed_acronym' });
      resolvedParts.push(`${leading}${spoken}${trailing === ',' ? ',' : ''}`);
      tokenIndex++;
      continue;
    }

    // Mixed-case or ASCII English-looking word not in Vietnamese lexicon -> mark unresolved (do not guess)
    if (
      /^[A-Za-z][A-Za-z'-]{1,}$/.test(core) &&
      !isLikelyVietnameseWord(stripVietnameseTones(core)) &&
      // Capitalized first word of sentence that IS a Vietnamese word already passed isLikelyVietnameseWord above.
      !/^(?:chúng|người|tất|mọi|giá|giảm|bảo|máy|tải|ưu|đãi|hôm|nay)$/i.test(core)
    ) {
      // Only flag non-Vietnamese words; keep original token for reviewer confirmation.
      unresolved.push({ term: core, index: tokenIndex, kind: 'unknown_word' });
    }

    const keepTrailing = trailing === ',' || trailing === '?' ? trailing : '';
    resolvedParts.push(`${leading}${core}${keepTrailing}`);
    tokenIndex++;
  }

  // Step 11 & 12: Merge, restore any nested stash markers, collapse spaces, and compute word counts.
  let merged = resolvedParts.join(' ');
  merged = merged.replace(/\uE000([\uE010-\uE019]+)\uE001/g, (_, idxStr) => protectedChunks[decodePuaIdx(idxStr)] ?? '');
  merged = merged
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\.\.\./g, '…')
    .replace(/\s+/g, ' ')
    .trim();

  // Approximate per-displayToken spoken word counts for karaoke word alignment.
  const totalSpokenWords = merged.split(/\s+/).filter(Boolean).length;
  const spokenWordCounts = displayTokens.map((tok) => {
    const cleanTok = tok.replace(/^[("'[{<]+|[)"'\]}>.,!?;:]+$/g, '');
    const hit = lookupDictEntry(cleanTok, dict);
    if (hit) {
      return Math.max(1, hit.spoken.split(/\s+/).filter(Boolean).length);
    }
    if (/\d/.test(cleanTok)) {
      return 2;
    }
    return 1;
  });

  if (displayTokens.length > 0 && spokenWordCounts.length > 0 && totalSpokenWords > 0) {
    const sum = spokenWordCounts.reduce((a, b) => a + b, 0);
    if (sum === 0) {
      spokenWordCounts[0] = totalSpokenWords;
    }
  }

  return {
    spokenText: merged,
    displayTokens,
    spokenWordCounts,
    unresolved,
    trace,
  };
}
