import { importFile, load, modes, newWord, normalizeAnswer, partsOfSpeech, save, shuffled, tags, wordKey } from './data.js';

const main = document.querySelector('main');
const dialog = document.querySelector('dialog');
const notice = document.querySelector('#notice');
let data;
let study = null;
let folder = 'all';
let bookSearch = '';
let bookSort = 'new';
let wordSearch = '';
let wordFilter = 'all';
let selectedBook = '';
let noticeTimer;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const button = (label, action, style = '', value = '') =>
  `<button type="button" class="button ${style}" data-action="${action}" data-value="${escape(value)}">${label}</button>`;
const field = (name, label, value = '', extra = '') =>
  `<label>${label}<input name="${name}" value="${escape(value)}" ${extra}></label>`;
const option = (value, label, current) =>
  `<option value="${escape(value)}"${value === current ? ' selected' : ''}>${escape(label)}</option>`;
const countLearned = book => book.words.filter(word => word.learned).length;
const getBook = id => data.books.find(book => book.id === id);
const bookUrl = book => `#book/${encodeURIComponent(book.id)}`;
const folderName = id => data.folders.find(item => item.id === id)?.name ?? '기본';
const modesFor = book => Object.entries(modes).filter(([mode]) =>
  mode !== 'pos' || book.words.some(word => tags(word).length));
const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v17H7.5A2.5 2.5 0 0 1 5 17.5Zm0 12A2.5 2.5 0 0 1 7.5 15H19M9 7h6m-6 4h4"/></svg>';

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4200);
}

function commit(update) {
  const next = structuredClone(data);
  update(next);
  save(next);
  data = next;
}

function card(book) {
  const learned = countLearned(book);
  return `<article class="book-card">
    <div class="card-top"><span class="book-icon">${icon}</span>
      <button class="favorite" data-action="favorite" data-value="${escape(book.id)}" aria-label="${escape(book.name)} 즐겨찾기" aria-pressed="${Boolean(book.favorite)}">${book.favorite ? '★' : '☆'}</button>
    </div>
    <a href="${bookUrl(book)}"><h3>${book.pinned ? '<span aria-label="상단 고정">•</span> ' : ''}${escape(book.name)}</h3><p class="muted">${escape(folderName(book.folder))} · 단어 ${book.words.length}개</p></a>
    <progress max="${book.words.length || 1}" value="${learned}" aria-label="암기한 단어"></progress>
    <small>${learned}개 암기</small>
  </article>`;
}

