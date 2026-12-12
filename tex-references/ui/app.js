start('Kiểm tra tham chiếu LaTeX', () => {
  const guidance = __('Dán bản thảo và các mục BibTeX được trích dẫn.');
  const controls = $('#controls');
  const results = $('#results');
  const summary = $('#status');
  function sourceInput(title) {
    const label = el('label', title);
    const input = el('textarea');
    input.spellcheck = false;
    input.oninput = () => {
      results.replaceChildren(el('p', guidance));
      showStatus();
    };
    label.append(input);
    controls.append(label);
    return input;
  }
  const tex = sourceInput(__('Mã nguồn LaTeX'));
  const bib = sourceInput(__('Nguồn BibTeX'));
  const kinds = {
    'missing-label': __('Thiếu nhãn'), 'duplicate-label': __('Nhãn trùng'),
    'missing-entry': __('Thiếu mục BibTeX'), 'duplicate-entry': __('Khóa BibTeX trùng'),
    'bib-key': __('Đầu mục BibTeX không hợp lệ'), 'bib-unclosed': __('Mục BibTeX chưa đóng')
  };
  results.append(el('p', guidance));
  controls.append(button(__('Kiểm tra bản thảo'), async () => {
    const input = { tex: tex.value, bib: bib.value };
    const encoder = new TextEncoder();
    if (Object.values(input).some(s => s.length > 256 * 1024 || encoder.encode(s).length > 256 * 1024))
      throw new Error('Mỗi nguồn được nhập tối đa 256 KiB.');
    if (!input.tex.trim()) { tex.focus(); throw new Error('Hãy nhập mã nguồn LaTeX.'); }
    const report = await mynas.api('/check', { method: 'POST', json: input });
    if (input.tex !== tex.value || input.bib !== bib.value) return;
    result(report.rows, __('Không tìm thấy lỗi tham chiếu trong nguồn đã nhập.'));
    for (const row of report.rows) {
      const where = (row.source === 'tex' ? 'LaTeX' : 'BibTeX') + ' L' + row.line;
      card(kinds[row.kind] + ' · ' + row.key, where);
    }
    const counts = [__('Nhãn') + ' ' + report.labels, __('Mục BibTeX') + ' ' + report.entries, __('Vấn đề') + ' ' + report.total];
    if (report.total > report.rows.length) counts.push(__('Chỉ hiển thị 200 vấn đề.'));
    summary.textContent = counts.join(' · ');
  }));
});
