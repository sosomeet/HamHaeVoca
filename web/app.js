import {
  choiceQuestions, importFile, listFolderFiles, load, matchingRounds, mergeWords, modes, newWord, normalizeAnswer,
  partsOfSpeech, readFolderFile, save, shuffled, tags,
} from './data.js';
import { bindFlashGestures } from './flash-gestures.js';

const main = document.querySelector('main');
const dialog = document.querySelector('dialog');
const notice = document.querySelector('#notice');
let data;
let study = null;
let folder = 'all';
let bookSearch = '';
let wordSearch = '';
let wordFilter = 'all';
let minimumWrong = 0;
let selectedBook = '';
let selectingBooks = false;
const selectedBooks = new Set();
const setupQuestions = new WeakMap();
let noticeTimer;
let metricFrame;
let scanningFolder = false;
let folderStatus = '';
const sourceFolder = 'file-wordbooks';
const sortOptions = { new: '최근에 만든 순', old: '오래된 순', name: '이름순', reverse: '이름 역순' };
const flashDefaults = { direction: 'term', order: 'original', batch: 30, mainSize: 32, exampleSize: 18 };
const flashPreferences = () => ({ ...flashDefaults, ...data.preferences?.flash });

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const button = (label, action, style = '', value = '') =>
  `<button type="button" class="button ${style}" data-action="${action}" data-value="${escape(value)}">${label}</button>`;
const field = (name, label, value = '', extra = '') =>
  `<label>${label}<input name="${name}" value="${escape(value)}" ${extra}></label>`;
const option = (value, label, current) =>
  `<option value="${escape(value)}"${value === current ? ' selected' : ''}>${escape(label)}</option>`;
const optionsFor = (options, selected) => Object.entries(options)
  .map(([value, label]) => option(value, label, selected)).join('');
const numericField = (name, label, value, min, max) =>
  field(name, label, value, `type="number" min="${min}" max="${max}" step="1" required`);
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
  const next = structuredClone(load(data));
  update(next);
  save(next);
  data = next;
}

function card(book, selectable = false) {
  const learned = countLearned(book);
  const selected = selectable && selectedBooks.has(book.id);
  return `<article class="book-card${selected ? ' is-selected' : ''}" data-book-card="${escape(book.id)}">
    <div class="card-top"><span class="book-icon">${icon}</span>
      ${selectable ? `<label class="check"><input type="checkbox" data-book-select="${escape(book.id)}" aria-label="${escape(book.name)} 선택" ${selected ? 'checked' : ''}></label>`
        : `<button class="favorite" data-action="favorite" data-value="${escape(book.id)}" aria-label="${escape(book.name)} 즐겨찾기" aria-pressed="${Boolean(book.favorite)}">${book.favorite ? '★' : '☆'}</button>`}
    </div>
    ${selectable ? '<div>' : `<a href="${bookUrl(book)}">`}<h3>${book.pinned ? '<span aria-label="상단 고정">•</span> ' : ''}${escape(book.name)}</h3><p class="muted">${escape(folderName(book.folder))} · 단어 ${book.words.length}개</p>${selectable ? '</div>' : '</a>'}
    <progress max="${book.words.length || 1}" value="${learned}" aria-label="암기한 단어"></progress>
    <div class="book-card-footer"><small>${learned}개 암기</small>${selectable ? '' : studyButton(book)}</div>
  </article>`;
}

function studyButton(book) {
  return book.words.length ? button('학습 시작하기', 'choose-study', 'primary', book.id)
    : '<button type="button" class="button primary" disabled>학습 시작하기</button>';
}