function empty(text, actions = '') {
  return `<div class="panel empty"><p class="muted">${text}</p>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}

function heading(title, description = '', actions = '') {
  return `<div class="page-title"><div><h1>${escape(title)}</h1>${description ? `<p class="muted">${escape(description)}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}

function home() {
  const recent = data.books.find(book => book.words.length);
  const allWords = data.books.reduce((sum, book) => sum + book.words.length, 0);
  const learned = data.books.reduce((sum, book) => sum + countLearned(book), 0);
  return `<section class="hero" aria-labelledby="hero-title">
    <div><h1 id="hero-title">매일 조금씩,<br>단어가 내 것이 돼요</h1>
      <p>나만의 단어장을 만들고 낱말카드와 시험으로 익혀보세요.</p>
      <div class="actions">${recent ? button('학습 시작하기', 'quick-study', 'primary', recent.id) : button('단어장 만들기', 'new-book', 'primary')}
        ${button('파일 가져오기', 'import', 'light')}
      </div>
    </div>
    <div class="hero-art" aria-hidden="true"><div class="art-layer"></div><div class="art-card"><i></i><strong>discover</strong><span>발견하다</span></div></div>
  </section>
  <section class="metrics" aria-label="나의 학습 현황">
    <div class="metric"><span>내 단어장</span><strong>${data.books.length}개</strong></div>
    <div class="metric"><span>전체 단어</span><strong>${allWords}개</strong></div>
    <div class="metric"><span>암기한 단어</span><strong>${learned}개</strong></div>
  </section>
  <section class="section" aria-labelledby="recent-title">
    <div class="section-title"><h2 id="recent-title">내 단어장</h2><a class="button light" href="#books">전체 보기</a></div>
    ${data.books.length ? `<div class="book-grid">${[...data.books].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 3).map(card).join('')}</div>` : empty('첫 단어장을 만들어 보세요.')}
  </section>`;
}

function visibleBooks(id) {
  if (id === 'all') return data.books;
  if (id === 'favorites') return data.books.filter(book => book.favorite);
  return data.books.filter(book => book.folder === id);
}

function libraryResults() {
  const search = bookSearch.trim().toLowerCase();
  const books = visibleBooks(folder).filter(book => book.name.toLowerCase().includes(search));
  const byName = (a, b) => a.name.localeCompare(b.name, 'ko');
  books.sort((a, b) => Number(b.pinned) - Number(a.pinned)
    || (a.pinned && b.pinned ? (a.pinnedAt ?? 0) - (b.pinnedAt ?? 0) : 0)
    || (bookSort === 'name' ? byName(a, b) : bookSort === 'reverse' ? byName(b, a) : 0));
  return books.length ? `<div class="book-grid">${books.map(card).join('')}</div>` : empty('표시할 단어장이 없어요.');
}

function library() {
  const folders = [{ id: 'all', name: '모든 단어장' }, { id: '', name: '기본' },
    { id: 'favorites', name: '즐겨찾기' }, ...data.folders];
  return `${heading('단어장', '', button('파일 가져오기', 'import', 'light'))}
    <div class="library-layout">
      <aside class="panel"><h2>폴더</h2><div class="folder-list">
        ${folders.map(item => `<button data-action="folder" data-value="${escape(item.id)}" aria-pressed="${folder === item.id}"><span>${escape(item.name)}</span><small>${visibleBooks(item.id).length}</small></button>`).join('')}
      </div><div class="actions">${button('폴더 추가', 'new-folder')}
        ${data.folders.some(item => item.id === folder) ? button('폴더 관리', 'edit-folder', '', folder) : ''}</div></aside>
      <section aria-label="단어장 목록"><div class="toolbar">
        <input type="search" aria-label="단어장 검색" id="book-search" placeholder="단어장 검색" value="${escape(bookSearch)}">
        <select id="book-sort" aria-label="단어장 정렬">
          ${option('new', '최근에 만든 순', bookSort)}${option('name', '이름순', bookSort)}${option('reverse', '이름 역순', bookSort)}
        </select>
      </div><div id="book-results">${libraryResults()}</div></section>
    </div>`;
}

function wordResults(book) {
  const query = wordSearch.trim().toLowerCase();
  const words = book.words.filter(word =>
    [word.term, word.meaning, word.day, word.category, word.past, word.participle]
      .some(value => value?.toLowerCase().includes(query))
    && (wordFilter !== 'wrong' || word.wrong > 0)
    && (wordFilter !== 'learned' || word.learned)
    && (wordFilter !== 'unlearned' || !word.learned));
  return words.length ? words.map(word => `<article class="row">
      <div><h3>${escape(word.term)}</h3><p>${escape(word.meaning)}</p>
        ${word.past ? `<p class="muted">${escape(word.past)} · ${escape(word.participle)}</p>` : ''}
        ${word.example ? `<p class="muted">${escape(word.example)}</p>` : ''}
        <p>${word.day ? `<span class="tag">Day ${escape(word.day)}</span> ` : ''}${word.category ? `<span class="tag">${escape(word.category)}</span> ` : ''}
          <span class="tag ${word.wrong ? 'wrong' : ''}">오답 ${word.wrong}회</span></p>
      </div>
      <div class="actions">${button(word.learned ? '암기 완료' : '미암기', 'learned', word.learned ? 'primary' : '', word.id)}${button('편집', 'edit-word', '', word.id)}</div>
    </article>`).join('') : '<p class="muted empty">표시할 단어가 없어요.</p>';
}

function detail(book) {
  return `${heading(book.name, `${folderName(book.folder)} · 단어 ${book.words.length}개 · ${countLearned(book)}개 암기`,
    `<a class="button light" href="#books">목록</a>${button('단어장 설정', 'edit-book', 'light', book.id)}${button('단어 추가', 'new-word', 'primary')}`)}
    <div class="detail-layout">
      <section class="panel" aria-label="단어 목록"><div class="toolbar">
        <input type="search" id="word-search" aria-label="단어 검색" placeholder="단어, 뜻, Day, 분류 검색" value="${escape(wordSearch)}">
        <select aria-label="암기 상태 필터" id="word-filter">
          ${option('all', '전체 단어', wordFilter)}${option('wrong', '오답 단어', wordFilter)}${option('unlearned', '미암기', wordFilter)}${option('learned', '암기 완료', wordFilter)}
        </select>
      </div><div id="word-results">${wordResults(book)}</div></section>
      <aside class="stack"><section class="panel"><h2>학습하기</h2>
        <div class="mode-grid">${modesFor(book).map(([mode, [name, desc]]) =>
          `<button type="button" class="mode" data-action="setup" data-value="${mode}" ${book.words.length ? '' : 'disabled'}>${name}<small>${desc}</small></button>`).join('')}</div>
      </section><section class="panel"><h3>엑셀 단어장 업데이트</h3><p class="muted">파일에서 단어를 추가하거나 기존 단어의 예문과 분류를 갱신하세요.</p>
        <div class="actions">${button('파일 가져오기', 'import', '', book.id)}</div>
      </section></aside>
    </div>`;
}

function history() {
  return `${heading('학습 기록', '완료한 학습과 시험 결과를 확인하세요.')}
    ${data.history.length ? `<div class="panel">${data.history.map(record => `<article class="row">
      <div><h3>${escape(record.bookName)}</h3><p class="muted">${modes[record.mode][0]} · ${new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(record.date)}</p></div>
      <div class="actions"><span class="tag">${record.correct} / ${record.total}</span>${button('결과 보기', 'result', '', record.id)}</div>
    </article>`).join('')}</div>` : empty('완료한 학습이 여기에 표시돼요.', '<a class="button primary" href="#books">단어장 열기</a>')}`;
}

function recordPanel(record) {
  return `<div class="panel stack"><h2>${record.mode === 'flash' ? '낱말카드 완료' : '학습 결과'}</h2>
    <p>${record.mode === 'flash' ? '암기한 단어' : '정답'} <strong>${record.correct} / ${record.total}</strong></p>
    ${record.mistakes.length ? `<section><h3>다시 볼 단어</h3>${record.mistakes.map(item => `<div class="row"><div><strong>${escape(item.prompt)}</strong><p>${escape(item.answer)}</p></div></div>`).join('')}</section>` : ''}
    <div class="actions">${getBook(record.bookId) ? `<a class="button primary" href="${bookUrl(getBook(record.bookId))}">단어장으로</a>` : ''}<a class="button" href="#history">학습 기록</a></div></div>`;
}

function route() {
  const parts = location.hash.slice(1).split('/');
  return { page: parts[0] || 'home', id: parts[1] ?? '' };
}

function render() {
  const { page, id } = route();
  const book = getBook(id);
  const navPage = ['book', 'study'].includes(page) ? 'books' : page === 'result' ? 'history' : page;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === navPage) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (page === 'book' && book) {
    if (selectedBook !== id) {
      selectedBook = id;
      wordSearch = '';
      wordFilter = 'all';
    }
    main.innerHTML = detail(book);
  } else if (page === 'study' && study && study.bookId === id && book) main.innerHTML = studyView(book);
  else if (page === 'result' && data.history.some(record => record.id === id)) {
    main.innerHTML = `<div class="study">${recordPanel(data.history.find(record => record.id === id))}</div>`;
  } else if (page === 'history') main.innerHTML = history();
  else if (page === 'books') main.innerHTML = library();
  else if (page === 'home') main.innerHTML = home();
  else main.innerHTML = empty('페이지를 찾을 수 없어요.', '<a class="button primary" href="#home">홈으로</a>');
}

function modal(title, markup) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>${button('닫기', 'close')}</div>${markup}`;
  if (!dialog.open) dialog.showModal();
}

function formModal(title, kind, fields, label = '저장', secondary = '') {
  modal(title, `<form class="stack" data-form="${kind}">${fields}<div class="actions dialog-actions">${secondary}<button class="button primary">${label}</button></div></form>`);
}

function folderSelect(current) {
  return `<label>폴더<select name="folder">${option('', '기본', current)}
    ${data.folders.map(item => option(item.id, item.name, current)).join('')}</select></label>`;
}

function bookEditor(book) {
  formModal(book ? '단어장 설정' : '단어장 만들기', book ? 'edit-book' : 'new-book',
    field('name', '단어장 이름', book?.name, 'required maxlength="100" autofocus')
    + folderSelect(book?.folder ?? (data.folders.some(item => item.id === folder) ? folder : ''))
    + (book ? `<input type="hidden" name="id" value="${escape(book.id)}"><label class="check"><input type="checkbox" name="favorite" ${book.favorite ? 'checked' : ''}> 즐겨찾기</label>
      <label class="check"><input type="checkbox" name="pinned" ${book.pinned ? 'checked' : ''}> 상단 고정</label>` : ''),
    book ? '저장' : '만들기', book ? button('단어장 삭제', 'delete-book', 'danger', book.id) : '');
}

function folderEditor(id) {
  const item = data.folders.find(entry => entry.id === id);
  formModal(item ? '폴더 관리' : '폴더 추가', item ? 'edit-folder' : 'new-folder',
    field('name', '폴더 이름', item?.name, 'required maxlength="80" autofocus')
    + (item ? `<input type="hidden" name="id" value="${escape(item.id)}">` : ''),
    '저장', item ? button('폴더 삭제', 'delete-folder', 'danger', item.id) : '');
}

function wordEditor(word) {
  formModal(word ? '단어 편집' : '단어 추가', word ? 'edit-word' : 'new-word',
    `<div class="form-grid">${field('term', '단어', word?.term, 'required autofocus')}${field('meaning', '뜻', word?.meaning, 'required')}
      ${field('day', 'Day', word?.day)}${field('category', '분류 / 품사', word?.category)}
      ${field('past', '과거형', word?.past)}${field('participle', '과거분사', word?.participle)}</div>
      <label>예문<textarea name="example" rows="2">${escape(word?.example)}</textarea></label>
      ${word ? `<input type="hidden" name="id" value="${escape(word.id)}">` : ''}`,
    '저장', word ? button('단어 삭제', 'delete-word', 'danger', word.id) : '');
}

function importEditor(book) {
  formModal(book ? '단어장 업데이트' : '단어장 파일 가져오기', 'import',
    (book ? `<input type="hidden" name="id" value="${escape(book.id)}">`
      : field('name', '단어장 이름', '', 'maxlength="100" placeholder="비워두면 파일 이름을 사용합니다"') + folderSelect(''))
    + `<label>단어장 파일<input type="file" name="file" accept=".xlsx,.csv,.tsv,.txt" required></label>
      <p class="muted">XLSX · CSV · TSV · TXT<br>열 순서: 단어, 뜻, Day, 분류, 예문<br>동사 변화형은 현재형, 과거형, 과거분사, 뜻, Day, 분류 순서와 헤더를 사용하세요.</p>
      <div id="import-preview" class="muted" aria-live="polite"></div>`, '가져오기');
}

function confirmDelete(kind, id) {
  const label = { 'delete-book': '단어장', 'delete-folder': '폴더', 'delete-word': '단어' }[kind];
  formModal(`${label} 삭제`, kind,
    `<p>${label}을(를) 삭제할까요?${kind === 'delete-folder' ? ' 폴더의 단어장은 기본 폴더로 이동합니다.' : ''}</p><input type="hidden" name="id" value="${escape(id)}">`, '삭제');
}

function handleDataForm(kind, values) {
  const id = values.get('id');
  const name = values.get('name')?.trim();
  const bookId = route().id;
  if (values.has('name') && !name) throw new Error('이름을 입력해 주세요.');
  if (kind === 'new-book') {
    const book = { id: crypto.randomUUID(), name, folder: values.get('folder'), favorite: false, pinned: false, words: [] };
    commit(next => next.books.unshift(book));
    location.hash = bookUrl(book);
  }
  if (kind === 'edit-book') {
    commit(next => {
      const book = next.books.find(item => item.id === id);
      const pinned = values.has('pinned');
      if (pinned && !book.pinned) book.pinnedAt = Date.now();
      Object.assign(book, { name, folder: values.get('folder'), favorite: values.has('favorite'), pinned });
    });
  }
  if (kind === 'delete-book') {
    commit(next => { next.books = next.books.filter(book => book.id !== id); });
    location.hash = '#books';
  }
  if (kind.endsWith('folder')) {
    if (name && (['기본', '즐겨찾기', '모든 단어장'].includes(name)
      || data.folders.some(item => item.id !== id && item.name === name))) throw new Error('이미 사용 중인 폴더 이름이에요.');
    if (kind === 'new-folder') {
      const item = { id: crypto.randomUUID(), name };
      commit(next => next.folders.push(item));
      folder = item.id;
    }
    if (kind === 'edit-folder') commit(next => { next.folders.find(item => item.id === id).name = name; });
    if (kind === 'delete-folder') {
      commit(next => {
        next.folders = next.folders.filter(item => item.id !== id);
        next.books.filter(book => book.folder === id).forEach(book => { book.folder = ''; });
      });
      folder = 'all';
    }
  }
  if (kind === 'new-word' || kind === 'edit-word') {
    const word = Object.fromEntries(['term', 'meaning', 'day', 'category', 'past', 'participle', 'example']
      .map(key => [key, values.get(key).trim()]));
    if (!word.term || !word.meaning) throw new Error('단어와 뜻을 입력해 주세요.');
    if (Boolean(word.past) !== Boolean(word.participle)) throw new Error('동사 변화형을 쓰려면 과거형과 과거분사를 모두 입력해 주세요.');
    commit(next => {
      const book = next.books.find(item => item.id === bookId);
      if (kind === 'new-word') book.words.push(newWord(word));
      else Object.assign(book.words.find(item => item.id === id), word);
    });
  }
  if (kind === 'delete-word') commit(next => {
    const book = next.books.find(item => item.id === bookId);
    book.words = book.words.filter(word => word.id !== id);
  });
}

let currentPreview;

async function previewImport(input) {
  const output = dialog.querySelector('#import-preview');
  const submit = dialog.querySelector('button[type="submit"], form button:not([type])');
  const file = input.files[0];
  if (!file) {
    currentPreview = null;
    output.textContent = '';
    submit.disabled = false;
    return;
  }
  submit.disabled = true;
  output.textContent = '파일을 읽는 중이에요.';
  try {
    const parsed = await importFile(file);
    if (!output.isConnected || input.files[0] !== file) return;
    currentPreview = { file, parsed };
    output.textContent = `가져올 단어 ${parsed.words.length}개 · 제외 ${parsed.invalid}개 · 중복 ${parsed.duplicate}개`;
    submit.disabled = !parsed.words.length;
  } catch (error) {
    if (!output.isConnected || input.files[0] !== file) return;
    output.textContent = error instanceof RangeError ? 'Excel 파일을 읽을 수 없어요.' : error.message;
  }
}

async function addImport(values) {
  const file = values.get('file');
  const id = values.get('id');
  const name = (values.get('name')?.trim() || file.name.replace(/\.[^.]+$/, '') || '가져온 단어장').slice(0, 100);
  const parsed = currentPreview?.file === file ? currentPreview.parsed : await importFile(file);
  if (!parsed.words.length) throw new Error('가져올 단어가 없어요.');
  let book = getBook(id);
  let added = 0, updated = 0;
  if (book) {
    commit(next => {
      const target = next.books.find(item => item.id === id);
      const previous = new Map(target.words.map(word => [wordKey(word), word]));
      for (const word of parsed.words) {
        const existing = previous.get(wordKey(word));
        if (!existing) {
          target.words.push(word);
          added++;
          continue;
        }
        for (const key of ['past', 'participle', 'category', 'example']) {
          if (word[key]) existing[key] = word[key];
        }
        updated++;
      }
    });
  } else {
    book = { id: crypto.randomUUID(), name, folder: values.get('folder'), favorite: false, pinned: false, words: parsed.words };
    commit(next => next.books.unshift(book));
    added = parsed.words.length;
  }
  location.hash = bookUrl(book);
  notify(`${added}개 추가 · ${updated}개 갱신`);
}

function setup(book, mode) {
  if (!book?.words.length) return;
  const days = [...new Set(book.words.map(word => word.day).filter(Boolean))];
  const direction = ['writing', 'choice', 'flash'].includes(mode)
    ? `<label>출제 방향<select name="direction">
      ${option('term', '단어 → 뜻', mode === 'writing' ? 'meaning' : 'term')}
      ${option('meaning', '뜻 → 단어', mode === 'writing' ? 'meaning' : 'term')}
      ${mode === 'choice' ? option('mixed', '두 방향 섞기', '') : ''}
      </select></label>` : '';
  formModal(`${modes[mode][0]} 설정`, 'study', `
    <input type="hidden" name="mode" value="${mode}"><input type="hidden" name="id" value="${escape(book.id)}">
    ${direction}<div class="form-grid">
      ${field('limit', '최대 문제 수', Math.min(20, book.words.length), 'type="number" min="1" required')}
      ${field('wrong', '최소 오답 횟수', 0, 'type="number" min="0" required')}
      ${days.length ? `<label>Day<select name="day">${option('', '전체', '')}${days.map(day => option(day, `Day ${day}`, '')).join('')}</select></label>` : ''}
      ${mode === 'match' ? field('seconds', '라운드 제한 시간(초)', 60, 'type="number" min="10" max="600" required') : ''}
    </div>`, '학습 시작');
}

function makeQuestion(word, mode, direction, pool) {
  const reverse = direction === 'meaning' || (direction === 'mixed' && Math.random() < .5);
  const term = mode === 'choice'
    ? shuffled([word.term, word.past, word.participle].filter(Boolean))[0] : word.term;
  const key = reverse ? 'term' : 'meaning';
  const correct = reverse ? term : word.meaning;
  const choices = mode === 'choice'
    ? shuffled([correct, ...shuffled([...new Set(pool.map(item => item[key]).filter(value => value !== correct))]).slice(0, 3)])
    : [];
  return {
    word, prompt: mode === 'pos' ? word.term : reverse ? word.meaning : term,
    answer: mode === 'pos' ? tags(word).join(', ') : correct, choices, reverse,
  };
}

let clockTimer;
function startStudy(values) {
  const book = getBook(values.get('id'));
  const mode = values.get('mode');
  const day = values.get('day');
  const wrong = Number(values.get('wrong'));
  const eligible = book.words.filter(word => word.wrong >= wrong && (!day || word.day === day)
    && (mode !== 'pos' || tags(word).length));
  if (!eligible.length) throw new Error('이 조건에 맞는 단어가 없어요.');
  if (mode === 'choice' && new Set(book.words.map(word => word.meaning)).size < 2
    && values.get('direction') === 'term') throw new Error('객관식 보기에는 서로 다른 뜻이 두 개 이상 필요해요.');
  if (mode === 'choice' && values.get('direction') !== 'term' && new Set(book.words.map(word => word.term)).size < 2) {
    throw new Error('객관식 보기에는 서로 다른 단어가 두 개 이상 필요해요.');
  }
  const words = shuffled(eligible).slice(0, Number(values.get('limit')));
  study = {
    bookId: book.id, mode, words, direction: values.get('direction'), index: 0, answers: [],
    stage: 0, graded: null, tagChoices: [], seconds: Number(values.get('seconds')),
    questions: words.map(word => makeQuestion(word, mode, values.get('direction'), book.words)),
    allTags: Object.values(partsOfSpeech),
  };
  if (mode === 'choice' && study.questions.some(question => question.choices.length < 2)) {
    study = null;
    throw new Error('선택한 방향으로 보기 두 개 이상을 만들 수 있는 단어가 필요해요.');
  }
  if (mode === 'match') beginRound();
  location.hash = `#study/${book.id}`;
}

function flashStages(question) {
  const { word, reverse } = question;
  const forms = [word.term, word.past, word.participle].filter(Boolean);
  if (reverse) return [word.meaning, ...forms];
  return [...forms, word.meaning];
}

function studyView(book) {
  const { mode, index, words, questions, stage, graded, answers } = study;
  const isMatch = mode === 'match';
  const progress = isMatch ? answers.length + (study.roundOver ? 0 : study.matched.length) : index;
  const current = isMatch ? progress : index + 1;
  const question = questions[index];
  let content;
  if (mode === 'flash') {
    const stages = flashStages(question);
    const revealed = stage === stages.length - 1;
    content = `<button class="flashcard" data-action="flip"><strong>${escape(stages[stage])}</strong>
      <small>${revealed ? '정답 확인' : '카드를 눌러 뒤집기'}</small>
      ${revealed && question.word.example ? `<p>${escape(question.word.example)}</p>` : ''}</button>
      <div class="actions">${revealed ? button('다시 볼 단어', 'flash-answer', '', 'no') + button('암기했어요', 'flash-answer', 'primary', 'yes') : button('카드 뒤집기', 'flip', 'primary')}</div>`;
  } else if (isMatch) content = matchView();
  else {
    const prompt = `<div class="prompt"><small>${mode === 'pos' ? '품사 선택' : '제시 단어'}</small><strong>${escape(question.prompt)}</strong></div>`;
    let input;
    if (mode === 'choice') {
      input = `<div class="options">${question.choices.map((choice, number) =>
        `<button class="button ${graded && choice === question.answer ? 'correct' : graded?.input === choice && !graded.correct ? 'incorrect' : ''}" data-action="choice" data-value="${number}" ${graded ? 'disabled' : ''}>${escape(choice)}</button>`).join('')}</div>`;
    } else if (mode === 'pos') {
      input = `<div class="options">${study.allTags.map((tag, number) =>
        `<button class="button ${study.tagChoices.includes(tag) ? 'selected' : ''}" data-action="tag" data-value="${number}" aria-pressed="${study.tagChoices.includes(tag)}" ${graded ? 'disabled' : ''}>${escape(tag)}</button>`).join('')}</div>
        ${graded ? '' : button('정답 확인', 'grade-tags', 'primary')}`;
    } else {
      input = `<form class="stack" data-form="write"><label>내 답안<input name="answer" required autocomplete="off" spellcheck="false" value="${escape(graded?.input)}" ${graded ? 'disabled' : ''}></label>
        ${graded ? '' : '<div><button class="button primary">정답 확인</button></div>'}</form>`;
    }
    content = prompt + input + (graded ? `<p class="feedback ${graded.correct ? 'correct' : 'incorrect'}" role="status">${graded.correct ? '정답이에요.' : `정답은 ‘${escape(question.answer)}’이에요.`}</p>
      <div>${button(index + 1 === words.length ? '결과 보기' : '다음 문제', 'next', 'primary')}</div>` : '');
  }
  return `<div class="study"><div class="study-head"><h1>${modes[mode][0]}</h1><a class="button light" href="${bookUrl(book)}">학습 나가기</a></div>
    <div class="panel stack"><div class="study-head"><span class="muted">${escape(book.name)}</span>
      <strong>${current} / ${words.length}</strong></div><progress max="${words.length}" value="${progress}" aria-label="학습 진행률"></progress>${content}</div></div>`;
}

function grade(input) {
  const question = study.questions[study.index];
  let correct;
  if (study.mode === 'pos') {
    const wanted = tags(question.word);
    correct = wanted.length === study.tagChoices.length && wanted.every(tag => study.tagChoices.includes(tag));
  } else if (study.mode === 'writing') {
    const answer = normalizeAnswer(question.answer);
    const actual = normalizeAnswer(input);
    correct = question.reverse ? answer.toLowerCase() === actual.toLowerCase() : actual === answer;
  } else correct = question.answer === input;
  study.graded = { input, correct };
  render();
  main.querySelector('[data-action="next"]')?.focus();
}

function nextQuestion(correct) {
  const { word, prompt, answer } = study.questions[study.index];
  study.answers.push({ id: word.id, correct, prompt, answer });
  if (study.index + 1 >= study.words.length) {
    try {
      finishStudy();
    } catch (error) {
      study.answers.pop();
      throw error;
    }
    return;
  }
  study.index++;
  study.stage = 0;
  study.graded = null;
  study.tagChoices = [];
  render();
  main.querySelector('[name="answer"], .flashcard, .options button')?.focus();
}

function beginRound() {
  clearInterval(clockTimer);
  const start = study.answers.length;
  study.round = [];
  for (const word of study.words.slice(start)) {
    if (study.round.length === 6 || study.round.some(item => item.term === word.term || item.meaning === word.meaning)) break;
    study.round.push(word);
  }
  study.matchOptions = shuffled(study.round);
  study.matched = [];
  study.matchWrong = new Set();
  study.term = '';
  study.meaning = '';
  study.matchFeedback = '';
  study.deadline = Date.now() + study.seconds * 1000;
  study.roundOver = false;
  clockTimer = setInterval(tick, 200);
}

function tick() {
  if (!study || study.mode !== 'match' || study.roundOver) return;
  const left = Math.max(0, Math.ceil((study.deadline - Date.now()) / 1000));
  const timer = main.querySelector('#timer');
  if (timer) timer.textContent = `${left}초`;
  if (left === 0) endRound();
}

function matchView() {
  const part = (words, side) => `<div class="stack"><h3>${side === 'term' ? '단어' : '뜻'}</h3>
    ${words.map(word => {
      const done = study.matched.includes(word.id);
      return `<button class="button ${study[side] === word.id ? 'selected' : ''} ${done ? 'correct' : ''}" data-action="match-${side}" data-value="${escape(word.id)}" ${done || study.roundOver ? 'disabled' : ''}>${escape(word[side])}</button>`;
    }).join('')}</div>`;
  return `<p>단어와 뜻을 하나씩 선택하세요. <strong id="timer">${Math.max(0, Math.ceil((study.deadline - Date.now()) / 1000))}초</strong></p>
    <div class="options">${part(study.round, 'term')}${part(study.matchOptions, 'meaning')}</div>
    <p role="status">${study.matchFeedback}</p>
    ${study.roundOver ? `<div>${button(study.answers.length >= study.words.length ? '결과 보기' : '다음 라운드', 'match-next', 'primary')}</div>` : ''}`;
}

function chooseMatch(side, id) {
  if (Date.now() >= study.deadline) {
    endRound();
    return;
  }
  study[side] = id;
  if (study.term && study.meaning) {
    if (study.term === study.meaning) {
      study.matched.push(study.term);
      study.matchFeedback = '맞는 짝이에요.';
    } else {
      study.matchWrong.add(study.term);
      study.matchFeedback = '짝이 맞지 않아요. 다시 선택해 보세요.';
    }
    study.term = '';
    study.meaning = '';
  }
  if (study.round.length === study.matched.length) endRound();
  else {
    render();
    const selected = main.querySelector(`[data-action="match-${side}"][data-value="${id}"]:enabled`);
    (selected ?? main.querySelector('[data-action^="match-"]:enabled'))?.focus();
  }
}

function endRound() {
  if (study.roundOver) return;
  clearInterval(clockTimer);
  study.roundOver = true;
  if (study.round.length !== study.matched.length) study.matchFeedback = '제한 시간이 끝났어요.';
  for (const word of study.round) {
    study.answers.push({
      id: word.id, correct: study.matched.includes(word.id) && !study.matchWrong.has(word.id),
      prompt: word.term, answer: word.meaning,
    });
  }
  render();
  main.querySelector('[data-action="match-next"]')?.focus();
}

function finishStudy() {
  const book = getBook(study.bookId);
  const record = {
    id: crypto.randomUUID(), date: Date.now(), bookId: book.id, bookName: book.name, mode: study.mode,
    correct: study.answers.filter(item => item.correct).length, total: study.answers.length,
    mistakes: study.answers.filter(item => !item.correct).map(({ prompt, answer }) => ({ prompt, answer })),
  };
  commit(next => {
    const words = new Map(next.books.find(item => item.id === book.id).words.map(word => [word.id, word]));
    for (const answer of study.answers) {
      const word = words.get(answer.id);
      if (study.mode === 'flash') word.learned = answer.correct;
      else if (!answer.correct) word.wrong++;
    }
    next.history.unshift(record);
  });
  study = null;
  clearInterval(clockTimer);
  location.hash = `#result/${record.id}`;
}

function clicks(event) {
  const target = event.target.closest('[data-action]');
  if (!target || target.disabled) return;
  const { action, value } = target.dataset;
  const book = getBook(route().id);
  const word = book?.words.find(item => item.id === value);
  try {
    switch (action) {
      case 'close': dialog.close(); break;
      case 'new-book': bookEditor(); break;
      case 'edit-book': bookEditor(getBook(value)); break;
      case 'new-folder': case 'edit-folder': folderEditor(value); break;
      case 'new-word': wordEditor(); break;
      case 'edit-word': wordEditor(word); break;
      case 'delete-book': case 'delete-folder': case 'delete-word': confirmDelete(action, value); break;
      case 'import': importEditor(getBook(value)); break;
      case 'folder': folder = value; render(); break;
      case 'favorite':
        commit(next => {
          const targetBook = next.books.find(item => item.id === value);
          targetBook.favorite = !targetBook.favorite;
        });
        render();
        main.querySelector(`[data-action="favorite"][data-value="${value}"]`)?.focus();
        break;
      case 'learned':
        commit(next => { next.books.find(item => item.id === book.id).words.find(item => item.id === value).learned = !word.learned; });
        render();
        main.querySelector(`[data-action="learned"][data-value="${value}"]`)?.focus();
        break;
      case 'quick-study': setup(getBook(value), 'flash'); break;
      case 'setup': setup(book, value); break;
      case 'result': location.hash = `#result/${value}`; break;
      case 'flip':
        study.stage = (study.stage + 1) % flashStages(study.questions[study.index]).length;
        render();
        main.querySelector('.flashcard')?.focus();
        break;
      case 'flash-answer': nextQuestion(value === 'yes'); break;
      case 'choice': grade(study.questions[study.index].choices[Number(value)]); break;
      case 'tag': {
        const tag = study.allTags[Number(value)];
        study.tagChoices = study.tagChoices.includes(tag) ? study.tagChoices.filter(item => item !== tag) : [...study.tagChoices, tag];
        render();
        main.querySelector(`[data-action="tag"][data-value="${value}"]`)?.focus();
        break;
      }
      case 'grade-tags': grade(study.tagChoices.join(', ')); break;
      case 'next': nextQuestion(study.graded.correct); break;
      case 'match-term': case 'match-meaning': chooseMatch(action.slice(6), value); break;
      case 'match-next':
        if (study.answers.length >= study.words.length) finishStudy();
        else { beginRound(); render(); }
        break;
    }
  } catch (error) {
    notify(error.message);
  }
}

async function submitForm(event) {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  const values = new FormData(form);
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    if (kind === 'write') {
      const answer = values.get('answer');
      if (!answer.trim()) throw new Error('답안을 입력해 주세요.');
      grade(answer);
      return;
    }
    if (kind === 'study') startStudy(values);
    else if (kind === 'import') await addImport(values);
    else handleDataForm(kind, values);
    if (dialog.open) dialog.close();
    render();
  } catch (error) {
    const preview = form.querySelector('#import-preview');
    const message = error.name === 'QuotaExceededError' ? '브라우저 저장 공간이 부족해요.' : error.message;
    if (preview) preview.textContent = message;
    else if (dialog.open) {
      let messageElement = form.querySelector('[role="alert"]');
      if (!messageElement) {
        messageElement = document.createElement('p');
        messageElement.className = 'feedback incorrect';
        messageElement.setAttribute('role', 'alert');
        form.append(messageElement);
      }
      messageElement.textContent = message;
    } else notify(message);
  } finally {
    if (submit) submit.disabled = false;
  }
}

