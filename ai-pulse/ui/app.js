start('Điểm tin AI', async () => {
  const query = input(__('Tìm tiêu đề hoặc từ khóa'), 'search');
  query.required = false;
  function select(options) {
    const s = el('select');
    for (const [value, label] of Object.entries(options)) s.append(new Option(label, value));
    return s;
  }
  const cats = { all: __('Tất cả'), papers: __('Bài nghiên cứu'), repos: __('Kho mã'), news: __('Tin tức') };
  const states = { new: __('Mới'), saved: __('Đã lưu'), dismissed: __('Đã bỏ qua'), all: __('Tất cả') };
  const cat = select(cats), state = select(states), sourcePick = select({ '': __('Mọi nguồn') });
  const win = select({ week: __('7 ngày'), day: __('24 giờ'), month: __('30 ngày'), all: __('Mọi lúc') });
  const sort = select({ score: __('Điểm cao nhất'), newest: __('Mới nhất') });
  const filters = el('details'), settings = el('details'), opts = el('div');
  opts.className = 'fields';
  filters.append(el('summary', __('Bộ lọc')), opts);
  opts.append(field(__('Nhóm'), cat), field(__('Trạng thái'), state), field(__('Thời gian'), win), field(__('Nguồn'), sourcePick), field(__('Thứ tự'), sort));
  const save = el('input'); save.type = 'checkbox';
  opts.append(field(__('Yêu cầu lưu tóm tắt vào ghi chú'), save), button(__('Tóm tắt kết quả'), () => ask()));
  const controls = $('#controls');
  controls.append(field(__('Tìm kiếm'), query), button(__('Cập nhật'), () => refresh()), filters, settings);
  const params = () => ({ q: query.value, cat: cat.value, state: state.value, source: sourcePick.value, window: win.value, sort: sort.value });
  async function ask(itemId) {
    const prompt = await post('/summary-prompt', { ...params(), itemId, saveNote: save.checked, lang: locale() });
    await mynas.ask({ title: prompt.title, text: prompt.text });
  }
  async function refresh(id) {
    await post('/fetch', { window: win.value, sourceId: id });
    await show();
  }
  const sourceList = el('div');
  function configure(config) {
    settings.replaceChildren(el('summary', __('Nguồn và từ khóa')));
    const keywords = el('textarea'); keywords.rows = 3; keywords.value = config.keywords.join('\n');
    settings.append(form([field(__('Từ khóa, mỗi dòng một từ'), keywords)], __('Lưu'), async () => {
      const updated = await post('/config', { keywords: keywords.value.split('\n') });
      keywords.value = updated.keywords.join('\n'); await show();
    }));
    const title = input(''), url = input('', 'url'), category = select({ news: cats.news, repos: cats.repos, papers: cats.papers });
    settings.append(form([field(__('Tên nguồn'), title), field(__('Địa chỉ nguồn HTTPS'), url), field(__('Nhóm'), category)], __('Thêm nguồn'), async () => {
      await post('/sources', { name: title.value, url: url.value, category: category.value });
      title.value = ''; url.value = ''; await show();
    }));
    settings.append(sourceList);
  }
  function showSources(sources) {
    sourceList.replaceChildren();
    for (const s of sources) {
      const line = el('div'); line.className = 'actions';
      const chk = el('input'); chk.type = 'checkbox'; chk.checked = s.enabled;
      chk.onchange = () => action(async () => {
        try { await post('/sources/toggle', { id: s.id, enabled: chk.checked }); }
        catch (e) { chk.checked = !chk.checked; throw e; }
      }, chk);
      line.append(field(s.name, chk), button(__('Quét'), () => refresh(s.id)));
      if (s.custom) line.append(button(__('Bỏ nguồn'), async () => { await post('/sources/' + encodeURIComponent(s.id) + '/delete', {}); await show(); }));
      if (s.lastError) line.append(el('small', __(s.lastError)));
      sourceList.append(line);
    }
  }
  let seq = 0, timer;
  async function show() {
    const current = ++seq;
    // Literal dots and stars in free-text query values are outside the bridge route grammar.
    const queryString = new URLSearchParams(params()).toString().replaceAll('.', '%2E').replaceAll('*', '%2A');
    const data = await get('/items?' + queryString);
    if (current !== seq) return;
    for (const [picker, labels] of [[cat, cats], [state, states]]) {
      for (const o of picker.options) o.text = labels[o.value] + ' (' + (picker === state && o.value === 'all' ? data.counts.new + data.counts.saved + data.counts.dismissed : data.counts[o.value]) + ')';
    }
    const prev = sourcePick.value;
    sourcePick.replaceChildren(new Option(__('Mọi nguồn'), ''));
    for (const s of data.config.sources) sourcePick.append(new Option(s.name, s.id));
    sourcePick.value = prev;
    if (!settings.childElementCount) configure(data.config);
    showSources(data.config.sources);
    result(data.items, data.last ? __('Không có mục phù hợp.') : __('Chưa có tin. Chọn Cập nhật để quét các nguồn.'));
    for (const r of data.items) {
      const row = card(r.title, [r.sourceName, r.published?.slice(0, 10), r.metricLabel, r.hit?.join(', ')].filter(Boolean).join(' · '));
      if (r.summary) row.append(el('p', r.summary));
      const actions = el('div'); actions.className = 'actions';
      try {
        const url = new URL(r.url);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          const a = el('a', __('Mở bản gốc')); a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; actions.append(a);
        }
      } catch { /* A feed item may have no URL. */ }
      actions.append(button(__('Tóm tắt'), () => ask(r.id)));
      for (const [next, label] of [['saved', __('Lưu vào hộp thư')], [r.state === 'new' ? 'dismissed' : 'new', r.state === 'new' ? __('Bỏ qua') : __('Đánh dấu mới')]]) {
        if (r.state !== next) actions.append(button(label, async () => { await post('/items/' + encodeURIComponent(r.id) + '/state', { state: next, lang: locale() }); await show(); }));
      }
      row.append(actions);
    }
    if (data.last) {
      const errors = data.last.perSource?.filter(s => !s.ok).map(s => s.name + ' · ' + __(s.error)) || [];
      const summary = __('Lần quét gần nhất') + ' · ' + new Date(data.last.at).toLocaleString(locale()) + ' · ' + data.last.okCount + '/' + data.last.checked;
      showStatus([summary, ...errors].join(' · '), errors.length > 0);
    }
  }
  for (const s of [cat, state, sourcePick, win, sort]) s.onchange = () => action(show);
  query.oninput = () => { clearTimeout(timer); timer = setTimeout(() => action(show), 180); };
  await show();
});