function empty(text, actions = '') {
  return `<div class="panel empty"><p class="muted">${text}</p>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}

function heading(title, description = '', actions = '') {
  return `<div class="page-title"><div><h1>${escape(title)}</h1>${description ? `<p class="muted">${escape(description)}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}

function metric(label, total) {
  return `<div class="metric"><span>${label}</span><strong>
    <span class="visually-hidden">${total}개</span>
    <span class="metric-value" aria-hidden="true" data-total="${total}">${total}개</span>
  </strong></div>`;
}

function animateHomeMetrics() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const counters = [...main.querySelectorAll('.metric-value')].map(element => ({
    element, total: Number(element.dataset.total),
  }));
  if (!counters.length) return;
  for (const { element } of counters) {
    element.textContent = '0개';
    element.classList.add('is-counting');
  }
  const started = performance.now();
  const duration = 800;
  function update(now) {
    const progress = Math.max(0, Math.min(1, (now - started) / duration));
    const eased = 1 - (1 - progress) ** 3;
    for (const { element, total } of counters) {
      const value = `${Math.floor(total * eased)}개`;
      if (element.textContent !== value) element.textContent = value;
    }
    if (progress < 1) metricFrame = requestAnimationFrame(update);
  }
  metricFrame = requestAnimationFrame(update);
}

function home() {
  const recent = data.books.find(book => book.words.length);
  const allWords = data.books.reduce((sum, book) => sum + book.words.length, 0);
  const learned = data.books.reduce((sum, book) => sum + countLearned(book), 0);
  return `<section class="hero" aria-labelledby="hero-title">
    <div><h1 id="hero-title">오늘도 가볍게 단어를 익혀보세요</h1>
      <p>나만의 단어장을 만들고 낱말카드와 시험으로 익혀보세요.</p>
      <div class="actions">${recent ? studyButton(recent) : button('단어장 만들기', 'new-book', 'primary')}
        ${button('파일 가져오기', 'import', 'light')}
      </div>
    </div>
    <div class="hero-art" aria-hidden="true"><div class="art-layer"></div><div class="art-card"><i></i><strong>discover</strong><span>발견하다</span></div></div>
  </section>
  <section class="metrics" aria-label="나의 학습 현황">
    ${metric('내 단어장', data.books.length)}
    ${metric('전체 단어', allWords)}
    ${metric('암기한 단어', learned)}
  </section>
  <section class="section" aria-labelledby="recent-title">
    <div class="section-title"><h2 id="recent-title">최근 단어장</h2><a class="button light" href="#books">전체 보기</a></div>
    ${data.books.length ? `<div class="book-grid">${sortedBooks(data.books).slice(0, 3).map(book => card(book)).join('')}</div>` : empty('첫 단어장을 만들어 보세요.')}
  </section>`;
}

function visibleBooks(id) {
  if (id === 'all') return data.books;
  if (id === 'favorites') return data.books.filter(book => book.favorite);
  if (id === sourceFolder) return data.books.filter(book => book.sourceFile);
  return data.books.filter(book => book.folder === id);
}

function libraryResults() {
  const search = bookSearch.trim().toLowerCase();
  const books = visibleBooks(folder).filter(book => book.name.toLowerCase().includes(search));
  return books.length ? `<div class="book-grid">${sortedBooks(books).map(book => card(book, selectingBooks)).join('')}</div>` : empty('표시할 단어장이 없어요.');
}

function sortNames(items, mode, newestFirst) {
  const sorted = [...items];
  if (mode === 'name') return sorted.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  if (mode === 'reverse') return sorted.sort((a, b) => b.name.localeCompare(a.name, 'ko'));
  return (mode === 'new') === newestFirst ? sorted : sorted.reverse();
}

function sortedBooks(books) {
  return sortNames(books, data.preferences?.bookSort ?? 'new', true)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned)
      || (a.pinned && b.pinned ? (a.pinnedAt ?? 0) - (b.pinnedAt ?? 0) : 0));
}

function library() {
  const folders = [{ id: 'all', name: '모든 단어장' }, { id: '', name: '기본' },
    { id: 'favorites', name: '즐겨찾기' }, { id: sourceFolder, name: '파일 단어장' },
    ...sortNames(data.folders, data.preferences?.folderSort ?? 'name', false)];
  return `${heading('단어장', '', button('여러 단어장 선택', 'select-books', 'light') + button('단어장 폴더 확인', 'scan-folder', 'light') + button('파일 가져오기', 'import', 'light'))}
    <div class="library-layout">
      <aside class="panel"><h2>폴더</h2><div class="folder-list">
        ${folders.map(item => `<button data-action="folder" data-value="${escape(item.id)}" aria-pressed="${folder === item.id}"><span>${escape(item.name)}</span><small>${visibleBooks(item.id).length}</small></button>`).join('')}
      </div><div class="actions">${button('폴더 추가', 'new-folder')}
        ${data.folders.some(item => item.id === folder) ? button('폴더 관리', 'edit-folder', '', folder) : ''}</div></aside>
      <section aria-label="단어장 목록"><div class="toolbar">
        <input type="search" aria-label="단어장 검색" id="book-search" placeholder="단어장 검색" value="${escape(bookSearch)}">
        <select id="book-sort" aria-label="단어장 정렬">
          ${optionsFor(sortOptions, data.preferences?.bookSort ?? 'new')}
        </select>
      </div>${selectingBooks ? `<div id="book-selection" class="toolbar selection-toolbar">${selectionToolbar()}</div>` : ''}
      <p id="folder-status" class="muted folder-status" role="status" ${folderStatus ? '' : 'hidden'}>${escape(folderStatus)}</p>
      <div id="book-results">${libraryResults()}</div></section>
    </div>`;
}

function selectionToolbar() {
  const actions = [['폴더 이동', 'move-selected'], ['삭제', 'delete-selected'], ['즐겨찾기', 'favorite-selected'], ['상단 고정', 'pin-selected']];
  return `<strong role="status">${selectedBooks.size}개 선택</strong>${actions.map(([label, action]) =>
    selectedBooks.size ? button(label, action) : `<button type="button" class="button" disabled>${label}</button>`).join('')}
    ${button('선택 취소', 'cancel-selection', 'light')}`;
}

function endSelection() {
  selectingBooks = false;
  selectedBooks.clear();
}

function updateSelectedFlags(flag) {
  const enabled = [...selectedBooks].some(id => !getBook(id)?.[flag]);
  commit(next => {
    let pinOrder = next.books.reduce((max, book) => Math.max(max, book.pinnedAt ?? 0), Date.now());
    for (const id of selectedBooks) {
      const book = next.books.find(item => item.id === id);
      if (!book) continue;
      if (flag === 'pinned' && enabled && !book.pinned) book.pinnedAt = ++pinOrder;
      book[flag] = enabled;
    }
  });
  endSelection();
  render();
}

function wordResults(book) {
  const query = wordSearch.trim().toLowerCase();
  const words = book.words.filter(word =>
    [word.term, word.meaning, word.day, word.category, word.past, word.participle]
      .some(value => value?.toLowerCase().includes(query))
    && word.wrong >= Math.max(minimumWrong, wordFilter === 'wrong' ? 1 : 0)
    && (wordFilter !== 'learned' || word.learned)
    && (wordFilter !== 'unlearned' || !word.learned));
  return `<p class="muted word-count" role="status">표시 중 ${words.length} / ${book.words.length}개</p>`
    + (words.length ? words.map(word => `<article class="row">
      <div><h3>${escape(word.term)}</h3><p>${escape(word.meaning)}</p>
        ${word.past ? `<p class="muted">${escape(word.past)} · ${escape(word.participle)}</p>` : ''}
        ${word.example ? `<p class="muted">${escape(word.example)}</p>` : ''}
        <p>${word.day ? `<span class="tag">Day ${escape(word.day)}</span> ` : ''}${word.category ? `<span class="tag">${escape(word.category)}</span> ` : ''}
          <span class="tag ${word.wrong ? 'wrong' : ''}">오답 ${word.wrong}회</span></p>
      </div>
      <div class="actions">${button(word.learned ? '암기 완료' : '미암기', 'learned', word.learned ? 'primary' : '', word.id)}${button('편집', 'edit-word', '', word.id)}</div>
    </article>`).join('') : '<p class="muted empty">표시할 단어가 없어요.</p>');
}

function detail(book) {
  return `${heading(book.name, `${folderName(book.folder)} · 단어 ${book.words.length}개 · ${countLearned(book)}개 암기`,
    `<a class="button light" href="#books">목록</a>${button('단어장 설정', 'edit-book', 'light', book.id)}${button('단어 추가', 'new-word', 'light')}${studyButton(book)}`)}
    <div class="detail-layout">
      <section class="panel" aria-label="단어 목록"><div class="toolbar">
        <input type="search" id="word-search" aria-label="단어 검색" placeholder="단어, 뜻, Day, 분류 검색" value="${escape(wordSearch)}">
        <select aria-label="암기 상태 필터" id="word-filter">
          ${option('all', '전체 단어', wordFilter)}${option('wrong', '오답 단어', wordFilter)}${option('unlearned', '미암기', wordFilter)}${option('learned', '암기 완료', wordFilter)}
        </select>
        ${button(minimumWrong ? `오답 ${minimumWrong}회 이상` : '오답 횟수 필터', 'wrong-filter', 'light')}
      </div><div id="word-results">${wordResults(book)}</div></section>
      <aside class="stack"><section class="panel"><h2>학습하기</h2>
        ${modeButtons(book, 'sidebar')}
      </section><section class="panel"><h3>엑셀 단어장 업데이트</h3><p class="muted">파일에서 단어를 추가하거나 기존 단어의 예문과 분류를 갱신하세요.</p>
        <div class="actions">${button('파일 가져오기', 'import', '', book.id)}</div>
      </section></aside>
    </div>`;
}

function history() {
  return `${heading('학습 기록', '완료한 학습과 시험 결과를 확인하세요.')}
    ${data.history.length ? `<div class="panel">${historyRows(data.history)}</div>` : empty('완료한 학습이 여기에 표시돼요.', '<a class="button primary" href="#books">단어장 열기</a>')}`;
}

function historyRows(records) {
  const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
  return records.map(record => `<article class="row">
    <div><h3>${escape(record.bookName)}</h3><p class="muted">${modes[record.mode][0]} · ${date.format(record.date)}</p></div>
    <div class="actions"><span class="tag">${record.correct} / ${record.total}</span>${button('결과 보기', 'result', '', record.id)}</div>
  </article>`).join('');
}

function recordPanel(record) {
  const book = getBook(record.bookId);
  const canReview = book?.words.some(word => record.mistakes.some(item => item.id === word.id));
  const correctLabel = record.mode === 'flash' ? '암기한 단어' : '정답';
  const accuracy = record.match
    ? Math.round(100 * record.correct / (record.correct + record.match.wrongPairs))
    : Math.round(100 * record.correct / (record.total || 1));
  return `<div class="panel stack"><h2>${record.mode === 'flash' ? '낱말카드 완료' : '학습 결과'}</h2>
    <p>${correctLabel} <strong>${record.correct} / ${record.total}</strong></p>
    ${record.match ? `<p>잘못 연결 ${record.match.wrongPairs}회 · 시간 초과 라운드 ${record.match.failedRounds}회 · 정확도 ${accuracy}%</p>`
      : record.mode !== 'flash' ? `<p>오답 ${record.total - record.correct}개 · 시간 초과 ${record.timedOut ?? 0}개 · 정답률 ${accuracy}%</p>` : ''}
    ${record.mistakes.length ? `<section><h3>다시 볼 단어</h3>${record.mistakes.map(item => `<div class="row"><div>
      <strong>${escape(item.term ?? item.prompt)}</strong>
      ${item.meaning ? `<p>${escape(item.meaning)}</p><p class="muted">문제 ${escape(item.prompt)}</p>` : ''}
      ${Object.hasOwn(item, 'input') ? `<p>내 답 ${escape(item.input ?? '미응답')}</p>` : ''}
      <p>정답 ${escape(item.answer)}</p>
    </div>${item.timedOut ? '<span class="tag wrong">시간 초과</span>' : ''}</div>`).join('')}</section>` : ''}
    <div class="actions">${book ? `<a class="button ${canReview ? 'light' : 'primary'}" href="${bookUrl(book)}">단어장으로</a>` : ''}
      ${canReview ? button('오답 낱말카드', 'review', 'primary', record.id) : ''}
      ${book ? button('다시 학습', 'retry-study', '', record.id) : ''}<a class="button" href="#history">학습 기록</a></div></div>`;
}

function route() {
  const parts = location.hash.slice(1).split('/');
  return { page: parts[0] || 'home', id: parts[1] ?? '' };
}

function render({ animateMetrics = false } = {}) {
  cancelAnimationFrame(metricFrame);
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
      minimumWrong = 0;
    }
    main.innerHTML = detail(book);
  } else if (page === 'study' && book) {
    if (!study) study = restoreFlash(book);
    main.innerHTML = study?.bookId === id ? studyView(book)
      : empty('다시 시작할 학습을 선택해 주세요.', `<a class="button light" href="${bookUrl(book)}">단어장으로</a>${studyButton(book)}`);
  }
  else if (page === 'result' && data.history.some(record => record.id === id)) {
    main.innerHTML = `<div class="study">${recordPanel(data.history.find(record => record.id === id))}</div>`;
  } else if (page === 'history') main.innerHTML = history();
  else if (page === 'books') main.innerHTML = library();
  else if (page === 'home') {
    main.innerHTML = home();
    if (animateMetrics) animateHomeMetrics();
  }
  else main.innerHTML = empty('페이지를 찾을 수 없어요.', '<a class="button primary" href="#home">홈으로</a>');
}

function modal(title, markup) {
  const wasOpen = dialog.open;
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>${button('닫기', 'close')}</div>${markup}`;
  if (!wasOpen) dialog.showModal();
  (dialog.querySelector('[autofocus], select, input:not([type="hidden"]), .mode') ?? dialog.querySelector('button')).focus();
}

function formModal(title, kind, fields, label = '저장', secondary = '') {
  modal(title, `<form class="stack" data-form="${kind}">${fields}<div class="actions dialog-actions">${secondary}<button type="submit" class="button primary">${label}</button></div></form>`);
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
      <label class="check"><input type="checkbox" name="pinned" ${book.pinned ? 'checked' : ''}> 상단 고정</label>
      <section class="stack"><h3>단어장 관리</h3><div class="actions">
        ${button('단어 추가', 'new-word', '', book.id)}${button('파일로 갱신', 'import', '', book.id)}
        ${countLearned(book) ? button('암기 상태 초기화', 'confirm-reset-book', 'danger', book.id) : ''}
      </div></section><section><h3>최근 학습 기록</h3>
        ${historyRows(data.history.filter(record => record.bookId === book.id).slice(0, 5)) || '<p class="muted">완료한 학습이 없어요.</p>'}
      </section>` : ''),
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
      <label class="check"><input type="checkbox" name="filterDays" checked> 가져올 Day 선택</label>
      <fieldset id="import-days" hidden></fieldset>
      <div id="import-preview" class="muted" aria-live="polite"></div>
      <div id="import-rows" hidden></div>`, '가져오기');
}