try {
  data = load();
  document.addEventListener('click', clicks);
  document.addEventListener('submit', submitForm);
  document.addEventListener('input', event => {
    if (event.target.id === 'book-search') {
      bookSearch = event.target.value;
      main.querySelector('#book-results').innerHTML = libraryResults();
    }
    if (event.target.id === 'word-search') {
      wordSearch = event.target.value;
      main.querySelector('#word-results').innerHTML = wordResults(getBook(route().id));
    }
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'book-sort') {
      bookSort = event.target.value;
      main.querySelector('#book-results').innerHTML = libraryResults();
    }
    if (event.target.id === 'word-filter') {
      wordFilter = event.target.value;
      main.querySelector('#word-results').innerHTML = wordResults(getBook(route().id));
    }
    if (event.target.name === 'file' && dialog.contains(event.target)) previewImport(event.target);
  });
  window.addEventListener('hashchange', () => {
    if (route().page !== 'study') {
      clearInterval(clockTimer);
      study = null;
    }
    render();
    window.scrollTo(0, 0);
    const focus = route().page === 'study'
      ? main.querySelector('[name="answer"], .flashcard, .options button') ?? main
      : main;
    focus.focus({ preventScroll: true });
  });
  render();
} catch (error) {
  main.innerHTML = empty(`단어장을 열 수 없어요. ${escape(error.message)}`);
  document.querySelector('.header-action').disabled = true;
}
