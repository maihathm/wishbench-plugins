start('Kết quả thí nghiệm', async () => {
  const rows = await get('/results');
  const projects = el('select');
  projects.append(new Option(__('Mọi dự án'), ''));
  for (const p of new Set(rows.map(r => r.project))) projects.append(new Option(p, p));
  $('#controls').append(field(__('Dự án'), projects));
  const labels = { pos: __('Tích cực'), kill: __('Đã loại'), stop: __('Đã dừng'), neg: __('Âm tính'), done: __('Đã xong') };
  function show() {
    const selected = rows.filter(r => !projects.value || r.project === projects.value);
    result(selected, __('Chưa có kết quả thí nghiệm.'));
    for (const r of selected) {
      const row = card(r.title || r.id, [r.project, r.id, labels[r.outcome], r.hours == null ? '' : r.hours + ' GPU·h'].filter(Boolean).join(' · '));
      row.append(el('p', r.result));
    }
  }
  projects.onchange = show;
  show();
});