function confirmDelete(kind, id) {
  const label = { 'delete-book': '단어장', 'delete-folder': '폴더', 'delete-word': '단어' }[kind];
  formModal(`${label} 삭제`, kind,
    `<p>${label}을(를) 삭제할까요?${kind === 'delete-folder' ? ' 폴더의 단어장은 기본 폴더로 이동합니다.' : ''}
      ${kind === 'delete-book' ? '이 단어장의 학습 기록도 함께 삭제됩니다.' : ''}</p><input type="hidden" name="id" value="${escape(id)}">`, '삭제');
}

function deleteBooks(next, ids) {
  next.books = next.books.filter(book => !ids.has(book.id));
  next.history = next.history.filter(record => !ids.has(record.bookId));
  if (next.flashSessions) {
    for (const id of ids) delete next.flashSessions[id];
  }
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
    commit(next => deleteBooks(next, new Set([id])));
    location.hash = '#books';
  }
  if (kind === 'move-selected' || kind === 'delete-selected') {
    commit(next => {
      if (kind === 'delete-selected') deleteBooks(next, selectedBooks);
      else for (const book of next.books) {
        if (selectedBooks.has(book.id)) book.folder = values.get('folder');
      }
    });
    endSelection();
  }
  if (kind === 'reset-book') {
    commit(next => {
      for (const word of next.books.find(item => item.id === id).words) word.learned = false;
      if (next.flashSessions) delete next.flashSessions[id];
    });
    notify('암기 상태를 초기화했어요.');
  }
  if (kind.endsWith('folder')) {
    if (name && (['기본', '즐겨찾기', '모든 단어장', '파일 단어장'].includes(name)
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
    if (next.flashSessions?.[bookId]?.words.includes(id)) delete next.flashSessions[bookId];
  });
}

let currentPreview;

function importSelection(parsed, values) {
  if (!values.has('filterDays')) return parsed.words;
  const days = new Set(parsed.words.map(word => word.day).filter(Boolean));
  const selected = new Set(values.getAll('importDay'));
  if (!days.size || [...days].every(day => selected.has(day))) return parsed.words;
  return parsed.words.filter(word => selected.has(word.day));
}

const importPageSize = 25;

function importPreviewRows(container, selected, { parsed, page }) {
  const first = page * importPageSize;
  const statusLabels = { missing: '단어 또는 뜻 누락', forms: '동사 변화형 누락', duplicate: '중복' };
  const total = parsed.preview.length;
  container.hidden = !total;
  if (!total) return;
  container.innerHTML = `<div class="import-preview-table" tabindex="0" aria-label="파일 미리보기 표">
    <table><thead><tr><th scope="col">번호</th><th scope="col">단어와 뜻</th><th scope="col">Day</th><th scope="col">상태</th></tr></thead>
      <tbody>${parsed.preview.slice(first, first + importPageSize).map((row, index) => {
        const state = statusLabels[row.status] ?? (selected.has(row.id) ? '가져오기' : 'Day 제외');
        const term = [row.term, row.past, row.participle].filter(Boolean).join(' → ');
        return `<tr><td>${first + index + 1}</td><td><strong>${escape(term || '–')}</strong>
          <div>${escape(row.meaning || '–')}</div>${row.example ? `<small>${escape(row.example)}</small>` : ''}</td>
          <td>${escape(row.day || '–')}</td><td>${state}</td></tr>`;
      }).join('')}</tbody>
    </table></div>
    ${total > importPageSize ? `<div class="actions import-page"><small>${first + 1}–${Math.min(total, first + importPageSize)} / ${total}행</small>
      ${page ? button('이전 행', 'import-page', '', -1) : ''}
      ${first + importPageSize < total ? button('다음 행', 'import-page', '', 1) : ''}</div>` : ''}`;
}

function updateImportPreview(form) {
  const file = form.elements.file.files[0];
  const days = form.querySelector('#import-days');
  const selected = form.querySelector('#import-preview');
  days.hidden = !form.elements.filterDays.checked || !days.querySelector('input');
  if (!file || currentPreview?.file !== file) return;
  const { parsed } = currentPreview;
  const words = importSelection(parsed, new FormData(form));
  const count = words.length;
  selected.textContent = `전체 ${parsed.preview.length}행 · 가져올 단어 ${count}개 · 오류 ${parsed.invalid}개 · 중복 ${parsed.duplicate}개 · Day 제외 ${parsed.words.length - count}개`;
  importPreviewRows(form.querySelector('#import-rows'), new Set(words.map(word => word.id)), currentPreview);
  form.querySelector('button[type="submit"]').disabled = !count;
}

async function previewImport(input) {
  const form = input.form;
  const output = form.querySelector('#import-preview');
  const submit = form.querySelector('button[type="submit"]');
  const days = form.querySelector('#import-days');
  const rows = form.querySelector('#import-rows');
  days.replaceChildren();
  days.hidden = true;
  rows.replaceChildren();
  rows.hidden = true;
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
    currentPreview = { file, parsed, page: 0 };
    days.innerHTML = `<legend>Day</legend><div class="actions">${[...new Set(parsed.words.map(word => word.day).filter(Boolean))]
      .map(day => `<label class="check"><input type="checkbox" name="importDay" value="${escape(day)}" checked> Day ${escape(day)}</label>`).join('')}</div>`;
    updateImportPreview(form);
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
  const words = importSelection(parsed, values);
  if (!words.length) throw new Error('가져올 단어가 없어요.');
  let book = getBook(id);
  let added = 0, updated = 0, unchanged = 0, retained = 0;
  if (book) {
    commit(next => {
      const target = next.books.find(item => item.id === id);
      ({ added, updated, unchanged, retained } = mergeWords(target.words, words));
    });
  } else {
    book = { id: crypto.randomUUID(), name, folder: values.get('folder'), favorite: false, pinned: false, words };
    commit(next => next.books.unshift(book));
    added = words.length;
  }
  location.hash = bookUrl(book);
  notify(`${added}개 추가 · ${updated}개 갱신 · ${unchanged + retained}개 유지`);
}

function showFolderStatus(message) {
  folderStatus = message;
  const status = document.querySelector('#folder-status');
  if (status) {
    status.hidden = !message;
    status.textContent = message;
  }
}

async function refreshFolderImports(manual = false) {
  if (scanningFolder) return;
  scanningFolder = true;
  if (manual) showFolderStatus('단어장 폴더 확인 중…');
  let added = 0, updated = 0, files = 0;
  const failed = [];
  try {
    const entries = await listFolderFiles();
    files = entries.length;
    for (const entry of entries) {
      const path = entry.url.pathname;
      try {
        const result = await readFolderFile(entry, data.folderVersions?.[path]);
        if (!result) continue;
        data = load(data);
        if (data.folderVersions?.[path] === result.version) continue;
        const existing = data.books.find(book => book.sourceFile === path);
        commit(next => {
          next.folderVersions ??= {};
          next.folderVersions[path] = result.version;
          const target = next.books.find(book => book.sourceFile === path);
          if (target) {
            mergeWords(target.words, result.words);
          } else {
            const name = entry.name.replace(/\.[^.]+$/, '').slice(0, 100);
            next.books.unshift({
              id: crypto.randomUUID(), name, folder: '', favorite: false,
              pinned: false, words: result.words, sourceFile: path,
            });
          }
        });
        if (existing) updated++;
        else added++;
      } catch {
        failed.push(entry.name);
      }
    }
  } catch {
    showFolderStatus('단어장 폴더 목록을 읽을 수 없어요.');
    return;
  } finally {
    scanningFolder = false;
  }

  if ((added || updated) && ['home', 'books', 'book'].includes(route().page)) {
    const focused = document.activeElement;
    const focusId = focused?.id;
    const restoreScanButton = focused?.dataset.action === 'scan-folder';
    render({ animateMetrics: route().page === 'home' });
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    else if (restoreScanButton) main.querySelector('[data-action="scan-folder"]')?.focus({ preventScroll: true });
  }
  const summary = added || updated ? `폴더에서 단어장 ${added}개 추가 · ${updated}개 갱신`
    : manual ? files ? '추가하거나 갱신할 단어장이 없어요.' : '단어장 폴더에 지원되는 파일이 없어요.' : '';
  showFolderStatus([summary, failed.length ? `읽지 못한 파일: ${failed.join(', ')}` : ''].filter(Boolean).join(' · '));
}

