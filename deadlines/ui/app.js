start('Hạn chót', async () => {
  const title = input(__('Tên hội nghị')), when = input('2027-03-14 AoE');
  const add = el('details'); add.append(el('summary', __('Thêm hạn chót')));
  add.append(form([field(__('Tên'), title), field(__('Ngày AoE hoặc ISO có múi giờ'), when)], __('Lưu'), async () => {
    await post('/dates', { title: title.value, when: when.value }); title.value = ''; add.open = false; await show();
  }));
  $('#controls').append(add, button(__('Xuất lịch .ics'), async () => {
    const calendar = await get('/calendar');
    const box = el('textarea'); box.value = calendar; box.readOnly = true; box.rows = 8;
    box.setAttribute('aria-label', __('Nội dung lịch')); $('#results textarea')?.remove(); $('#results').prepend(box); box.focus(); box.select();
  }));
  async function show() {
    const rows = await get('/dates');
    result(rows, __('Chưa có hạn chót.')); const now = Date.now();
    for (const overdue of [false, true]) {
      const subset = rows.filter(r => (Date.parse(r.at) < now) === overdue);
      if (subset.length) $('#results').append(el('h2', overdue ? __('Đã qua') : __('Sắp tới')));
      for (const row of subset) card(row.title, new Date(row.at).toLocaleString(locale(), { timeZoneName: 'short' }));
    }
  }
  await show();
});
