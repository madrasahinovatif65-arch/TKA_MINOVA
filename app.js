'use strict';
const KEY='tka-minova-data-v1',JOIN_KEY='tka-minova-join-v1',esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),clean=(v,n)=>String(v??'').trim().slice(0,n),today=()=>new Date().toISOString().slice(0,10);
function load(){try{let d=JSON.parse(localStorage.getItem(KEY));return{classes:Array.isArray(d.classes)?d.classes:[],sessions:Array.isArray(d.sessions)?d.sessions:[],quizzes:Array.isArray(d.quizzes)?d.quizzes:[],grades:Array.isArray(d.grades)?d.grades:[]}}catch{return{classes:[],sessions:[],quizzes:[],grades:[]}}}let db=load(),view='dashboard',chosen=null,selectedClass=null,syncPending=false;const save=()=>{localStorage.setItem(KEY,JSON.stringify(db));if(syncPending)return;syncPending=true;const body=JSON.stringify(db);fetch('/api/data',{method:'PUT',headers:{'Content-Type':'application/json'},body}).then(r=>{syncPending=false;if(r.status===401||r.status===403)return logout();if(!r.ok)toast('⚠️ Data gagal disimpan ke server.')}).catch(()=>{syncPending=false;toast('⚠️ Server tidak terjangkau. Perubahan hanya tersimpan di browser ini.')})},sync=async()=>{const r=await fetch('/api/data');if(r.status===401||r.status===403)return false;if(!r.ok)throw Error('Gagal memuat data');const d=await r.json();if(!d||!Array.isArray(d.classes))return false;db={classes:d.classes||[],sessions:d.sessions||[],quizzes:(d.quizzes||[]).map(q=>({...q,html:q.html||(db.quizzes||[]).find(x=>x.id===q.id)?.html||''})),grades:d.grades||[]};localStorage.setItem(KEY,JSON.stringify(db));return true},cls=()=>db.classes.find(c=>c.id===chosen),app=document.querySelector('#app');
function toast(s){document.querySelector('.toast')?.remove();let e=document.createElement('div');e.className='toast';e.textContent=s;document.body.append(e);setTimeout(()=>e.remove(),2300)}
function cards(){return db.classes.length?`<div class="class-grid">${db.classes.map(c=>`<article class="class-card"><div class="class-card-head"><div><h3>${esc(c.name)}</h3><span class="subject">${esc(c.subject)}${c.grade?' · '+esc(c.grade):''}</span></div></div><div class="class-meta"><span>Tahun ajaran</span><strong>${esc(c.year||'—')}</strong><span>${c.students.length} siswa</span></div><div class="card-actions"><button class="button secondary" data-open="${c.id}">Daftar siswa</button><button class="button secondary" data-att="${c.id}">Presensi</button></div></article>`).join('')}</div>`:'<div class="empty"><b>Belum ada kelas</b><p>Buat kelas pertama untuk mulai mengelola siswa dan presensi.</p></div>'}
function bind(){document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{chosen=b.dataset.open;view='classes';render()});document.querySelectorAll('[data-att]').forEach(b=>b.onclick=()=>{chosen=b.dataset.att;view='attendance';render()})}
function header(title,subtitle,action=''){return `<div class="welcome"><div><span class="eyebrow">TKA MINOVA · RUANG KERJA GURU</span><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`}
let pendingStudents=[],submitAfterConfirm=null;
function downloadTemplate(){if(!window.XLSX)return toast('Template Excel tidak termuat. Periksa koneksi internet lalu muat ulang.');const ws=XLSX.utils.aoa_to_sheet([['nomor_absen','nama','pin'],[1,'Contoh Nama','1234']]);ws['!cols']=[{wch:16},{wch:30},{wch:14}];const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Daftar Siswa');XLSX.writeFile(wb,'template-siswa-tka-minova.xlsx')}
function parseCSV(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++}else if(ch==='"')quoted=false;else cell+=ch}else if(ch==='"'&&!cell)quoted=true;else if(ch===','||ch===';'||ch==='\t'){row.push(cell.trim());cell=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell=''}else cell+=ch}if(quoted)throw Error('CSV berisi tanda kutip yang belum ditutup.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);return parseMatrix(rows)}
async function parseXlsx(buffer){if(!window.XLSX)throw Error('Pustaka Excel belum termuat. Periksa koneksi internet, lalu muat ulang halaman.');const workbook=XLSX.read(buffer,{type:'array',raw:true}),sheet=workbook.Sheets[workbook.SheetNames[0]];if(!sheet)throw Error('Sheet pertama tidak ditemukan.');return parseMatrix(XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false}))}
function parseMatrix(rows){if(rows.length<2)throw Error('Tidak ada baris data di file.');const header=rows.shift().map(x=>String(x||'').replace(/^\uFEFF/,'').toLowerCase().trim().replace(/[\s-]+/g,'_')),ix={number:header.findIndex(x=>['nomor_absen','nomor','absen','student_number'].includes(x)),name:header.findIndex(x=>['nama','nama_lengkap','student_name'].includes(x)),pin:header.findIndex(x=>['pin','pin_siswa','pin_code'].includes(x))};if(Object.values(ix).some(x=>x<0))throw Error('Header harus memuat kolom nomor_absen, nama, dan pin.');return rows.map((r,i)=>({number:Number(String(r[ix.number]??'').trim()),name:clean(r[ix.name],80),pin:String(r[ix.pin]??'').trim(),row:i+2}))}