function modeButtons(book, placement = 'dialog') {
  const inSidebar = placement === 'sidebar';
  const availableModes = modesFor(book).filter(([mode]) => !inSidebar || mode !== 'pos');
  return `<div class="mode-grid">${availableModes.map(([mode, [name, desc]]) =>
    `<button type="button" class="mode" data-action="setup" data-mode="${mode}" data-value="${escape(book.id)}" ${book.words.length ? '' : 'disabled'}>${name}${inSidebar ? '' : `<small>${desc}</small>`}</button>`).join('')}</div>`;
}

function chooseStudy(book) {
  if (!book?.words.length) return;
  const resume = data.flashSessions?.[book.id] ? button('낱말카드 이어서 학습', 'flash-resume', 'primary', book.id) : '';
  modal('학습 시작하기', `<p class="muted">${escape(book.name)}</p>${resume ? `<div class="actions resume-actions">${resume}</div>` : ''}${modeButtons(book)}`);
}

function selectField(name, label, options, selected) {
  return `<label>${label}<select name="${name}">${optionsFor(options, selected)}</select></label>`;
}

function flashFields(settings = flashPreferences()) {
  return `${selectField('direction', '처음 보이는 면', { term: '단어 먼저', meaning: '뜻 먼저' }, settings.direction)}
    ${selectField('order', '카드 순서', { original: '단어장 순서', random: '무작위', name: '알파벳순' }, settings.order)}
    ${numericField('batch', '한 묶음에 볼 카드 수', settings.batch, 1, 10000)}
    ${numericField('mainSize', '단어·뜻 글자 크기', settings.mainSize, 12, 60)}
    ${numericField('exampleSize', '예문 글자 크기', settings.exampleSize, 10, 36)}`;
}

function readFlashPreferences(values) {
  return {
    direction: values.get('direction'), order: values.get('order'), batch: Number(values.get('batch')),
    mainSize: Number(values.get('mainSize')), exampleSize: Number(values.get('exampleSize')),
  };
}

function settingsEditor() {
  formModal('설정', 'settings', `<h3>단어장</h3><div class="form-grid">
    ${selectField('bookSort', '단어장 정렬', sortOptions, data.preferences?.bookSort ?? 'new')}
    ${selectField('folderSort', '폴더 정렬', sortOptions, data.preferences?.folderSort ?? 'name')}</div>
    <h3>낱말카드 기본 설정</h3><div class="form-grid">${flashFields()}</div>`);
}

function setup(book, mode, ids) {
  if (!book?.words.length || !Object.hasOwn(modes, mode)) return;
  const saved = data.preferences?.study?.[mode] ?? {};
  const source = ids ? book.words.filter(word => ids.has(word.id)) : book.words;
  if (!source.length) return;
  const days = [...new Set(source.map(word => word.day).filter(Boolean))];
  const direction = { term: '단어 → 뜻', meaning: '뜻 → 단어' };
  if (mode === 'choice') direction.mixed = '두 방향 섞기';
  const maxWords = mode === 'flash' ? source.length : Math.min(20, source.length);
  const limit = Math.min(saved.limit ?? maxWords, source.length);
  const hasFlashSession = mode === 'flash' && data.flashSessions?.[book.id];
  formModal(`${modes[mode][0]} 설정`, 'study', `
    <input type="hidden" name="mode" value="${mode}"><input type="hidden" name="id" value="${escape(book.id)}">
    ${ids ? `<input type="hidden" name="wordIds" value="${escape([...ids].join(','))}">` : ''}
    <div class="form-grid">
      ${mode === 'flash' ? flashFields()
        : ['choice', 'writing'].includes(mode)
          ? selectField('direction', '출제 방향', direction, saved.direction ?? (mode === 'writing' ? 'meaning' : 'term'))
          : ''}
      ${numericField('limit', mode === 'flash' ? '최대 카드 수' : '최대 문제 수', limit, 1, source.length)}
      ${numericField('wrong', '최소 오답 횟수', saved.wrong ?? 0, 0, Number.MAX_SAFE_INTEGER)}
      ${days.length ? `<label>Day<select name="day">${option('', '전체', '')}${days.map(day => option(day, `Day ${day}`, '')).join('')}</select></label>` : ''}
      ${mode === 'flash' ? selectField('memorized', '암기 상태', { all: '전체', unlearned: '미암기', learned: '암기 완료' }, saved.memorized ?? 'all') : ''}
      ${mode === 'match' ? numericField('seconds', '맞추기 제한 시간(초)', Math.min(saved.seconds ?? 5, 20), 5, 20) : ''}
      ${['choice', 'pos'].includes(mode) ? numericField('seconds', '문제당 제한 시간(초)', saved.seconds ?? 5, 5, 20) : ''}
    </div><p class="muted" id="study-available" role="status"></p>
    ${hasFlashSession ? '<p class="muted">새 학습을 시작하면 이 단어장의 이어서 학습할 위치가 바뀝니다. 판정한 암기·오답 수는 유지됩니다.</p>' : ''}`,
    hasFlashSession ? '새 학습 시작' : '학습 시작',
    (hasFlashSession ? button('이어서 학습', 'flash-resume', '', book.id) : '') +
    button('학습 방식 선택', 'choose-study', '', book.id));
  updateStudyAvailable(dialog.querySelector('form'));
}

function matchingStudyWords(book, values) {
  const ids = values.has('wordIds') ? new Set(values.get('wordIds').split(',')) : null;
  const mode = values.get('mode');
  const day = values.get('day');
  const wrong = Number(values.get('wrong'));
  const memorized = values.get('memorized');
  return book.words.filter(word => (!ids || ids.has(word.id))
    && word.wrong >= wrong && (!day || word.day === day)
    && (mode !== 'pos' || tags(word).length)
    && (memorized !== 'learned' || word.learned) && (memorized !== 'unlearned' || !word.learned));
}

function updateStudyAvailable(form) {
  const values = new FormData(form);
  const book = getBook(values.get('id'));
  const eligible = matchingStudyWords(book, values);
  const available = values.get('mode') === 'choice' ? eligibleChoices(form, book, values, eligible).length : eligible.length;
  form.querySelector('#study-available').textContent = values.get('mode') === 'choice' && eligible.length && !available
    ? '정답 한 개와 서로 다른 오답 네 개를 만들 수 있는 단어가 필요해요.'
    : `이 조건에 맞는 단어 ${available}개`;
  form.querySelector('button[type="submit"]').disabled = !available;
}

function eligibleChoices(form, book, values, words) {
  const direction = values.get('direction');
  let cached = setupQuestions.get(form);
  if (!cached || cached.words !== book.words || cached.direction !== direction) {
    cached = { direction, words: book.words, questions: choiceQuestions(book.words, direction) };
    setupQuestions.set(form, cached);
  }
  const accepted = new Set(words.map(word => word.id));
  return cached.questions.filter(question => accepted.has(question.word.id));
}

function saveStudyPreferences(next, mode, values, flash) {
  next.preferences ??= {};
  if (flash) next.preferences.flash = flash;
  next.preferences.study ??= {};
  next.preferences.study[mode] = {
    limit: Number(values.get('limit')), wrong: Number(values.get('wrong')),
    direction: values.get('direction'), seconds: Number(values.get('seconds')),
    memorized: values.get('memorized'),
  };
}

function orderFlashWords(words, order) {
  if (order === 'random') return shuffled(words);
  if (order === 'name') return [...words].sort((a, b) => a.term.localeCompare(b.term, 'ko', { sensitivity: 'base' }));
  return [...words];
}

function makeQuestion(word, mode, direction) {
  const reverse = !(mode === 'flash' && word.past && word.participle) && direction === 'meaning';
  return {
    word, prompt: reverse ? word.meaning : word.term,
    answer: mode === 'pos' ? tags(word).join(', ') : reverse ? word.term : word.meaning, reverse,
  };
}

