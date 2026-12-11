start('Thói quen đọc', async () => {
  const d = await get('/habit');
  const states = { todo: __('Chưa đọc'), reading: __('Đang đọc'), done: __('Đã đọc') };
  result(Object.keys(d.years), __('Thư viện còn trống.'));
  if (!Object.keys(d.years).length) return;
  card(__('Thư viện'), Object.entries(states).map(([s, t]) => t + ' ' + (d.states[s] || 0)).join(' · '));
  card(__('Năm xuất bản'), Object.entries(d.years).map(([s, n]) => s + ' (' + n + ')').join(' · '));
  const row = card(__('Chuỗi ngày đọc') + ' · ' + d.streak, __('35 ngày gần nhất, dựa trên ngày đọc cuối ghi trong mỗi bài.'));
  const heat = el('div'); heat.className = 'heat';
  for (const r of d.days) {
    const cell = el('span', r.count || '·'); cell.className = r.count ? 'on' : '';
    cell.title = r.day + ' · ' + r.count; cell.setAttribute('aria-label', cell.title); cell.setAttribute('role', 'img'); heat.append(cell);
  }
  row.append(heat, el('small', d.days[0].day + ' — ' + d.days.at(-1).day));
  $('#results').append(el('h2', __('Đọc tiếp')));
  for (const r of d.next) card(r.title, '', button(__('Mở bài'), () => mynas.go('#/p/' + encodeURIComponent(r.slug))));
});
