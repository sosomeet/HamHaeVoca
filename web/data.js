const storageKey = 'hamhaevoca.web.v1';
const fileSizeLimit = 16 * 1024 * 1024;
const wordbookExtension = /\.(xlsx|csv|tsv|txt)$/i;

export const modes = {
  flash: ['낱말카드', '카드를 뒤집어 단어와 뜻을 확인해요.'],
  choice: ['객관식 시험', '보기에서 알맞은 답을 골라요.'],
  match: ['맞추기', '단어와 뜻을 짝지어요.'],
  writing: ['쓰기 시험', '정답을 직접 입력해요.'],
  pos: ['품사 시험', '단어에 해당하는 품사를 골라요.'],
};

export const partsOfSpeech = {
  n: '명사', pron: '대명사', v: '동사', adj: '형용사', adv: '부사',
  prep: '전치사', conj: '접속사', interj: '감탄사',
};

export function tags(word) {
  const taggedMeaning = [...word.meaning.matchAll(/\((n|pron|v|adj|adv|prep|conj|interj)\)/gi)]
    .map(match => match[1].toLowerCase());
  const categories = (word.category ?? '').toLowerCase().split(/[,/;|]+/).map(value => value.trim());
  return Object.entries(partsOfSpeech)
    .filter(([code, label]) => taggedMeaning.length
      ? taggedMeaning.includes(code)
      : categories.some(value => value === code || value === label || value === `(${code})`))
    .map(([, label]) => label);
}

export function newWord(values) {
  return { id: crypto.randomUUID(), right: 0, wrong: 0, learned: false, ...values };
}

function starter() {
  const words = [
    ['discover', '발견하다', '동사', 'Discover something new every day.'],
    ['explore', '탐험하다', '동사', 'We explored the old city.'],
    ['curious', '호기심이 많은', '형용사', 'She was curious about the world.'],
    ['habit', '습관', '명사', 'Reading is a good habit.'],
    ['steady', '꾸준한', '형용사', 'Keep a steady pace.'],
    ['journey', '여정', '명사', 'The journey starts here.'],
  ];
  return {
    folders: [],
    history: [],
    books: [{
      id: 'starter', name: '기초 영어', folder: '', favorite: false, pinned: false,
      words: words.map(([term, meaning, category, example], index) =>
        newWord({ term, meaning, category, example, day: index < 3 ? '1' : '2' })),
    }],
  };
}

export function load(fallback) {
  const raw = localStorage.getItem(storageKey);
  if (raw) {
    const data = JSON.parse(raw);
    if (Array.isArray(data.books) && Array.isArray(data.folders) && Array.isArray(data.history)) return data;
    throw new Error('저장된 단어장 형식을 읽을 수 없어요.');
  }
  return fallback ?? starter();
}

export function save(data) {
  localStorage.setItem(storageKey, JSON.stringify(data));
}

export function shuffled(values) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[other]] = [copy[other], copy[i]];
  }
  return copy;
}

export function normalizeAnswer(value) {
  return value.trim().replace(/\s+/g, ' ');
}

const normalizedKey = value => normalizeAnswer(value ?? '').toLowerCase();

export function choiceQuestions(words, direction) {
  const projected = words.map(word => ({
    word, term: shuffled([word.term, word.past, word.participle].filter(Boolean))[0], meaning: word.meaning,
  }));
  const pools = {};
  for (const [prompt, answer] of [['term', 'meaning'], ['meaning', 'term']]) {
    const groups = new Map();
    const universe = new Map();
    for (const item of projected) {
      const promptKey = normalizedKey(item[prompt]);
      const answerKey = normalizedKey(item[answer]);
      if (!groups.has(promptKey)) groups.set(promptKey, new Set());
      groups.get(promptKey).add(answerKey);
      if (!universe.has(answerKey)) universe.set(answerKey, item[answer]);
    }
    pools[prompt] = { groups, universe };
  }
  const questions = [];
  for (const item of shuffled(projected)) {
    const termCount = pools.term.groups.get(normalizedKey(item.term)).size;
    const meaningCount = pools.meaning.groups.get(normalizedKey(item.meaning)).size;
    let first = direction;
    if (direction === 'mixed') {
      first = termCount < meaningCount || (termCount === meaningCount && Math.random() < .5) ? 'term' : 'meaning';
    } else if (direction === 'term' && termCount > 1 && meaningCount === 1) first = 'meaning';
    else if (direction === 'meaning' && meaningCount > 1 && termCount === 1) first = 'term';
    for (const prompt of [first, first === 'term' ? 'meaning' : 'term']) {
      const { groups, universe } = pools[prompt];
      const accepted = groups.get(normalizedKey(item[prompt]));
      if (universe.size - accepted.size < 4) continue;
      const wrong = shuffled([...universe].filter(([key]) => !accepted.has(key))).slice(0, 4).map(([, value]) => value);
      const reverse = prompt === 'meaning';
      const answer = reverse ? item.term : item.meaning;
      questions.push({ word: item.word, reverse, prompt: item[prompt], answer, choices: shuffled([...wrong, answer]) });
      break;
    }
  }
  return questions;
}

