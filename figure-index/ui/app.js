start('Mục lục hình và bảng', async () => {
  const controls = $('#controls');
  const type = el('select');
  const search = el('input');
  search.type = 'search';
  const figures = __('Hình'), tables = __('Bảng');
  for (const [value, text] of [['all', __('Tất cả')], ['figure', figures], ['table', tables]]) {
    const option = el('option', text);
    option.value = value;
    type.append(option);
  }
  for (const [input, id, text] of [[search, 'search', __('Tìm kiếm')], [type, 'type', __('Loại')]]) {
    const label = el('label', text);
    const field = el('div');
    field.className = 'field';
    label.htmlFor = input.id = id;
    field.append(label, input);
    controls.append(field);
  }
  let index;
  function render() {
    if (!index) return;
    const query = search.value.trim().toLocaleLowerCase(locale());
    const rows = index.rows.filter(row =>
      (type.value === 'all' || row.kind === type.value) &&
      [row.title, row.heading, row.file].some(s => s.toLocaleLowerCase(locale()).includes(query))
    );
    result(rows, __('Không tìm thấy hình hoặc bảng phù hợp.'));
    for (const row of rows) {
      const detail = [row.kind === 'figure' ? figures : tables, row.heading, row.file + ':' + row.line].filter(Boolean);
      card(row.title || (row.kind === 'figure' ? __('Hình chưa có chú thích') : tables), detail.join(' · '), openNote(row.file));
    }
    showStatus(index.partial ? __('Kết quả một phần do giới hạn quét.') : '');
  }
  async function refresh() { index = await mynas.api('/index'); render(); }
  type.onchange = search.oninput = render;
  const reload = button(__('Cập nhật'), refresh);
  controls.append(reload);
  await action(refresh, reload);
});
