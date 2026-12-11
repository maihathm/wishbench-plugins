start('Việc trong ghi chú', async () => {
  const { rows, partial } = await get('/tasks');
  result(rows, __('Không có việc chưa hoàn thành.'));
  for (const row of rows) card(row.text, row.file + ':' + row.line, source(row.file));
  if (partial) showStatus(__('Kết quả một phần do giới hạn quét.'));
});
