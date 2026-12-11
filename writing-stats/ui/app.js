start('Tiến độ bản thảo', async () => {
  const goal = input('5000', 'number'); goal.min = '0'; goal.max = '100000000';
  $('#controls').append(form([field(__('Mục tiêu tổng số từ'), goal)], __('Lưu'), async () => { await post('/goal', { goal: goal.value }); await show(); }));
  async function show() {
    const d = await get('/stats');
    goal.value = d.goal;
    result(d.rows, __('Chưa có bản thảo.'));
    $('#results').prepend(el('h2', d.total.toLocaleString(locale()) + (d.goal ? ' / ' + d.goal.toLocaleString(locale()) : '') + ' ' + __('từ')));
    for (const r of d.rows) card(r.file, r.words.toLocaleString(locale()) + ' ' + __('từ'), source(r.file));
    if (d.history.length) $('#results').append(el('h2', __('Tổng theo ngày')));
    for (const r of d.history.toReversed()) card(r.day, r.total.toLocaleString(locale()) + ' ' + __('từ'));
    if (d.partial) showStatus(__('Kết quả một phần do giới hạn quét.'));
  }
  await show();
});
