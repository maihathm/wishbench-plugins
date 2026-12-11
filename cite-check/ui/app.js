start('Kiểm tra trích dẫn', async () => {
  const { rows, partial } = await get('/scan');
  result(rows, __('Các trích dẫn tìm thấy đều có bài đã đọc trong thư viện.'));
  for (const r of rows) card(r.id, (r.kind === 'missing' ? __('Thiếu trong thư viện') : __('Chưa ghi nhận lần đọc')) + ' · ' + r.file + ':' + r.line, source(r.file));
  if (partial) showStatus(__('Kết quả một phần do giới hạn quét.'));
});