let clockTimer;
let nextTimer;
function startStudy(values, form) {
  const book = getBook(values.get('id'));
  const mode = values.get('mode');
  const eligible = matchingStudyWords(book, values);
  if (!eligible.length) throw new Error('이 조건에 맞는 단어가 없어요.');
  const flash = mode === 'flash' ? readFlashPreferences(values) : null;
  const ordered = flash ? orderFlashWords(eligible, flash.order) : shuffled(eligible);
  const direction = values.get('direction');
  const limit = Number(values.get('limit'));
  const questions = mode === 'choice' ? eligibleChoices(form, book, values, eligible).slice(0, limit)
    : ordered.slice(0, limit).map(word => makeQuestion(word, mode, direction));
  if (!questions.length) {
    throw new Error('정답 한 개와 서로 다른 오답 네 개를 만들 수 있는 단어가 필요해요.');
  }
  clearInterval(clockTimer);
  clearTimeout(nextTimer);
  const prior = study;
  study = {
    bookId: book.id, mode, words: questions.map(question => question.word), flash, index: 0, answers: [],
    stage: 0, graded: null, tagChoices: [], seconds: Number(values.get('seconds')), questions,
    allTags: Object.values(partsOfSpeech), questionStarted: Date.now(),
  };
  if (flash) {
    study.flashId = crypto.randomUUID();
    study.flashRevision = 0;
    study.flashRun = { remaining: questions.slice(), covered: 0, batchNumber: 0, batchSize: 0 };
    beginFlashBatch();
  }
  try {
    commit(next => {
      saveStudyPreferences(next, mode, values, flash);
      if (flash) storeFlash(next);
    });
  } catch (error) {
    study = prior;
    throw error;
  }
  if (mode === 'match') {
    study.matchRounds = matchingRounds(study.words);
    study.matchRoundIndex = 0;
    study.wrongPairs = 0;
    study.failedRounds = 0;
    beginRound();
  }
  if (mode === 'choice' || mode === 'pos') startQuestionTimer();
  location.hash = `#study/${book.id}`;
}

function editFlashSettings() {
  formModal('낱말카드 설정', 'flash-settings', `<div class="form-grid">${flashFields(study.flash)}</div>`);
}

function storeFlash(next) {
  const run = study.flashRun;
  const ids = questions => questions.map(question => question.word.id);
  next.flashSessions ??= {};
  next.flashSessions[study.bookId] = {
    id: study.flashId, revision: study.flashRevision,
    flash: { ...study.flash }, stage: study.stage, words: study.words.map(word => word.id),
    answers: study.answers.map(answer => ({ ...answer })),
    run: { ...run, queue: ids(run.queue), remaining: ids(run.remaining) },
  };
}

function restoreFlash(book) {
  const saved = data.flashSessions?.[book.id];
  if (!saved) return null;
  const byId = new Map(book.words.map(word => [word.id, word]));
  if (!saved.words.length || saved.words.some(id => !byId.has(id))) return null;
  const questions = ids => ids.map(id => makeQuestion(byId.get(id), 'flash', saved.flash.direction));
  const queue = questions(saved.run.queue);
  const current = queue[saved.run.position];
  const stage = current ? Math.min(saved.stage, flashStages(current).length - 1) : 0;
  return {
    bookId: book.id, mode: 'flash', words: saved.words.map(id => byId.get(id)), flash: { ...saved.flash },
    answers: saved.answers.map(answer => ({ ...answer })), stage,
    flashId: saved.id, flashRevision: saved.revision,
    flashRun: { ...saved.run, queue, remaining: questions(saved.run.remaining) },
  };
}

function checkFlashRevision(next) {
  const saved = next.flashSessions?.[study.bookId];
  if (!saved || saved.id !== study.flashId || saved.revision !== study.flashRevision) {
    throw new Error('다른 탭에서 이 학습이 변경됐어요. 단어장으로 돌아가 이어서 학습해 주세요.');
  }
}

function changeFlash(change, update = () => {}) {
  const run = study.flashRun;
  const previous = {
    stage: study.stage, flash: study.flash, answers: [...study.answers], flashRevision: study.flashRevision,
    flashRun: { ...run, queue: [...run.queue], remaining: [...run.remaining] },
  };
  try {
    change();
    commit(next => {
      checkFlashRevision(next);
      update(next);
      study.flashRevision++;
      storeFlash(next);
    });
  } catch (error) {
    Object.assign(study, previous);
    throw error;
  }
}

function applyFlashSettings(settings, restart) {
  changeFlash(() => {
    study.flash = settings;
    const questionFor = word => makeQuestion(word, 'flash', settings.direction);
    if (restart) {
      const ids = new Set(study.words.map(word => word.id));
      const words = getBook(study.bookId).words.filter(word => ids.has(word.id));
      const remaining = orderFlashWords(words, settings.order).map(questionFor);
      study.answers = [];
      study.flashRun = { remaining, covered: 0, batchNumber: 0, batchSize: 0 };
      beginFlashBatch();
    } else {
      const run = study.flashRun;
      run.queue = run.queue.map(question => questionFor(question.word));
      run.remaining = run.remaining.map(question => questionFor(question.word));
      study.stage = 0;
    }
  }, next => {
    next.preferences ??= {};
    next.preferences.flash = settings;
  });
}

function setFlashRound(queue, round) {
  if (study.flash.order === 'random') queue = shuffled(queue);
  else if (study.flash.order === 'name') {
    queue = [...queue].sort((a, b) => a.word.term.localeCompare(b.word.term, 'ko', { sensitivity: 'base' }));
  }
  Object.assign(study.flashRun, { queue, round, position: 0, answerStart: study.answers.length });
  study.stage = 0;
}

function beginFlashBatch() {
  const run = study.flashRun;
  const queue = run.remaining.splice(0, study.flash.batch);
  run.covered += run.batchSize;
  run.batchSize = queue.length;
  run.batchNumber++;
  setFlashRound(queue, 1);
}

function missedFlashQuestions() {
  const run = study.flashRun;
  return run.queue.filter((_, index) => study.answers[run.answerStart + index]?.correct === false);
}

function flashCheckpoint() {
  const run = study.flashRun;
  if (run.position < run.queue.length) return null;
  if (missedFlashQuestions().length) return 'review';
  return run.remaining.length ? 'batch' : 'complete';
}

function flashStages(question) {
  const { word, reverse } = question;
  const forms = [word.term, word.past, word.participle].filter(Boolean);
  if (reverse) return [word.meaning, ...forms];
  return [...forms, word.meaning];
}

function flashView(book) {
  const run = study.flashRun;
  const checkpoint = flashCheckpoint();
  const roundAnswers = study.answers.slice(run.answerStart);
  const memorized = roundAnswers.filter(answer => answer.correct).length;
  const missed = roundAnswers.length - memorized;
  const batchTotal = run.batchNumber + Math.ceil(run.remaining.length / study.flash.batch);
  const current = Math.min(run.position + 1, run.queue.length);
  const total = study.words.length;
  const progress = run.covered + (run.round === 1 ? run.position : run.batchSize);
  const previous = `<button type="button" class="button light" data-action="flash-previous" aria-keyshortcuts="Backspace"${run.position ? '' : ' disabled'}>이전 단어</button>`;
  let canvas, navigation = previous, decisions, shortcuts;
  if (checkpoint) {
    const nextCount = Math.min(study.flash.batch, run.remaining.length);
    const details = {
      review: ['회차 완료', `아직 미암기한 단어 ${missed}개로 다음 회차를 시작합니다.`, '계속', 'flash-retry', '←'],
      batch: ['묶음 완료', `전체 ${total}개 중 ${progress}개를 암기했어요. 다음 묶음은 ${nextCount}개입니다.`, `다음 묶음 ${nextCount}개 시작`, 'flash-continue', '→'],
      complete: ['학습 완료', `전체 ${total}개를 암기했어요.`, '결과 보기', 'flash-continue', '→'],
    };
    const [title, message, label, action, key] = details[checkpoint];
    canvas = `<div class="flash-checkpoint"><div>
      <span class="flash-checkpoint-mark" aria-hidden="true">${checkpoint === 'review' ? '↻' : '✓'}</span>
      <h2>${title}</h2><p>${message}</p>
    </div></div>`;
    decisions = (checkpoint === 'batch' ? button('나중에 계속', 'flash-pause', 'light') : '') + button(label, action, 'primary');
    shortcuts = [[label, [key]]];
  } else {
    const question = run.queue[run.position];
    const stages = flashStages(question);
    const revealed = study.stage === stages.length - 1;
    const example = question.word.example;
    const verb = stages.length === 4;
    const note = verb && !revealed ? `${study.stage + 1}${example ? `. ${example}` : ''}` : revealed ? example : '';
    const face = verb ? ['현재형', '과거형', '과거분사', '뜻'][study.stage] : revealed ? '뒷면' : '앞면';
    canvas = `<div class="flash-board-top"><span class="flash-face-label">${face}</span>
      <span class="flash-card-position">현재 단어 <strong>${current} / ${run.queue.length}</strong></span></div>
      <div class="flash-stage"><button type="button" class="flashcard" data-action="flip" aria-keyshortcuts="ArrowUp ArrowDown"
        style="--main-size:${study.flash.mainSize / 16}rem;--example-size:${study.flash.exampleSize / 16}rem"><strong>${escape(stages[study.stage])}</strong>
        ${note ? `<p class="flash-example">${escape(note)}</p>` : ''}</button></div>`;
    navigation += button('카드 뒤집기', 'flip', 'light');
    decisions = button('미암기', 'flash-answer', '', 'no') + button('암기', 'flash-answer', 'primary', 'yes');
    shortcuts = [['카드 뒤집기', ['↑', '↓']], ['미암기', ['←']], ['암기', ['→']]];
  }
  shortcuts.push(['이전 단어', ['Backspace']]);
  return `<div class="study flash-study">
    <header class="flash-header">
      <div><p class="flash-book-name">${escape(book.name)}</p><h1>${modes.flash[0]}</h1></div>
      <div class="actions">${button('설정', 'flash-settings', 'light')}<a class="button light" href="${bookUrl(book)}">학습 나가기</a></div>
    </header>
    <div class="flash-layout">
      <section class="flash-workspace" aria-label="낱말카드 학습">
        <div class="flash-board">${canvas}</div>
        <div class="flash-actions">
          <div class="flash-navigation">${navigation}</div>
          <div class="flash-decisions">${decisions}</div>
        </div>
      </section>
      <aside class="flash-sidebar" aria-label="학습 현황과 단축키">
        <section class="panel flash-progress-panel" aria-labelledby="flash-progress-title">
          <h2 id="flash-progress-title">학습 진행</h2>
          <div class="flash-progress-total"><span>전체 진행</span><strong>${progress} <span>/ ${total}</span></strong></div>
          <progress max="${total}" value="${progress}" aria-label="전체 학습 진행률"></progress>
          <dl class="flash-summary">
            <div><dt>묶음</dt><dd>${run.batchNumber} / ${batchTotal}</dd></div>
            <div><dt>회차</dt><dd>${run.round}</dd></div>
          </dl>
          <dl class="flash-round-counts" aria-label="현재 회차 판정">
            <div class="flash-missed"><dt>미암기</dt><dd>${missed}</dd></div>
            <div class="flash-learned"><dt>암기</dt><dd>${memorized}</dd></div>
          </dl>
        </section>
        <section class="panel flash-shortcuts-panel" aria-labelledby="flash-shortcuts-title">
          <h2 id="flash-shortcuts-title">단축키</h2>
          <dl class="flash-shortcuts">${shortcuts.map(([label, keys]) =>
            `<div><dt>${label}</dt><dd>${keys.map(key => `<kbd>${key}</kbd>`).join('')}</dd></div>`).join('')}</dl>
        </section>
      </aside>
    </div>
  </div>`;
}

