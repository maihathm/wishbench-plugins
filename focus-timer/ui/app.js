start('Đồng hồ tập trung', async () => {
  let ticker;
  async function show() {
    clearInterval(ticker);
    const d = await get('/timer');
    $('#controls').replaceChildren();
    if (d.active) {
      const timer = el('strong'); timer.setAttribute('role', 'timer');
      const tick = () => {
        const left = Math.max(0, Math.ceil((d.active.until - Date.now()) / 1000));
        timer.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
        if (!left) { clearInterval(ticker); action(show); }
      };
      $('#controls').append(timer, button(__('Kết thúc sớm'), async () => { await post('/stop', { id: d.active.id }); await show(); }));
      ticker = setInterval(tick, 1000); tick();
    } else {
      const n = input('25', 'number'); n.value = 25; n.min = 1; n.max = 180;
      const title = input(''); title.required = false;
      $('#controls').append(form([field(__('Phút'), n), field(__('Công việc (tùy chọn)'), title)], __('Bắt đầu'), async () => { await post('/start', { minutes: n.value, title: title.value }); await show(); }));
    }
    result(d.sessions, __('Chưa có phiên tập trung.'));
    $('#results').prepend(el('h2', __('Tuần này (UTC)') + ' · ' + d.minutes + ' ' + __('phút')));
    for (const r of d.sessions) card(r.title || __('Tập trung'), new Date(r.start).toLocaleString(locale()) + ' · ' + (r.active ? __('Đang chạy') : Math.floor((r.end - r.start) / 60000) + ' ' + __('phút')));
  }
  await show();
});
