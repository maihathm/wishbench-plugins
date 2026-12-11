start('Bài liên quan', async () => {
  const papers = await get('/papers'); result(papers, __('Thư viện còn trống.'));
  if (!papers.length) return;
  const pick = el('select');
  for (const p of papers) pick.append(new Option(p.title, p.slug));
  $('#controls').append(field(__('Chọn bài để so sánh'), pick));
  let request = 0;
  async function show() {
    const seq = ++request, rows = await get('/related?slug=' + encodeURIComponent(pick.value));
    if (seq !== request) return;
    result(rows, __('Chưa thấy bài nào có điểm chung.'));
    for (const r of rows) {
      const why = [[__('Thẻ'), r.tags], [__('Tác giả'), r.authors], [__('Từ chung'), r.words]].filter(([, xs]) => xs.length);
      card(r.title, why.map(([k, xs]) => k + ' · ' + xs.join(', ')).join(' / '), button(__('Mở bài'), () => mynas.go('#/p/' + encodeURIComponent(r.slug))));
    }
  }
  pick.onchange = () => action(show); await show();
});