function studyView(book) {
  if (study.mode === 'flash') return flashView(book);
  const { mode, index, words, questions, graded, answers } = study;
  const isMatch = mode === 'match';
  const progress = isMatch ? answers.length : index;
  const current = isMatch ? progress : index + 1;
  const question = questions[index];
  let content;
  if (isMatch) content = matchView();
  else {
    const prompt = `<div class="prompt"><small>${mode === 'pos' ? '품사 선택' : '제시 단어'}</small><strong>${escape(question.prompt)}</strong></div>`;
    let input;
    if (mode === 'choice') {
      input = `<div class="options">${question.choices.map((choice, number) =>
        `<button class="button ${graded && choice === question.answer ? 'correct' : graded?.input === choice && !graded.correct ? 'incorrect' : ''}" data-action="choice" data-value="${number}" ${graded ? 'disabled' : ''}>${escape(choice)}</button>`).join('')}</div>`;
    } else if (mode === 'pos') {
      const correctTags = tags(question.word);
      input = `<div class="options">${study.allTags.map((tag, number) => {
        const selected = study.tagChoices.includes(tag);
        const style = graded && correctTags.includes(tag) ? 'correct' : selected ? (graded ? 'incorrect' : 'selected') : '';
        return `<button class="button ${style}" data-action="tag" data-value="${number}" aria-pressed="${selected}" ${graded ? 'disabled' : ''}>${escape(tag)}</button>`;
      }).join('')}</div>
        ${graded ? '' : button('정답 확인', 'grade-tags', 'primary')}`;
    } else {
      input = `<form class="stack" data-form="write"><label>내 답안<input name="answer" required autocomplete="off" spellcheck="false" value="${escape(graded?.input)}" ${graded ? 'disabled' : ''}></label>
        ${graded ? '' : '<div><button class="button primary">정답 확인</button></div>'}</form>`;
    }
    content = prompt + input + (graded ? `<p class="feedback ${graded.correct ? 'correct' : 'incorrect'}" role="status">${graded.correct ? '정답이에요.' : `${graded.timedOut ? '제한 시간이 끝났어요. ' : ''}정답은 ‘${escape(question.answer)}’이에요.`}</p>
      <div>${button(index + 1 === words.length ? '결과 보기' : '다음 문제', 'next', 'primary')}</div>` : '');
  }
  const timed = mode === 'choice' || mode === 'pos';
  return `<div class="study"><div class="study-head"><h1>${modes[mode][0]}</h1>
    <div class="actions"><a class="button light" href="${bookUrl(book)}">학습 나가기</a></div></div>
    <div class="panel stack"><div class="study-head"><span class="muted">${escape(book.name)}</span>
      <strong>${current} / ${words.length}</strong>${timed ? `<span class="tag" id="timer" aria-label="남은 시간">${graded?.timedOut ? '시간 종료' : `${graded?.remaining ?? secondsLeft()}초`}</span>` : ''}</div>
      <progress max="${words.length}" value="${progress}" aria-label="학습 진행률"></progress>${content}</div></div>`;
}

function grade(input, timedOut = false) {
  if (study.graded) return;
  const timed = study.mode === 'choice' || study.mode === 'pos';
  timedOut ||= timed && secondsLeft() === 0;
  const question = study.questions[study.index];
  if (!timedOut && study.mode === 'pos' && !study.tagChoices.length) {
    notify('품사를 하나 이상 선택해 주세요.');
    return;
  }
  let correct = false;
  if (timedOut) input = '';
  else if (study.mode === 'pos') {
    const wanted = tags(question.word);
    correct = wanted.length === study.tagChoices.length && wanted.every(tag => study.tagChoices.includes(tag));
  } else if (study.mode === 'writing') {
    const answer = normalizeAnswer(question.answer);
    const actual = normalizeAnswer(input);
    correct = question.reverse ? answer.toLowerCase() === actual.toLowerCase() : actual === answer;
  } else correct = question.answer === input;
  clearInterval(clockTimer);
  study.graded = { input, correct, timedOut, remaining: timed ? secondsLeft() : null, elapsed: Date.now() - study.questionStarted };
  render();
  main.querySelector('[data-action="next"]')?.focus();
  if (timed) {
    const session = study;
    nextTimer = setTimeout(() => {
      if (study === session && route().page === 'study') {
        try { nextQuestion(correct); } catch (error) { notify(error.message); }
      }
    }, 800);
  }
}

function nextQuestion(correct) {
  clearTimeout(nextTimer);
  const { word, prompt, answer } = study.questions[study.index];
  const { input, timedOut, elapsed } = study.graded;
  study.answers.push({ id: word.id, correct, prompt, answer, input: timedOut ? null : input,
    timedOut, elapsed, term: word.term, meaning: word.meaning });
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
  study.questionStarted = Date.now();
  study.stage = 0;
  study.graded = null;
  study.tagChoices = [];
  if (study.mode === 'choice' || study.mode === 'pos') startQuestionTimer();
  render();
  main.querySelector('[name="answer"], .options button')?.focus();
}

function judgeFlash(correct) {
  const run = study.flashRun;
  const question = run.queue[run.position];
  if (!question) return;
  const word = getBook(study.bookId).words.find(item => item.id === question.word.id);
  const decision = { id: question.word.id, correct, prompt: question.prompt, answer: question.answer, previousLearned: word.learned };
  changeFlash(() => {
    study.answers.push(decision);
    run.position++;
    study.stage = 0;
  }, next => changeFlashWord(next, decision, false));
  render();
  (main.querySelector('.flashcard') ?? main.querySelector('[data-action="flash-retry"], [data-action="flash-continue"]'))?.focus();
}

function previousFlash() {
  const run = study.flashRun;
  if (!run.position) return;
  const decision = study.answers.at(-1);
  changeFlash(() => {
    study.answers.pop();
    run.position--;
    study.stage = 0;
  }, next => changeFlashWord(next, decision, true));
  render();
  main.querySelector('.flashcard')?.focus();
}

function changeFlashWord(next, decision, undo) {
  const word = next.books.find(item => item.id === study.bookId).words.find(item => item.id === decision.id);
  if (!word) return;
  word.learned = undo ? decision.previousLearned : decision.correct;
  const counter = decision.correct ? 'right' : 'wrong';
  word[counter] = Math.max(0, (word[counter] ?? 0) + (undo ? -1 : 1));
}

function secondsLeft() {
  return Math.max(0, Math.ceil((study.deadline - Date.now()) / 1000));
}