function validateImport(rows,c){const numbers=new Set(c.students.map(s=>s.number)),pins=new Set(c.students.map(s=>s.pin)),errors=[];for(const r of rows){if(!r.name||!Number.isInteger(r.number)||r.number<1||r.number>999||!/^[0-9]{4}$/.test(r.pin))errors.push(`Baris ${r.row}: nama, nomor 1–999, dan PIN 4 digit wajib valid.`);else if(numbers.has(r.number))errors.push(`Baris ${r.row}: nomor absen ${r.number} duplikat.`);else if(pins.has(r.pin))errors.push(`Baris ${r.row}: PIN duplikat.`);else{numbers.add(r.number);pins.add(r.pin)}}if(!rows.length)errors.push('Tidak ada siswa untuk diimpor.');return errors}
function render(){document.querySelector('#breadcrumb').textContent=({attendance:'Kehadiran',classes:'Kelas saya',quizzes:'Dashboard kuis',grades:'Riwayat nilai'})[view]||'Ringkasan';if(view==='quizzes')return renderQuizzes();if(view==='grades')return renderGrades();if(view==='attendance')return attendance();if(view==='classes'&&chosen)return roster();if(view==='classes'){app.innerHTML=header('Kelas saya','Kelola daftar kelas dan data siswa.','<button class="button primary" id="add-class">＋ Buat kelas</button>')+cards();document.querySelector('#add-class').onclick=newClass;return bind()}let students=db.classes.reduce((n,c)=>n+c.students.length,0);app.innerHTML=header('Dasbor','Ringkasan kelas, siswa, dan presensi.',`<span class="date">${new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date())}</span>`)+`<div class="stats"><article class="stat"><div class="stat-top">Total kelas</div><strong>${db.classes.length}</strong><small>kelas</small></article><article class="stat"><div class="stat-top">Total siswa</div><strong>${students}</strong><small>siswa</small></article><article class="stat"><div class="stat-top">Sesi presensi</div><strong>${db.sessions.length}</strong><small>sesi presensi</small></article></div><div class="section-head"><div><h2>Kelas saya</h2><p>Akses daftar siswa dan kelola kehadiran kelas.</p></div><button class="button primary" id="add-class">＋ Buat kelas</button></div>${cards()}`;document.querySelector('#add-class').onclick=newClass;bind()}
function showQuizHeaderLogout(){const button=document.querySelector('#quiz-logout');button.hidden=false;button.onclick=logout}
function renderQuizzes(){const qs=db.quizzes.filter(q=>!selectedClass||q.classId===selectedClass);app.innerHTML=header('Dashboard kuis','Kelola daftar kuis kelas dan pantau nilai yang sudah dicatat.','<button class="button primary" id="new-quiz">＋ Unggah HTML kuis</button> <button class="button secondary" id="new-structured">＋ Kuis terstruktur</button> <button class="button secondary" id="create-session">Bagikan ke murid</button>')+`<div class="stats"><article class="stat"><div class="stat-top">Total kuis</div><strong>${qs.length}</strong><small>kuis</small></article><article class="stat"><div class="stat-top">Nilai tercatat</div><strong>${db.grades.filter(g=>qs.some(q=>q.id===g.quizId)).length}</strong><small>nilai tercatat</small></article><article class="stat"><div class="stat-top">Kelas aktif</div><strong>${db.classes.length}</strong><small>kelas</small></article></div><div class="section-head"><div><h2>Bank kuis</h2><p>Daftar kuis untuk dibagikan ke murid.</p></div>${db.classes.length>1?`<select id="quiz-filter"><option value="">Semua kelas</option>${db.classes.map(c=>`<option value="${c.id}" ${selectedClass===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`:''}</div>${qs.length?`<div class="table-wrap"><table><thead><tr><th>JUDUL KUIS</th><th>KELAS</th><th>TANGGAL</th><th>DURASI</th><th>HASIL</th><th></th></tr></thead><tbody>${qs.map(q=>`<tr><td class="student-name">${q.published?'<span class="badge badge-success">Aktif</span>':'<span class="badge badge-draft">Draft</span>'}${esc(q.title)}</td><td>${esc(db.classes.find(c=>c.id===q.classId)?.name||'Kelas dihapus')}</td><td>${esc(q.date)}</td><td>${q.duration} min${q.filename?' <small>· '+esc(q.filename)+'</small>':''}</td><td>${db.grades.filter(g=>g.quizId===q.id).length} nilai</td><td class="row-actions">${q.published?`<button class="button primary" data-quiz-token="${q.id}">Buat token</button>`:`<button class="button primary" data-quiz-publish="${q.id}">Publikasikan</button>`}<details class="row-menu"><summary class="button secondary icon-only" aria-label="Aksi lainnya">⋯</summary><div class="row-menu-list">${q.published?`<button type="button" data-quiz-unpublish="${q.id}">Sembunyikan dari murid</button>`:`<button type="button" data-quiz-publish="${q.id}">Publikasikan ke murid</button>`}<button type="button" data-quiz-attempts="${q.id}">Lihat hasil</button>${q.mode==='structured'?`<button type="button" data-quiz-essay="${q.id}">Koreksi uraian</button>`:''}<button type="button" data-quiz-grade="${q.id}">Catat nilai</button><hr><button type="button" class="text-danger" data-quiz-reset="${q.id}">Reset hasil</button><button type="button" class="text-danger" data-quiz-delete="${q.id}">Hapus kuis</button></div></details></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg><b>Belum ada kuis</b><p>Buat kuis pertama atau unggah file HTML untuk mulai membagikan ke murid.</p><button class="button primary" id="empty-new-quiz">＋ Unggah HTML kuis</button></div>'}`;document.querySelector('#new-quiz').onclick=openQuizUpload;document.querySelector('#empty-new-quiz')?.addEventListener('click',openQuizUpload);document.querySelector('#new-structured').onclick=openStructuredDialog;document.querySelector('#create-session').onclick=openLiveSession;document.querySelector('#quiz-filter')?.addEventListener('change',e=>{selectedClass=e.target.value||null;render()});document.querySelectorAll('[data-quiz-token]').forEach(b=>b.onclick=()=>generateQuizToken(b.dataset.quizToken));document.querySelectorAll('[data-quiz-publish]').forEach(b=>b.onclick=()=>toggleQuizPublish(b.dataset.quizPublish));document.querySelectorAll('[data-quiz-unpublish]').forEach(b=>b.onclick=()=>toggleQuizPublish(b.dataset.quizUnpublish));document.querySelectorAll('[data-quiz-attempts]').forEach(b=>b.onclick=()=>showQuizAttempts(b.dataset.quizAttempts));document.querySelectorAll('[data-quiz-essay]').forEach(b=>b.onclick=()=>gradeEssays(b.dataset.quizEssay));document.querySelectorAll('[data-quiz-reset]').forEach(b=>b.onclick=()=>resetQuizResults(b.dataset.quizReset));document.querySelectorAll('[data-quiz-grade]').forEach(b=>b.onclick=()=>openGradeDialog(b.dataset.quizGrade));document.querySelectorAll('[data-quiz-delete]').forEach(b=>b.onclick=()=>{if(confirm('Hapus kuis ini dan nilai terkait?')){db.quizzes=db.quizzes.filter(q=>q.id!==b.dataset.quizDelete);db.grades=db.grades.filter(g=>g.quizId!==b.dataset.quizDelete);save();render();toast('Kuis dihapus')}})}
function openStructuredDialog(editId){const dialog=document.querySelector('#structured-dialog'),form=document.querySelector('#structured-form'),title=document.querySelector('#structured-title'),classSelect=document.querySelector('#structured-class'),duration=document.querySelector('#structured-duration'),container=document.querySelector('#structured-questions');title.value='';duration.value='30';classSelect.innerHTML=db.classes.map(c=>`<option value="${c.id}" ${c.id===(selectedClass||db.classes[0]?.id)?'selected':''}>${esc(c.name)}</option>`).join('');container.innerHTML='';if(editId){const quiz=db.quizzes.find(q=>q.id===editId);if(quiz&&quiz.mode==='structured'){title.value=quiz.title;duration.value=quiz.duration;classSelect.value=quiz.classId;for(const q of quiz.questions||[])addQuestionBlock(container,q)}}if(!container.children.length)addQuestionBlock(container);showDialog(dialog)}
function addQuestionBlock(container,data){const id='q'+(container.children.length+1),block=document.createElement('div');block.className='question-block';block.dataset.qid=id;block.innerHTML=`<div class="question-head"><strong>Soal ${container.children.length+1}</strong><button type="button" class="button secondary small" data-remove-q>Hapus</button></div><label>Tipe soal</label><select data-q-type required><option value="mcq">Pilihan tunggal</option><option value="multi">Pilihan ganda</option><option value="short">Isian singkat</option><option value="essay">Uraian</option></select><label>Pertanyaan</label><textarea data-q-prompt required maxlength="2000" rows="3" placeholder="Teks soal">${esc(data?.prompt||'')}</textarea><div data-q-options></div><label>Bobot soal (poin)</label><input type="number" data-q-points min="1" max="100" value="${data?.points||10}" required><hr>`;const typeSelect=block.querySelector('[data-q-type]'),optionsDiv=block.querySelector('[data-q-options]');typeSelect.value=data?.type||'mcq';typeSelect.onchange=()=>renderOptions(optionsDiv,typeSelect.value,data);block.querySelector('[data-remove-q]').onclick=()=>{block.remove();renumberQuestions(container)};renderOptions(optionsDiv,typeSelect.value,data);container.appendChild(block)}
function renderOptions(div,type,data){if(type==='mcq'||type==='multi'){const opts=(data?.options||[{id:'o1',text:''},{id:'o2',text:''}]).map((o,i)=>({id:o.id||'o'+(i+1),text:o.text||''})),correct=new Set(data?.correct||[]);div.innerHTML=`<label>Pilihan jawaban</label><div class="option-list">${opts.map((o,i)=>`<div class="option-row"><input type="${type==='mcq'?'radio':'checkbox'}" name="correct-${div.closest('.question-block').dataset.qid}" data-opt-correct="${o.id}" ${correct.has(o.id)?'checked':''}><input type="text" data-opt-text="${o.id}" maxlength="500" placeholder="Opsi ${String.fromCharCode(65+i)}" value="${esc(o.text)}" required></div>`).join('')}</div><button type="button" class="button secondary small" data-add-option>＋ Tambah opsi</button>`;div.querySelector('[data-add-option]').onclick=()=>{const list=div.querySelector('.option-list'),newId='o'+(list.children.length+1),idx=list.children.length;list.insertAdjacentHTML('beforeend',`<div class="option-row"><input type="${type==='mcq'?'radio':'checkbox'}" name="correct-${div.closest('.question-block').dataset.qid}" data-opt-correct="${newId}"><input type="text" data-opt-text="${newId}" maxlength="500" placeholder="Opsi ${String.fromCharCode(65+idx)}" required></div>`)}}else if(type==='short'){const keys=data?.accepted||[''];div.innerHTML=`<label>Kunci jawaban (alternatif yang diterima)</label><div class="key-list">${keys.map((k,i)=>`<input type="text" data-short-key="${i}" maxlength="200" placeholder="Kunci ${i+1}" value="${esc(k)}" ${i===0?'required':''}>`).join('')}</div><button type="button" class="button secondary small" data-add-key>＋ Tambah alternatif</button>`;div.querySelector('[data-add-key]').onclick=()=>{const list=div.querySelector('.key-list'),idx=list.children.length;list.insertAdjacentHTML('beforeend',`<input type="text" data-short-key="${idx}" maxlength="200" placeholder="Kunci ${idx+1}">`)}}else div.innerHTML='<p class="import-help">Jawaban uraian dikoreksi guru setelah siswa mengirim.</p>'}
function renumberQuestions(container){[...container.children].forEach((block,i)=>{block.querySelector('.question-head strong').textContent='Soal '+(i+1)})}
document.querySelector('#add-question').onclick=()=>addQuestionBlock(document.querySelector('#structured-questions'));
document.querySelector('#structured-form').onsubmit=async e=>{e.preventDefault();const title=clean(document.querySelector('#structured-title').value,100),classId=document.querySelector('#structured-class').value,duration=Number(document.querySelector('#structured-duration').value);if(!title||!classId||duration<1||duration>240)return toast('Lengkapi judul, kelas, dan durasi.');const blocks=[...document.querySelectorAll('.question-block')],questions=[];for(const block of blocks){const type=block.querySelector('[data-q-type]').value,prompt=clean(block.querySelector('[data-q-prompt]').value,2000),points=Number(block.querySelector('[data-q-points]').value);if(!prompt||points<1||points>100)return toast('Teks soal dan bobot harus diisi.');const q={id:block.dataset.qid,type,prompt,points};if(type==='mcq'||type==='multi'){const opts=[...block.querySelectorAll('[data-opt-text]')].map(inp=>({id:inp.dataset.optText,text:clean(inp.value,500)})).filter(o=>o.text);const correct=[...block.querySelectorAll('[data-opt-correct]:checked')].map(inp=>inp.dataset.optCorrect);if(opts.length<2||opts.length>8)return toast('Pilihan jawaban harus 2–8 opsi.');if(!correct.length)return toast('Pilih minimal 1 kunci jawaban.');if(type==='mcq'&&correct.length!==1)return toast('Pilihan tunggal butuh tepat 1 kunci.');q.options=opts;q.correct=correct}else if(type==='short'){const keys=[...block.querySelectorAll('[data-short-key]')].map(inp=>clean(inp.value,200)).filter(k=>k);if(!keys.length)return toast('Kunci jawaban singkat minimal 1.');q.accepted=keys}questions.push(q)}if(!questions.length)return toast('Minimal 1 soal.');const quiz={id:crypto.randomUUID(),title,classId,duration,date:today(),published:false,mode:'structured',questions};db.quizzes.push(quiz);save();render();closeDialog(document.querySelector('#structured-dialog'));toast('Kuis terstruktur disimpan.')};
function renderGrades(){const rows=db.grades.filter(g=>!selectedClass||g.classId===selectedClass).sort((a,b)=>b.date.localeCompare(a.date)),sum=rows.reduce((n,g)=>n+g.score,0),students=new Set(rows.map(g=>g.studentId));app.innerHTML=header('Riwayat nilai','Nilai siswa, kuis, tanggal, dan rata-rata hasil yang tercatat.',db.classes.length?'<button class="button primary" id="new-grade">＋ Catat nilai</button>':'')+`<div class="stats"><article class="stat"><div class="stat-top">Entri nilai</div><strong>${rows.length}</strong><small>entri nilai</small></article><article class="stat"><div class="stat-top">Rata-rata kelas</div><strong>${rows.length?(sum/rows.length).toFixed(1):'—'}</strong><small>rata-rata nilai</small></article><article class="stat"><div class="stat-top">Siswa dinilai</div><strong>${students.size}</strong><small>siswa dinilai</small></article></div><div class="section-head"><div><h2>Riwayat perolehan nilai</h2><p>Riwayat tersimpan lokal pada browser ini.</p></div>${db.classes.length>1?`<select id="grade-filter"><option value="">Semua kelas</option>${db.classes.map(c=>`<option value="${c.id}" ${selectedClass===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`:''}</div>${rows.length?`<div class="table-wrap"><table><thead><tr><th>TANGGAL</th><th>SISWA</th><th>KELAS</th><th>KUIS</th><th>NILAI</th><th>RATA-RATA SISWA</th><th>CATATAN</th></tr></thead><tbody>${rows.map(g=>{const own=rows.filter(x=>x.studentId===g.studentId);return `<tr><td>${esc(g.date)}</td><td class="student-name">${esc(db.classes.flatMap(c=>c.students).find(s=>s.id===g.studentId)?.name||'Siswa dihapus')}</td><td>${esc(db.classes.find(c=>c.id===g.classId)?.name||'Kelas dihapus')}</td><td>${esc(db.quizzes.find(q=>q.id===g.quizId)?.title||'Manual')}</td><td><span class="grade-score ${g.score>=75?'good':'low'}">${g.score}</span></td><td>${(own.reduce((n,x)=>n+x.score,0)/own.length).toFixed(1)}</td><td>${esc(g.note||'—')}</td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty"><b>Belum ada riwayat nilai</b><p>Gunakan tombol Catat nilai untuk menyimpan hasil siswa.</p></div>'}`;document.querySelector('#new-grade')?.addEventListener('click',()=>openGradeDialog());document.querySelector('#grade-filter')?.addEventListener('change',e=>{selectedClass=e.target.value||null;render()})}
let activeLiveCode=null,livePoll=null;
function openLiveSession(){const available=db.quizzes.filter(q=>q.html||q.hasHtml);if(!available.length)return toast('Unggah HTML kuis terlebih dahulu.');const select=document.querySelector('#live-session-quiz');select.innerHTML=available.map(q=>`<option value="${q.id}">${esc(q.title)}</option>`).join('');document.querySelector('#live-session-title').value=available[0].title;document.querySelector('#live-session-result').textContent='';showDialog(document.querySelector('#live-session-dialog'))}
document.querySelector('#live-session-form').onsubmit=async e=>{e.preventDefault();const quiz=db.quizzes.find(q=>q.id===document.querySelector('#live-session-quiz').value),title=clean(document.querySelector('#live-session-title').value,100);if(!quiz||!title)return toast('Pilih kuis dan judul sesi.');try{let html=quiz.html;if(!html){const hr=await fetch('/api/quiz/'+encodeURIComponent(quiz.id)+'/html'),hd=await hr.json();if(!hr.ok||!hd.html)throw Error(hd.error||'HTML kuis tidak tersedia.');html=quiz.html=hd.html}const r=await fetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,html,duration:quiz.duration})}),data=await r.json();if(!r.ok)throw Error(data.error||'Sesi gagal dibuat.');activeLiveCode=data.code;document.querySelector('#live-session-result').innerHTML=`<b>Kode sesi: ${esc(data.code)}</b><p>Alamat untuk murid pada Wi-Fi yang sama:</p><code id="join-url"></code><p id="attempt-count">Murid bergabung: 0</p><div id="session-students"></div>`;document.querySelector('#join-url').textContent=location.origin+data.joinPath;document.querySelector('#create-live-session').hidden=true;startLivePoll(data.code);toast('Sesi lokal dibuat. Bagikan alamat ke murid.')}catch(error){toast(error.message)}};
async function startLivePoll(code){if(livePoll)clearInterval(livePoll);const update=async()=>{try{const r=await fetch(`/api/join/${code}/attempts`);if(!r.ok)throw Error('Gagal mengambil daftar murid');const d=await r.json();document.querySelector('#attempt-count').textContent=`Murid bergabung / mengirim jawaban: ${d.attempts.length}`;document.querySelector('#session-students').innerHTML=d.attempts.map(a=>`<p>${esc(a.name)} · ${a.submitted?'Jawaban terkirim':'Menunggu jawaban'}</p>`).join('')||'Belum ada murid bergabung'}catch{}};await update();livePoll=setInterval(update,2500)}
function openQuizUpload(){const file=document.querySelector('#quiz-html-file');file.value='';document.querySelector('#quiz-html-info').textContent='Pilih satu file HTML. Batas ukuran 1 MB.';document.querySelector('#save-html-quiz').disabled=true;document.querySelector('#quiz-html-title').value='';document.querySelector('#quiz-html-duration').value='30';document.querySelector('#quiz-html-date').value=today();document.querySelector('#quiz-html-class').innerHTML=db.classes.map(c=>`<option value="${c.id}" ${c.id===(selectedClass||db.classes[0]?.id)?'selected':''}>${esc(c.name)}</option>`).join('');showDialog(document.querySelector('#quiz-import-dialog'));setTimeout(()=>file.click(),0)}
function showDialog(dialog){if(typeof dialog.showModal==='function'){dialog.showModal();return}dialog.setAttribute('open','');dialog.classList.add('dialog-fallback')}function closeDialog(dialog){if(typeof dialog.close==='function'&&dialog.open)dialog.close();else{dialog.removeAttribute('open');dialog.classList.remove('dialog-fallback')}}
document.querySelector('#quiz-html-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;const info=document.querySelector('#quiz-html-info'),title=document.querySelector('#quiz-html-title'),button=document.querySelector('#save-html-quiz');if(!file.name.toLowerCase().endsWith('.html')&&!file.name.toLowerCase().endsWith('.htm')){info.textContent='Pilih file berekstensi .html atau .htm.';button.disabled=true;return}if(file.size>1024*1024){info.textContent='Ukuran file melebihi batas 1 MB.';button.disabled=true;return}try{const html=await file.text();if(!html.toLowerCase().includes('<html')||!html.toLowerCase().includes('</html>'))throw Error('Konten bukan dokumen HTML lengkap.');title.value=title.value.trim()||clean(file.name.replace(/\.html?$/i,''),100);info.textContent=`${file.name} · ${(file.size/1024).toFixed(1)} KB · HTML valid. Tersimpan lokal.`;button.disabled=false}catch(err){info.textContent=err.message;button.disabled=true}};
document.querySelector('#quiz-import-form').onsubmit=async e=>{e.preventDefault();const file=document.querySelector('#quiz-html-file').files[0],title=clean(document.querySelector('#quiz-html-title').value,100),classId=document.querySelector('#quiz-html-class').value,duration=Number(document.querySelector('#quiz-html-duration').value),date=today();if(!file||!title||!db.classes.some(c=>c.id===classId)||!Number.isInteger(duration)||duration<1||duration>240)return toast('Pilih file, judul, kelas, dan durasi valid.');if(file.size>1024*1024)return toast('File HTML melebihi batas 1 MB.');try{const html=await file.text();if(!html.toLowerCase().includes('<html')||!html.toLowerCase().includes('</html>'))return toast('Konten bukan dokumen HTML lengkap.');const id=crypto.randomUUID();db.quizzes.push({id,title,classId,duration,date,html,filename:file.name});save();closeDialog(document.querySelector('#quiz-import-dialog'));render();toast('File HTML kuis berhasil diunggah')}catch{return toast('Gagal membaca atau menyimpan file HTML.')}};function openQuizDialog(){if(!db.classes.length)return toast('Buat kelas terlebih dahulu.');const f=document.querySelector('#quiz-form');f.reset();f.elements.classId.innerHTML=db.classes.map(c=>`<option value="${c.id}" ${c.id===(selectedClass||db.classes[0].id)?'selected':''}>${esc(c.name)}</option>`).join('');f.elements.date.value=today();document.querySelector('#quiz-dialog').showModal()}
function openGradeDialog(quizId=''){if(!db.classes.length)return toast('Buat kelas terlebih dahulu.');const f=document.querySelector('#grade-form');f.reset();const cs=f.elements.classId,ss=f.elements.studentId,qs=f.elements.quizId;cs.innerHTML=db.classes.map(c=>`<option value="${c.id}" ${c.id===(selectedClass||db.classes[0].id)?'selected':''}>${esc(c.name)}</option>`).join('');const update=()=>{const c=db.classes.find(x=>x.id===cs.value);ss.innerHTML=c?.students.map(s=>`<option value="${s.id}">${esc(s.number)} · ${esc(s.name)}</option>`).join('')||'';qs.innerHTML='<option value="">Manual / tanpa kuis</option>'+db.quizzes.filter(q=>q.classId===cs.value).map(q=>`<option value="${q.id}" ${q.id===quizId?'selected':''}>${esc(q.title)}</option>`).join('')};cs.onchange=update;update();if(!ss.options.length)return toast('Tambahkan siswa ke kelas terlebih dahulu.');f.elements.date.value=today();document.querySelector('#grade-dialog').showModal()}
document.querySelector('#quiz-form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget),title=clean(f.get('title'),100),classId=clean(f.get('classId'),80),duration=Number(f.get('duration')),date=clean(f.get('date'),10);if(!title||!db.classes.some(c=>c.id===classId)||!Number.isInteger(duration)||duration<1||duration>240||!/^\d{4}-\d{2}-\d{2}$/.test(date))return toast('Periksa judul, kelas, tanggal, dan durasi kuis.');db.quizzes.push({id:crypto.randomUUID(),title,classId,duration,date});save();document.querySelector('#quiz-dialog').close();render();toast('Kuis berhasil dibuat')};
document.querySelector('#grade-form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget),classId=clean(f.get('classId'),80),studentId=clean(f.get('studentId'),80),quizId=clean(f.get('quizId'),80),score=Number(f.get('score')),date=clean(f.get('date'),10),student=db.classes.find(c=>c.id===classId)?.students.find(s=>s.id===studentId);if(!student||!Number.isFinite(score)||score<0||score>100||!/^\d{4}-\d{2}-\d{2}$/.test(date))return toast('Periksa siswa, nilai 0–100, dan tanggal.');if(quizId&&!db.quizzes.some(q=>q.id===quizId&&q.classId===classId))return toast('Kuis harus dari kelas yang sama.');db.grades.push({id:crypto.randomUUID(),classId,studentId,quizId:quizId||null,score,date,note:clean(f.get('note'),120)});save();document.querySelector('#grade-dialog').close();render();toast('Nilai berhasil disimpan')};
function newClass(){document.querySelector('#class-form').reset();document.querySelector('#class-dialog').showModal()}
document.querySelectorAll('.nav-link').forEach(b=>b.onclick=()=>{view=b.dataset.view;chosen=null;document.querySelectorAll('.nav-link').forEach(x=>x.classList.toggle('active',x===b));render()});
document.querySelector('#class-form').onsubmit=e=>{e.preventDefault();let f=new FormData(e.currentTarget),name=clean(f.get('name'),60),subject=clean(f.get('subject'),50);if(!name||!subject)return toast('Nama kelas dan mata pelajaran wajib diisi.');db.classes.push({id:crypto.randomUUID(),name,subject,grade:clean(f.get('grade'),30),year:clean(f.get('year'),20),students:[]});save();document.querySelector('#class-dialog').close();view='classes';chosen=null;document.querySelectorAll('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.view==='classes'));render();toast('Kelas berhasil dibuat')};
function roster(){let c=cls();if(!c){chosen=null;view='classes';return render()}app.innerHTML=header(esc(c.name),`${esc(c.subject)} · ${esc(c.grade||'')} · Tahun ajaran ${esc(c.year||'—')} · ${c.students.length} siswa`,'<div class="roster-actions"><button class="button secondary" id="download-template">Unduh template Excel (.xlsx)</button><button class="button secondary" id="import-students">Impor Excel / CSV</button><button class="button primary" id="add-student">＋ Tambah siswa</button></div>')+`<div class="section-head"><div><h2>Daftar siswa</h2><p>PIN hanya ditampilkan sebagai titik pada halaman.</p></div><button class="button secondary" id="back">← Semua kelas</button></div>${c.students.length?`<div class="table-wrap"><table><thead><tr><th>NO. ABSEN</th><th>NAMA SISWA</th><th>PIN</th><th></th></tr></thead><tbody>${[...c.students].sort((a,b)=>a.number-b.number).map(s=>`<tr><td>${s.number}</td><td class="student-name">${esc(s.name)}</td><td class="pin-dots">••••</td><td><button class="button secondary" data-del="${s.id}">Hapus</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><b>Belum ada siswa</b><p>Tambahkan siswa untuk mulai mengelola kelas.</p></div>'}`;document.querySelector('#back').onclick=()=>{chosen=null;render()};document.querySelector('#add-student').onclick=()=>{document.querySelector('#student-form').reset();document.querySelector('#student-dialog').showModal()};document.querySelector('#download-template').onclick=downloadTemplate;document.querySelector('#import-students').onclick=()=>document.querySelector('#student-import-file').click();document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{if(confirm('Hapus siswa ini? Catatan presensinya ikut dihapus.')){c.students=c.students.filter(s=>s.id!==b.dataset.del);db.sessions.forEach(s=>{if(s.classId===c.id)delete s.records[b.dataset.del]});save();render();toast('Siswa dihapus')}})}
document.querySelector('#class-form').addEventListener('submit',e=>{const f=new FormData(e.currentTarget);if(!clean(f.get('name'),60)||!clean(f.get('subject'),50))e.preventDefault()});
document.querySelector('#student-form').addEventListener('submit',e=>{const f=new FormData(e.currentTarget),name=clean(f.get('name'),80),number=Number(f.get('number')),pin=String(f.get('pin')||''),c=cls();if(!name||!Number.isInteger(number)||number<1||number>999||!/^[0-9]{4}$/.test(pin)||c?.students.some(s=>s.number===number||s.pin===pin))e.preventDefault()});
document.querySelector('#student-form').onsubmit=e=>{e.preventDefault();let c=cls(),f=new FormData(e.currentTarget),name=clean(f.get('name'),80),number=Number(f.get('number')),pin=String(f.get('pin')||'');if(!c)return;if(!name||!Number.isInteger(number)||number<1||number>999||!/^\d{4}$/.test(pin))return toast('Periksa nama, nomor absen, dan PIN 4 digit.');if(c.students.some(s=>s.number===number))return toast('Nomor absen sudah dipakai di kelas ini.');if(c.students.some(s=>s.pin===pin))return toast('PIN sudah dipakai siswa lain di kelas ini.');c.students.push({id:crypto.randomUUID(),name,number,pin});save();document.querySelector('#student-dialog').close();render();toast('Siswa berhasil ditambahkan')};
document.querySelectorAll('[data-close-dialog]').forEach(b=>b.onclick=()=>document.querySelector(`#${b.dataset.closeDialog}`).close());
document.querySelector('#student-import-file').onchange=async e=>{const file=e.target.files[0],c=cls();e.target.value='';if(!file||!c)return;try{const rows=/\.xlsx$/i.test(file.name)?await parseXlsx(await file.arrayBuffer()):/\.csv$/i.test(file.name)?parseCSV(await file.text()):(()=>{throw Error('Pilih file .xlsx atau .csv.')})();const errors=validateImport(rows,c),preview=document.querySelector('#import-preview'),button=document.querySelector('#confirm-import');pendingStudents=errors.length?[]:rows;preview.innerHTML=errors.length?`<b>${errors.length} masalah ditemukan:</b><ul>${errors.slice(0,8).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${errors.length>8?`<p>dan ${errors.length-8} masalah lain.</p>`:''}`:`<b>${rows.length} siswa siap diimpor.</b><p>Nomor, nama, dan PIN sudah lolos validasi.</p>`;button.disabled=errors.length>0;document.querySelector('#import-dialog').showModal()}catch(error){toast(error.message||'File gagal dibaca.')} };
document.querySelector('#import-form').onsubmit=e=>{e.preventDefault();const c=cls();if(!c||!pendingStudents.length)return;const errors=validateImport(pendingStudents,c);if(errors.length)return toast(errors[0]);c.students.push(...pendingStudents.map(s=>({id:crypto.randomUUID(),number:s.number,name:s.name,pin:s.pin})));const count=pendingStudents.length;pendingStudents=[];save();document.querySelector('#import-dialog').close();render();toast(`${count} siswa berhasil diimpor`)};
document.querySelector('#import-dialog').addEventListener('close',()=>{pendingStudents=[];document.querySelector('#student-import-file').value='';document.querySelector('#import-preview').textContent='';document.querySelector('#confirm-import').disabled=true});
for(const id of ['class-dialog','student-dialog','import-dialog','quiz-dialog','grade-dialog','attempts-dialog','structured-dialog','essay-dialog'])document.querySelector('#'+id).addEventListener('click',e=>{if(e.target===e.currentTarget)closeDialog(e.currentTarget)});function attendance(){let c=cls();if(!c){app.innerHTML=header('Kehadiran','Pilih kelas untuk mencatat presensi.')+cards();return bind()}let date=document.querySelector('#att-date')?.value||today(),s=db.sessions.find(x=>x.classId===c.id&&x.date===date);app.innerHTML=header(esc(c.name),'Presensi '+esc(c.subject),'<button class="button secondary" id="back">← Pilih kelas</button>')+`<div class="section-head"><div><h2>${c.students.length} siswa</h2><p>H Hadir · S Sakit · I Izin · A Alpa</p></div></div><div class="attendance-toolbar"><input id="topic" maxlength="120" placeholder="Topik pertemuan" value="${esc(s?.topic||'')}"><input id="att-date" type="date" value="${esc(date)}"><button class="button secondary" id="all">Tandai semua hadir</button><button class="button primary" id="save-att">Simpan presensi</button></div>${c.students.length?`<div class="table-wrap"><table><thead><tr><th>NO. ABSEN</th><th>NAMA SISWA</th><th>STATUS</th><th>CATATAN</th></tr></thead><tbody>${[...c.students].sort((a,b)=>a.number-b.number).map(x=>`<tr><td>${x.number}</td><td class="student-name">${esc(x.name)}</td><td><select data-status="${x.id}"><option value="H" ${(!s?.records[x.id]||s.records[x.id].status==='H')?'selected':''}>Hadir</option><option value="S" ${s?.records[x.id]?.status==='S'?'selected':''}>Sakit</option><option value="I" ${s?.records[x.id]?.status==='I'?'selected':''}>Izin</option><option value="A" ${s?.records[x.id]?.status==='A'?'selected':''}>Alpa</option></select></td><td><input data-note="${x.id}" maxlength="140" placeholder="Catatan (opsional)" value="${esc(s?.records[x.id]?.note||'')}"></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><b>Belum ada siswa</b><p>Tambahkan siswa ke kelas terlebih dahulu.</p></div>'}`;document.querySelector('#back').onclick=()=>{chosen=null;render()};document.querySelector('#att-date').onchange=()=>render();document.querySelector('#all').onclick=()=>document.querySelectorAll('[data-status]').forEach(x=>x.value='H');document.querySelector('#save-att').onclick=()=>{let d=document.querySelector('#att-date').value;if(!d)return toast('Pilih tanggal pertemuan.');let session=db.sessions.find(x=>x.classId===c.id&&x.date===d);if(!session){session={id:crypto.randomUUID(),classId:c.id,date:d,topic:'',records:{}};db.sessions.push(session)}session.topic=clean(document.querySelector('#topic').value,120);for(let x of c.students)session.records[x.id]={status:document.querySelector(`[data-status="${CSS.escape(x.id)}"]`).value,note:clean(document.querySelector(`[data-note="${CSS.escape(x.id)}"]`).value,140)};save();render();toast('Presensi berhasil disimpan')}}
function initJoinPage(){
  const tokenMatch=location.pathname.match(/^\/join\/([A-Za-z0-9_-]{24})\/([\w-]{1,80})\/?$/),tokenOnly=location.pathname.match(/^\/join\/([A-Za-z0-9_-]{24})\/?$/),pathMatch=location.pathname.match(/^\/join(?:\/(\d{6}))?\/?$/);
  if(!pathMatch&&!tokenMatch&&!tokenOnly)return;
  const page=document.querySelector('#student-join-page'),codeInput=document.querySelector('#join-code'),nameInput=document.querySelector('#join-name');
  page.hidden=false;page.classList.add('form-stage');
  document.querySelector('.sidebar').hidden=true;document.querySelector('.main').hidden=true;
  if(tokenMatch||tokenOnly){const token=tokenMatch?.[1]||tokenOnly[1],quizId=tokenMatch?.[2]||'';codeInput.value=token+(quizId?'|'+quizId:'');document.querySelector('#join-name-field').hidden=true;nameInput.required=false;document.querySelector('#join-form').hidden=true}if(pathMatch?.[1])codeInput.value=pathMatch[1];
  const applyQuizToken=(token,quizId)=>{tokenQuizId=quizId;codeInput.value=token+'|'+quizId;document.querySelector('#join-name-field').hidden=true;nameInput.required=false;document.querySelector('#join-form').hidden=false;return startQuizToken(token,quizId)};
  let session=null,timer=null,deadline=0,answer=null,submitted=false;
  let tokenQuizId=tokenMatch?.[2]||null;
  async function startQuizToken(token,quizId){try{const r=await fetch(`/api/token/${encodeURIComponent(token)}${quizId?'/quiz/'+encodeURIComponent(quizId):''}`),d=await r.json();if(!r.ok)throw Error(d.error||'Token tidak valid.');submitted=Boolean(d.attempt);session={code:token,title:d.title,duration:d.duration};document.querySelector('#join-title').textContent=d.title;document.querySelector('#join-meta').textContent='Murid: '+d.student.name+' · '+d.duration+' menit';showQuizHeaderLogout();document.querySelector('#join-name-field').hidden=true;nameInput.required=false;document.querySelector('#join-form').hidden=true;document.querySelector('#join-done').hidden=!d.attempt;document.querySelector('#join-frame').hidden=Boolean(d.attempt);document.querySelector('#join-foot').hidden=Boolean(d.attempt);if(!d.attempt){document.querySelector('#join-frame').srcdoc=d.html;deadline=d.deadline||0;if(deadline)showTimer();else document.querySelector('#join-timer').hidden=true;progress('Jawaban belum dikirim')}else{document.querySelector('#join-done').querySelector('p').textContent='Jawaban sudah dikirim sebelumnya.'}}catch(error){document.querySelector('#join-status').textContent=error.message;document.querySelector('#join-form').hidden=false}}
  const saved=()=>{try{return JSON.parse(localStorage.getItem(JOIN_KEY))}catch{return null}};
  const progress=text=>{document.querySelector('#join-progress').textContent=text};
  function showTimer(){
    const el=document.querySelector('#join-timer');
    if(!deadline){el.hidden=true;return}
    el.hidden=false;
    const tick=()=>{
      const left=Math.max(0,deadline-Date.now()),m=Math.floor(left/60000),s=Math.floor(left%60000/1000);
      el.textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
      el.classList.toggle('low',left<=5*60000);
      if(!left){clearInterval(timer);submit(true)}
    };
    clearInterval(timer);tick();timer=setInterval(tick,1000);
  }
  function showQuiz(){
    document.querySelector('#student-join-page').classList.remove('form-stage');
    document.querySelector('#join-form').hidden=true;
    document.querySelector('#join-done').hidden=true;
    document.querySelector('#join-frame').hidden=false;
    document.querySelector('#join-foot').hidden=false;
    showTimer();
  }
  async function sendAnswers(){
    if(!session||submitted)return;
    const button=document.querySelector('#join-submit'),state=saved()||{};
    button.disabled=true;progress('Mengirim jawaban…');
    const payload={completed:true,submittedAt:new Date().toISOString(),result:answer};
    try{
      const r=tokenQuizId?await fetch(`/api/token/${encodeURIComponent(session.code)}/quiz/${encodeURIComponent(tokenQuizId)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result:answer,answer:JSON.stringify(payload).slice(0,20000)})}):await fetch('/api/join/'+session.code+'/attempts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:state.name,answer:JSON.stringify(payload).slice(0,20000)})});
      if(!r.ok)throw Error();submitted=true;localStorage.setItem(JOIN_KEY,JSON.stringify({...state,submitted:true}));clearInterval(timer);document.querySelector('#join-timer').hidden=true;document.querySelector('#join-frame').hidden=true;document.querySelector('#join-foot').hidden=true;document.querySelector('#join-done').hidden=false;document.querySelector('#join-title').textContent='Jawaban terkirim';
    }catch{button.disabled=false;progress('Gagal mengirim. Periksa sinyal lalu coba lagi.')}
  }
  document.querySelector('#submit-confirm-word').addEventListener('input',e=>{document.querySelector('#confirm-submit-quiz').disabled=e.target.value.trim()!=='SELESAI'});
  document.querySelector('#submit-confirm-form').onsubmit=e=>{e.preventDefault();if(document.querySelector('#submit-confirm-word').value.trim()!=='SELESAI')return;closeDialog(document.querySelector('#submit-confirm-dialog'));const fn=submitAfterConfirm;submitAfterConfirm=null;if(fn)fn();else sendAnswers()};
document.querySelector('#submit-confirm-dialog').addEventListener('close',()=>{document.querySelector('#submit-confirm-word').value='';document.querySelector('#confirm-submit-quiz').disabled=true});
  async function submit(auto){
    if(!session||submitted)return;
    const button=document.querySelector('#join-submit'),state=saved()||{};
    if(!auto){document.querySelector('#submit-confirm-word').value='';document.querySelector('#confirm-submit-quiz').disabled=true;showDialog(document.querySelector('#submit-confirm-dialog'));return}
    button.disabled=true;progress('Mengirim jawaban…');
    const payload={completed:true,submittedAt:new Date().toISOString(),result:answer};
    try{
      const r=tokenQuizId?await fetch(`/api/token/${encodeURIComponent(session.code)}/quiz/${encodeURIComponent(tokenQuizId)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result:answer,answer:JSON.stringify(payload).slice(0,20000)})}):await fetch('/api/join/'+session.code+'/attempts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:state.name,answer:JSON.stringify(payload).slice(0,20000)})});
      if(!r.ok)throw Error();
      submitted=true;
      localStorage.setItem(JOIN_KEY,JSON.stringify({...state,submitted:true}));
      clearInterval(timer);document.querySelector('#join-timer').hidden=true;
      document.querySelector('#join-frame').hidden=true;
      document.querySelector('#join-foot').hidden=true;
      document.querySelector('#join-done').hidden=false;
      document.querySelector('#join-title').textContent='Jawaban terkirim';
      document.querySelector('#join-meta').textContent=state.name||'';
    }catch{
      button.disabled=false;
      progress('Gagal mengirim. Periksa sinyal lalu coba lagi.');
    }
  }
  async function start(code,name){
    try{
      const r=await fetch('/api/join/'+code),d=await r.json();
      if(!r.ok)throw Error(d.error||'Sesi tidak ditemukan.');
      session={code,title:d.title,duration:d.duration};
      document.querySelector('#join-title').textContent=d.title;
      document.querySelector('#join-meta').textContent='Durasi '+d.duration+' menit · '+name;
      const startedAt=Date.now();
      localStorage.setItem(JOIN_KEY,JSON.stringify({code,name,startedAt,submitted:false}));
      deadline=startedAt+d.duration*60000;
      document.querySelector('#join-frame').srcdoc=d.html;
      showQuiz();
      progress('Jawaban belum dikirim');
    }catch(error){
      document.querySelector('#join-title').textContent='Ikut kuis';
      document.querySelector('#student-join-page').classList.add('form-stage');
      document.querySelector('#join-status').textContent=error.message;
    }
  }
  document.querySelector('#join-form').onsubmit=e=>{
    e.preventDefault();
    const code=String(codeInput.value).trim(),name=clean(nameInput.value,80);if(code.includes('|')){const [token,quizId]=code.split('|');return applyQuizToken(token,quizId)}if(/^[A-Za-z0-9_-]{24}$/.test(code))return applyQuizToken(code,tokenQuizId||'');
    if(!/^\d{6}$/.test(code)||!name){document.querySelector('#join-status').textContent='Masukkan kode 6 digit dan nama siswa.';return}
    start(code,name);
  };
  document.querySelector('#join-submit').onclick=()=>submit(false);
  // Quizzes that know the protocol post a structured result; the sandbox blocks
  // direct document access but message events still cross.
  window.addEventListener('message',e=>{
    if(!session||submitted||e.data?.type!=='tka-submit')return;
    answer=e.data.result??null;
    submit(true);
  });
  const resume=saved();
  if(tokenMatch)applyQuizToken(tokenMatch[1],tokenMatch[2]);
  else if(resume?.code&&!resume.submitted&&Date.now()-resume.startedAt<8*3600000){
    nameInput.value=resume.name||'';
    codeInput.value=resume.code;
    start(resume.code,resume.name||'Siswa');
  }else if(pathMatch?.[1]){
    // Keep the form stage (and its hidden header) until the student confirms a
    // name, so a shared /join/<code> link only prefills the code field.
    fetch('/api/join/'+pathMatch[1]).then(r=>r.json()).then(d=>{
      if(d.error)throw Error(d.error);
      document.querySelector('#join-status').textContent=d.title+' · durasi '+d.duration+' menit';
    }).catch(error=>{
      document.querySelector('#join-status').textContent=error.message;
    });
  }
}
async function toggleQuizPublish(quizId){
  const quiz=db.quizzes.find(q=>q.id===quizId);
  if(!quiz)return;
  if(!quiz.html&&!quiz.hasHtml)return toast('Unggah file HTML kuis dulu.');
  try{
    const r=await fetch('/api/quiz/'+encodeURIComponent(quizId)+'/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({published:!quiz.published})});
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'Gagal mengubah status');
    quiz.published=data.published;
    localStorage.setItem(KEY,JSON.stringify(db));
    render();
    toast(data.published?'Kuis dibagikan ke murid':'Kuis disembunyikan dari murid');
  }catch(error){toast(error.message)}
}
async function generateQuizToken(quizId){const quiz=db.quizzes.find(q=>q.id===quizId),klass=db.classes.find(c=>c.id===quiz?.classId);if(!quiz?.published)return toast('Publikasikan kuis sebelum membuat token.');if(!klass?.students?.length)return toast('Belum ada murid di kelas kuis.');const body=document.querySelector('#quiz-token-student');body.innerHTML=`<p>${esc(klass.name)} · ${klass.students.length} murid</p><div class="token-batch-actions"><button id="generate-all-tokens" class="button primary">Buat semua token</button><span id="token-batch-status"></span></div><div id="quiz-token-table"></div>`;document.querySelector('#quiz-token-value').closest('label').hidden=true;document.querySelector('#quiz-token-link').closest('label').hidden=true;document.querySelector('#copy-quiz-token').hidden=true;const dialog=document.querySelector('#quiz-token-dialog');dialog.dataset.quizId=quizId;showDialog(dialog);document.querySelector('#generate-all-tokens').onclick=async e=>{const btn=e.currentTarget;btn.disabled=true;try{const r=await fetch(`/api/quiz/${encodeURIComponent(quizId)}/token`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({studentIds:klass.students.map(s=>s.id)})}),data=await r.json();if(!r.ok)throw Error(data.error||'Token gagal dibuat.');document.querySelector('#token-batch-status').textContent=`${data.tokens.length} token siap`;document.querySelector('#quiz-token-table').innerHTML=`<div class="table-wrap"><table><thead><tr><th>NO</th><th>NAMA</th><th>TOKEN</th><th>TAUTAN</th></tr></thead><tbody>${data.tokens.map(t=>`<tr><td>${esc(t.student.number)}</td><td>${esc(t.student.name)}</td><td><code>${esc(t.token)}</code></td><td><button class="button secondary" data-copy-link="${esc(t.link)}">Salin tautan</button></td></tr>`).join('')}</tbody></table></div>`;document.querySelectorAll('[data-copy-link]').forEach(copy=>copy.onclick=async()=>{const link=location.origin+copy.dataset.copyLink;try{await navigator.clipboard.writeText(link);copy.textContent='Tersalin'}catch{copy.textContent=link}});btn.textContent='Perbarui semua token';btn.disabled=false}catch(error){btn.disabled=false;toast(error.message)}}}
async function resetQuizResults(quizId){const quiz=db.quizzes.find(q=>q.id===quizId);if(!quiz)return;const confirmed=confirm(`Reset semua hasil kuis “${quiz.title}”?`);if(!confirmed)return;const phrase='RESET '+quiz.title;if(prompt(`Tindakan ini menghapus semua hasil dan mencabut token akses kuis. Tidak dapat dibatalkan. Ketik ${phrase} untuk melanjutkan.`)!==phrase)return;try{const r=await fetch(`/api/quiz/${encodeURIComponent(quizId)}/reset-results`,{method:'POST'}),data=await r.json();if(!r.ok)throw Error(data.error||'Reset gagal.');db.grades=db.grades.filter(g=>g.quizId!==quizId);save();render();toast(`Hasil direset: ${data.reset} hasil, ${data.revokedTokens} token dicabut.`)}catch(error){toast(error.message)}}
async function showQuizAttempts(quizId){
  const dialog=document.querySelector('#attempts-dialog'),body=document.querySelector('#attempts-body');
  const quiz=db.quizzes.find(q=>q.id===quizId);
  dialog.querySelector('h2').textContent=quiz?.title||'Hasil murid';
  body.innerHTML='<div class="loading-state"><div class="spinner"></div><p>Memuat hasil...</p></div>';
  showDialog(dialog);
  try{
    const r=await fetch('/api/quiz-attempts?quizId='+encodeURIComponent(quizId));
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'Gagal memuat hasil');
    if(!data.attempts.length){body.innerHTML='<p class="import-help">Belum ada murid yang mengirim jawaban kuis ini.</p>';return}
    body.innerHTML=`<div class="table-wrap"><table><thead><tr><th>NO</th><th>NAMA</th><th>NILAI</th><th>DIKIRIM</th>${quiz?.mode==='structured'?'<th>AKSI</th>':''}</tr></thead><tbody>${data.attempts.sort((a,b)=>(a.number||0)-(b.number||0)).map(a=>`<tr><td>${esc(a.number??'—')}</td><td class="student-name">${esc(a.name)}</td><td>${(a.score??a.clientScore)==null?'—':'<span class="grade-score '+((a.score??a.clientScore)>=75?'good':'low')+'">'+esc(a.score??a.clientScore)+(a.score==null?' (klien)':'')+'</span>'}</td><td>${esc(new Date(a.submittedAt).toLocaleString('id-ID'))}</td>${quiz?.mode==='structured'?'<td><button class="button secondary small" data-detail-attempt="'+a.studentId+'">Detail</button></td>':''}</tr>`).join('')}</tbody></table></div>`;
    if(quiz?.mode==='structured'){
      body.querySelectorAll('[data-detail-attempt]').forEach(btn=>btn.onclick=()=>showAttemptDetail(quizId,btn.dataset.detailAttempt,data.attempts.find(x=>x.studentId===btn.dataset.detailAttempt)));
    }
  }catch(error){body.innerHTML=`<div class="error-state"><p>⚠ ${esc(error.message)}</p></div>`}
}
function showAttemptDetail(quizId,studentId,attempt){
  const quiz=db.quizzes.find(q=>q.id===quizId);
  if(!quiz||!attempt)return;
  const dialog=document.querySelector('#attempt-detail-dialog'),body=document.querySelector('#attempt-detail-body');
  dialog.querySelector('h2').textContent=`Detail: ${attempt.name} (${attempt.number??'—'})`;
  body.innerHTML=`<div class="result-summary"><div class="result-score ${attempt.score!=null?(attempt.score>=75?'good':'low'):'pending'}">${attempt.score!=null?attempt.score+' / 100':'Menunggu koreksi'}</div></div>${quiz.questions.map((q,i)=>{
    const num=i+1,resp=attempt.responses[q.id],score=attempt.scores?.[q.id],maxPts=q.points;
    let status='pending',badge='Menunggu',answerText='',correctText='';
    if(score!=null){status=score>0?'correct':'incorrect';badge=score>0?`✓ ${score}/${maxPts} poin`:`✗ 0/${maxPts} poin`}
    if(q.type==='mcq'||q.type==='multi'){
      const picked=Array.isArray(resp)?resp:[resp].filter(Boolean);
      answerText=picked.length?q.options.filter(o=>picked.includes(o.id)).map(o=>esc(o.text)).join(', '):'(tidak dijawab)';
      correctText=q.options.filter(o=>q.correct.includes(o.id)).map(o=>esc(o.text)).join(', ');
    }else if(q.type==='short'){
      answerText=resp?esc(String(resp)):'(tidak dijawab)';
      correctText=q.accepted.map(k=>esc(k)).join(' / ');
    }else{
      answerText=resp?esc(String(resp)):'(tidak dijawab)';
      correctText='(dikoreksi manual)';
    }
    return `<div class="result-question ${status}"><div class="result-question-head"><h3>Soal ${num}</h3><span class="result-badge ${status}">${badge}</span></div><p class="prompt">${esc(q.prompt)}</p><div class="result-answer"><strong>Jawaban siswa:</strong><p>${answerText}</p></div>${q.type!=='essay'?`<div class="result-answer"><strong>Kunci jawaban:</strong><p>${correctText}</p></div>`:''}</div>`;
  }).join('')}`;
  showDialog(dialog);
}

// --- Session bootstrap: three shells (login, student, admin) share one page. ---
const shell=id=>document.querySelector('#'+id);
function hideShells(){for(const id of ['login-page','student-home','admin-shell','student-join-page'])shell(id).hidden=true}
async function logout(){await fetch('/api/logout',{method:'POST'}).catch(()=>{});location.href='/';}
function showLogin(message){
  hideShells();shell('login-page').hidden=false;
  document.querySelector('#login-status').textContent=message||'Pilih peran untuk melanjutkan.';
  document.querySelector('#login-status').classList.toggle('login-error',Boolean(message));
  fillClassOptions();
}
async function fillClassOptions(){
  const select=document.querySelector('#login-class');
  try{
    const r=await fetch('/api/classes');
    if(!r.ok)throw Error();
    const list=await r.json();
    select.innerHTML=list.classes.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.subject?' · '+esc(c.subject):''}</option>`).join('')||'<option value="">Belum ada kelas</option>';
  }catch{
    select.innerHTML='<option value="">Kelas tidak dapat dimuat</option>';
  }
}
let loginRole='student';
document.querySelectorAll('.login-tab').forEach(tab=>tab.onclick=()=>{
  loginRole=tab.dataset.role;
  document.querySelectorAll('.login-tab').forEach(t=>t.classList.toggle('active',t===tab));
  document.querySelector('#login-student').hidden=loginRole!=='student';
  document.querySelector('#login-admin').hidden=loginRole!=='admin';
});
document.querySelector('#login-form').onsubmit=async e=>{
  e.preventDefault();
  const payload=loginRole==='admin'
    ?{role:'admin',password:document.querySelector('#login-password').value}
    :{role:'student',classId:document.querySelector('#login-class').value,number:Number(document.querySelector('#login-number').value),pin:document.querySelector('#login-pin').value};
  const button=e.currentTarget.querySelector('button[type=submit]');
  button.disabled=true;
  try{
    const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'Gagal masuk.');
    document.querySelector('#login-password').value='';
    document.querySelector('#login-pin').value='';
    await boot();
  }catch(error){
    document.querySelector('#login-status').textContent=error.message;
    document.querySelector('#login-status').classList.add('login-error');
  }finally{button.disabled=false}
};
document.querySelector('#admin-logout').onclick=logout;
document.querySelector('#student-logout').onclick=logout;

function showAdmin(){
  hideShells();shell('admin-shell').hidden=false;
  document.querySelector('.sidebar').hidden=false;
  return sync().then(ok=>{if(!ok)return logout();render()});
}

async function showStudent(me){
  hideShells();shell('student-home').hidden=false;
  document.querySelector('.sidebar').hidden=true;
  document.querySelector('#student-name').textContent='Halo, '+me.name;
  document.querySelector('#student-class').textContent=me.className||'';
  const list=document.querySelector('#student-quizzes');
  list.innerHTML='<p class="quiz-empty">Memuat kuis…</p>';
  try{
    const r=await fetch('/api/student/quizzes');
    if(!r.ok)throw Error();
    const data=await r.json();
    document.querySelector('#student-name').textContent='Halo, '+data.student.name;
    list.innerHTML=data.quizzes.length?data.quizzes.map(q=>`<article class="quiz-item${q.submitted?' done':''}"><div class="quiz-info"><b>${esc(q.title)}</b><small>${q.duration} menit · ${esc(q.date)}${q.submitted?' · sudah dikirim':''}</small></div><button class="button ${q.submitted?'secondary':'primary'}" data-quiz="${esc(q.id)}">${q.submitted?'Lihat':'Kerjakan'}</button></article>`).join('')
      :'<p class="quiz-empty">Belum ada kuis yang dibagikan guru. Coba muat ulang nanti.</p>';
    list.querySelectorAll('[data-quiz]').forEach(b=>b.onclick=()=>openStudentQuiz(b.dataset.quiz));
  }catch{
    list.innerHTML='<p class="quiz-empty">Gagal memuat daftar kuis. Periksa koneksi lalu muat ulang.</p>';
  }
}

// Full-screen quiz for a logged-in student: same chrome as the /join flow.
let quizTimer=null,quizState=null;
async function openStructuredDialog(editId){
  const dialog=document.querySelector('#structured-dialog'),form=document.querySelector('#structured-form');
  const quiz=editId?db.quizzes.find(q=>q.id===editId):null;
  document.querySelector('#structured-title').value=quiz?.title||'';
  document.querySelector('#structured-duration').value=quiz?.duration||30;
  const classSelect=document.querySelector('#structured-class');
  classSelect.innerHTML=db.classes.map(c=>`<option value="${c.id}" ${c.id===(quiz?.classId||selectedClass||db.classes[0]?.id)?'selected':''}>${esc(c.name)}</option>`).join('');
  const container=document.querySelector('#structured-questions');
  const state={questions:quiz?.questions?JSON.parse(JSON.stringify(quiz.questions)):[]};
  const renderQuestions=()=>{
    container.innerHTML=state.questions.map((q,i)=>{
      const typeLabel={'mcq':'Pilihan tunggal','multi':'Pilihan ganda','short':'Isian singkat','essay':'Uraian'}[q.type]||q.type;
      return `<div class="question-item" data-index="${i}"><h4>Soal ${i+1} · ${typeLabel}</h4><div class="form-row"><div><label>Tipe soal</label><select data-field="type">${['mcq','multi','short','essay'].map(t=>`<option value="${t}" ${q.type===t?'selected':''}>${{'mcq':'Pilihan tunggal','multi':'Pilihan ganda','short':'Isian singkat','essay':'Uraian'}[t]}</option>`).join('')}</select></div><div><label>Bobot poin</label><input type="number" min="1" max="100" data-field="points" value="${q.points||10}"></div></div><label>Soal</label><textarea data-field="prompt" rows="3" maxlength="2000" placeholder="Tuliskan soal di sini">${esc(q.prompt||'')}</textarea>${(q.type==='mcq'||q.type==='multi')?`<label>Opsi jawaban (centang yang benar)</label><div class="option-list">${(q.options||[]).map((o,oi)=>`<div class="option-item"><input type="${q.type==='mcq'?'radio':'checkbox'}" name="correct-q${i}" value="${oi}" ${(q.correct||[]).includes(o.id)?'checked':''}><input type="text" data-option="${oi}" maxlength="500" value="${esc(o.text)}" placeholder="Opsi ${oi+1}"><button type="button" class="button secondary" data-remove-option="${oi}">Hapus</button></div>`).join('')}</div><button type="button" class="button secondary" data-add-option="${i}">＋ Tambah opsi</button>`:(q.type==='short')?`<label>Kunci jawaban (satu per baris, case-insensitive)</label><textarea data-field="accepted" rows="3" maxlength="2000" placeholder="Jakarta\nDKI Jakarta">${(q.accepted||[]).join('\n')}</textarea>`:'<p class="import-help">Jawaban uraian dikoreksi manual oleh guru setelah siswa mengirim.</p>'}<div class="question-actions"><button type="button" class="button secondary" data-move-up="${i}" ${i===0?'disabled':''}>↑ Pindah ke atas</button><button type="button" class="button secondary" data-move-down="${i}" ${i===state.questions.length-1?'disabled':''}>↓ Pindah ke bawah</button><button type="button" class="button secondary" data-remove="${i}">Hapus soal</button></div></div>`;
    }).join('')||'<p class="import-help">Belum ada soal. Klik Tambah soal untuk mulai.</p>';
    container.querySelectorAll('[data-field]').forEach(el=>{
      const idx=Number(el.closest('[data-index]').dataset.index),field=el.dataset.field;
      el.oninput=()=>{
        if(field==='type'){state.questions[idx].type=el.value;if(el.value==='mcq'||el.value==='multi'){if(!state.questions[idx].options)state.questions[idx].options=[{id:'o1',text:''}];state.questions[idx].correct=[];}else if(el.value==='short'){state.questions[idx].accepted=[''];}renderQuestions();}
        else if(field==='points')state.questions[idx].points=Number(el.value)||10;
        else if(field==='prompt')state.questions[idx].prompt=el.value;
        else if(field==='accepted')state.questions[idx].accepted=el.value.split('\n').map(l=>l.trim()).filter(Boolean);
      };
    });
    container.querySelectorAll('[data-option]').forEach(el=>{
      const idx=Number(el.closest('[data-index]').dataset.index),oi=Number(el.dataset.option);
      el.oninput=()=>{if(state.questions[idx].options[oi])state.questions[idx].options[oi].text=el.value;};
    });
    container.querySelectorAll('input[type=radio],input[type=checkbox]').forEach(el=>{
      const idx=Number(el.closest('[data-index]').dataset.index);
      el.onchange=()=>{
        const checked=Array.from(el.closest('.option-list').querySelectorAll('input[type=radio]:checked,input[type=checkbox]:checked')).map(c=>Number(c.value));
        state.questions[idx].correct=checked.map(oi=>state.questions[idx].options[oi]?.id).filter(Boolean);
      };
    });
    container.querySelectorAll('[data-add-option]').forEach(btn=>{
      const idx=Number(btn.dataset.addOption);
      btn.onclick=()=>{const opts=state.questions[idx].options||[];const nextId='o'+(opts.length+1);opts.push({id:nextId,text:''});state.questions[idx].options=opts;renderQuestions();};
    });
    container.querySelectorAll('[data-remove-option]').forEach(btn=>{
      const idx=Number(btn.closest('[data-index]').dataset.index),oi=Number(btn.dataset.removeOption);
      btn.onclick=()=>{state.questions[idx].options.splice(oi,1);state.questions[idx].options.forEach((o,i)=>o.id='o'+(i+1));renderQuestions();};
    });
    container.querySelectorAll('[data-move-up]').forEach(btn=>{
      const idx=Number(btn.dataset.moveUp);
      btn.onclick=()=>{if(idx>0){[state.questions[idx-1],state.questions[idx]]=[state.questions[idx],state.questions[idx-1]];renderQuestions();}};
    });
    container.querySelectorAll('[data-move-down]').forEach(btn=>{
      const idx=Number(btn.dataset.moveDown);
      btn.onclick=()=>{if(idx<state.questions.length-1){[state.questions[idx],state.questions[idx+1]]=[state.questions[idx+1],state.questions[idx]];renderQuestions();}};
    });
    container.querySelectorAll('[data-remove]').forEach(btn=>{
      const idx=Number(btn.dataset.remove);
      btn.onclick=()=>{if(confirm('Hapus soal ini?')){state.questions.splice(idx,1);renderQuestions();}};
    });
  };
  renderQuestions();
  document.querySelector('#add-question').onclick=()=>{state.questions.push({id:'q'+(state.questions.length+1),type:'mcq',prompt:'',options:[{id:'o1',text:''}],correct:[],points:10});renderQuestions();};
  form.onsubmit=async e=>{
    e.preventDefault();
    const title=clean(document.querySelector('#structured-title').value,100),classId=document.querySelector('#structured-class').value,duration=Number(document.querySelector('#structured-duration').value);
    if(!title||!classId||!duration||duration<1||duration>240)return toast('Judul, kelas, dan durasi wajib diisi.');
    if(!state.questions.length)return toast('Tambahkan minimal 1 soal.');
    const questions=state.questions.map((q,i)=>({...q,id:'q'+(i+1)}));
    const data={id:quiz?.id||crypto.randomUUID(),title,classId,duration,date:quiz?.date||today(),published:quiz?.published||false,mode:'structured',questions};
    if(quiz){const idx=db.quizzes.findIndex(q=>q.id===quiz.id);db.quizzes[idx]=data;}else{db.quizzes.push(data);}
    save();closeDialog(dialog);render();toast(quiz?'Kuis diperbarui':'Kuis terstruktur disimpan');
  };
  showDialog(dialog);
}
async function openEssayGrading(quizId){
  const quiz=db.quizzes.find(q=>q.id===quizId);
  if(!quiz||quiz.mode!=='structured')return toast('Kuis tidak ditemukan.');
  const dialog=document.querySelector('#essay-dialog'),list=document.querySelector('#essay-grade-list');
  list.textContent='Memuat…';
  showDialog(dialog);
  try{
    const r=await fetch('/api/quiz-attempts?quizId='+encodeURIComponent(quizId)),data=await r.json();
    if(!r.ok)throw Error(data.error||'Gagal memuat hasil');
    const essays=quiz.questions.filter(q=>q.type==='essay');
    if(!essays.length)return list.textContent='Tidak ada soal uraian di kuis ini.';
    const attempts=data.attempts.filter(a=>a.mode==='structured'&&a.needsManual&&a.needsManual.length>0);
    if(!attempts.length)return list.textContent='Semua jawaban sudah dikoreksi atau belum ada yang perlu dikoreksi.';
    const state={};
    list.innerHTML=attempts.map(a=>{
      const pending=essays.filter(eq=>a.needsManual.includes(eq.id));
      return `<div class="grading-row"><div class="student-info"><strong>${esc(a.name)} (No. ${a.number})</strong>${pending.map(eq=>{
        const ans=a.responses?.[eq.id]||'';
        const prevScore=a.manualScores?.[eq.id];
        const key='a'+a.id+'q'+eq.id;
        if(prevScore==null)state[key]=0;else state[key]=prevScore;
        return `<div style="margin-top:1rem"><p style="font-weight:600;margin-bottom:0.5rem">${esc(eq.prompt)} (${eq.points} poin)</p><p style="color:var(--muted);margin-bottom:0.5rem;white-space:pre-wrap">${esc(ans)||'(tidak dijawab)'}</p><label style="display:flex;align-items:center;gap:0.5rem"><span>Nilai:</span><input type="number" min="0" max="${eq.points}" data-key="${key}" data-student="${a.studentId}" data-question="${eq.id}" value="${state[key]}" style="width:80px;padding:0.5rem;border:1px solid var(--line);border-radius:4px"><span class="max-points">/ ${eq.points}</span></label></div>`;
      }).join('')}</div></div>`;
    }).join('');
    list.querySelectorAll('input[type=number]').forEach(inp=>inp.oninput=()=>state[inp.dataset.key]=Number(inp.value));
    document.querySelector('#save-essay-grade').onclick=async()=>{
      const scores={};
      for(const inp of list.querySelectorAll('input[type=number]')){
        const sid=inp.dataset.student,qid=inp.dataset.question,val=Number(inp.value);
        if(!scores[sid])scores[sid]={};
        scores[sid][qid]=val;
      }
      let saved=0;
      for(const [sid,qs] of Object.entries(scores)){
        try{
          const r=await fetch(`/api/quiz/${encodeURIComponent(quizId)}/attempts/${encodeURIComponent(sid)}/grade`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scores:qs})});
          if(r.ok)saved++;
        }catch{}
      }
      closeDialog(dialog);toast(`${saved} jawaban dikoreksi.`);
    };
  }catch(error){list.textContent=error.message;}
}
document.querySelector('#join-submit').addEventListener('click',()=>{
  if(quizState)submitStudentQuiz();
});
window.addEventListener('message',e=>{
  if(e.data?.type!=='tka-submit')return;
  window.__lastQuizResult=e.data.result??null;
  const progress=document.querySelector('#join-progress');
  if(progress)progress.textContent='Jawaban diterima, mengirim…';
  if(quizState)submitStudentQuiz(true);
});

async function boot(){
  const path=location.pathname;
  if(/^\/join(?:\/\d{6})?\/?$/.test(path)){hideShells();initJoinPage();return}
  document.querySelector('.sidebar').hidden=true;
  let me=null;
  try{
    const r=await fetch('/api/me');
    if(r.ok)me=await r.json();
  }catch{}
  if(!me)return showLogin();
  if(me.role==='admin')return showAdmin();
  return showStudent(me);
}
// Show/hide password toggle for all .pw-toggle buttons.
document.querySelectorAll('.pw-toggle').forEach(btn=>{
  btn.dataset.label=btn.getAttribute('aria-label')?.replace(/^Tampilkan /,'')||'kata sandi';
  btn.addEventListener('click',()=>{
    const input=btn.closest('.pw-wrap').querySelector('input');
    const show=input.type==='password';
    input.type=show?'text':'password';
    btn.setAttribute('aria-pressed',String(show));
    const original=btn.dataset.label||'kata sandi';btn.setAttribute('aria-label',(show?'Sembunyikan ':'Tampilkan ')+original);
    input.focus();
  });
});

boot();
if(esc('<test>')!=='&lt;test&gt;')throw Error('Input escaping self-check failed');
console.info('Self-check passed: HTML input is escaped.');

// Structured quiz builder & rendering
function openStructuredDialog(){
  const dialog=document.querySelector('#structured-dialog'),form=document.querySelector('#structured-form');
  form.reset();document.querySelector('#structured-questions').innerHTML='';
  document.querySelector('#structured-class').innerHTML=db.classes.map(c=>`<option value="${c.id}" ${c.id===(selectedClass||db.classes[0]?.id)?'selected':''}>${esc(c.name)}</option>`).join('');
  showDialog(dialog);
}
let questionIndex=0;
function addQuestion(data){
  const id=`q${++questionIndex}`,container=document.querySelector('#structured-questions'),card=document.createElement('div');
  card.className='question-card';card.dataset.qid=id;
  card.innerHTML=`<div class="question-card-head"><select data-type="${id}"><option value="mcq">Pilihan tunggal</option><option value="multi">Pilihan ganda</option><option value="short">Isian singkat</option><option value="essay">Uraian</option></select><button type="button" data-remove="${id}">×</button></div><label>Teks soal</label><textarea data-prompt="${id}" required maxlength="2000" placeholder="Tulis soal di sini">${esc(data?.prompt||'')}</textarea><label>Bobot (1–100)</label><input type="number" data-points="${id}" min="1" max="100" value="${data?.points||10}" required><div data-options="${id}"></div>`;
  container.appendChild(card);
  card.querySelector(`[data-remove="${id}"]`).onclick=()=>card.remove();
  const typeSelect=card.querySelector(`[data-type="${id}"]`),optContainer=card.querySelector(`[data-options="${id}"]`);
  if(data?.type)typeSelect.value=data.type;
  typeSelect.onchange=()=>renderQuestionOptions(id,typeSelect.value,data);
  renderQuestionOptions(id,typeSelect.value,data);
}
function renderQuestionOptions(qid,type,data){
  const container=document.querySelector(`[data-options="${qid}"]`);
  if(type==='mcq'||type==='multi'){
    container.innerHTML=`<label>Pilihan jawaban</label><div class="option-list" data-opts="${qid}"></div><button type="button" class="add-option-btn" data-add-opt="${qid}">＋ Tambah opsi</button>`;
    const list=container.querySelector(`[data-opts="${qid}"]`),addBtn=container.querySelector(`[data-add-opt="${qid}"]`);
    const opts=data?.options||[{id:'o1',text:'',correct:false},{id:'o2',text:'',correct:false}];
    opts.forEach((o,i)=>addOption(qid,type,list,{id:`o${i+1}`,text:o.text||'',correct:Array.isArray(data?.correct)?data.correct.includes(o.id||`o${i+1}`):false}));
    addBtn.onclick=()=>addOption(qid,type,list,{id:`o${list.children.length+1}`,text:'',correct:false});
  }else if(type==='short'){
    const keys=data?.accepted||[''];
    container.innerHTML=`<label>Kunci jawaban (1–10 alternatif, case-insensitive)</label><div class="option-list" data-keys="${qid}">${keys.map((k,i)=>`<div class="option-row"><input type="text" data-key="${qid}-${i}" maxlength="200" value="${esc(k)}" placeholder="Jawaban yang diterima"><button type="button" data-rmkey="${qid}-${i}">×</button></div>`).join('')}</div><button type="button" class="add-option-btn" data-add-key="${qid}">＋ Tambah alternatif</button>`;
    container.querySelectorAll(`[data-rmkey^="${qid}-"]`).forEach(b=>b.onclick=()=>b.closest('.option-row').remove());
    container.querySelector(`[data-add-key="${qid}"]`).onclick=()=>{
      const keyList=container.querySelector(`[data-keys="${qid}"]`),idx=keyList.children.length,row=document.createElement('div');
      row.className='option-row';row.innerHTML=`<input type="text" data-key="${qid}-${idx}" maxlength="200" placeholder="Jawaban yang diterima"><button type="button" data-rmkey="${qid}-${idx}">×</button>`;
      keyList.appendChild(row);row.querySelector(`[data-rmkey="${qid}-${idx}"]`).onclick=()=>row.remove();
    };
  }else container.innerHTML='<p class="import-help">Jawaban uraian dikoreksi guru setelah siswa mengirim.</p>';
}
function addOption(qid,type,list,data){
  const row=document.createElement('div');row.className='option-row';
  row.innerHTML=`<input type="${type==='mcq'?'radio':'checkbox'}" name="${qid}-correct" data-opt-correct="${qid}-${data.id}" ${data.correct?'checked':''}><input type="text" data-opt-text="${qid}-${data.id}" value="${esc(data.text)}" placeholder="Teks pilihan" maxlength="500" required><button type="button" data-rmopt="${qid}-${data.id}">×</button>`;
  list.appendChild(row);
  row.querySelector(`[data-rmopt="${qid}-${data.id}"]`).onclick=()=>{if(list.children.length>2)row.remove();else toast('Minimal 2 opsi diperlukan')};
}
document.querySelector('#add-question').onclick=()=>addQuestion();
document.querySelector('#structured-form').onsubmit=async e=>{
  e.preventDefault();
  const title=clean(document.querySelector('#structured-title').value,100),classId=document.querySelector('#structured-class').value,duration=Number(document.querySelector('#structured-duration').value);
  if(!title||!classId||!duration)return toast('Lengkapi judul, kelas, dan durasi.');
  const cards=document.querySelectorAll('.question-card'),questions=[];
  for(const card of cards){
    const qid=card.dataset.qid,type=card.querySelector(`[data-type="${qid}"]`).value,prompt=clean(card.querySelector(`[data-prompt="${qid}"]`).value,2000),points=Number(card.querySelector(`[data-points="${qid}"]`).value);
    if(!prompt||!points)return toast('Setiap soal harus punya teks dan bobot.');
    const q={id:qid,type,prompt,points};
    if(type==='mcq'||type==='multi'){
      const opts=[],correct=[];
      card.querySelectorAll(`[data-opt-text^="${qid}-"]`).forEach(inp=>{
        const oid=inp.dataset.optText.split('-').pop(),text=clean(inp.value,500);
        if(!text)return;
        opts.push({id:oid,text});
        if(card.querySelector(`[data-opt-correct="${qid}-${oid}"]`)?.checked)correct.push(oid);
      });
      if(opts.length<2)return toast('Minimal 2 opsi per soal pilihan.');
      if(!correct.length)return toast('Tandai minimal 1 jawaban benar.');
      if(type==='mcq'&&correct.length!==1)return toast('Pilihan tunggal butuh tepat 1 jawaban benar.');
      q.options=opts;q.correct=correct;
    }else if(type==='short'){
      const keys=[];
      card.querySelectorAll(`[data-key^="${qid}-"]`).forEach(inp=>{const k=clean(inp.value,200);if(k)keys.push(k)});
      if(!keys.length)return toast('Isian singkat butuh minimal 1 kunci jawaban.');
      q.accepted=keys;
    }
    questions.push(q);
  }
  if(!questions.length)return toast('Tambahkan minimal 1 soal.');
  const quiz={id:crypto.randomUUID(),classId,title,duration,date:today(),published:false,mode:'structured',questions};
  db.quizzes.push(quiz);save();closeDialog(document.querySelector('#structured-dialog'));render();toast('Kuis terstruktur berhasil dibuat.');
};

async function openStudentQuiz(quizId){
  const page=shell('student-join-page'),container=document.querySelector('#join-structured');
  container.innerHTML='<div class="loading-state"><div class="spinner"></div><p>Memuat kuis...</p></div>';
  hideShells();page.hidden=false;page.classList.add('form-stage');
  document.querySelector('#join-form').hidden=true;document.querySelector('#join-structured').hidden=false;
  try{
    const r=await fetch('/api/student/quiz/'+encodeURIComponent(quizId)),quiz=await r.json();
    if(!r.ok)throw Error(quiz.error||'Kuis tidak tersedia.');
    page.classList.remove('form-stage');
    document.querySelector('#join-title').textContent=quiz.title;
    document.querySelector('#join-meta').textContent=quiz.duration+' menit · '+(quiz.attempt?'sudah dikirim':'dikerjakan');showQuizHeaderLogout();
    document.querySelector('#join-done').hidden=!quiz.attempt;
    if(quiz.mode==='structured'){
      document.querySelector('#join-frame').hidden=true;
      document.querySelector('#join-structured').hidden=false;
      document.querySelector('#join-foot').hidden=Boolean(quiz.attempt);
      renderStructuredQuiz(quiz);
    }else{
      document.querySelector('#join-frame').hidden=Boolean(quiz.attempt);
      document.querySelector('#join-structured').hidden=true;
      document.querySelector('#join-foot').hidden=Boolean(quiz.attempt);
      const frame=document.querySelector('#join-frame');frame.srcdoc=quiz.html;
    }
    quizState={quizId,submitted:Boolean(quiz.attempt),mode:quiz.mode||'html',responses:{}};
    if(!quiz.attempt&&quiz.deadline){
      const timerEl=document.querySelector('#join-timer');
      timerEl.hidden=false;
      clearInterval(quizTimer);
      const tick=()=>{
        const left=Math.max(0,quiz.deadline-Date.now()),m=Math.floor(left/60000),s=Math.floor(left%60000/1000);
        timerEl.textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
        timerEl.classList.toggle('low',left<=5*60000);
        if(!left){clearInterval(quizTimer);submitStudentQuiz()}
      };
      tick();quizTimer=setInterval(tick,1000);
    }else{
      document.querySelector('#join-timer').hidden=true;
    }
  }catch(error){page.classList.remove('form-stage');container.innerHTML=`<div class="error-state"><p>⚠ ${esc(error.message)}</p></div>`}
}
function renderStructuredQuiz(quiz){
  const container=document.querySelector('#join-structured'),att=quiz.attempt;
  if(att){
    container.innerHTML=`<div class="result-summary"><h1>Hasil Kuis</h1><div class="result-score ${att.score!=null?(att.score>=75?'good':'low'):'pending'}">${att.score!=null?att.score+' / 100':'Menunggu koreksi'}</div><p class="result-meta">${att.score!=null?'Nilai final':'Koreksi uraian sedang berlangsung'}</p></div>${quiz.questions.map((q,i)=>{
      const num=i+1,resp=att.responses[q.id],score=att.scores[q.id],maxPts=q.points;
      let status='pending',badge='Menunggu',answerText='';
      if(score!=null){status=score>0?'correct':'incorrect';badge=score>0?`✓ ${score}/${maxPts} poin`:`✗ 0/${maxPts} poin`}
      if(q.type==='mcq'||q.type==='multi'){
        const picked=Array.isArray(resp)?resp:[resp].filter(Boolean);
        answerText=picked.length?q.options.filter(o=>picked.includes(o.id)).map(o=>esc(o.text)).join(', '):'(tidak dijawab)';
      }else{answerText=resp?esc(String(resp)):'(tidak dijawab)'}
      return `<div class="result-question ${status}"><div class="result-question-head"><h3>Soal ${num}</h3><span class="result-badge ${status}">${badge}</span></div><p class="prompt">${esc(q.prompt)}</p><div class="result-answer"><strong>Jawaban Anda:</strong><p>${answerText}</p></div></div>`;
    }).join('')}`;
  }else{
    container.innerHTML=`<h1>${esc(quiz.title)}</h1><p class="meta">${quiz.questions.length} soal · ${quiz.duration} menit</p>${quiz.questions.map((q,i)=>{
      const num=i+1;
      if(q.type==='mcq'||q.type==='multi'){
        return `<div class="quiz-question"><div class="quiz-question-head"><h3>Soal ${num}</h3><span class="points">${q.points} poin</span></div><p class="prompt">${esc(q.prompt)}</p><div class="choices">${q.options.map(o=>`<div class="choice"><input type="${q.type==='mcq'?'radio':'checkbox'}" id="${q.id}-${o.id}" name="${q.id}" value="${o.id}"><label for="${q.id}-${o.id}">${esc(o.text)}</label></div>`).join('')}</div></div>`;
      }else if(q.type==='short'){
        return `<div class="quiz-question"><div class="quiz-question-head"><h3>Soal ${num}</h3><span class="points">${q.points} poin</span></div><p class="prompt">${esc(q.prompt)}</p><input type="text" id="${q.id}" maxlength="500" placeholder="Tulis jawaban singkat"></div>`;
      }else{
        return `<div class="quiz-question"><div class="quiz-question-head"><h3>Soal ${num}</h3><span class="points">${q.points} poin</span></div><p class="prompt">${esc(q.prompt)}</p><textarea id="${q.id}" maxlength="5000" placeholder="Tulis jawaban uraian" rows="6"></textarea></div>`;
      }
    }).join('')}`;
    quiz.questions.forEach(q=>{
      if(q.type==='mcq')document.querySelectorAll(`input[name="${q.id}"]`).forEach(inp=>inp.onchange=()=>quizState.responses[q.id]=inp.value);
      else if(q.type==='multi')document.querySelectorAll(`input[name="${q.id}"]`).forEach(inp=>inp.onchange=()=>{quizState.responses[q.id]=Array.from(document.querySelectorAll(`input[name="${q.id}"]:checked`)).map(x=>x.value)});
      else document.querySelector(`#${q.id}`).oninput=e=>quizState.responses[q.id]=e.target.value;
    });
  }
}
async function submitStudentQuiz(){
  if(!quizState||quizState.submitted)return;
  const confirmed=confirm('Kirim jawaban kuis ini? Tindakan tidak dapat dibatalkan.');
  if(!confirmed)return;
  const btn=document.querySelector('#join-submit'),prog=document.querySelector('#join-progress');
  btn.disabled=true;btn.textContent='Mengirim...';prog.textContent='Mengirim jawaban...';
  try{
    const body=quizState.mode==='structured'?{responses:quizState.responses}:{answer:JSON.stringify({completed:true,submittedAt:new Date().toISOString(),result:quizState.responses}).slice(0,20000)};
    const r=await fetch('/api/student/quiz/'+encodeURIComponent(quizState.quizId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),data=await r.json();
    if(!r.ok)throw Error(data.error||'Gagal mengirim jawaban.');
    quizState.submitted=true;
    document.querySelector('#join-frame').hidden=true;document.querySelector('#join-structured').hidden=true;
    document.querySelector('#join-foot').hidden=true;document.querySelector('#join-done').hidden=false;
    document.querySelector('#join-title').textContent='Jawaban terkirim';
    toast('Jawaban berhasil dikirim.');
  }catch(error){toast(error.message);btn.disabled=false;btn.textContent='Selesai & kirim';prog.textContent='Jawaban belum dikirim'}
}

async function gradeEssays(quizId){
  const quiz=db.quizzes.find(q=>q.id===quizId);
  if(!quiz||quiz.mode!=='structured')return toast('Kuis terstruktur tidak ditemukan.');
  const essays=quiz.questions.filter(q=>q.type==='essay');
  if(!essays.length)return toast('Kuis ini tidak punya soal uraian.');
  const dialog=document.querySelector('#essay-dialog'),list=document.querySelector('#essay-grade-list');
  list.innerHTML='<div class="loading-state"><div class="spinner"></div><p>Memuat jawaban...</p></div>';showDialog(dialog);
  try{
    const r=await fetch('/api/quiz-attempts?quizId='+encodeURIComponent(quizId)),data=await r.json();
    if(!r.ok)throw Error(data.error||'Gagal memuat jawaban.');
    const attempts=data.attempts.filter(a=>a.mode==='structured'&&a.needsManual&&a.needsManual.length>0);
    if(!attempts.length){list.innerHTML='<p class="import-help">Semua jawaban sudah dikoreksi atau belum ada jawaban uraian.</p>';return}
    list.innerHTML=attempts.map(a=>`<div class="essay-item" data-student="${a.studentId}"><div class="essay-item-head"><h4>${esc(a.name)} (${a.number})</h4></div>${essays.filter(q=>a.needsManual.includes(q.id)).map(q=>`<p><strong>Soal:</strong> ${esc(q.prompt)}</p><div class="student-answer">${esc(a.responses[q.id]||'(kosong)')}</div><div class="grade-input"><label for="grade-${a.studentId}-${q.id}">Poin (maks ${q.points}):</label><input type="number" id="grade-${a.studentId}-${q.id}" data-qid="${q.id}" min="0" max="${q.points}" value="${a.manualScores&&a.manualScores[q.id]!=null?a.manualScores[q.id]:''}" required></div>`).join('')}</div>`).join('');
    const saveBtn=document.querySelector('#save-essay-grade');
    saveBtn.onclick=async()=>{
      const grades={};
      for(const att of attempts){
        const inputs=list.querySelectorAll(`[data-student="${att.studentId}"] input[type="number"]`),scores={};
        for(const inp of inputs){const val=Number(inp.value);if(Number.isFinite(val))scores[inp.dataset.qid]=val}
        if(Object.keys(scores).length)grades[att.studentId]=scores;
      }
      if(!Object.keys(grades).length)return toast('Belum ada poin yang diisi.');
      saveBtn.disabled=true;saveBtn.textContent='Menyimpan...';
      for(const[studentId,scores]of Object.entries(grades)){
        try{
          const gr=await fetch(`/api/quiz/${encodeURIComponent(quizId)}/attempts/${encodeURIComponent(studentId)}/grade`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scores})}),gd=await gr.json();
          if(!gr.ok)throw Error(gd.error||'Gagal menyimpan koreksi '+studentId);
        }catch(err){toast(err.message);saveBtn.disabled=false;saveBtn.textContent='Simpan koreksi';return}
      }
      closeDialog(dialog);toast('Koreksi berhasil disimpan.');
    };
  }catch(error){list.textContent=error.message}
}
document.querySelectorAll('[data-close-dialog]').forEach(btn=>btn.onclick=()=>closeDialog(document.querySelector('#'+btn.dataset.closeDialog)));
