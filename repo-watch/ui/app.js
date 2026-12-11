start('Theo dõi kho mã', async () => {
  const repo = input('owner/repo');
  $('#controls').append(form([field(__('Kho GitHub'), repo)], __('Theo dõi'), async () => { await post('/repos', { repo: repo.value }); repo.value = ''; await show(); }));
  async function show() {
    const rows = await get('/repos'); result(rows, __('Thêm một kho mã để theo dõi.'));
    for (const r of rows) {
      const data = [r.stars != null ? r.stars + ' ★' : '', r.releaseAt != null ? r.tag || __('Chưa có bản phát hành') : '', r.checked != null ? new Date(r.checked).toLocaleString(locale()) : __('Chưa cập nhật')];
      const row = card(r.repo, data.filter(Boolean).join(' · '), button(__('Cập nhật'), async () => { await post('/refresh', { repo: r.repo }); await show(); }));
      if (r.error) row.append(el('small', __('Lần cập nhật thất bại. Đang hiển thị dữ liệu đã lưu.') + ' ' + __(r.error)));
    }
    showStatus(__('Mỗi giờ tối đa một yêu cầu cho mỗi kho, luân phiên kiểm tra sao và bản phát hành.'));
  }
  await show();
});