function startQuestionTimer() {
  clearInterval(clockTimer);
  study.deadline = Date.now() + study.seconds * 1000;
  clockTimer = setInterval(tick, 200);
}

function beginRound(retry = false) {
  clearInterval(clockTimer);
  if (!retry) study.matched = new Set();
  const remaining = study.matchRounds[study.matchRoundIndex].filter(word => !study.matched.has(word.id));
  study.round = shuffled(remaining);
  study.matchOptions = shuffled(remaining);
  study.term = '';
  study.meaning = '';
  study.matchFeedback = '';
  study.deadline = Date.now() + study.seconds * 1000;
  study.roundOver = false;
  study.matchTimedOut = false;
  clockTimer = setInterval(tick, 200);
}

function tick() {
  if (!study) return;
  const left = secondsLeft();
  const timer = main.querySelector('#timer');
  if (timer) timer.textContent = `${left}초`;
  if (left === 0) {
    if (study.mode === 'match') timeOutMatching();
    else grade('', true);
  }
}

function matchView() {
  const part = (words, side) => `<div class="stack"><h3>${side === 'term' ? '단어' : '뜻'}</h3>
    ${words.filter(word => !study.matched.has(word.id)).map(word =>
      `<button class="button ${study[side] === word.id ? 'selected' : ''}" data-action="match-${side}" data-value="${escape(word.id)}" ${study.matchTimedOut ? 'disabled' : ''}>${escape(word[side])}</button>`).join('')}</div>`;
  return `<div class="study-head"><strong>라운드 ${study.matchRoundIndex + 1} / ${study.matchRounds.length}</strong>
    <span>정답 ${study.answers.length} · 오답 ${study.wrongPairs}</span>
    <strong id="timer">${study.matchTimedOut ? '시간 종료' : `${secondsLeft()}초`}</strong></div>
    <div class="options">${part(study.round, 'term')}${part(study.matchOptions, 'meaning')}</div>
    <p role="status">${study.matchFeedback}</p>
    ${study.matchTimedOut ? `<div>${button('남은 단어 다시 맞추기', 'match-retry', 'primary')}</div>`
      : study.roundOver ? `<div>${button(study.answers.length >= study.words.length ? '결과 보기' : '다음 라운드', 'match-next', 'primary')}</div>` : ''}`;
}

function chooseMatch(side, id) {
  if (study.roundOver || study.matchTimedOut) return;
  if (!secondsLeft()) {
    timeOutMatching();
    return;
  }
  study[side] = id;
  if (study.term && study.meaning) {
    if (study.term === study.meaning) {
      const word = study.round.find(item => item.id === study.term);
      study.matched.add(word.id);
      study.answers.push({ id: word.id, correct: true, prompt: word.term, answer: word.meaning });
      study.deadline = Date.now() + study.seconds * 1000;
      study.matchFeedback = '맞는 짝이에요.';
    } else {
      study.wrongPairs++;
      study.deadline -= 1000;
      study.matchFeedback = '짝이 맞지 않아 1초 차감됐어요.';
    }
    study.term = '';
    study.meaning = '';
  }
  if (study.round.every(word => study.matched.has(word.id))) endRound();
  else if (!secondsLeft()) timeOutMatching();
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
  study.matchFeedback = '라운드를 완료했어요.';
  render();
  main.querySelector('[data-action="match-next"]')?.focus();
  const session = study;
  nextTimer = setTimeout(() => {
    if (study === session && route().page === 'study') {
      try { advanceMatching(); } catch (error) { notify(error.message); }
    }
  }, 400);
}

function advanceMatching() {
  if (study?.mode !== 'match' || !study.roundOver) return;
  clearTimeout(nextTimer);
  if (study.answers.length >= study.words.length) finishStudy();
  else {
    study.matchRoundIndex++;
    beginRound();
    render();
    main.querySelector('[data-action="match-term"]')?.focus();
  }
}

function timeOutMatching() {
  if (study.matchTimedOut) return;
  clearInterval(clockTimer);
  study.matchTimedOut = true;
  study.failedRounds++;
  study.matchFeedback = `제한 시간이 끝났어요. 남은 단어 ${study.round.filter(word => !study.matched.has(word.id)).length}개를 다시 맞출 수 있어요.`;
  render();
  main.querySelector('[data-action="match-retry"]')?.focus();
}

function finishStudy() {
  const book = getBook(study.bookId);
  const results = study.mode === 'flash'
    ? [...new Map(study.answers.map(answer => [answer.id, answer])).values()]
    : study.answers;
  const record = {
    id: crypto.randomUUID(), date: Date.now(), bookId: book.id, bookName: book.name, mode: study.mode,
    correct: results.filter(item => item.correct).length, total: results.length,
    timedOut: results.filter(item => item.timedOut).length,
    seconds: study.seconds,
    mistakes: results.filter(item => !item.correct).map(({ previousLearned: _, ...answer }) => answer),
  };
  if (study.mode === 'match') record.match = { wrongPairs: study.wrongPairs, failedRounds: study.failedRounds };
  if (study.mode === 'choice' || study.mode === 'pos' || study.mode === 'writing') record.answers = results;
  commit(next => {
    if (record.answers) {
      const words = new Map(next.books.find(item => item.id === book.id).words.map(word => [word.id, word]));
      for (const answer of results) {
        const word = words.get(answer.id);
        if (word) {
          const count = answer.correct ? 'right' : 'wrong';
          word[count] = (word[count] ?? 0) + 1;
        }
      }
    }
    if (study.mode === 'flash') {
      checkFlashRevision(next);
      delete next.flashSessions[book.id];
    }
    next.history.unshift(record);
  });
  study = null;
  clearInterval(clockTimer);
  location.hash = `#result/${record.id}`;
}

function flipFlash() {
  const { queue, position } = study.flashRun;
  changeFlash(() => { study.stage = (study.stage + 1) % flashStages(queue[position]).length; });
  render();
  main.querySelector('.flashcard')?.focus();
}

async function animateFlash(action) {
  const session = study;
  const card = main.querySelector('.flashcard');
  if (!card || session.flashMoving) return;
  const flip = action === 'flip';
  const learned = action === 'learned';
  const advance = () => flip ? flipFlash() : judgeFlash(learned);
  const stage = card.parentElement;
  const reset = () => {
    card.style.removeProperty('transform');
    delete stage.dataset.feedback;
  };
  if (!card.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    try { advance(); } finally { reset(); }
    return;
  }

  session.flashMoving = true;
  let movement;
  try {
    if (!flip) stage.dataset.feedback = action;
    const direction = learned ? 1 : -1;
    const exit = flip ? [{ opacity: 1 }, { opacity: 0 }] : [
      { transform: card.style.transform || 'translateX(0) rotate(0deg)', opacity: 1 },
      { transform: `translateX(${direction * 110}%) rotate(${direction * 12}deg)`, opacity: 0 },
    ];
    movement = card.animate(exit, { duration: flip ? 80 : 180, easing: 'ease-out', fill: 'forwards' });
    if (!flip) session.flashDecisionAnimation = movement;
    await movement.finished;
    if (study !== session || !card.isConnected || dialog.open
      || route().page !== 'study' || route().id !== session.bookId) return;
    advance();
    if (flip) {
      const nextCard = main.querySelector('.flashcard');
      movement = nextCard.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 80, easing: 'ease-out' });
      await movement.finished;
    }
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
  } finally {
    movement?.cancel();
    reset();
    session.flashDecisionAnimation = null;
    session.flashMoving = false;
  }
}

