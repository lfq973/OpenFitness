'use strict';
// One player at a time. The catalogue and the exercise screen use the same adapter.
let previewPlayer,
  libPlaying = true,
  browseMode = 'browse',
  libraryFilter = 'all',
  lastSearch = '';
function playerView(id, lib = false) {
  if (!id) return '';
  return `<div class="model">
    <div id="${lib ? 'demo' : 'viewport'}" style="background-image:url('${esc(poster(id))}')"></div>
    <span class="corner">${ico('Rotate3D', 18)} 拖动旋转</span>
    <div class="playback">${ib(lib ? 'libReplay' : 'replay', 'RotateCcw', '重播', '', 'glass', 17)}${ib(lib ? 'libPlay' : 'play', 'Pause', '暂停动画', '', 'glass', 18)}${btn(lib ? 'libBack' : 'angle', '背面', 'glass')}</div>
  </div>`;
}
function attachPlayer(el, id) {
  const box = el.parentElement;
  const fallback = () => {
    box.querySelector('.corner').textContent = '动作示意';
    box.querySelector('.playback').hidden = true;
  };
  el.addEventListener('motionready', (e) => {
    if (e.detail.mode === 'webgl') return;
    if (e.detail.mode !== 'frames') return fallback();
    box.querySelector('.corner').textContent = '分步示意';
    box.querySelector('.playback button:last-child').hidden = true;
  });
  try {
    const player = window.OFMotion.mount(el, id);
    player.ready?.catch?.(fallback);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      player.pause();
      if (el.id === 'demo') libPlaying = false;
      else playing = false;
      setPlayButton(box.querySelector('.playback button:nth-child(2)'), false);
    }
    return player;
  } catch (e) {
    console.warn('motion', e);
    fallback();
    return null;
  }
}
function setPlayButton(el, on) {
  el.innerHTML = ico(on ? 'Pause' : 'Play', 18);
  el.setAttribute('aria-label', on ? '暂停动画' : '播放动画');
}
function stopPreview() {
  previewPlayer?.destroy();
  previewPlayer = null;
}
const allMoves = () => [...(data.program.customExercises || []), ...Object.values(Plan.guide)];
const muscleFilters = {
  all: '全部',
  upper: '胸肩',
  back: '背臂',
  lower: '臀腿',
  core: '核心',
  cardio: '有氧',
  release: '舒展',
  own: '自建',
};
const muscles = {
  upper: /肩|胸/,
  back: /背|手臂|二头|三头|肘|前臂/,
  lower: /臀|腿|股|髋|足踝|踝/,
  core: /骨盆|核心|腹/,
  cardio: /步行|跑|泳|走|有氧|耐力/,
  release: /伸展|拉伸|放松|泡沫|活动|开书|呼吸|绕环|旋转/,
};
function libraryView() {
  browseMode = 'browse';
  return (
    title('动作库', '', ib('newMove', 'Plus', '添加文字动作')) +
    `<div class="catalogue">${searchBox()}<div class="filterbar">${Object.entries(muscleFilters)
      .map(([k, label]) => btn('filter', label, k === libraryFilter ? 'chosen' : '', k))
      .join('')}</div>
    <div id="results">${searchContent()}</div></div>`
  );
}
function searchBox() {
  return `<label class="search">${ico('ListFilter', 19)}<input id="search" type="search" value="${esc(lastSearch)}" placeholder="搜索动作、肌群或器械" aria-label="搜索动作" maxlength="60"></label>`;
}
const motionType = (ex) =>
  !ex.motionId ? '文字' : ex.motionId.startsWith('anatomy:') ? '肌肉示范' : '居家示范';
const isCustomMove = (ex) => !Plan.guide[ex.id];
function searchContent() {
  const matches = allMoves().filter((ex) => {
    const text = [ex.name, ex.target, ex.equipment, ex.id, motionType(ex)].join(' ').toLowerCase();
    return (
      text.includes(lastSearch.trim().toLowerCase()) &&
      (libraryFilter === 'all' ||
        (libraryFilter === 'own' ? isCustomMove(ex) : muscles[libraryFilter].test(text)))
    );
  });
  const results = matches
    .map((ex) =>
      btn(
        'libInfo',
        thumb(ex) +
          `<span class="grow"><strong>${esc(ex.name)}</strong>
   <small>${esc(ex.target)}</small><small>${motionType(ex)}${ex.equipment ? ' · ' + esc(ex.equipment) : ''}</small></span>` +
          ico('ChevronRight', 16),
        'body librow',
        ex.id
      )
    )
    .join('');
  return `<div class="resultCount">${matches.length} 项${libraryFilter === 'all' && !lastSearch ? ' · 含不同示范版本' : ''}</div>
   <div class="group librarylist">${results || '<div class="empty">没有匹配的动作，试试其他关键词。</div>'}</div>`;
}
function updateSearch() {
  const results = $('sheet').querySelector('#pickResults') || $('results');
  if (results) results.innerHTML = searchContent();
}
document.addEventListener('input', (e) => {
  if (e.target.id !== 'search') return;
  lastSearch = e.target.value;
  updateSearch();
});
function libInfo(id) {
  const ex = Plan.lookup(data.program, id);
  const lines = [
    ['准备', ex.setup],
    ['发力', ex.action],
    ['控制', ex.control],
    ['避免', ex.avoid],
    ['简化', ex.easier],
  ];
  openSheet(
    'libInfo',
    ex.name,
    playerView(ex.motionId, true) +
      `<p>${esc(ex.target)}${ex.equipment ? ' · ' + esc(ex.equipment) : ''}</p>` +
      (browseMode === 'select'
        ? btn('useMove', replacement ? '用这个动作替换' : '添加到训练', 'primary wide', id) +
          btn('pickBack', '重新选择', 'soft wide')
        : btn('addToDay', ico('Plus', 18) + ' 加入计划', 'primary wide', id)) +
      `<div class="tips notes">${lines
        .filter(([, v]) => v)
        .map(([k, v]) => `<div><b>${k}</b><p>${esc(v)}</p></div>`)
        .join('')}</div>` +
      (isCustomMove(ex) && browseMode === 'browse'
        ? btn('deleteCustom', '从动作库移除', 'danger wide', id)
        : '')
  );
  libPlaying = true;
  if (ex.motionId) previewPlayer = attachPlayer($('demo'), ex.motionId);
}
const libraryActions = {
  libInfo,
  filter: (k, b) => {
    libraryFilter = k;
    b.parentNode.querySelectorAll('button').forEach((el) => el.classList.toggle('chosen', el === b));
    updateSearch();
  },
  libReplay: () => {
    previewPlayer?.replay();
    libPlaying = true;
    setPlayButton($('demo').parentElement.querySelector('[data-act=libPlay]'), true);
  },
  libPlay: (k, el) => {
    libPlaying = !libPlaying;
    if (libPlaying) previewPlayer?.play();
    else previewPlayer?.pause();
    setPlayButton(el, libPlaying);
  },
  libBack: (k, el) => {
    const back = el.textContent === '背面';
    if (back) previewPlayer?.back();
    else previewPlayer?.front();
    el.textContent = back ? '正面' : '背面';
  },
};