export function matchingRounds(words) {
  const frequency = { term: new Map(), meaning: new Map() };
  const entries = words.map(word => ({ word, term: normalizedKey(word.term), meaning: normalizedKey(word.meaning) }));
  for (const item of entries) {
    for (const key of ['term', 'meaning']) frequency[key].set(item[key], (frequency[key].get(item[key]) ?? 0) + 1);
  }
  const collisions = item => frequency.term.get(item.term) + frequency.meaning.get(item.meaning);
  entries.sort((a, b) => collisions(b) - collisions(a));
  const rounds = [];
  for (const item of entries) {
    let round = rounds.find(group => group.words.length < 5 && !group.terms.has(item.term) && !group.meanings.has(item.meaning));
    if (!round) {
      round = { words: [], terms: new Set(), meanings: new Set() };
      rounds.push(round);
    }
    round.words.push(item.word);
    round.terms.add(item.term);
    round.meanings.add(item.meaning);
  }
  return shuffled(rounds.map(round => shuffled(round.words)));
}

export const wordKey = ({ term, meaning, day }) => JSON.stringify([normalizedKey(term), normalizedKey(meaning), day]);

export function mergeWords(target, incoming) {
  const exact = word => JSON.stringify([normalizedKey(word.term), normalizedKey(word.meaning)]);
  const term = word => normalizedKey(word.term);
  const group = (words, key) => {
    const groups = new Map();
    for (const word of words) {
      const id = key(word);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(word);
    }
    return groups;
  };
  const byExact = group(target, exact);
  const byTerm = group(target, term);
  const incomingTerms = group(incoming, term);
  const used = new Set();
  const matchExact = (word, sameDay) => {
    const match = byExact.get(exact(word))?.find(item => !used.has(item.id) && (!sameDay || item.day === word.day));
    if (match) used.add(match.id);
    return match;
  };
  const sameDay = incoming.map(word => matchExact(word, true));
  const exactMatches = incoming.map((word, index) => sameDay[index] ?? matchExact(word, false));
  let added = 0, updated = 0, unchanged = 0;
  const merged = incoming.map((word, index) => {
    let match = exactMatches[index];
    if (!match && incomingTerms.get(term(word)).length === 1) {
      const unused = (byTerm.get(term(word)) ?? []).filter(item => !used.has(item.id));
      if (unused.length === 1) {
        match = unused[0];
        used.add(match.id);
      }
    }
    if (!match) {
      added++;
      return word;
    }
    const fields = ['term', 'meaning', 'day', 'past', 'participle', 'category', 'example'];
    if (fields.some(field => (match[field] ?? '') !== (word[field] ?? ''))) updated++;
    else unchanged++;
    const content = Object.fromEntries(fields.map(field => [field, word[field] ?? '']));
    return { ...match, ...content };
  });
  const retained = target.filter(word => !used.has(word.id));
  target.length = 0;
  for (const word of merged.concat(retained)) target.push(word);
  return { added, updated, unchanged, retained: retained.length };
}