async function clicks(event) {
  const target = event.target.closest('[data-action]');
  if (!target || target.disabled) return;
  const { action, value } = target.dataset;
  const book = getBook(route().id);
  const word = book?.words.find(item => item.id === value);
  try {
    switch (action) {
      case 'close': dialog.close(); break;
      case 'settings': settingsEditor(); break;
      case 'new-book': bookEditor(); break;
      case 'edit-book': bookEditor(getBook(value)); break;
      case 'new-folder': case 'edit-folder': folderEditor(value); break;
      case 'new-word': wordEditor(); break;
      case 'edit-word': wordEditor(word); break;
      case 'delete-book': case 'delete-folder': case 'delete-word': confirmDelete(action, value); break;
      case 'confirm-reset-book':
        formModal('암기 상태 초기화', 'reset-book',
          `<p>이 단어장의 모든 단어를 미암기로 바꿀까요? 오답 횟수와 학습 기록은 보존됩니다.</p><input type="hidden" name="id" value="${escape(value)}">`,
          '초기화');
        break;
      case 'import': importEditor(getBook(value)); break;
      case 'import-page': {
        currentPreview.page += Number(value);
        updateImportPreview(dialog.querySelector('form'));
        dialog.querySelector(`[data-action="import-page"][data-value="${value}"]`)?.focus();
        break;
      }
      case 'scan-folder': void refreshFolderImports(true); break;
      case 'folder': folder = value; render(); break;
      case 'select-books': selectingBooks = true; render(); break;
      case 'cancel-selection': endSelection(); render(); break;
      case 'move-selected': formModal('선택한 단어장 이동', 'move-selected', folderSelect(''), '이동'); break;
      case 'delete-selected':
        formModal('선택한 단어장 삭제', 'delete-selected',
          `<p>선택한 단어장 ${selectedBooks.size}개와 해당 학습 기록을 삭제할까요?</p>`, '삭제');
        break;
      case 'favorite-selected': updateSelectedFlags('favorite'); break;
      case 'pin-selected': updateSelectedFlags('pinned'); break;
      case 'wrong-filter':
        formModal('오답 횟수 필터', 'wrong-filter',
          numericField('minimum', '최소 오답 횟수', minimumWrong, 0, Number.MAX_SAFE_INTEGER), '적용');
        break;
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
      case 'choose-study': chooseStudy(getBook(value)); break;
      case 'setup': setup(getBook(value), target.dataset.mode); break;
      case 'result':
        if (dialog.open) dialog.close();
        location.hash = `#result/${value}`;
        break;
      case 'review': {
        const result = data.history.find(record => record.id === value);
        setup(getBook(result.bookId), 'flash', new Set(result.mistakes.map(item => item.id).filter(Boolean)));
        break;
      }
      case 'retry-study': {
        const record = data.history.find(item => item.id === value);
        setup(getBook(record.bookId), record.mode);
        break;
      }
      case 'flash-resume': {
        const resumed = restoreFlash(getBook(value));
        if (!resumed) throw new Error('단어장이 변경되어 새 낱말카드 학습을 시작해야 해요.');
        study = resumed;
        if (dialog.open) dialog.close();
        location.hash = `#study/${value}`;
        break;
      }
      case 'flash-settings':
        if (!study.flashMoving) editFlashSettings();
        break;
      case 'flash-previous':
        if (study.flashDecisionAnimation) study.flashDecisionAnimation.cancel();
        else if (!study.flashMoving) previousFlash();
        break;
      case 'flash-retry': {
        if (flashCheckpoint() !== 'review') break;
        const missed = missedFlashQuestions();
        changeFlash(() => setFlashRound(missed, study.flashRun.round + 1));
        render();
        main.querySelector('.flashcard')?.focus();
        break;
      }
      case 'flash-pause':
        if (flashCheckpoint() === 'batch') {
          changeFlash(beginFlashBatch);
          location.hash = bookUrl(book);
        }
        break;
      case 'flash-continue': {
        const checkpoint = flashCheckpoint();
        if (checkpoint === 'complete') {
          finishStudy();
        } else if (checkpoint === 'batch') {
          changeFlash(beginFlashBatch);
          render();
          main.querySelector('.flashcard')?.focus();
        }
        break;
      }
      case 'flip': await animateFlash('flip'); break;
      case 'flash-answer': await animateFlash(value === 'yes' ? 'learned' : 'missed'); break;
      case 'choice': grade(study.questions[study.index].choices[Number(value)]); break;
      case 'tag': {
        const tag = study.allTags[Number(value)];
        study.tagChoices = study.tagChoices.includes(tag) ? study.tagChoices.filter(item => item !== tag) : [...study.tagChoices, tag];
        render();
        main.querySelector(`[data-action="tag"][data-value="${value}"]`)?.focus();
        break;
      }
      case 'grade-tags': grade(study.tagChoices.join(', ')); break;
      case 'next': if (study?.graded) nextQuestion(study.graded.correct); break;
      case 'match-term': case 'match-meaning': chooseMatch(action.slice(6), value); break;
      case 'match-retry':
        beginRound(true);
        render();
        main.querySelector('[data-action="match-term"]')?.focus();
        break;
      case 'match-next': advanceMatching(); break;
    }
  } catch (error) {
    notify(error.message);
  }
}

function flashKeys(event) {
  if (study?.mode !== 'flash' || route().page !== 'study' || route().id !== study.bookId
    || dialog.open || event.defaultPrevented || event.isComposing
    || event.altKey || event.ctrlKey || event.shiftKey || event.metaKey
    || event.target.closest?.('input, textarea, select, [contenteditable]')) return;

  if (event.key === 'Backspace') {
    event.preventDefault();
    if (!event.repeat) {
      if (study.flashDecisionAnimation) study.flashDecisionAnimation.cancel();
      else main.querySelector('[data-action="flash-previous"]:enabled')?.click();
    }
    return;
  }

  const shortcuts = flashCheckpoint() ? {
    ArrowLeft: '[data-action="flash-retry"]',
    ArrowRight: '[data-action="flash-continue"]',
  } : {
    ArrowUp: '.flashcard',
    ArrowDown: '.flashcard',
    ArrowLeft: '[data-action="flash-answer"][data-value="no"]',
    ArrowRight: '[data-action="flash-answer"][data-value="yes"]',
  };
  const selector = shortcuts[event.key];
  if (!selector) return;
  const control = main.querySelector(selector);
  if (!control) return;
  event.preventDefault();
  if (!event.repeat) control.click();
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
    if (kind === 'wrong-filter') minimumWrong = Number(values.get('minimum'));
    else if (kind === 'settings') {
      commit(next => {
        next.preferences ??= {};
        Object.assign(next.preferences, {
          bookSort: values.get('bookSort'), folderSort: values.get('folderSort'), flash: readFlashPreferences(values),
        });
      });
      notify('설정을 저장했어요.');
    } else if (kind === 'flash-settings') {
      const settings = readFlashPreferences(values);
      if (settings.order !== study.flash.order || settings.batch !== study.flash.batch) {
        formModal('낱말카드 다시 시작', 'flash-settings-restart',
          '<p>순서 또는 묶음 크기를 바꾸면 첫 묶음부터 시작해요. 지금까지 저장한 암기 상태와 오답 횟수는 유지돼요.</p>'
          + Object.entries(settings).map(([key, value]) => `<input type="hidden" name="${key}" value="${escape(value)}">`).join(''),
          '다시 시작', button('설정으로 돌아가기', 'flash-settings'));
        return;
      }
      applyFlashSettings(settings, false);
    } else if (kind === 'flash-settings-restart') applyFlashSettings(readFlashPreferences(values), true);
    else if (kind === 'study') startStudy(values, form);
    else if (kind === 'import') await addImport(values);
    else handleDataForm(kind, values);
    if (dialog.open) dialog.close();
    render();
    if (kind.startsWith('flash-settings')) main.querySelector('[data-action="flash-settings"]')?.focus();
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
  bindFlashGestures(main, () => study?.mode === 'flash' && !study.flashMoving && route().page === 'study' && !dialog.open);
  document.addEventListener('click', clicks);
  document.addEventListener('keydown', flashKeys);
  main.addEventListener('dblclick', event => {
    const card = event.target.closest('[data-book-card]');
    if (!card || selectingBooks || event.target.closest('button')) return;
    const book = getBook(card.dataset.bookCard);
    if (book) location.hash = bookUrl(book);
  });
  document.addEventListener('submit', submitForm);
  document.addEventListener('input', event => {
    if (event.target.form?.dataset.form === 'study') updateStudyAvailable(event.target.form);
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
    const selectedId = event.target.dataset.bookSelect;
    if (selectingBooks && selectedId) {
      if (event.target.checked) selectedBooks.add(selectedId);
      else selectedBooks.delete(selectedId);
      event.target.closest('.book-card').classList.toggle('is-selected', event.target.checked);
      main.querySelector('#book-selection').innerHTML = selectionToolbar();
    }
    if (event.target.id === 'book-sort') {
      try {
        commit(next => {
          next.preferences ??= {};
          next.preferences.bookSort = event.target.value;
        });
        main.querySelector('#book-results').innerHTML = libraryResults();
      } catch (error) {
        event.target.value = data.preferences?.bookSort ?? 'new';
        notify(error.message);
      }
    }
    if (event.target.id === 'word-filter') {
      wordFilter = event.target.value;
      main.querySelector('#word-results').innerHTML = wordResults(getBook(route().id));
    }
    if (event.target.name === 'file' && dialog.contains(event.target)) previewImport(event.target);
    if (['filterDays', 'importDay'].includes(event.target.name)) updateImportPreview(event.target.form);
  });
  window.addEventListener('hashchange', () => {
    if (route().page !== 'books') endSelection();
    if (route().page !== 'study' || (study && route().id !== study.bookId)) {
      clearInterval(clockTimer);
      clearTimeout(nextTimer);
      study = null;
    }
    render({ animateMetrics: true });
    window.scrollTo(0, 0);
    const focus = route().page === 'study'
      ? main.querySelector('[name="answer"], .flashcard, .options button') ?? main
      : main;
    focus.focus({ preventScroll: true });
  });
  render({ animateMetrics: true });
  void refreshFolderImports();
} catch (error) {
  main.innerHTML = empty(`단어장을 열 수 없어요. ${escape(error.message)}`);
  document.querySelector('.header-action').disabled = true;
}
