'use strict';
// Rekap kehadiran & nilai: fungsi murni, tanpa akses database.

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const SUBJECTS = { IND: 'Bahasa Indonesia', MAT: 'Matematika', '': 'Tanpa mata pelajaran' };
const CODES = { present: 'H', late: 'T', sick: 'S', excused: 'I', absent: 'A' };
const LEGACY = { H: 'present', S: 'sick', I: 'excused', A: 'absent' };

const longDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const wibDate = (ms) => new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);
const byNumber = (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0);
const average = (values) => values.length ? String(Math.round(values.reduce((a, b) => a + b, 0) / values.length * 10) / 10).replace('.', ',') : '-';

// Juli–Desember = Ganjil, Januari–Juni = Genap.
function schoolTerm(iso) {
  const year = Number(iso.slice(0, 4)), odd = Number(iso.slice(5, 7)) >= 7;
  const first = odd ? year : year - 1;
  return `Tahun Pelajaran ${first}/${first + 1} Semester ${odd ? 'Ganjil' : 'Genap'}`;
}

function legacySubject(klass) {
  const text = String(klass?.subject || '').toLowerCase();
  const mat = /matematika|\bmtk\b|\bmat\b/.test(text), ind = /indonesia|\bind\b/.test(text);
  return mat === ind ? '' : (mat ? 'MAT' : 'IND');
}

// Sesi absensi admin lama (di dokumen state) → bentuk penyimpanan lessonAttendance.
function fromLegacySession(session, klass, id) {
  const students = new Map((klass?.students || []).map((student) => [student.id, student]));
  const createdAt = Date.parse(`${session.date}T00:00:00+07:00`) || 0;
  const record = {
    id, classId: String(session.classId || ''), subject: legacySubject(klass), topic: String(session.topic || 'Pertemuan').slice(0, 120),
    date: String(session.date || ''), checkInOpen: false, checkInOpenedAt: null, checkInClosedAt: null, createdBy: 'admin', createdAt,
  };
  const rows = Object.entries(session.records || {}).map(([studentId, value]) => {
    const entry = typeof value === 'string' ? { status: value } : (value || {});
    const student = students.get(studentId);
    return {
      sessionId: id, studentId, studentName: student?.name || '', number: student?.number ?? 0,
      status: LEGACY[entry.status] || 'present', note: String(entry.note || '').slice(0, 300),
      submittedAt: null, verifiedAt: createdAt, verifiedBy: 'admin', updatedAt: createdAt,
    };
  });
  return { record, rows };
}

function frame(kind, klass, subject, from, to, today) {
  return {
    title: `Laporan Rekapitulasi ${kind} Murid`,
    lines: [schoolTerm(from), `Periode: ${longDate(from)} s.d. ${longDate(to > today && today >= from ? today : to)}`,
      `Kelas ${String(klass.name).replace(/^kelas\s+/i, '')} – ${SUBJECTS[subject]}`],
    date: longDate(today),
  };
}

// sessions: [{id,date,createdAt,records:[{studentId,status}]}] yang sudah difilter kelas, mapel, dan bulan.
function attendanceReport({ klass, subject, month, sessions, today }) {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  const maps = ordered.map((session) => new Map(session.records.map((row) => [row.studentId, CODES[row.status]])));
  const rows = (klass.students || []).slice().sort(byNumber).map((student, index) => {
    const marks = maps.map((map) => map.get(student.id) || '-');
    const count = (...codes) => marks.filter((mark) => codes.includes(mark)).length;
    const totals = [count('H', 'T'), count('S'), count('I'), count('A')];
    const total = totals.reduce((a, b) => a + b, 0);
    return [index + 1, student.name, ...marks, ...totals.map((n) => n || '-'), total || '-', total ? `${Math.round(totals[0] / total * 100)}%` : '-'];
  });
  return {
    ...frame('Presensi', klass, subject, `${month}-01`, `${month}-${String(last).padStart(2, '0')}`, today),
    landscape: ordered.length > 8,
    sections: ordered.length ? [{
      label: 'REKAPITULASI KEHADIRAN MURID',
      head: ['NO', 'NAMA', ...ordered.map((s) => `${s.date.slice(8, 10)}/${s.date.slice(5, 7)}`), 'HADIR', 'SAKIT', 'IZIN', 'ALFA', 'TOTAL', '%'],
      rows,
    }] : [],
    notes: ordered.length ? ['Kode: H = hadir, T = terlambat (dihitung hadir), S = sakit, I = izin, A = alfa, - = belum dicatat.'] : [],
  };
}

// results: [{studentId,assessmentId,title,contentType,score,submittedAt}] · others: nilai manual/kuis lama (tanpa mapel).
function gradeReport({ klass, subject, from, to, results, others, today }) {
  const students = (klass.students || []).slice().sort(byNumber);
  const sections = [], notes = [];
  const table = (label, prefix, items, keyOf, titleOf) => {
    const columns = new Map();
    for (const item of [...items].sort((a, b) => a.at.localeCompare(b.at))) if (!columns.has(keyOf(item))) columns.set(keyOf(item), titleOf(item));
    if (!columns.size) return;
    const keys = [...columns.keys()];
    const score = new Map(items.map((item) => [`${item.studentId}|${keyOf(item)}`, item.score]));
    sections.push({
      label,
      head: ['NO', 'NAMA', ...keys.map((_, i) => prefix + (i + 1)), 'RATA-RATA'],
      rows: students.map((student, index) => {
        const values = keys.map((key) => score.get(`${student.id}|${key}`));
        return [index + 1, student.name, ...values.map((v) => v ?? '-'), average(values.filter((v) => v != null))];
      }),
    });
    notes.push(...keys.map((key, i) => `${prefix}${i + 1} = ${columns.get(key)}`));
  };
  const inPeriod = results.map((item) => ({ ...item, at: wibDate(item.submittedAt) })).filter((item) => item.at >= from && item.at <= to);
  table('NILAI UJIAN', 'U', inPeriod.filter((i) => i.contentType === 'EXAM'), (i) => i.assessmentId, (i) => i.title);
  table('NILAI LATIHAN (NILAI TERBAIK)', 'L', inPeriod.filter((i) => i.contentType === 'PRACTICE'), (i) => i.assessmentId, (i) => i.title);
  table('NILAI LAIN (TANPA MATA PELAJARAN)', 'N', others.filter((o) => o.date >= from && o.date <= to).map((o) => ({ ...o, at: o.date })),
    (i) => `${i.title}|${i.date}`, (i) => `${i.title} (${longDate(i.date)})`);
  if (sections.length) notes.push('Rata-rata dihitung dari nilai yang ada; tanda - berarti belum mengerjakan.');
  return { ...frame('Nilai', klass, subject, from, to, today), landscape: sections.some((s) => s.head.length > 11), sections, notes };
}

function masteryZone(earned, maximum) {
  if (!(maximum > 0)) return null;
  const ratio = earned / maximum;
  return ratio >= .8 ? 'green' : ratio >= .5 ? 'yellow' : 'red';
}

module.exports = { SUBJECTS, schoolTerm, legacySubject, fromLegacySession, attendanceReport, gradeReport, wibDate, masteryZone };
