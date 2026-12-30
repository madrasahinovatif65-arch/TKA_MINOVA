'use strict';
/* Rekap kehadiran & nilai: tampilan, cetak/PDF, dan Word (.docx tanpa pustaka). */
(function () {
  const KOP = {
    foundation: 'Yayasan NU Miftakhul Khoir Damarjati',
    school: 'MI Miftahul Khoir 1 Karangrejo',
    address: 'NPSN: 60716857 | Jl. Sumber Keling No. 11, Dsn. Krajan, Ds. Karangrejo, Kec. Purwosari, Kabupaten Pasuruan',
    town: 'Karangrejo',
  };
  const signerColumns = (report, signers) => [
    { top: ['', 'Disiapkan Oleh,'], role: 'STAF TATA USAHA,', name: signers.staffName },
    { top: [`${KOP.town}, ${report.date}`, 'Mengetahui Kepala Madrasah,'], role: `${KOP.school.toUpperCase()},`, name: signers.headName },
  ];
  const BLANK = '........................................';
  const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function masteryZoneBadge(zone) {
    if (zone === 'green') return '<span class="badge badge-success">Zona Hijau</span>';
    if (zone === 'yellow') return '<span class="badge badge-warning">Zona Kuning</span>';
    if (zone === 'red') return '<span class="badge badge-danger">Zona Merah</span>';
    return '—';
  }

  function tablesHtml(report) {
    return report.sections.map((section) => `<h3>${esc(section.label)}</h3><div class="recap-scroll"><table>
      <thead><tr>${section.head.map((cell, i) => `<th${i === 1 ? ' class="recap-name"' : ''}>${esc(cell)}</th>`).join('')}</tr></thead>
      <tbody>${section.rows.map((row) => `<tr>${row.map((cell, i) => `<td${i === 1 ? ' class="recap-name"' : ''}>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`).join('') + report.notes.map((note) => `<p class="recap-note">${esc(note)}</p>`).join('');
  }

  function documentHtml(report, signers) {
    return `<header class="recap-kop"><img src="/logo-mi.png" alt="Logo madrasah"><div><p>${esc(KOP.foundation)}</p><h1>${esc(KOP.school)}</h1><small>${esc(KOP.address)}</small></div></header>
      <h2>${esc(report.title)}</h2>${report.lines.map((line) => `<p class="recap-line">${esc(line)}</p>`).join('')}
      ${tablesHtml(report)}
      <div class="recap-sign">${signerColumns(report, signers).map((column) => `<div>${column.top.map((t) => `<p>${esc(t) || '&nbsp;'}</p>`).join('')}
        <p><b>${esc(column.role)}</b></p><p class="recap-signer"><b><u>${esc(column.name || BLANK)}</u></b></p><p>-</p></div>`).join('')}</div>`;
  }

  async function print(report, signers) {
    document.getElementById('print-root')?.remove();
    const root = document.createElement('div');
    root.id = 'print-root';
    root.innerHTML = `<style>@page { size: A4 ${report.landscape ? 'landscape' : 'portrait'}; margin: 12mm; }</style>${documentHtml(report, signers)}`;
    document.body.appendChild(root);
    await root.querySelector('img').decode().catch(() => {});
    window.print();
  }

  // ---------- Word: .docx = zip (tanpa kompresi) berisi XML ----------
  function crc32(bytes) {
    let crc = ~0;
    for (const byte of bytes) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
    }
    return ~crc >>> 0;
  }

  function zip(files) {
    const encoder = new TextEncoder(), parts = [], directory = [];
    const bytes = (...fields) => {
      const out = [];
      for (const [size, value] of fields) for (let i = 0; i < size; i++) out.push((value >>> (8 * i)) & 255);
      return new Uint8Array(out);
    };
    let offset = 0;
    for (const [name, content] of files) {
      const path = encoder.encode(name), data = typeof content === 'string' ? encoder.encode(content) : content;
      const meta = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, path.length], [2, 0]];
      parts.push(bytes([4, 0x04034b50], ...meta), path, data);
      directory.push(bytes([4, 0x02014b50], [2, 20], ...meta, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), path);
      offset += 30 + path.length + data.length;
    }
    const size = directory.reduce((sum, part) => sum + part.length, 0);
    const end = bytes([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]);
    const all = [...parts, ...directory, end];
    const output = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
    all.reduce((at, part) => { output.set(part, at); return at + part.length; }, 0);
    return output;
  }

  const xml = (value) => esc(String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''));
  const run = (text, { size = 20, bold, underline } = {}) =>
    `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/>${underline ? '<w:u w:val="single"/>' : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  const para = (text, options = {}) =>
    `<w:p><w:pPr><w:spacing w:after="${options.after ?? 0}"/><w:jc w:val="${options.align || 'center'}"/></w:pPr>${text === '' ? '' : run(text, options)}</w:p>`;
  const cell = (width, content, fill) =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${content}</w:tc>`;
  function table(widths, rows, bordered, repeatHead) {
    const sides = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
    return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${sides.map((side) => `<w:${side} w:val="${bordered ? 'single' : 'nil'}" w:sz="6" w:color="000000"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr>
      <w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map((row, i) => `<w:tr><w:trPr><w:cantSplit/>${repeatHead && i === 0 ? '<w:tblHeader/>' : ''}</w:trPr>${row.join('')}</w:tr>`).join('')}</w:tbl>`;
  }

  function docx(report, signers, logo) {
    const width = report.landscape ? 15138 : 10206;
    const image = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="720000" cy="720000"/><wp:docPr id="1" name="Logo"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="720000" cy="720000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    const rule = '<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="36" w:space="1" w:color="000000"/></w:pBdr><w:spacing w:after="120"/></w:pPr></w:p>';
    let body = table([1200, width - 2400, 1200], [[
      cell(1200, image),
      cell(width - 2400, para(KOP.foundation, { size: 28, bold: true }) + para(KOP.school, { size: 36, bold: true }) + para(KOP.address, { size: 16 })),
      cell(1200, para('')),
    ]], false) + rule + para(report.title, { size: 26, bold: true }) + report.lines.map((line) => para(line)).join('');
    for (const section of report.sections) {
      const columns = section.head.length - 2;
      const name = Math.max(1800, Math.min(4200, width - 500 - columns * 900));
      const other = Math.floor((width - 500 - name) / columns);
      const widths = [500, name, ...Array(columns).fill(other)];
      const size = columns > 16 ? 12 : columns > 10 ? 14 : 17;
      body += para(section.label, { align: 'left', bold: true, after: 80 }) + table(widths, [section.head, ...section.rows].map((row, r) =>
        row.map((value, i) => cell(widths[i], para(value, { size, bold: r === 0, align: i === 1 ? 'left' : 'center' }), r === 0 ? 'DFE6EF' : ''))), true, true) + para('');
    }
    body += report.notes.map((note) => para(note, { size: 16, align: 'left' })).join('') + para('', { after: 240 });
    const half = Math.floor(width / 2);
    body += table([half, half], [signerColumns(report, signers).map((column) => cell(half,
      column.top.map((t) => para(t)).join('') + para(column.role, { bold: true }) + para('') + para('') + para('') + para('') +
      para(column.name || BLANK, { bold: true, underline: true }) + para('-')))], false) + para('');
    const page = report.landscape ? 'w:w="16838" w:h="11906" w:orient="landscape"' : 'w:w="11906" w:h="16838"';
    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const rels = (items) => `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
    const type = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    return zip([
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
      ['_rels/.rels', rels(`<Relationship Id="rId1" Type="${type}officeDocument" Target="word/document.xml"/>`)],
      ['word/_rels/document.xml.rels', rels(`<Relationship Id="rLogo" Type="${type}image" Target="media/logo.png"/>`)],
      ['word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document ${ns}><w:body>${body}<w:sectPr><w:pgSz ${page}/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`],
      ['word/media/logo.png', logo],
    ]);
  }

  // ---------- Tampilan ----------
  function terms(today) {
    let year = Number(today.slice(0, 4)), odd = Number(today.slice(5, 7)) >= 7;
    return [0, 1, 2, 3].map(() => {
      const first = odd ? year : year - 1;
      const term = {
        label: `${odd ? 'Ganjil' : 'Genap'} ${first}/${first + 1}`,
        from: odd ? `${year}-07-01` : `${year}-01-01`, to: odd ? `${year}-12-31` : `${year}-06-30`,
      };
      if (!odd) year -= 1;
      odd = !odd;
      return term;
    });
  }

  // classes: [{id,name,subject}] · request: ApiClient.request · admin: boleh cetak & unduh.
  function mount(root, { classes, admin, request, today, toast }) {
    const previous = root.querySelector('[data-recap="class"]')?.value;
    const names = { IND: 'Bahasa Indonesia', MAT: 'Matematika', '': 'Tanpa mapel' };
    const semesters = terms(today);
    root.innerHTML = `<div class="card"><div class="card-title">Rekap Kehadiran dan Nilai</div>
      <div class="card-subtitle">${admin ? 'Pilih rekap, lalu cetak atau unduh sebagai dokumen resmi.' : 'Hanya untuk dilihat. Cetak dokumen dilakukan oleh admin.'}</div>
      <div class="toolbar recap-toolbar">
        <label>Jenis rekap<select class="form-control" data-recap="type"><option value="attendance">Kehadiran</option><option value="grades">Nilai</option></select></label>
        <label>Kelas dan mata pelajaran<select class="form-control" data-recap="class">${classes.map((c) => `<option value="${esc(c.id)}|${esc(c.subject)}">${esc(c.name)} — ${names[c.subject]}</option>`).join('')}</select></label>
        <label data-recap="month-wrap">Bulan<input type="month" class="form-control" data-recap="month" value="${today.slice(0, 7)}"></label>
        <label data-recap="term-wrap" class="hidden">Semester<select class="form-control" data-recap="term">${semesters.map((t, i) => `<option value="${i}">${t.label}</option>`).join('')}</select></label>
      </div>
      ${admin ? `<div class="toolbar recap-toolbar">
        <label>Nama staf tata usaha<input type="text" class="form-control" maxlength="80" data-recap="staffName" autocomplete="off"></label>
        <label>Nama kepala madrasah<input type="text" class="form-control" maxlength="80" data-recap="headName" autocomplete="off"></label>
        <button type="button" class="btn btn-primary" data-recap="print" disabled>Cetak / Simpan PDF</button>
        <button type="button" class="btn btn-outline" data-recap="word" disabled>Unduh Word</button>
      </div>` : ''}
      <div class="recap-view" data-recap="view" aria-live="polite"></div></div>`;
    const el = (name) => root.querySelector(`[data-recap="${name}"]`);
    if (previous && [...el('class').options].some((o) => o.value === previous)) el('class').value = previous;
    let report = null, latest = 0;
    const signers = () => ({ staffName: el('staffName').value.trim(), headName: el('headName').value.trim() });
    const ready = (value) => { report = value; if (admin) { el('print').disabled = el('word').disabled = !value?.sections.length; } };

    async function load() {
      const type = el('type').value, call = ++latest;
      el('month-wrap').classList.toggle('hidden', type !== 'attendance');
      el('term-wrap').classList.toggle('hidden', type !== 'grades');
      ready(null);
      if (!el('class').value) { el('view').innerHTML = '<div class="empty-state">Belum ada kelas untuk direkap.</div>'; return; }
      const [classId, subject] = el('class').value.split('|');
      const term = semesters[el('term').value];
      const query = new URLSearchParams(type === 'attendance'
        ? { classId, subject, month: el('month').value }
        : { classId, subject, from: term.from, to: term.to });
      el('view').innerHTML = '<div class="empty-state">Menyusun rekap...</div>';
      try {
        const response = await request(`/recap/${type}?${query}`);
        if (call !== latest) return;
        if (admin && !el('staffName').value && !el('headName').value) {
          el('staffName').value = response.signers?.staffName || '';
          el('headName').value = response.signers?.headName || '';
        }
        ready(response.report);
        const data = response.report;
        el('view').innerHTML = (data.warning ? `<div class="alert alert-warning">${esc(data.warning)}</div>` : '') +
          (data.sections.length ? tablesHtml(data) : `<div class="empty-state">Belum ada ${type === 'attendance' ? 'sesi absensi pada bulan ini' : 'nilai pada semester ini'}.</div>`);
      } catch (err) {
        if (call === latest) el('view').innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
      }
    }

    ['type', 'class', 'month', 'term'].forEach((name) => el(name).addEventListener('change', load));
    if (admin) {
      ['staffName', 'headName'].forEach((name) => el(name).addEventListener('change', () => {
        request('/recap/signers', { method: 'PUT', body: signers() }).catch((err) => toast(`Nama penanda tangan gagal disimpan: ${err.message}`, 'error'));
      }));
      el('print').addEventListener('click', () => report && print(report, signers()));
      el('word').addEventListener('click', async () => {
        if (!report) return;
        try {
          const response = await fetch('/logo-mi.png');
          if (!response.ok) throw new Error('Logo gagal dimuat.');
          const file = docx(report, signers(), new Uint8Array(await response.arrayBuffer()));
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([file], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
          link.download = `${report.title} ${report.lines[2]} ${report.lines[0].split(' Semester ')[1]}`.replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim() + '.docx';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        } catch (err) { toast(`Gagal membuat Word: ${err.message}`, 'error'); }
      });
    }
    load();
  }

  const api = { mount, docx, documentHtml, terms, masteryZoneBadge };
  if (typeof module !== 'undefined') module.exports = api;
  else window.Recap = api;
})();