export async function listFolderFiles() {
  const folder = new URL('./wordbooks/', import.meta.url);
  const response = await fetch(folder, { cache: 'no-store', redirect: 'error' });
  if (!response.ok) throw new Error('단어장 폴더를 열 수 없어요.');
  const document = new DOMParser().parseFromString(await response.text(), 'text/html');
  const links = new Map();
  for (const link of document.querySelectorAll('a[href]')) {
    const url = new URL(link.getAttribute('href'), folder);
    if (url.origin !== folder.origin || !url.pathname.startsWith(folder.pathname) || url.search || url.hash) continue;
    const name = decodeURIComponent(url.pathname.slice(folder.pathname.length));
    if (name.startsWith('.') || name.startsWith('~$') || /[/\\]/.test(name) || !wordbookExtension.test(name)) continue;
    links.set(name, { url, name });
  }
  return [...links.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export async function readFolderFile(entry, previous) {
  const response = await fetch(entry.url, { cache: 'no-store', redirect: 'error' });
  if (!response.ok) throw new Error('단어장 파일을 열 수 없어요.');
  if (Number(response.headers.get('Content-Length')) > fileSizeLimit) {
    throw new Error('16MB 이하의 파일을 선택해 주세요.');
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > fileSizeLimit) throw new Error('16MB 이하의 파일을 선택해 주세요.');
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const version = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  if (version === previous) return null;
  const result = await importFile(new File([bytes], entry.name));
  if (!result.words.length) throw new Error('가져올 단어가 없어요.');
  return { version, words: result.words };
}

function readDelimited(input, delimiter, sample = false) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted && char === '"' && input[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"' && (quoted || !cell)) {
      quoted = !quoted;
    } else if (!quoted && char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (!quoted && (char === '\r' || char === '\n')) {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (char === '\r' && input[i + 1] === '\n') i++;
    } else {
      cell += char;
    }
  }
  if (quoted && !sample) throw new Error('닫히지 않은 따옴표가 있어요.');
  if (!quoted && (cell || row.length)) rows.push([...row, cell]);
  return rows;
}

export function parseText(text, extension) {
  const input = text.replace(/^\uFEFF/, '');
  const preferred = extension === 'csv' ? ',' : '\t';
  const candidates = new Set([preferred, '\t', ',', ';', '|']);
  let best = preferred, bestScore = -1;
  for (const delimiter of candidates) {
    const rows = readDelimited(input.slice(0, 16384), delimiter, true);
    const sample = rows.filter(row => row.some(cell => cell.trim())).slice(0, 12);
    const width = sample[0]?.length ?? 0;
    const score = sample.reduce((total, row) => total + (row.length < 2 ? 0 : row.length === width ? 3 : 1), 0);
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return readDelimited(input, best);
}

export function normalizeRows(rows) {
  const [header = [], ...body] = rows.map(row => Array.from(row, cell => cell?.trim() ?? ''))
    .filter(row => row.some(Boolean));
  const names = header.map(cell => cell.toLowerCase());
  const verb = (names.slice(0, 3).every(name => name === 'vocabulary') && names[3] === 'mean')
    || (['present', '현재형'].includes(names[0]) && ['past', '과거형'].includes(names[1]));
  const hasHeader = verb || ['vocabulary', 'word', 'term', '단어', '표제어'].includes(names[0])
    || ['mean', 'meaning', '뜻', '의미'].includes(names[1]);
  const exampleColumn = names.findIndex(cell => ['example', '예문'].includes(cell));
  const words = [], preview = [], seen = new Set();
  let invalid = 0, duplicate = 0;
  for (const row of hasHeader ? body : [header, ...body]) {
    if (!row.length) continue;
    const term = row[0] ?? '';
    const meaning = row[verb ? 3 : 1] ?? '';
    const past = verb ? row[1] ?? '' : '';
    const participle = verb ? row[2] ?? '' : '';
    const day = (row[verb ? 4 : 2] ?? '').replace(/^day\s*/i, '').replace(/^(\d+)\.0+$/, '$1');
    const category = row[verb ? 5 : 3] ?? '';
    const example = row[exampleColumn >= 0 ? exampleColumn : verb ? 6 : 4] ?? '';
    const values = { term, meaning, day, category, example, past, participle };
    if (!term || !meaning || (verb && (!past || !participle))) {
      invalid++;
      preview.push({ ...values, status: !term || !meaning ? 'missing' : 'forms' });
      continue;
    }
    const key = wordKey(values);
    if (seen.has(key)) {
      duplicate++;
      preview.push({ ...values, status: 'duplicate' });
      continue;
    }
    seen.add(key);
    const word = newWord(values);
    words.push(word);
    preview.push(word);
  }
  return { words, preview, invalid, duplicate };
}

async function workbookRows(buffer) {
  const zip = new DataView(buffer);
  const endSignature = 0x06054b50;
  let end = zip.byteLength - 22;
  while (end >= Math.max(0, zip.byteLength - 65557) && zip.getUint32(end, true) !== endSignature) end--;
  if (end < Math.max(0, zip.byteLength - 65557)) throw new Error('Excel 파일을 열 수 없어요.');

  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = zip.getUint32(end + 16, true);
  for (let i = 0; i < zip.getUint16(end + 10, true); i++) {
    if (zip.getUint32(offset, true) !== 0x02014b50) throw new Error('Excel 파일이 손상되었어요.');
    const nameLength = zip.getUint16(offset + 28, true);
    const name = decoder.decode(new Uint8Array(buffer, offset + 46, nameLength));
    entries.set(name, {
      method: zip.getUint16(offset + 10, true),
      size: zip.getUint32(offset + 20, true),
      expanded: zip.getUint32(offset + 24, true),
      start: zip.getUint32(offset + 42, true),
    });
    offset += 46 + nameLength + zip.getUint16(offset + 30, true) + zip.getUint16(offset + 32, true);
  }

  async function xml(name) {
    const entry = entries.get(name);
    if (!entry) throw new Error('Excel 통합 문서에서 필요한 시트를 찾지 못했어요.');
    if (entry.expanded > 32 * 1024 * 1024) throw new Error('Excel 시트가 너무 커요.');
    const { start, size, method } = entry;
    if (zip.getUint32(start, true) !== 0x04034b50) throw new Error('Excel 파일이 손상되었어요.');
    const dataOffset = start + 30 + zip.getUint16(start + 26, true) + zip.getUint16(start + 28, true);
    const bytes = new Uint8Array(buffer, dataOffset, size);
    let content;
    if (method === 0) content = decoder.decode(bytes);
    else if (method === 8) {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let sizeRead = 0;
      const chunks = [];
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sizeRead += value.byteLength;
        if (sizeRead > entry.expanded) {
          await reader.cancel();
          throw new Error('Excel 파일이 손상되었어요.');
        }
        chunks.push(value);
      }
      content = await new Blob(chunks).text();
    } else throw new Error('지원하지 않는 Excel 압축 형식이에요.');
    const document = new DOMParser().parseFromString(content, 'application/xml');
    if (document.querySelector('parsererror')) throw new Error('Excel 시트 형식이 올바르지 않아요.');
    return document;
  }

  const workbook = await xml('xl/workbook.xml');
  const sheet = workbook.getElementsByTagNameNS('*', 'sheet')[0];
  if (!sheet) throw new Error('Excel 파일에 시트가 없어요.');
  const relationshipId = [...sheet.attributes].find(attribute => attribute.localName === 'id')?.value;
  const relationships = await xml('xl/_rels/workbook.xml.rels');
  const relationship = [...relationships.getElementsByTagNameNS('*', 'Relationship')]
    .find(item => item.getAttribute('Id') === relationshipId);
  const target = relationship?.getAttribute('Target');
  if (!target) throw new Error('첫 번째 Excel 시트를 찾지 못했어요.');
  const sheetPath = new URL(target, 'https://workbook.invalid/xl/workbook.xml').pathname.slice(1);
  const worksheet = await xml(sheetPath);
  const textOf = element => [...element.getElementsByTagNameNS('*', 't')].map(node => node.textContent).join('');
  const stringsPath = [...relationships.getElementsByTagNameNS('*', 'Relationship')]
    .find(item => item.getAttribute('Type')?.endsWith('/sharedStrings'))?.getAttribute('Target');
  const strings = stringsPath
    ? [...(await xml(new URL(stringsPath, 'https://workbook.invalid/xl/workbook.xml').pathname.slice(1)))
      .getElementsByTagNameNS('*', 'si')].map(textOf)
    : [];

  return [...worksheet.getElementsByTagNameNS('*', 'row')].map(row => {
    const cells = [];
    for (const cell of row.getElementsByTagNameNS('*', 'c')) {
      const ref = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      const column = ref
        ? [...ref].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0) - 1
        : cells.length;
      if (column > 6) continue;
      const type = cell.getAttribute('t');
      const value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
      cells[column] = type === 's' ? strings[Number(value)] ?? '' : type === 'inlineStr' ? textOf(cell) : value;
    }
    return cells;
  });
}

export async function importFile(file) {
  if (file.size > fileSizeLimit) throw new Error('16MB 이하의 파일을 선택해 주세요.');
  const extension = file.name.split('.').pop().toLowerCase();
  if (extension === 'xlsx') return normalizeRows(await workbookRows(await file.arrayBuffer()));
  if (!['csv', 'tsv', 'txt'].includes(extension)) throw new Error('XLSX, CSV, TSV, TXT 파일을 선택해 주세요.');
  return normalizeRows(parseText(await file.text(), extension));
}
