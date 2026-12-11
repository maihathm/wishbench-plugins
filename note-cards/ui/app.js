start('Thẻ ôn tập', async function show() {
  const { rows, duplicates, partial } = await get('/due');
  result(rows, __('Không có thẻ đến hạn. Thêm thẻ vào ghi chú theo mẫu bên dưới.'));
  for (const r of rows) {
    const row = card(r.question, r.file);
    const reveal = el('details'); reveal.append(el('summary', __('Xem đáp án')), el('p', r.answer));
    for (const [key, label] of [['again', __('Ôn lại')], ['good', __('Đã nhớ')]]) {
      reveal.append(button(label, async () => { await post('/grade', { id: r.id, grade: key }); await show(); }));
    }
    row.append(reveal);
  }
  $('#results').append(el('pre', '- [card:id] ' + __('Câu hỏi') + ' :: ' + __('Đáp án')));
  showStatus([partial ? __('Kết quả một phần do giới hạn quét.') : '', duplicates.length ? __('Mã thẻ trùng') + ' · ' + duplicates.join(', ') : ''].filter(Boolean).join(' '));
});
