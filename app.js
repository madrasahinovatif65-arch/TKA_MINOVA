'use strict';

    /* =========================================================
       1. IKON SVG RINGAN (TANPA DEPENDENSI EKSTERNAL)
       ========================================================= */
    const ICONS = {
      eye: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
      eyeOff: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>',
      edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>',
      trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
      copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>'
    };

    const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 MiB

    const SECTION_TITLES = {
      overview: 'Ringkasan Dashboard',
      classes: 'Manajemen Kelas & Murid',
      sessions: 'Absensi Pertemuan',
      recap: 'Rekap & Cetak',
      grades: 'Buku Nilai Murid',
      quizzes: 'Manajemen Asesmen',
      teachers: 'Manajemen Akun Guru Mapel',
      live: 'Manajemen Live Session (6 Digit)'
    };

    const QUESTION_TYPE_LABELS = {
      multiple_choice: 'PG',
      multiple_select: 'PGK',
      short_answer: 'Isian Singkat',
    };

    /* =========================================================
       2. STATE GLOBAL (MURNI TANPA DATA DUMMY)
       ========================================================= */
    const APP = {
      role: null,              // 'admin' | 'teacher' | 'student' | 'public_token' | 'live_guest'
      currentSection: 'overview',
      isDirty: false,
      lastSyncedAt: null,

      // State Admin (disinkronkan dengan GET/PUT /api/data)
      data: {
        classes: [],
        students: [],
        sessions: [],
        grades: [],
        quizzes: []
      },

      // UI selections Admin
      selectedClassId: null,
      selectedSessionId: null,
      revealAllPins: false,
      revealedPinIds: new Set(),

      // Quiz builder & Token modal state
      draftQuestions: [],
      tokenModalQuizId: null,
      tokensCache: [],

      // Quiz attempt results state
      attemptsQuizId: null,
      attemptsCache: [],
      activeAttemptDetail: null,
      adminAssessments: [],
      assessmentResultsList: [],
      assessmentResultsCurrent: null,
      assessmentTokenManager: { assessmentId: null, title: '' },
      studentAssessmentTokenId: null,
      assessmentBuilder: null,
      adminHtmlAssessmentPreview: null,
      teachers: [],
      teacherProfile: null,
      teacherAssessments: [],
      teacherClasses: [],
      teacherAttendanceSessions: [],
      selectedTeacherAttendanceId: null,
      studentAttendanceSessions: [],

      // Admin Live Session state
      liveSessionsCache: [],
      activeLiveSession: null,
      liveAdminPollTimer: null,

      // Student Portal state
      studentProfile: null,
      studentQuizzes: [],
      studentAssessments: [],
      studentPortalRefreshTimer: null,
      studentPortalLoading: false,
      assessmentRunner: { active: false, assessment: null, answers: {}, markedDoubt: [], currentIndex: 0, deadline: null, timer: null, submitting: false, submitted: false },
      studentHistory: [],

      // Quiz Runner state (Structured & HTML)
      runner: {
        active: false,
        source: null,          // 'student' | 'token'
        quiz: null,
        attemptId: null,
        tokenValue: null,
        questions: [],
        answers: {},
        currentIndex: 0,
        expiresAtMs: null,
        graceStarted: false,
        submitting: false,
        submitted: false,
        timerInterval: null,
        graceTimeout: null,
        autosaveTimeout: null
      },

      // Live Session Runner Peserta state
      liveRunner: {
        active: false,
        code: '',
        sessionId: null,
        participantId: null,
        participantName: '',
        status: 'lobby',
        currentQuestionIndex: -1,
        lastQuestionKey: '',
        answeredKeys: new Set(),
        score: 0,
        pollTimer: null
      },

      confirmCallback: null
    };

    /* =========================================================
       3. FUNGSI UTILITAS & KEAMANAN UI
       ========================================================= */
    const $ = (id) => document.getElementById(id);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

    function esc(value) {
      if (value === null || value === undefined) return '';
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function uid(prefix = '') {
      let raw = '';
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        raw = window.crypto.randomUUID();
      } else {
        raw = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
      }
      return prefix ? `${prefix}_${raw}` : raw;
    }

    function todayISO() {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    function formatDateID(dateStr) {
      if (!dateStr) return '-';
      const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
      if (Number.isNaN(d.getTime())) return String(dateStr);
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    function formatDateTimeID(isoStr) {
      if (!isoStr) return '-';
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return String(isoStr);
      return d.toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    }



    function formatTimer(ms) {
      const totalSec = Math.max(0, Math.floor(ms / 1000));
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      const pad = (n) => String(n).padStart(2, '0');
      return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
    }

    function csvSafe(val) {
      let s = val === null || val === undefined ? '' : String(val);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    }

    function showToast(message, type = 'info', duration = 3600) {
      const container = $('toast-container');
      if (!container) return;
      const el = document.createElement('div');
      el.className = `toast toast-${type}`;
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.2s ease';
        setTimeout(() => el.remove(), 220);
      }, duration);
    }

    function openModal(id) {
      const el = $(id);
      if (el) el.classList.remove('hidden');
    }

    function closeModal(id) {
      const el = $(id);
      if (el) el.classList.add('hidden');
      if (id === 'modal-student-submit-confirm') {
        APP.studentSubmitConfirmationId = null;
        const input = $('student-submit-confirm-input');
        const button = $('btn-student-submit-confirm');
        const error = $('student-submit-confirm-error');
        if (input) input.value = '';
        if (button) button.disabled = true;
        if (error) error.classList.add('hidden');
      }
      if (id === 'modal-preview-html') {
        const frame = $('preview-html-frame');
        if (frame) frame.srcdoc = '';
      }
    }

    function confirmAction(title, message, onConfirm, confirmLabel = 'Ya, Lanjutkan') {
      $('modal-confirm-title').textContent = title || 'Konfirmasi';
      $('modal-confirm-message').textContent = message || 'Apakah Anda yakin ingin melanjutkan?';
      $('btn-confirm-ok').textContent = confirmLabel;
      APP.confirmCallback = onConfirm;
      openModal('modal-confirm');
    }

    async function copyText(text, label = 'Teks') {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        showToast(`${label} berhasil disalin.`, 'success', 2200);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast(`${label} berhasil disalin.`, 'success', 2200);
      }
    }

    function initEyeButtons(root = document) {
      $$('[data-toggle-password]', root).forEach((btn) => {
        if (!btn.innerHTML.trim()) btn.innerHTML = ICONS.eye;
      });
    }

    function togglePasswordVisibility(inputId, btn) {
      const input = $(inputId);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      if (btn) {
        btn.innerHTML = show ? ICONS.eyeOff : ICONS.eye;
        btn.setAttribute('aria-label', show ? 'Sembunyikan sandi/PIN' : 'Lihat sandi/PIN');
        btn.setAttribute('title', show ? 'Sembunyikan' : 'Lihat');
      }
    }

    function setButtonLoading(btn, isLoading, loadingText = 'Memproses...') {
      if (!btn) return;
      if (isLoading) {
        if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = loadingText;
      } else {
        btn.disabled = false;
        if (btn.dataset.origText) {
          btn.textContent = btn.dataset.origText;
          delete btn.dataset.origText;
        }
      }
    }

    // Endpoint API aplikasi ditetapkan pada /api; tidak perlu diubah dari halaman login.
    function getApiBaseUrl() {
      return '/api';
    }

    /* =========================================================
       4. API CLIENT PRODUKSI (HTTPONLY COOKIE CREDENTIALS)
       ========================================================= */
    // Cache materi hanya di memori sesi; tidak memakai localStorage/sessionStorage.
    const MATERIAL_CACHE_TTL_MS = 120000;
    const MATERIAL_CACHE_LIMIT = 4;
    const materialCache = new Map();
    const materialRequests = new Map();
    let materialCacheGeneration = 0;
    function clearMaterialCache() {
      materialCacheGeneration += 1;
      materialCache.clear();
      materialRequests.clear();
    }
    function getCachedMaterial(id) {
      const key = String(id || '');
      const cached = materialCache.get(key);
      if (!cached) return null;
      if (Date.now() - cached.cachedAt > MATERIAL_CACHE_TTL_MS) { materialCache.delete(key); return null; }
      materialCache.delete(key); materialCache.set(key, cached);
      return cached.value;
    }
    function cacheMaterial(id, value) {
      const key = String(id || '');
      if (!key || !value || !Array.isArray(value.blocks)) return;
      materialCache.delete(key);
      materialCache.set(key, { value, cachedAt: Date.now() });
      while (materialCache.size > MATERIAL_CACHE_LIMIT) materialCache.delete(materialCache.keys().next().value);
    }

    const ApiClient = {
      async request(path, options = {}) {
        const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
        const controller = new AbortController();
        const timeoutMs = options.timeout || 25000;
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        const headers = Object.assign({}, options.headers || {});
        if (options.body !== undefined && !headers['Content-Type']) {
          headers['Content-Type'] = 'application/json';
        }

        try {
          const res = await fetch(url, {
            method: options.method || 'GET',
            headers,
            credentials: 'include',
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
            keepalive: Boolean(options.keepalive),
            signal: controller.signal
          });
          clearTimeout(timer);

          const text = await res.text();
          let json = null;
          if (text) {
            try { json = JSON.parse(text); } catch { json = { message: text }; }
          }

          if (!res.ok) {
            const errMsg = (json && (json.error || json.message)) || `Permintaan gagal (${res.status})`;
            const err = new Error(errMsg);
            err.status = res.status;
            err.payload = json;
            throw err;
          }
          return json;
        } catch (err) {
          clearTimeout(timer);
          if (err.name === 'AbortError') throw new Error('Koneksi ke server melebihi batas waktu. Silakan coba lagi.');
          throw err;
        }
      },

      // --- Autentikasi ---
      async login(identifier, credential) {
        const result = await this.request('/login', { method: 'POST', body: { identifier, credential } });
        return result.data;
      },
      getMe() { return this.request('/me'); },
      getAdminPinStatus() { return this.request('/admin/pin/status'); },
      logout() { clearMaterialCache(); return this.request('/logout', { method: 'POST' }); },
      initializeAdminPin(currentCredential, pin) { return this.request('/admin/pin/initialize', { method: 'POST', body: { currentCredential, pin } }); },
      updateAdminPin(currentPin, newPin) { return this.request('/admin/pin', { method: 'POST', body: { currentPin, newPin } }); },

      // --- State Admin ---
      getData() { return this.request('/data'); },
      putData(data) { return this.request('/data', { method: 'PUT', body: data }); },

      // --- Pemeriksaan Asesmen HTML (khusus admin) ---
      inspectHtmlAssessment(html, durationMinutes) { return this.request('/assessment/inspect', { method: 'POST', body: { html, durationMinutes } }); },
      importHtmlAssessment(html, classId, reviewed, durationMinutes, minimumAccessMinutes, materialSlides) { return this.request('/assessments/import', { method: 'POST', body: { html, classId, reviewed, durationMinutes, minimumAccessMinutes, materialSlides } }); },
      updateAssessment(id, payload) { return this.request(`/assessments/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }); },
      createAssessment(config, classId, reviewed) { return this.request('/assessments', { method: 'POST', body: { config, classId, reviewed } }); },
      listHtmlAssessments() { return this.request('/assessments'); },
      deleteAssessment(id, confirm) { return this.request(`/assessments/${encodeURIComponent(id)}`, { method: 'DELETE', body: confirm ? { confirm } : {} }); },
      getTeacherClasses() { return this.request('/teacher/classes'); },
      getTeacherAttendanceSessions() { return this.request('/teacher/attendance/sessions'); },
      createTeacherAttendanceSession(payload) { return this.request('/teacher/attendance/sessions', { method: 'POST', body: payload }); },
      setTeacherAttendanceSession(id, action) { return this.request(`/teacher/attendance/sessions/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: {} }); },
      updateAttendanceSession(id, payload) { return this.request(`/teacher/attendance/sessions/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }); },
      deleteAttendanceSession(id) { return this.request(`/teacher/attendance/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
      verifyTeacherAttendance(id, studentId, payload) { return this.request(`/teacher/attendance/sessions/${encodeURIComponent(id)}/records/${encodeURIComponent(studentId)}`, { method: 'PATCH', body: payload }); },
      getStudentAttendance() { return this.request('/student/attendance'); },
      getHtmlAssessmentResults(id) { return this.request(`/assessments/${encodeURIComponent(id)}/results`); },
      listTeachers() { return this.request('/teachers'); },
      createTeacher(payload) { return this.request('/teachers', { method: 'POST', body: payload }); },
      updateTeacher(id, payload) { return this.request(`/teachers/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }); },
      deleteTeacher(id) { return this.request(`/teachers/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
      setAssessmentPublished(id, published) { return this.request(`/assessments/${encodeURIComponent(id)}/publish`, { method: 'POST', body: { published } }); },
      getAssessmentAccessToken(id) { return this.request(`/assessments/${encodeURIComponent(id)}/access-token`); },
      setAssessmentAccessToken(id, payload) { return this.request(`/assessments/${encodeURIComponent(id)}/access-token`, { method: 'POST', body: payload }); },

      // --- Kuis HTML ---
      getQuizHtml(quizId) { return this.request(`/quiz/${encodeURIComponent(quizId)}/html`); },
      setPublished(quizId, published) {
        return this.request(`/quiz/${encodeURIComponent(quizId)}/publish`, { method: 'POST', body: { published } });
      },
      resetQuizResults(quizId) {
        return this.request(`/quiz/${encodeURIComponent(quizId)}/reset-results`, { method: 'POST' });
      },

      // --- Token Publik Kuis ---
      listQuizTokens(quizId) { return this.request(`/quiz/${encodeURIComponent(quizId)}/tokens`); },
      createQuizTokens(quizId, studentIds) {
        return this.request(`/quiz/${encodeURIComponent(quizId)}/token`, { method: 'POST', body: { studentIds } });
      },
      openQuizByToken(token) { return this.request(`/token/${encodeURIComponent(token)}`); },
      submitQuizByToken(token, payload) {
        return this.request(`/token/${encodeURIComponent(token)}`, { method: 'POST', body: payload });
      },

      // --- Hasil Pengerjaan Kuis (Admin) ---
      listQuizAttempts(quizId) { return this.request(`/quiz-attempts?quizId=${encodeURIComponent(quizId)}`); },
      deleteQuiz(quizId) { return this.request(`/quiz/${encodeURIComponent(quizId)}`, { method: 'DELETE' }); },
      getQuizPreview(quizId) { return this.request(`/quiz/${encodeURIComponent(quizId)}/preview`); },
      getAssessmentDetail(id) { return this.request(`/assessments/${encodeURIComponent(id)}`); },

      // --- Portal Kuis Murid ---
      getTkaCatalog() { return this.request('/tka-program/catalog'); },
      getStudentTkaProgram(subject) { return this.request(`/student/tka-program?subject=${encodeURIComponent(subject)}`); },
      submitTkaProgram({ action, answers, subject, packageId }) {
        return this.request('/student/tka-program', { method: 'POST', body: { action, answers, subject, packageId } });
      },
      getTeacherTkaProgram(classId, subject) {
        return this.request('/teacher/tka-program?' + new URLSearchParams({ classId, subject }).toString());
      },
      updateTeacherTkaProgram(body) { return this.request('/teacher/tka-program', { method: 'POST', body }); },
      getStudentQuizzes() { return this.request('/student/quizzes'); },
      getStudentQuiz(quizId) { return this.request(`/student/quiz/${encodeURIComponent(quizId)}`); },
      startStudentQuiz(quizId) { return this.request(`/student/quiz/${encodeURIComponent(quizId)}/start`, { method: 'POST', body: {} }); },
      submitStudentQuiz(quizId, payload) {
        return this.request(`/student/quiz/${encodeURIComponent(quizId)}`, { method: 'POST', body: payload });
      },

      getStudentAssessments() { return this.request('/student/assessments'); },
      getStudentAssessmentReview(id) { return this.request(`/student/assessment/${encodeURIComponent(id)}/review`); },
      getStudentAssessment(id) { return this.request(`/student/assessment/${encodeURIComponent(id)}`); },
      reportAssessmentLeave(id, count) { return this.request(`/student/assessment/${encodeURIComponent(id)}/leave`, { method: 'POST', body: { count }, keepalive: true }); },
      startStudentAssessment(id, token = '') { return this.request(`/student/assessment/${encodeURIComponent(id)}/start`, { method: 'POST', body: token ? { token } : {} }); },
      submitStudentAssessment(id, responses, submissionId, offlineRecovery = false, durationSeconds, time_spent_ms) {
        return this.request(`/student/assessment/${encodeURIComponent(id)}`, { method: 'POST', body: { responses, submissionId, offlineRecovery, durationSeconds, time_spent_ms } });
      },

      // --- Live Session HTML (kode 6 digit) ---
      createLiveSession(payload) { return this.request('/sessions', { method: 'POST', body: payload }); },
      getLiveSession(code) { return this.request(`/join/${encodeURIComponent(code)}`); },
      getStudentMaterials() { return this.request('/student/materials'); },
      startStudentMaterial(id) { return this.request('/student/material/' + encodeURIComponent(id) + '/start', { method: 'POST', body: {} }); },
      heartbeatStudentMaterial(id) { return this.request('/student/material/' + encodeURIComponent(id) + '/heartbeat', { method: 'POST', body: {} }); },
      getMaterial(id) {
        const key = String(id || '');
        const cached = getCachedMaterial(key);
        if (cached) return Promise.resolve(cached);
        if (materialRequests.has(key)) return materialRequests.get(key);
        const generation = materialCacheGeneration;
        const request = this.request(`/materials/${encodeURIComponent(key)}`)
          .then((material) => {
            if (generation === materialCacheGeneration) cacheMaterial(key, material);
            return material;
          })
          .finally(() => { if (materialRequests.get(key) === request) materialRequests.delete(key); });
        materialRequests.set(key, request);
        return request;
      },
      prefetchMaterial(id) { return this.getMaterial(id).catch(() => null); },
      clearMaterialCache,
      getLiveAttempts(code) { return this.request(`/join/${encodeURIComponent(code)}/attempts`); },
      submitLiveAttempt(code, payload) {
        return this.request(`/join/${encodeURIComponent(code)}/attempts`, { method: 'POST', body: payload });
      }
    };

    /* =========================================================
       5. NAVIGASI VIEW & SINKRONISASI STATE
       ========================================================= */
    const VIEW_IDS = {
      auth: 'login-page',
      admin: 'admin-shell',
      teacher: 'teacher-home',
      student: 'student-home',
      'quiz-runner': 'view-quiz-runner',
      'assessment-runner': 'view-assessment-runner',
      'live-runner': 'view-live-runner'
    };

    function switchView(viewName) {
      document.querySelector('.quick-menu-dialog[open]')?.close();
      if (viewName !== 'assessment-runner' && $('assessment-media-zoom')?.open) $('assessment-media-zoom').close();
      Object.entries(VIEW_IDS).forEach(([name, id]) => {
        const el = $(id);
        if (el) el.classList.toggle('hidden', name !== viewName);
      });

      // Tutup sidebar mobile jika terbuka
      setMobileSidebarOpen(false);
    }

    function syncMenuToggleState() {
      const toggle = $('btn-menu-toggle');
      const shell = $('admin-shell');
      const sidebar = $('admin-sidebar');
      if (!toggle || !shell || !sidebar) return;
      const isMobile = window.matchMedia('(max-width: 900px)').matches;
      if (isMobile) {
        const isOpen = sidebar.classList.contains('open');
        toggle.setAttribute('aria-expanded', String(isOpen));
        toggle.setAttribute('aria-label', isOpen ? 'Tutup sidebar' : 'Buka sidebar');
        toggle.title = isOpen ? 'Tutup sidebar' : 'Buka sidebar';
      } else {
        const isCollapsed = shell.classList.contains('sidebar-collapsed');
        toggle.setAttribute('aria-expanded', String(!isCollapsed));
        toggle.setAttribute('aria-label', isCollapsed ? 'Perbesar sidebar' : 'Perkecil sidebar');
        toggle.title = isCollapsed ? 'Perbesar sidebar' : 'Perkecil sidebar';
      }
    }

    function setMobileSidebarOpen(willOpen) {
      const sidebar = $('admin-sidebar');
      const backdrop = $('sidebar-backdrop');
      if (sidebar) sidebar.classList.toggle('open', Boolean(willOpen));
      if (backdrop) backdrop.classList.toggle('show', Boolean(willOpen));
      syncMenuToggleState();
    }

    function setTeacherMenuOpen(willOpen) {
      const sidebar = $('teacher-sidebar');
      const compact = window.matchMedia('(max-width: 900px) and (orientation: portrait)').matches;
      sidebar?.classList.toggle('open', Boolean(willOpen) && compact);
      if (sidebar) sidebar.inert = compact && !willOpen;
      $('teacher-menu-backdrop')?.classList.toggle('show', Boolean(willOpen));
      $('btn-teacher-menu')?.setAttribute('aria-expanded', String(Boolean(willOpen) && compact));
      if (willOpen && compact) $('btn-teacher-menu-close')?.focus();
    }

    function buildQuickMenu(role, source, target) {
      const container = $(target);
      const entries = $$(source);
      if (!container) return;
      const hasOverflow = entries.length > 9;
      const visible = hasOverflow ? entries.slice(0, 8) : entries;
      const grid = document.createElement('div');
      grid.className = 'quick-menu-grid';
      const makeShortcut = (entry) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quick-menu-item';
        button.dataset.quickRole = role;
        button.dataset.quickSection = role === 'admin' ? entry.dataset.section : entry.dataset.portalSection;
        const icon = entry.querySelector('.nav-icon, span > svg')?.cloneNode(true);
        if (icon) button.append(icon);
        const label = document.createElement('span');
        label.textContent = entry.querySelector('.nav-label')?.textContent || entry.getAttribute('aria-label') || entry.textContent.trim();
        button.append(label);
        return button;
      };
      grid.append(...visible.map(makeShortcut));
      const title = document.createElement('h2');
      title.className = 'quick-menu-title';
      title.textContent = 'Quick Menu';
      container.replaceChildren(title, grid);
      if (!hasOverflow) return;

      const dialog = document.createElement('dialog');
      dialog.id = `${role}-quick-menu-dialog`;
      dialog.className = 'quick-menu-dialog';
      dialog.setAttribute('aria-label', 'Semua Menu');
      dialog.innerHTML = '<form method="dialog" class="quick-menu-dialog-header"><h2>Semua Menu</h2><button type="submit" class="btn btn-outline btn-sm" autofocus>Tutup</button></form>';
      const allEntries = document.createElement('div');
      allEntries.className = 'quick-menu-grid';
      allEntries.append(...entries.map(makeShortcut));
      dialog.append(allEntries);
      container.append(dialog);

      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'quick-menu-item';
      all.setAttribute('aria-haspopup', 'dialog');
      all.setAttribute('aria-controls', dialog.id);
      all.innerHTML = '<span class="quick-menu-all-icon" aria-hidden="true">☷</span><span>Semua Menu</span>';
      all.addEventListener('click', () => dialog.showModal());
      window.matchMedia('(orientation: portrait)').addEventListener('change', (event) => {
        if (!event.matches && dialog.open) dialog.close();
      });
      grid.append(all);
    }

    function switchAdminSection(sectionName) {
      // Cegah perpindahan menu saat perubahan data admin belum disimpan.
      if (APP.role === 'admin' && APP.isDirty && sectionName !== APP.currentSection) {
        window.alert('Masih ada perubahan yang belum disimpan. Silakan tekan tombol Simpan terlebih dahulu sebelum membuka menu lain.');
        $('btn-save-state')?.focus();
        return false;
      }

      const targetNavItem = $(`admin-nav`)?.querySelector(`.nav-item[data-section="${sectionName}"]`);
      const targetNavGroup = targetNavItem?.closest('.nav-group');
      if (targetNavGroup) {
        const groupItems = targetNavGroup.querySelector('.nav-group-items');
        const groupToggle = targetNavGroup.querySelector('.nav-group-toggle');
        if (groupItems) groupItems.hidden = false;
        if (groupToggle) groupToggle.setAttribute('aria-expanded', 'true');
      }

      APP.currentSection = sectionName;
      $$('#admin-nav .nav-item').forEach((btn) => {
        const isActive = btn.dataset.section === sectionName;
        btn.classList.toggle('active', isActive);
        if (isActive) {
          btn.setAttribute('aria-current', 'page');
        } else {
          btn.removeAttribute('aria-current');
        }
      });
      $$('.admin-section').forEach((sec) => {
        sec.classList.toggle('hidden', sec.id !== `section-${sectionName}`);
      });
      $('admin-page-title').textContent = SECTION_TITLES[sectionName] || 'Dashboard Admin';

      // Tutup drawer mobile
      setMobileSidebarOpen(false);

      // Hentikan auto-poll live jika keluar dari tab live
      if (sectionName !== 'live' && typeof stopAdminLivePolling === 'function') {
        stopAdminLivePolling();
      }

      // Hook refresh data per seksi (terdefinisi di Kelompok 4)
      if (sectionName === 'sessions') {
        loadAdminSessions();
      } else if (sectionName === 'grades') {
        loadAdminResults();
      } else if (sectionName === 'recap') {
        openRecap('admin');
      } else if (sectionName === 'quizzes') {
        loadAdminAssessments();
      } else if (sectionName === 'teachers' && typeof initTeacherManagementSection === 'function') {
        initTeacherManagementSection();
      } else if (sectionName === 'live' && typeof initLiveAdminSection === 'function') {
        initLiveAdminSection();
      }
    }

    function updateNavCounts() {
      $('nav-count-classes').textContent = APP.data.classes.length;
      $('nav-count-sessions').textContent = APP.data.sessions.length;
      $('nav-count-grades').textContent = allGradeRows().length;
    }

    function markDirty() {
      APP.isDirty = true;
      const badge = $('sync-status-badge');
      if (badge) {
        badge.className = 'badge badge-warning';
        badge.textContent = 'Belum Disimpan';
      }
      const saveBtn = $('btn-save-state');
      if (saveBtn) saveBtn.disabled = false;
      updateNavCounts();
    }

    function markClean() {
      APP.isDirty = false;
      APP.lastSyncedAt = new Date().toISOString();
      const badge = $('sync-status-badge');
      if (badge) {
        badge.className = 'badge badge-success';
        badge.textContent = 'Tersimpan';
      }
      const saveBtn = $('btn-save-state');
      if (saveBtn) saveBtn.disabled = true;

      updateNavCounts();
      const syncInfo = $('state-sync-info');
      if (syncInfo) {
        syncInfo.textContent = `Sinkronisasi terakhir dengan server: ${formatDateTimeID(APP.lastSyncedAt)}.`;
      }
    }

    /* =========================================================
       6. NORMALISASI DATA & SINKRONISASI ADMIN (GET/PUT /data)
       ========================================================= */
    const OPTION_IDS = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8'];
    const BACKEND_QUESTION_TYPES = { mcq: 'multiple_choice', multi: 'multiple_select', short: 'short_answer' };

    function normalizeBackendQuiz(q) {
      const legacyArchived = Boolean(q.archivedAt || q.archived_at || q.archived === true || q.isArchived === true || q.status === 'archived');
      const structured = q.mode === 'structured';
      const questions = structured ? (Array.isArray(q.questions) ? q.questions : []).map((item) => {
        const type = BACKEND_QUESTION_TYPES[item?.type] || 'multiple_choice';
        const base = {
          id: item?.id || uid('q'),
          type,
          prompt: String(item?.prompt || item?.question || ''),
          points: Math.max(1, Number(item?.points ?? item?.score ?? 10))
        };
        if (type === 'multiple_choice' || type === 'multiple_select') {
          const rawOpts = Array.isArray(item?.options) && item.options.length > 0 ? item.options : ['', '', '', ''];
          const opts = rawOpts.map((o) => (typeof o === 'string' ? { id: '', text: o } : o));
          const optionIds = opts.map((o) => o.id || '');
          const options = opts.map((o) => String(o.text ?? ''));
          const correctIds = Array.isArray(item?.correct) ? item.correct.map(String) : [];
          if (type === 'multiple_choice') {
            const ci = optionIds.indexOf(correctIds[0]);
            return { ...base, options, optionIds, correctIndex: ci >= 0 ? ci : 0 };
          }
          return { ...base, options, optionIds, correctIndices: correctIds.map((id) => optionIds.indexOf(id)).filter((n) => n >= 0) };
        }
        if (type === 'short_answer') {
          return { ...base, acceptedAnswers: Array.isArray(item?.accepted) ? item.accepted.map(String) : [], caseSensitive: false };
        }
        return { ...base, acceptedAnswers: [], caseSensitive: false };
      }) : [];

      return {
        id: q.id || uid('qz'),
        classId: q.classId || q.class_id || '',
        title: String(q.title || 'Kuis Tanpa Judul'),
        description: String(q.description || ''),
        mode: structured ? 'structured' : 'html',
        status: legacyArchived ? 'draft' : (q.published ? 'published' : 'draft'),
        durationMinutes: Math.max(1, Number(q.duration ?? q.durationMinutes ?? 30)),
        date: q.date || '',
        questions,
        htmlContent: '',
        hasHtml: Boolean(q.hasHtml || q.html),
        filename: String(q.filename || ''),
        createdAt: q.createdAt || q.date || new Date().toISOString(),
        updatedAt: q.updatedAt || q.date || new Date().toISOString()
      };
    }

    function normalizeAdminData(raw) {
      const src = raw && typeof raw === 'object' ? raw : {};
      const classes = Array.isArray(src.classes) ? src.classes.map((c) => ({
        id: c.id || uid('cls'),
        name: String(c.name || 'Tanpa Nama'),
        subject: String(c.subject || ''),
        grade: String(c.grade || ''),
        year: String(c.year || ''),
        createdAt: c.createdAt || new Date().toISOString()
      })) : [];

      const students = [];
      (Array.isArray(src.classes) ? src.classes : []).forEach((c) => {
        (Array.isArray(c.students) ? c.students : []).forEach((st) => {
          students.push({
            id: st.id || uid('stu'),
            classId: c.id,
            number: Number(st.number ?? st.studentNumber ?? 0),
            name: String(st.name || ''),
            pin: String(st.pin ?? ''),
            pinConfigured: st.pinConfigured === true
          });
        });
      });

      const quizList = Array.isArray(src.quizzes) ? src.quizzes : [];
      const quizTitles = new Map(quizList.map((q) => [q.id, String(q.title || '')]));

      const grades = Array.isArray(src.grades) ? src.grades.map((g) => ({
        id: g.id || uid('grd'),
        classId: g.classId || g.class_id || '',
        studentId: g.studentId || g.student_id || '',
        score: Number(g.score ?? 0),
        date: g.date || todayISO(),
        note: String(g.note || g.title || ''),
        source: g.source || (g.quizId || g.quiz_id ? 'quiz' : 'manual'),
        quizId: g.quizId || g.quiz_id || null,
        quizTitle: String(g.quizTitle || quizTitles.get(g.quizId || g.quiz_id) || ''),
        attemptId: g.attemptId || null
      })) : [];

      const quizzes = quizList.map(normalizeBackendQuiz);
      return { classes, students, sessions: [], grades, quizzes };
    }

    function serializeAdminData(data) {
      const classes = data.classes.map((c) => ({
        id: c.id, name: c.name, subject: c.subject, grade: c.grade, year: c.year,
        createdAt: c.createdAt,
        students: data.students
          .filter((st) => st.classId === c.id)
          .sort((a, b) => a.number - b.number)
          .map((st) => {
            const row = { id: st.id, name: st.name, number: st.number };
            if (typeof st.pin === 'string' && /^\d{4}$/.test(st.pin)) row.pin = st.pin;
            return row;
          })
      }));

      const quizzes = data.quizzes.map((q) => {
        const out = {
          id: q.id, classId: q.classId, title: q.title, description: q.description,
          date: q.date || todayISO(), duration: q.durationMinutes,
          published: q.status === 'published',
          createdAt: q.createdAt, updatedAt: q.updatedAt
        };
        if (q.mode === 'structured') {
          out.mode = 'structured';
          out.questions = (q.questions || []).map((item) => {
            if (item.type === 'multiple_choice' || item.type === 'multiple_select') {
              const options = item.options.map((text, i) => ({ id: OPTION_IDS[i] || `o${i + 1}`, text }));
              const ids = options.map((o) => o.id);
              if (item.type === 'multiple_choice') {
                return { id: item.id, type: 'mcq', prompt: item.prompt, points: item.points, options, correct: [ids[item.correctIndex] ?? ids[0]] };
              }
              return {
                id: item.id, type: 'multi', prompt: item.prompt, points: item.points, options,
                correct: (item.correctIndices || []).map((i) => ids[i]).filter(Boolean)
              };
            }
            if (item.type === 'short_answer') {
              return {
                id: item.id, type: 'short', prompt: item.prompt, points: item.points,
                accepted: (item.acceptedAnswers || []).map((a) => String(a).trim()).filter(Boolean)
              };
            }
            return { id: item.id, type: 'short', prompt: item.prompt, points: item.points, accepted: [] };
          });
        } else {
          if (q.htmlContent) out.html = q.htmlContent;
          if (q.hasHtml) out.hasHtml = true;
          if (q.filename) out.filename = q.filename;
        }
        return out;
      });

      const grades = data.grades.map((g) => ({
        id: g.id, classId: g.classId, studentId: g.studentId, quizId: g.quizId || null,
        score: g.score, date: g.date, note: g.note
      }));

      return { classes, quizzes, grades };
    }

    async function loadAdminState(silent = false) {
      const btn = $('btn-refresh-state');
      setButtonLoading(btn, true, 'Memuat...');
      try {
        const res = await ApiClient.getData();
        APP.data = normalizeAdminData(res);

        // Pastikan class yang terpilih masih ada
        if (APP.selectedClassId && !APP.data.classes.some((c) => c.id === APP.selectedClassId)) {
          APP.selectedClassId = null;
        }
        if (!APP.selectedClassId && APP.data.classes.length > 0) {
          APP.selectedClassId = APP.data.classes[0].id;
        }
        if (APP.selectedSessionId && !APP.data.sessions.some((s) => s.id === APP.selectedSessionId)) {
          APP.selectedSessionId = null;
        }

        markClean();
        renderAllAdmin();
        // Absensi dimuat setelah /data, yang lebih dulu memindahkan data lama.
        await Promise.all([loadAdminAssessments(), loadAdminSessions(), loadAdminResults()]);
        if (!silent) showToast('Data berhasil dimuat dari server.', 'success', 2200);
      } catch (err) {
        if (err.status === 401) {
          APP.role = null;
          switchView('auth');
          showToast('Sesi berakhir. Silakan login kembali.', 'warning');
          return;
        }
        showToast(`Gagal memuat data: ${err.message}`, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    }

    async function saveAdminState(silent = false) {
      const payload = serializeAdminData(APP.data);
      let bytes = 0;
      try { bytes = new TextEncoder().encode(JSON.stringify(payload)).length; } catch { bytes = 0; }
      if (bytes > MAX_PAYLOAD_BYTES) {
        showToast('Data terlalu besar untuk disimpan. Kurangi ukuran konten kuis, lalu coba lagi.', 'error', 5000);
        return false;
      }

      const btn = $('btn-save-state');
      setButtonLoading(btn, true, 'Menyimpan...');
      try {
        await ApiClient.putData(payload);
        APP.data.students.forEach((student) => { if (student.pin) student.pinConfigured = true; delete student.pin; });
        renderStudents();
        markClean();
        if (!silent) showToast('Seluruh perubahan berhasil disimpan ke server.', 'success');
        return true;
      } catch (err) {
        if (err.status === 401) {
          APP.role = null;
          switchView('auth');
          showToast('Sesi habis saat menyimpan. Silakan login ulang.', 'error');
          return false;
        }
        showToast(`Gagal menyimpan ke server: ${err.message}`, 'error');
        return false;
      } finally {
        setButtonLoading(btn, false);
      }
    }

    /* =========================================================
       7. AUTENTIKASI (LOGIN, LOGOUT, CEK SESI)
       ========================================================= */
    function filterNumericInput(input, maxLength) {
      if (input) input.value = input.value.replace(/[^0-9]/g, '').slice(0, maxLength);
    }

    async function updateAdminPinSetupVisibility() {
      const toggle = $('btn-toggle-admin-pin-setup');
      const panel = $('admin-pin-setup');
      // Fail closed: the one-time setup stays hidden unless the server confirms it is needed.
      toggle.classList.add('hidden');
      panel.classList.add('hidden');
      try {
        const status = await ApiClient.getAdminPinStatus();
        const initialized = status?.initialized === true;
        toggle.classList.toggle('hidden', initialized);
        if (initialized) toggle.setAttribute('aria-expanded', 'false');
      } catch {
        // Keep the bootstrap controls hidden when activation status cannot be verified.
      }
    }

    async function handleAdminPinChange(event) {
      event.preventDefault();
      const currentPin = $('admin-current-pin').value;
      const newPin = $('admin-new-pin').value;
      if (!/^\d{8}$/.test(currentPin) || !/^\d{8}$/.test(newPin)) { showToast('PIN admin harus tepat 8 digit angka.', 'warning'); return; }
      const button = $('btn-change-admin-pin');
      setButtonLoading(button, true, 'Mengubah...');
      try {
        await ApiClient.updateAdminPin(currentPin, newPin);
        $('admin-current-pin').value = '';
        $('admin-new-pin').value = '';
        showToast('PIN admin berhasil diganti. Sesi di perangkat lain telah dicabut.', 'success');
      } catch (err) { showToast('Gagal mengganti PIN admin: ' + err.message, 'error'); }
      finally { setButtonLoading(button, false); }
    }

    async function initializeAdminPin() {
      const currentCredential = $('admin-bootstrap-credential').value;
      const pin = $('admin-bootstrap-pin').value;
      if (!currentCredential || !/^\d{8}$/.test(pin)) { showToast('Masukkan kredensial admin lama dan PIN baru tepat 8 digit.', 'warning'); return; }
      const button = $('btn-initialize-admin-pin');
      setButtonLoading(button, true, 'Mengaktifkan...');
      try {
        await ApiClient.initializeAdminPin(currentCredential, pin);
        $('admin-bootstrap-credential').value = '';
        $('admin-bootstrap-pin').value = '';
        $('login-credential').value = '';
        $('admin-pin-setup').classList.add('hidden');
        $('btn-toggle-admin-pin-setup').classList.add('hidden');
        $('btn-toggle-admin-pin-setup').setAttribute('aria-expanded', 'false');
        showToast('PIN admin berhasil diaktifkan. Silakan masuk menggunakan PIN baru.', 'success', 4500);
      } catch (err) { showToast('Aktivasi PIN admin gagal: ' + err.message, 'error'); }
      finally { setButtonLoading(button, false); }
    }

    async function handleLogin(e) {
      e.preventDefault();
      const identifier = $('login-identifier').value.trim();
      const credential = $('login-credential').value;
      if (!identifier || !/^\d{4,8}$/.test(credential)) { showToast('Masukkan ID pengguna dan PIN numerik 4–8 digit.', 'warning'); return; }
      const submitBtn = e.target.querySelector('button[type="submit"]');
      setButtonLoading(submitBtn, true, 'Memverifikasi...');
      try {
        const user = await ApiClient.login(identifier, credential);
        $('login-credential').value = '';
        APP.role = user.role;
        if (user.role === 'admin') {
          switchView('admin'); switchAdminSection('overview'); await loadAdminState(true);
          showToast('Berhasil masuk sebagai Admin.', 'success');
        } else if (user.role === 'teacher') {
          APP.teacherProfile = { name: user.name || '', teacherId: user.teacherId };
          switchView('teacher'); await loadTeacherPortal(); switchPortalSection('teacher', 'dashboard');
          showToast('Berhasil masuk sebagai Guru Mapel.', 'success');
        } else if (user.role === 'student') {
          APP.studentProfile = { name: user.name || '', className: user.className || '', classId: user.classId, studentId: user.studentId, number: user.number };
          switchView('student'); await loadStudentPortal(); switchPortalSection('student', 'dashboard');
          showToast('Selamat datang di Portal Murid.', 'success');
        } else throw new Error('Peran pengguna tidak dikenali.');
      } catch (err) { showToast('Login gagal: ' + err.message, 'error'); }
      finally { setButtonLoading(submitBtn, false); }
    }

    async function handleLogout() {
      const performLogout = async () => {
        // Jika server tidak terjangkau, cookie sesi masih ada; jangan berpura-pura sudah keluar.
        try { await ApiClient.logout(); } catch { showToast('Gagal keluar. Periksa koneksi, lalu coba lagi.', 'error'); return; }
        APP.role = null; APP.isDirty = false; // agar beforeunload tidak menahan muat ulang
        window.location.replace('/'); // muat ulang penuh: seluruh data di memori ikut terbuang
      };

      if (APP.role === 'admin' && APP.isDirty) {
        confirmAction('Keluar Tanpa Menyimpan?', 'Ada perubahan yang belum disimpan ke server. Jika keluar sekarang, perubahan tersebut akan hilang.', performLogout, 'Tetap Keluar');
      } else if (APP.role === 'teacher' && hasUnsavedAttendance()) {
        confirmAction('Keluar Tanpa Menyimpan?', 'Ada kehadiran yang belum disimpan.', performLogout, 'Tetap Keluar');
      } else {
        await performLogout();
      }
    }

    async function restoreSessionOnBoot() {
      const parts = window.location.pathname.split('/').filter(Boolean);
      if (parts[0] === 'join' && parts[1]) {
        if (/^\d{6}$/.test(parts[1])) return startLiveJoinFlow(parts[1], '');
      }
      try {
        const me = await ApiClient.getMe();
        const role = me?.role;
        if (role === 'admin') {
          APP.role = 'admin';
          switchView('admin');
          switchAdminSection('overview');
          await loadAdminState(true);
        } else if (role === 'teacher') {
          APP.role = 'teacher';
          APP.teacherProfile = me;
          switchView('teacher');
          await loadTeacherPortal();
          switchPortalSection('teacher', 'dashboard');
        } else if (role === 'student') {
          APP.role = 'student';
          APP.studentProfile = me;
          switchView('student');
          await loadStudentPortal();
          switchPortalSection('student', 'dashboard');
        } else {
          switchView('auth');
        }
      } catch {
        switchView('auth');
      }
    }

    /* =========================================================
       8. RENDER UTAMA ADMIN & RINGKASAN (OVERVIEW)
       ========================================================= */
    function getClassById(id) {
      return APP.data.classes.find((c) => c.id === id) || null;
    }

    function getStudentById(id) {
      return APP.data.students.find((s) => s.id === id) || null;
    }

    function getStudentsByClass(classId) {
      return APP.data.students
        .filter((s) => s.classId === classId)
        .sort((a, b) => a.number - b.number);
    }

    function renderAllAdmin() {
      updateNavCounts();

      populateClassDropdowns();
      renderOverview();
      renderClasses();
      renderStudents();
      renderSessions();
      renderSessionRecords();
      renderGrades();

      if (typeof populateQuizSelects === 'function') populateQuizSelects();
    }

    function getSelectedAssessmentImportClassIds() {
      const container = $('assessment-import-class-list');
      if (!container) return [];
      const availableIds = new Set((APP.data.classes || []).map((item) => String(item.id)));
      return Array.from(container.querySelectorAll('[data-assessment-import-class]:checked'))
        .map((input) => input.value)
        .filter((id) => availableIds.has(String(id)));
    }

    function updateAssessmentImportClassSelectionCount() {
      const count = getSelectedAssessmentImportClassIds().length;
      const label = $('assessment-import-class-selection-count');
      if (label) label.textContent = count + ' kelas dipilih';
    }

    function renderAssessmentImportClassOptions(preferredClassIds = null) {
      const container = $('assessment-import-class-list');
      if (!container) return;
      const previousIds = getSelectedAssessmentImportClassIds();
      const selectedIds = new Set((Array.isArray(preferredClassIds) ? preferredClassIds : previousIds).map(String));
      const classes = Array.isArray(APP.data.classes) ? APP.data.classes : [];

      if (!classes.length) {
        container.innerHTML = '<div class="empty-state">Belum ada kelas terdaftar. Tambahkan kelas terlebih dahulu.</div>';
        updateAssessmentImportClassSelectionCount();
        return;
      }

      container.innerHTML = classes.map((klass) => {
        const id = String(klass.id);
        const checked = selectedIds.has(id) ? ' checked' : '';
        const details = [klass.subject || '', klass.year || ''].filter(Boolean).join(' • ');
        return `
          <label style="display:flex; align-items:flex-start; gap:9px; padding:10px; border:1px solid var(--border); border-radius:10px; background:var(--surface-muted); cursor:pointer; min-width:0;">
            <input type="checkbox" name="assessment-import-class" data-assessment-import-class value="${esc(id)}"${checked} style="margin-top:3px; flex:0 0 auto;" />
            <span style="min-width:0;">
              <strong style="display:block; overflow-wrap:anywhere;">${esc(klass.name || 'Kelas tanpa nama')}</strong>
              ${details ? `<span class="form-hint">${esc(details)}</span>` : ''}
            </span>
          </label>
        `;
      }).join('');

      container.querySelectorAll('[data-assessment-import-class]').forEach((input) => {
        input.addEventListener('change', updateAssessmentImportClassSelectionCount);
      });
      updateAssessmentImportClassSelectionCount();
    }

    function populateClassDropdowns() {
      const classes = APP.data.classes;
      const makeOptions = (includeAllLabel) => {
        let html = includeAllLabel ? `<option value="all">${esc(includeAllLabel)}</option>` : '';
        if (classes.length === 0 && !includeAllLabel) {
          return '<option value="">-- Belum ada kelas --</option>';
        }
        classes.forEach((c) => {
          html += `<option value="${esc(c.id)}">${esc(c.name)}</option>`;
        });
        return html;
      };

      const targets = [
        { id: 'session-class-select', all: 'Semua Kelas' },
        { id: 'session-form-class', all: null },
        { id: 'grade-filter-class', all: 'Semua Kelas' },
        { id: 'grade-form-class', all: null },
        { id: 'quiz-form-class', all: null },
        { id: 'quiz-filter-class', all: 'Semua Kelas' }
      ];

      targets.forEach((t) => {
        const el = $(t.id);
        if (!el) return;
        const prev = el.value;
        el.innerHTML = makeOptions(t.all);
        if (prev && Array.from(el.options).some((o) => o.value === prev)) {
          el.value = prev;
        }
      });
      renderAssessmentImportClassOptions();
    }

    function renderOverview() {
      const publishedCount = (APP.adminAssessments || []).filter((item) => item.status === 'published' && item.contentType !== 'MATERIAL').length;
      $('stat-classes').textContent = APP.data.classes.length;
      $('stat-students').textContent = APP.data.students.length;
      $('stat-quizzes').textContent = publishedCount;
      $('stat-grades').textContent = allGradeRows().length;

      // Daftar kelas aktif
      const clsWrap = $('overview-classes-list');
      if (APP.data.classes.length === 0) {
        clsWrap.innerHTML = '<div class="empty-state">Belum ada kelas terdaftar. Tambahkan di menu <strong>Kelas &amp; Murid</strong>.</div>';
      } else {
        clsWrap.innerHTML = APP.data.classes.slice(0, 6).map((c) => {
          const count = getStudentsByClass(c.id).length;
          return `
            <div class="selectable-item" data-overview-open-class="${esc(c.id)}">
              <div class="item-top">
                <div>
                  <div class="item-title">${esc(c.name)}</div>
                  <div class="item-sub">${esc(c.subject || 'Umum')}${c.year ? ` &bull; ${esc(c.year)}` : ''}</div>
                </div>
                <span class="badge badge-primary">${count} murid</span>
              </div>
            </div>
          `;
        }).join('');
      }

      // Absensi terbaru
      const sesWrap = $('overview-recent-sessions');
      const sortedSessions = [...APP.data.sessions].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
      if (sortedSessions.length === 0) {
        sesWrap.innerHTML = '<div class="empty-state">Belum ada sesi absensi yang dicatat.</div>';
      } else {
        sesWrap.innerHTML = sortedSessions.map((ss) => {
          const cls = getClassById(ss.classId);
          const summary = summarizeSession(ss);
          return `
            <div class="selectable-item" data-overview-open-session="${esc(ss.id)}">
              <div class="item-top">
                <div>
                  <div class="item-title">${esc(ss.topic || 'Pertemuan')}</div>
                  <div class="item-sub">${esc(cls?.name || 'Kelas')} &bull; ${formatDateID(ss.date)}</div>
                </div>
                <div style="display:flex; gap:4px; flex-wrap:wrap;">
                  <span class="badge badge-success">H:${summary.H}</span>
                  <span class="badge badge-danger">A:${summary.A}</span>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    /* =========================================================
       9. MODUL KELAS & MURID (PIN 4 DIGIT)
       ========================================================= */
    function renderClasses() {
      const wrap = $('classes-list-container');
      if (APP.data.classes.length === 0) {
        wrap.innerHTML = '<div class="empty-state">Belum ada kelas. Klik <strong>+ Kelas</strong> untuk memulai.</div>';
        return;
      }

      wrap.innerHTML = APP.data.classes.map((c) => {
        const count = getStudentsByClass(c.id).length;
        const isActive = c.id === APP.selectedClassId;
        return `
          <div class="selectable-item ${isActive ? 'active' : ''}" data-select-class="${esc(c.id)}">
            <div class="item-top">
              <div>
                <div class="item-title">${esc(c.name)}</div>
                <div class="item-sub">${esc(c.subject || 'Umum')}${c.year ? ` &bull; ${esc(c.year)}` : ''}</div>
              </div>
              <span class="badge badge-primary">${count}</span>
            </div>
            <div class="item-actions">
              <div style="display:flex; gap:4px;">
                <button class="btn-icon" title="Edit Kelas" data-edit-class="${esc(c.id)}">${ICONS.edit}</button>
                <button class="btn-icon danger" title="Hapus Kelas" data-delete-class="${esc(c.id)}">${ICONS.trash}</button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    function selectClass(classId) {
      APP.selectedClassId = classId;
      renderClasses();
      renderStudents();
    }

    function openClassModal(classId = null) {
      const editing = classId ? getClassById(classId) : null;
      $('modal-class-title').textContent = editing ? 'Edit Kelas' : 'Tambah Kelas Baru';
      $('class-edit-id').value = editing ? editing.id : '';
      $('class-name').value = editing ? editing.name : '';
      $('class-subject').value = editing ? editing.subject : '';
      $('class-year').value = editing ? editing.year : `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`;
      openModal('modal-class');
    }

    function saveClass(e) {
      e.preventDefault();
      const editId = $('class-edit-id').value.trim();
      const name = $('class-name').value.trim();
      const subject = $('class-subject').value.trim();
      const year = $('class-year').value.trim();

      if (!name) {
        showToast('Nama kelas wajib diisi.', 'warning');
        return;
      }

      if (editId) {
        const cls = getClassById(editId);
        if (cls) {
          cls.name = name;
          cls.subject = subject;
          cls.year = year;
          showToast('Data kelas diperbarui. Jangan lupa Simpan ke Server.', 'success');
        }
      } else {
        const newCls = { id: uid(''), name, subject, year, createdAt: new Date().toISOString() };
        APP.data.classes.push(newCls);
        APP.selectedClassId = newCls.id;
        showToast('Kelas baru ditambahkan. Jangan lupa Simpan ke Server.', 'success');
      }

      closeModal('modal-class');
      markDirty();
      renderAllAdmin();
    }

    function deleteClass(classId) {
      const cls = getClassById(classId);
      if (!cls) return;
      const stuCount = getStudentsByClass(classId).length;
      confirmAction(
        'Hapus Kelas?',
        `Hapus kelas "${cls.name}" beserta ${stuCount} murid dan nilai terkait di dalamnya? Sesi absensinya tidak ditampilkan lagi.`,
        () => {
          const studentIds = new Set(getStudentsByClass(classId).map((s) => s.id));
          APP.data.classes = APP.data.classes.filter((c) => c.id !== classId);
          APP.data.students = APP.data.students.filter((s) => s.classId !== classId);
          APP.data.grades = APP.data.grades.filter((g) => g.classId !== classId && !studentIds.has(g.studentId));
          if (APP.selectedClassId === classId) {
            APP.selectedClassId = APP.data.classes[0]?.id || null;
          }
          markDirty();
          renderAllAdmin();
          showToast(`Kelas "${cls.name}" dihapus dari draf lokal.`, 'info');
        },
        'Hapus Kelas'
      );
    }

    function requireXlsxLibrary() {
      if (!window.XLSX) throw Error('Komponen Excel belum termuat. Periksa koneksi internet lalu muat ulang aplikasi.');
      return window.XLSX;
    }

    function downloadClassWorkbook(filename, rows, sheetName = 'Data Murid') {
      const XLSX = requireXlsxLibrary();
      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      worksheet['!cols'] = [{ wch: 14 }, { wch: 30 }, { wch: 22 }, { wch: 12 }];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
      XLSX.writeFile(workbook, filename, { bookType: 'xlsx', compression: true });
    }

    function downloadClassRosterTemplate() {
      if (!APP.selectedClassId) return showToast('Pilih kelas terlebih dahulu.', 'warning');
      try {
        downloadClassWorkbook('template-murid-minova.xlsx', [
          ['nomor_absen', 'nama_murid', 'id_login', 'pin'],
          [1, 'Nama Murid', 'murid001', '1234']
        ], 'Template Murid');
        showToast('Template Excel berhasil diunduh. Ganti baris contoh dengan data murid.', 'success');
      } catch (err) {
        showToast(err.message || 'Gagal membuat template Excel.', 'error');
      }
    }

    function exportClassRoster() {
      const cls = APP.selectedClassId ? getClassById(APP.selectedClassId) : null;
      if (!cls) return showToast('Pilih kelas terlebih dahulu.', 'warning');
      const roster = getStudentsByClass(cls.id);
      if (!roster.length) return showToast('Belum ada data murid untuk diekspor.', 'warning');
      const rows = [['nomor_absen', 'nama_murid', 'id_login']];
      roster.forEach((m) => rows.push([Number(m.number), m.name, m.id]));
      try {
        downloadClassWorkbook(`data-murid-${String(cls.name).trim().replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}-${todayISO()}.xlsx`, rows);
        showToast('Data murid berhasil diekspor. File ini tidak memuat PIN.', 'success');
      } catch (err) {
        showToast(err.message || 'Gagal mengekspor data Excel.', 'error');
      }
    }

    async function importClassRosterFile(file) {
      const cls = APP.selectedClassId ? getClassById(APP.selectedClassId) : null;
      if (!cls || !file) return;
      if (file.size > 5 * 1024 * 1024) return showToast('Ukuran file maksimal 5 MB.', 'warning');
      try {
        const XLSX = requireXlsxLibrary();
        const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellText: true, cellDates: false });
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) throw Error('File Excel tidak memiliki lembar kerja.');
        const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { header: 1, defval: '', raw: false });
        if (rows.length < 2) throw Error('File Excel belum berisi baris data murid.');
        const normalize = (v) => String(v ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
        const headers = rows[0].map(normalize);
        const findCol = (...names) => headers.findIndex((h) => names.includes(h));
        const numberCol = findCol('nomorabsen', 'absen', 'nomor');
        const nameCol = findCol('namamurid', 'nama');
        const idCol = findCol('idlogin', 'id');
        const pinCol = findCol('pin');
        if ([numberCol, nameCol, idCol, pinCol].some((i) => i < 0)) {
          throw Error('Kolom wajib: nomor_absen, nama_murid, id_login, dan pin. Gunakan template Excel dari aplikasi.');
        }
        const existing = getStudentsByClass(cls.id);
        const numbers = new Set(existing.map((m) => Number(m.number)));
        const ids = new Set(APP.data.students.map((m) => String(m.id).trim().toLowerCase()));
        const imported = [], errors = [];
        rows.slice(1).forEach((cells, index) => {
          const line = index + 2;
          const numberRaw = String(cells[numberCol] ?? '').trim();
          const name = String(cells[nameCol] ?? '').trim();
          const id = String(cells[idCol] ?? '').trim();
          const pin = String(cells[pinCol] ?? '').trim();
          const number = Number(numberRaw);
          if (!numberRaw && !name && !id && !pin) return;
          if (!Number.isInteger(number) || number < 1 || number > 999) errors.push(`Baris ${line}: nomor absen harus 1–999.`);
          if (!name) errors.push(`Baris ${line}: nama murid wajib diisi.`);
          if (!/^[a-zA-Z0-9._-]{3,40}$/.test(id)) errors.push(`Baris ${line}: ID login harus 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).`);
          if (!/^\d{4}$/.test(pin)) errors.push(`Baris ${line}: PIN harus tepat 4 digit.`);
          if (Number.isInteger(number) && numbers.has(number)) errors.push(`Baris ${line}: nomor absen ${number} sudah digunakan.`);
          if (id && ids.has(id.toLowerCase())) errors.push(`Baris ${line}: ID login "${id}" sudah digunakan.`);
          if (Number.isInteger(number)) numbers.add(number);
          if (id) ids.add(id.toLowerCase());
          imported.push({ id, classId: cls.id, number, name, pin });
        });
        if (errors.length) {
          const preview = errors.slice(0, 6).join(' ');
          throw Error(preview + (errors.length > 6 ? ` Dan ${errors.length - 6} kesalahan lainnya.` : '') + ' Tidak ada data yang diimpor.');
        }
        if (!imported.length) throw Error('Tidak ditemukan baris data murid yang valid.');
        APP.data.students.push(...imported);
        markDirty();
        renderAllAdmin();
        showToast(`${imported.length} data murid berhasil diimpor ke ${cls.name}. Klik Simpan ke Server.`, 'success', 5500);
      } catch (err) {
        showToast(err.message || 'Gagal membaca file Excel.', 'error', 6500);
      } finally {
        const input = $('file-import-class-students');
        if (input) input.value = '';
      }
    }

    function renderStudents() {
      const cls = APP.selectedClassId ? getClassById(APP.selectedClassId) : null;
      const titleEl = $('selected-class-title');
      const metaEl = $('selected-class-meta');
      const addBtn = $('btn-add-student');
      const tbody = $('students-table-body');
      const emptyEl = $('students-empty');

      if (!cls) {
        titleEl.textContent = 'Pilih Kelas';
        metaEl.textContent = 'Tambahkan atau pilih kelas di sebelah kiri.';
        addBtn.classList.add('hidden');
        ['btn-import-class-students', 'btn-export-class-students', 'btn-download-class-template'].forEach((id) => $(id)?.classList.add('hidden'));
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        return;
      }

      titleEl.textContent = cls.name;
      metaEl.textContent = `${cls.subject || 'Umum'}${cls.year ? ` • ${cls.year}` : ''}`;
      addBtn.classList.remove('hidden');
      ['btn-import-class-students', 'btn-export-class-students', 'btn-download-class-template'].forEach((id) => $(id)?.classList.remove('hidden'));

      const query = ($('students-search').value || '').trim().toLowerCase();
      const list = getStudentsByClass(cls.id).filter((s) => {
        if (!query) return true;
        return s.name.toLowerCase().includes(query)
          || String(s.number).includes(query)
          || String(s.id).toLowerCase().includes(query);
      });

      if (list.length === 0) {
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        emptyEl.textContent = query ? 'Tidak ada murid yang sesuai pencarian.' : 'Belum ada murid pada kelas ini. Klik "+ Tambah Murid".';
        return;
      }

      emptyEl.classList.add('hidden');
      tbody.innerHTML = list.map((s) => {
        return `
          <tr>
            <td><strong>${esc(s.number)}</strong></td>
            <td>${esc(s.name)}</td>
            <td>
              <div class="pin-cell">
                <code>${esc(s.id)}</code>
                <button class="btn-icon" title="Salin ID Login" aria-label="Salin ID Login" data-copy-login-id="${esc(s.id)}">${ICONS.copy}</button>
              </div>
            </td>
            <td><span class="pin-value">${s.pinConfigured ? 'Tersimpan aman' : 'Belum diatur'}</span></td>
            <td style="text-align:right;">
              <button class="btn-icon" title="Edit Murid" aria-label="Edit Murid" data-edit-student="${esc(s.id)}">${ICONS.edit}</button>
              <button class="btn-icon danger" title="Hapus Murid" aria-label="Hapus Murid" data-delete-student="${esc(s.id)}">${ICONS.trash}</button>
            </td>
          </tr>
        `;
      }).join('');
    }

    function openStudentModal(studentId = null) {
      if (!APP.selectedClassId) {
        showToast('Pilih kelas terlebih dahulu.', 'warning');
        return;
      }
      const editing = studentId ? getStudentById(studentId) : null;
      const existingNums = getStudentsByClass(APP.selectedClassId).map((s) => s.number);
      const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;

      $('modal-student-title').textContent = editing ? 'Edit Murid' : 'Tambah Murid Baru';
      $('student-edit-id').value = editing ? editing.id : '';
      $('student-form-number').value = editing ? editing.number : nextNum;
      $('student-form-name').value = editing ? editing.name : '';
      const pinInput = $('student-form-pin');
      pinInput.value = '';
      pinInput.required = !editing;
      document.querySelector('label[for="student-form-pin"]').textContent = editing ? 'PIN Baru (4 Digit, Opsional)' : 'PIN Login (4 Digit)';
      $('student-form-pin-hint').textContent = editing ? 'PIN lama tidak dapat ditampilkan. Kosongkan jika tidak ingin mengubah PIN.' : 'Tetapkan PIN awal tepat 4 digit angka.';
      pinInput.type = 'password';
      const toggleBtn = pinInput.parentElement?.querySelector('.eye-toggle-btn');
      if (toggleBtn) toggleBtn.innerHTML = ICONS.eye;

      openModal('modal-student');
    }

    function saveStudent(e) {
      e.preventDefault();
      if (!APP.selectedClassId) return;

      const editId = $('student-edit-id').value.trim();
      const number = Number($('student-form-number').value);
      const name = $('student-form-name').value.trim();
      const pin = $('student-form-pin').value.trim();

      if (!Number.isInteger(number) || number < 1 || number > 999) {
        showToast('Nomor absen harus angka bulat 1–999.', 'warning');
        return;
      }
      if (!name) {
        showToast('Nama lengkap murid wajib diisi.', 'warning');
        return;
      }
      if ((!editId && !/^\d{4}$/.test(pin)) || (pin && !/^\d{4}$/.test(pin))) {
        showToast('PIN baru harus tepat 4 digit angka (0–9).', 'warning');
        return;
      }

      const duplicate = APP.data.students.find(
        (s) => s.classId === APP.selectedClassId && s.number === number && s.id !== editId
      );
      if (duplicate) {
        showToast(`Nomor absen ${number} sudah digunakan oleh ${duplicate.name}.`, 'warning');
        return;
      }

      if (editId) {
        const stu = getStudentById(editId);
        if (stu) {
          stu.number = number;
          stu.name = name;
          if (pin) stu.pin = pin;
          else delete stu.pin;
          stu.pinConfigured = Boolean(pin) || stu.pinConfigured === true;
          showToast(pin ? 'Data murid dan PIN diperbarui.' : 'Data murid diperbarui.', 'success');
        }
      } else {
        APP.data.students.push({
          id: uid(''),
          classId: APP.selectedClassId,
          number,
          name,
          pin,
          pinConfigured: Boolean(pin)
        });
        showToast('Murid berhasil ditambahkan.', 'success');
      }

      closeModal('modal-student');
      markDirty();
      renderAllAdmin();
    }

    function deleteStudent(studentId) {
      const stu = getStudentById(studentId);
      if (!stu) return;
      confirmAction(
        'Hapus Murid?',
        `Hapus "${stu.name}" (Absen ${stu.number}) beserta riwayat nilainya?`,
        () => {
          APP.data.students = APP.data.students.filter((s) => s.id !== studentId);
          APP.data.grades = APP.data.grades.filter((g) => g.studentId !== studentId);
          APP.revealedPinIds.delete(studentId);
          markDirty();
          renderAllAdmin();
          showToast(`Murid "${stu.name}" dihapus dari draf lokal.`, 'info');
        },
        'Hapus Murid'
      );
    }


    /* =========================================================
       10. MODUL ABSENSI PERTEMUAN (H / S / I / A)
       ========================================================= */
    function getSessionById(id) {
      return APP.data.sessions.find((s) => s.id === id) || null;
    }

    const ATTENDANCE_CODES = { present: 'H', late: 'T', sick: 'S', excused: 'I', absent: 'A' };
    const ATTENDANCE_STATUS = { H: 'present', T: 'late', S: 'sick', I: 'excused', A: 'absent' };
    const subjectLabel = (subject) => ({ IND: 'Bahasa Indonesia', MAT: 'Matematika' }[subject] || 'Tanpa mapel');

    // Sumber datanya sama dengan menu kehadiran guru (lessonAttendance).
    function fromAttendanceSession(session) {
      const records = {};
      (session.students || []).forEach((student) => {
        const status = ATTENDANCE_CODES[student.attendance?.status];
        if (status) records[student.studentId] = { status, note: student.attendance.note || '' };
      });
      return { id: session.id, classId: session.classId, subject: session.subject || '', date: session.date, topic: session.topic, records };
    }

    async function loadAdminSessions() {
      try {
        const response = await ApiClient.getTeacherAttendanceSessions();
        APP.data.sessions = (response.sessions || []).map(fromAttendanceSession);
        if (!APP.data.sessions.some((s) => s.id === APP.selectedSessionId)) APP.selectedSessionId = null;
        updateNavCounts();
        renderOverview();
        renderSessions();
        renderSessionRecords();
      } catch (err) { showToast(`Gagal memuat absensi: ${err.message}`, 'error'); }
    }

    function summarizeSession(session) {
      const counts = { H: 0, S: 0, I: 0, A: 0 };
      const students = getStudentsByClass(session.classId);
      students.forEach((s) => {
        let st = session.records?.[s.id]?.status;
        if (st === 'T') st = 'H';
        if (st && counts[st] !== undefined) counts[st] += 1;
      });
      return counts;
    }

    function renderSessions() {
      const filterCls = $('session-class-select').value || 'all';
      const wrap = $('sessions-list-container');
      const list = APP.data.sessions
        .filter((ss) => filterCls === 'all' || ss.classId === filterCls)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

      if (list.length === 0) {
        wrap.innerHTML = '<div class="empty-state">Belum ada sesi pertemuan untuk filter ini.</div>';
        return;
      }

      if (!APP.selectedSessionId || !list.some((s) => s.id === APP.selectedSessionId)) {
        APP.selectedSessionId = list[0].id;
      }

      wrap.innerHTML = list.map((ss) => {
        const cls = getClassById(ss.classId);
        const sum = summarizeSession(ss);
        const active = ss.id === APP.selectedSessionId;
        return `
          <div class="selectable-item ${active ? 'active' : ''}" data-select-session="${esc(ss.id)}">
            <div class="item-top">
              <div>
                <div class="item-title">${esc(ss.topic || 'Pertemuan')}</div>
                <div class="item-sub">${esc(cls?.name || 'Kelas')} &bull; ${formatDateID(ss.date)} &bull; ${subjectLabel(ss.subject)}</div>
              </div>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:8px;">
              <span class="badge badge-success">H:${sum.H}</span>
              <span class="badge badge-warning">S:${sum.S}</span>
              <span class="badge badge-info">I:${sum.I}</span>
              <span class="badge badge-danger">A:${sum.A}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    function selectSession(sessionId) {
      APP.selectedSessionId = sessionId;
      renderSessions();
      renderSessionRecords();
    }

    function openSessionModal(sessionId = null) {
      if (APP.data.classes.length === 0) {
        showToast('Buat kelas terlebih dahulu sebelum menambah sesi absensi.', 'warning');
        return;
      }
      populateClassDropdowns();
      const editing = sessionId ? getSessionById(sessionId) : null;
      $('modal-session-title').textContent = editing ? 'Edit Sesi Pertemuan' : 'Buat Sesi Pertemuan Baru';
      $('session-edit-id').value = editing ? editing.id : '';
      const filterCls = $('session-class-select').value;
      $('session-form-class').value = editing ? editing.classId : (filterCls !== 'all' ? filterCls : (APP.selectedClassId || APP.data.classes[0].id));
      $('session-form-class').disabled = Boolean(editing);
      $('session-form-date').value = editing ? editing.date : todayISO();
      $('session-form-topic').value = editing ? editing.topic : '';
      $('session-form-subject').value = editing ? editing.subject : $('session-form-subject').value;
      openModal('modal-session');
    }

    async function saveSession(e) {
      e.preventDefault();
      const editId = $('session-edit-id').value.trim();
      const classId = $('session-form-class').value;
      const subject = $('session-form-subject').value;
      const date = $('session-form-date').value;
      const topic = $('session-form-topic').value.trim();

      if (!classId || !subject || !date || !topic) {
        showToast('Lengkapi kelas, mata pelajaran, tanggal, dan topik pertemuan.', 'warning');
        return;
      }

      const button = $('form-session').querySelector('button[type="submit"]');
      setButtonLoading(button, true, 'Menyimpan...');
      try {
        if (editId) {
          await ApiClient.updateAttendanceSession(editId, { subject, date, topic });
          showToast('Detail sesi absensi diperbarui.', 'success');
        } else {
          const created = await ApiClient.createTeacherAttendanceSession({ classId, subject, date, topic, allPresent: true });
          APP.selectedSessionId = created.session.id;
          $('session-class-select').value = classId;
          showToast('Sesi pertemuan dibuat (status awal Hadir).', 'success');
        }
        closeModal('modal-session');
        await loadAdminSessions();
      } catch (err) { showToast(err.message, 'error'); }
      finally { setButtonLoading(button, false); }
    }

    function deleteSelectedSession() {
      const ss = APP.selectedSessionId ? getSessionById(APP.selectedSessionId) : null;
      if (!ss) return;
      confirmAction(
        'Hapus Sesi Absensi?',
        `Hapus sesi "${ss.topic}" tanggal ${formatDateID(ss.date)}? Catatan kehadirannya ikut terhapus permanen.`,
        async () => {
          try {
            await ApiClient.deleteAttendanceSession(ss.id);
            APP.selectedSessionId = null;
            showToast('Sesi absensi dihapus.', 'info');
          } catch (err) { showToast(err.message, 'error'); }
          await loadAdminSessions();
        },
        'Hapus Sesi'
      );
    }

    function renderSessionRecords() {
      const ss = APP.selectedSessionId ? getSessionById(APP.selectedSessionId) : null;
      const titleEl = $('session-editor-title');
      const metaEl = $('session-editor-meta');
      const sumEl = $('session-summary-strip');
      const tbody = $('session-records-body');
      const emptyEl = $('session-records-empty');
      const btnAllH = $('btn-mark-all-h');
      const btnEdit = $('btn-edit-session-meta');
      const btnDel = $('btn-delete-session');

      if (!ss) {
        titleEl.textContent = 'Pilih Sesi Pertemuan';
        metaEl.textContent = 'Pilih sesi di sebelah kiri atau buat sesi baru.';
        sumEl.innerHTML = '';
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        btnAllH.classList.add('hidden');
        btnEdit.classList.add('hidden');
        btnDel.classList.add('hidden');
        return;
      }

      const cls = getClassById(ss.classId);
      const students = getStudentsByClass(ss.classId);
      const sum = summarizeSession(ss);

      titleEl.textContent = ss.topic || 'Pertemuan';
      metaEl.textContent = `${cls?.name || 'Kelas'} • ${subjectLabel(ss.subject)} • ${formatDateID(ss.date)} • ${students.length} murid`;
      btnAllH.classList.toggle('hidden', students.length === 0);
      btnEdit.classList.remove('hidden');
      btnDel.classList.remove('hidden');

      sumEl.innerHTML = `
        <span class="badge badge-success">Hadir (H): ${sum.H}</span>
        <span class="badge badge-warning">Sakit (S): ${sum.S}</span>
        <span class="badge badge-info">Izin (I): ${sum.I}</span>
        <span class="badge badge-danger">Alfa (A): ${sum.A}</span>
      `;

      if (students.length === 0) {
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        emptyEl.textContent = 'Belum ada murid pada kelas ini untuk dicatat kehadirannya.';
        return;
      }

      emptyEl.classList.add('hidden');
      tbody.innerHTML = students.map((s) => {
        const rec = ss.records?.[s.id] || { status: '', note: '' };
        const btn = (code, label) => `
          <button type="button" class="status-btn ${rec.status === code ? `active-${code}` : ''}"
            title="${label}" data-att-student="${esc(s.id)}" data-att-status="${code}">${code}</button>
        `;
        return `
          <tr>
            <td><strong>${esc(s.number)}</strong></td>
            <td>${esc(s.name)}</td>
            <td>
              <div class="status-group">
                ${btn('H', 'Hadir')}
                ${btn('T', 'Terlambat')}
                ${btn('S', 'Sakit')}
                ${btn('I', 'Izin')}
                ${btn('A', 'Alfa')}
              </div>
            </td>
            <td>
              <input type="text" class="form-control" style="padding:6px 9px; font-size:13px;"
                placeholder="Catatan..." value="${esc(rec.note || '')}" data-att-note="${esc(s.id)}" />
            </td>
          </tr>
        `;
      }).join('');
    }

    // Langsung tersimpan ke server; kalau gagal, tampilan dimuat ulang dari server.
    async function saveAttendanceRow(session, studentId) {
      const record = session.records[studentId];
      try {
        await ApiClient.verifyTeacherAttendance(session.id, studentId, { status: ATTENDANCE_STATUS[record.status], note: record.note });
        return true;
      } catch (err) {
        showToast(`Kehadiran gagal disimpan: ${err.message}`, 'error', 5000);
        return false;
      }
    }

    async function setAttendanceStatus(studentId, status) {
      const ss = APP.selectedSessionId ? getSessionById(APP.selectedSessionId) : null;
      if (!ss) return;
      ss.records[studentId] = { note: ss.records[studentId]?.note || '', status };
      renderSessions();
      renderSessionRecords();
      renderOverview();
      if (!await saveAttendanceRow(ss, studentId)) await loadAdminSessions();
    }

    async function setAttendanceNote(studentId, note) {
      const ss = APP.selectedSessionId ? getSessionById(APP.selectedSessionId) : null;
      if (!ss) return;
      const record = ss.records[studentId];
      if (!record) {
        if (note) showToast('Pilih status kehadiran dulu, baru catatan.', 'warning');
        return;
      }
      record.note = note;
      await saveAttendanceRow(ss, studentId);
    }

    async function markAllHadir() {
      const ss = APP.selectedSessionId ? getSessionById(APP.selectedSessionId) : null;
      if (!ss) return;
      const students = getStudentsByClass(ss.classId);
      students.forEach((s) => { ss.records[s.id] = { status: 'H', note: ss.records[s.id]?.note || '' }; });
      renderSessions();
      renderSessionRecords();
      renderOverview();
      setButtonLoading($('btn-mark-all-h'), true, 'Menyimpan...');
      let saved = true;
      for (let i = 0; saved && i < students.length; i += 5) {
        saved = (await Promise.all(students.slice(i, i + 5).map((s) => saveAttendanceRow(ss, s.id)))).every(Boolean);
      }
      setButtonLoading($('btn-mark-all-h'), false);
      if (saved) showToast('Seluruh murid ditandai Hadir (H).', 'success', 2000);
      else await loadAdminSessions();
    }

    /* =========================================================
       11. MODUL BUKU NILAI & EKSPOR CSV
       ========================================================= */
    // Buku Nilai = nilai manual/kuis (bisa diedit) + hasil Ujian & Latihan MINOVA (baca saja).
    function allGradeRows() {
      return APP.data.grades.concat((APP.adminResults || []).map((r) => ({
        classId: r.classId, studentId: r.studentId, score: r.score, note: '', quizTitle: r.title, readOnly: true,
        source: r.contentType === 'EXAM' ? 'exam' : 'practice',
        date: new Date(r.submittedAt + 7 * 3600 * 1000).toISOString().slice(0, 10),
      })));
    }

    const GRADE_SOURCES = { exam: 'Ujian', practice: 'Latihan', quiz: 'Kuis', manual: 'Manual' };

    async function loadAdminResults() {
      try {
        APP.adminResults = (await ApiClient.request('/recap/results')).results || [];
        updateNavCounts();
        renderOverview();
        renderGrades();
      } catch (err) { showToast(`Nilai Ujian/Latihan gagal dimuat: ${err.message}`, 'error'); }
    }

    function getFilteredGrades() {
      const fClass = $('grade-filter-class')?.value || 'all';
      const fType = $('grade-filter-type')?.value || 'all';
      const fSearch = ($('grade-filter-search')?.value || '').trim().toLowerCase();

      return allGradeRows()
        .filter((g) => {
          if (fClass !== 'all' && g.classId !== fClass) return false;
          if (fType !== 'all' && g.source !== fType) return false;
          if (fSearch) {
            const stu = getStudentById(g.studentId);
            const cls = getClassById(g.classId);
            const hay = `${stu?.name || ''} ${cls?.name || ''} ${g.quizTitle || ''} ${g.note || ''}`.toLowerCase();
            if (!hay.includes(fSearch)) return false;
          }
          return true;
        })
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }

    function renderGrades() {
      const list = getFilteredGrades();
      const tbody = $('grades-table-body');
      const emptyEl = $('grades-empty');

      $('grade-stat-count').textContent = list.length;
      if (list.length === 0) {
        $('grade-stat-avg').textContent = '0';
        $('grade-stat-max').textContent = '-';
        $('grade-stat-min').textContent = '-';
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        return;
      }

      const scores = list.map((g) => Number(g.score || 0));
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      $('grade-stat-avg').textContent = avg.toFixed(1);
      $('grade-stat-max').textContent = Math.max(...scores);
      $('grade-stat-min').textContent = Math.min(...scores);

      emptyEl.classList.add('hidden');
      tbody.innerHTML = list.map((g) => {
        const cls = getClassById(g.classId);
        const stu = getStudentById(g.studentId);
        const srcBadge = g.source === 'manual'
          ? '<span class="badge badge-gold">Manual</span>'
          : `<span class="badge badge-primary">${GRADE_SOURCES[g.source] || 'Kuis'}${g.quizTitle ? `: ${esc(g.quizTitle)}` : ''}</span>`;
        const scoreColor = g.score >= 75 ? 'var(--primary-deep)' : g.score >= 60 ? 'var(--gold-dark)' : 'var(--danger)';

        return `
          <tr>
            <td>${esc(cls?.name || '-')}</td>
            <td><strong>${esc(stu?.name || 'Murid Dihapus')}</strong>${stu ? ` <span style="color:var(--text-muted); font-size:12px;">(#${esc(stu.number)})</span>` : ''}</td>
            <td>${srcBadge}</td>
            <td><strong style="color:${scoreColor}; font-size:14.5px;">${esc(g.score)}</strong></td>
            <td>${formatDateID(g.date)}</td>
            <td>${esc(g.note || '-')}</td>
            <td style="text-align:right; white-space:nowrap;">
              ${g.readOnly ? '<span class="card-subtitle">Otomatis</span>' : `<button class="btn-icon" title="Edit Nilai" data-edit-grade="${esc(g.id)}">${ICONS.edit}</button>
              <button class="btn-icon danger" title="Hapus Nilai" data-delete-grade="${esc(g.id)}">${ICONS.trash}</button>`}
            </td>
          </tr>
        `;
      }).join('');
    }

    function populateGradeStudentOptions(classId, selectedStudentId = '') {
      const sel = $('grade-form-student');
      const list = getStudentsByClass(classId);
      if (list.length === 0) {
        sel.innerHTML = '<option value="">-- Tidak ada murid di kelas ini --</option>';
        return;
      }
      sel.innerHTML = list.map((s) => `<option value="${esc(s.id)}">${esc(s.number)}. ${esc(s.name)}</option>`).join('');
      if (selectedStudentId && list.some((s) => s.id === selectedStudentId)) {
        sel.value = selectedStudentId;
      }
    }

    function openGradeModal(gradeId = null) {
      if (APP.data.classes.length === 0) {
        showToast('Tambahkan kelas dan murid terlebih dahulu.', 'warning');
        return;
      }
      populateClassDropdowns();
      const editing = gradeId ? APP.data.grades.find((g) => g.id === gradeId) : null;
      $('modal-grade-title').textContent = editing ? 'Edit Catatan Nilai' : 'Tambah Nilai Manual';
      $('grade-edit-id').value = editing ? editing.id : '';

      const fCls = $('grade-filter-class').value;
      const defaultCls = editing ? editing.classId : (fCls !== 'all' ? fCls : (APP.selectedClassId || APP.data.classes[0].id));
      $('grade-form-class').value = defaultCls;
      populateGradeStudentOptions(defaultCls, editing ? editing.studentId : '');

      $('grade-form-score').value = editing ? editing.score : '';
      $('grade-form-date').value = editing ? editing.date : todayISO();
      $('grade-form-note').value = editing ? editing.note : '';
      openModal('modal-grade');
    }

    function saveGrade(e) {
      e.preventDefault();
      const editId = $('grade-edit-id').value.trim();
      const classId = $('grade-form-class').value;
      const studentId = $('grade-form-student').value;
      const score = Number($('grade-form-score').value);
      const date = $('grade-form-date').value;
      const note = $('grade-form-note').value.trim();

      if (!classId || !studentId) {
        showToast('Pilih kelas dan murid terlebih dahulu.', 'warning');
        return;
      }
      if (Number.isNaN(score) || score < 0 || score > 100) {
        showToast('Nilai harus berada pada rentang 0 sampai 100.', 'warning');
        return;
      }

      if (editId) {
        const g = APP.data.grades.find((x) => x.id === editId);
        if (g) {
          g.classId = classId;
          g.studentId = studentId;
          g.score = score;
          g.date = date;
          g.note = note;
          showToast('Nilai berhasil diperbarui.', 'success');
        }
      } else {
        APP.data.grades.push({
          id: uid(''),
          classId,
          studentId,
          score,
          date,
          note,
          source: 'manual',
          quizId: null,
          quizTitle: '',
          attemptId: null
        });
        showToast('Nilai manual ditambahkan.', 'success');
      }

      closeModal('modal-grade');
      markDirty();
      renderAllAdmin();
    }

    function deleteGrade(gradeId) {
      const g = APP.data.grades.find((x) => x.id === gradeId);
      if (!g) return;
      const stu = getStudentById(g.studentId);
      confirmAction(
        'Hapus Nilai?',
        `Hapus nilai ${g.score} milik "${stu?.name || 'Murid'}" (${g.source === 'quiz' ? 'Kuis' : 'Manual'})?`,
        () => {
          APP.data.grades = APP.data.grades.filter((x) => x.id !== gradeId);
          markDirty();
          renderAllAdmin();
          showToast('Catatan nilai dihapus.', 'info');
        },
        'Hapus Nilai'
      );
    }

    function exportGradesCSV() {
      const list = getFilteredGrades();
      if (list.length === 0) {
        showToast('Tidak ada data nilai untuk diekspor.', 'warning');
        return;
      }
      const headers = ['Kelas', 'Absen', 'Nama Murid', 'Sumber', 'Judul Kuis', 'Nilai', 'Tanggal', 'Catatan'];
      const rows = list.map((g) => {
        const cls = getClassById(g.classId);
        const stu = getStudentById(g.studentId);
        return [
          cls?.name || '-',
          stu?.number ?? '-',
          stu?.name || '-',
          GRADE_SOURCES[g.source] || 'Manual',
          g.quizTitle || '-',
          g.score,
          g.date,
          g.note || ''
        ].map(csvSafe).join(',');
      });

      const csv = '\uFEFF' + [headers.map(csvSafe).join(','), ...rows].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nilai-tka-minova-${todayISO()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('File CSV nilai berhasil diunduh.', 'success');
    }
    // [AKHIR KELOMPOK 3]
/* =========================================================
       12. MODUL MANAJEMEN KUIS & BUILDER (5 TIPE SOAL + HTML)
       ========================================================= */
    function getQuizById(id) {
      return APP.data.quizzes.find((q) => q.id === id) || null;
    }

    function normalizeQuestion(q, idx = 0) {
      const type = QUESTION_TYPE_LABELS[q?.type] ? q.type : 'multiple_choice';
      const base = {
        id: q?.id || uid('q'),
        type,
        prompt: String(q?.prompt || q?.question || q?.text || ''),
        points: Math.max(1, Number(q?.points ?? q?.score ?? 10))
      };

      if (type === 'multiple_choice') {
        const options = Array.isArray(q?.options) && q.options.length > 0 ? q.options.map(String) : ['', '', '', ''];
        const correctIndex = Number.isInteger(Number(q?.correctIndex ?? q?.correct_index))
          ? Math.max(0, Math.min(options.length - 1, Number(q?.correctIndex ?? q?.correct_index)))
          : 0;
        return { ...base, options, correctIndex };
      }
      if (type === 'multiple_select') {
        const options = Array.isArray(q?.options) && q.options.length > 0 ? q.options.map(String) : ['', '', '', ''];
        const rawIdx = Array.isArray(q?.correctIndices ?? q?.correct_indices)
          ? (q.correctIndices ?? q.correct_indices)
          : [];
        const correctIndices = [...new Set(rawIdx.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < options.length))];
        return { ...base, options, correctIndices };
      }
      if (type === 'short_answer') {
        const accepted = Array.isArray(q?.acceptedAnswers ?? q?.accepted_answers)
          ? (q.acceptedAnswers ?? q.accepted_answers).map(String)
          : (q?.answer ? [String(q.answer)] : []);
        return { ...base, acceptedAnswers: accepted, caseSensitive: Boolean(q?.caseSensitive ?? q?.case_sensitive) };
      }
      return { ...base, acceptedAnswers: [], caseSensitive: false };
    }

            function populateQuizSelects() {
      const attSel = $('attempt-quiz-select');
      if (attSel) {
        const prev = attSel.value;
        if (APP.data.quizzes.length === 0) {
          attSel.innerHTML = '<option value="">-- Belum ada kuis --</option>';
        } else {
          attSel.innerHTML = APP.data.quizzes
            .map((q) => `<option value="${esc(q.id)}">${esc(q.title)} (${q.mode === 'html' ? 'HTML' : 'Terstruktur'})</option>`)
            .join('');
          if (prev && APP.data.quizzes.some((q) => q.id === prev)) attSel.value = prev;
        }
      }

      const liveSel = $('live-quiz-select');
      if (liveSel) {
        const prev = liveSel.value;
        const eligible = APP.data.quizzes.filter((q) => q.mode === 'html' && q.status === 'published' && q.hasHtml);
        if (eligible.length === 0) {
          liveSel.innerHTML = '<option value="">-- Belum ada kuis HTML published --</option>';
        } else {
          liveSel.innerHTML = eligible
            .map((q) => {
              const cls = getClassById(q.classId);
              return `<option value="${esc(q.id)}">${esc(q.title)} — ${esc(cls?.name || 'Umum')} (${esc(q.durationMinutes)} mnt)</option>`;
            })
            .join('');
          if (prev && eligible.some((q) => q.id === prev)) liveSel.value = prev;
        }
      }
    }

    async function openQuizModal(mode = 'structured', quizId = null) {
      if (!quizId && mode === 'structured') {
        openAssessmentBuilder();
        return;
      }
      if (APP.data.classes.length === 0) {
        showToast('Tambahkan minimal satu kelas sebelum mengimpor konten HTML.', 'warning');
        return;
      }
      populateClassDropdowns();
      const editing = quizId ? getQuizById(quizId) : null;
      const resolvedMode = editing ? editing.mode : mode;

      $('modal-quiz-title').textContent = editing
        ? `Edit Kuis (${resolvedMode === 'html' ? 'HTML' : 'Terstruktur'})`
        : 'Impor Kuis HTML';
      const legacySubmitButton = $('form-quiz').querySelector('button[type="submit"]');
      if (legacySubmitButton) {
        legacySubmitButton.disabled = false;
        legacySubmitButton.textContent = editing ? 'Simpan Perubahan Kuis' : 'Simpan Kuis';
        legacySubmitButton.title = editing ? 'Simpan perubahan kuis ke draf admin.' : 'Simpan kuis HTML kompatibilitas.';
      }
      $('quiz-edit-id').value = editing ? editing.id : '';
      $('quiz-form-mode').value = resolvedMode;
      $('quiz-form-title').value = editing ? editing.title : '';
      $('quiz-form-class').value = editing ? editing.classId : (APP.selectedClassId || APP.data.classes[0].id);
      $('quiz-form-duration').value = editing ? editing.durationMinutes : 30;
      $('quiz-form-status').value = editing ? editing.status : 'published';
      $('quiz-form-description').value = editing ? editing.description : '';
      $('quiz-form-html').value = editing ? editing.htmlContent : '';

      const isHtml = resolvedMode === 'html';
      $('quiz-builder-structured').classList.toggle('hidden', isHtml);
      $('quiz-builder-html').classList.toggle('hidden', !isHtml);

      if (!isHtml) {
        APP.draftQuestions = editing && Array.isArray(editing.questions)
          ? editing.questions.map((q, i) => normalizeQuestion(q, i))
          : [];
        renderDraftQuestions();
      }

      openModal('modal-quiz');

      if (isHtml && editing && editing.hasHtml && !editing.htmlContent) {
        try {
          const res = await ApiClient.getQuizHtml(editing.id);
          $('quiz-form-html').value = res.html || '';
        } catch (err) {
          showToast(`Gagal memuat HTML kuis: ${err.message}`, 'error');
        }
      }
    }

    function addDraftQuestion(type) {
      APP.draftQuestions.push(normalizeQuestion({ type, points: 10 }, APP.draftQuestions.length));
      renderDraftQuestions();
    }

    function renderDraftQuestions() {
      const container = $('quiz-questions-container');
      if (!container) return;

      if (APP.draftQuestions.length === 0) {
        container.innerHTML = '<div class="empty-state">Belum ada soal. Gunakan tombol tipe soal yang tersedia di atas.</div>';
        return;
      }

      container.innerHTML = APP.draftQuestions.map((q, idx) => {
        let bodyHtml = '';

        if (q.type === 'multiple_choice') {
          bodyHtml = `
            <div class="form-group">
              <label>Pilihan Jawaban (Pilih satu kunci benar)</label>
              ${q.options.map((opt, oIdx) => `
                <div class="option-row">
                  <label class="check-label" title="Kunci Jawaban">
                    <input type="radio" name="q-correct-${esc(q.id)}" ${q.correctIndex === oIdx ? 'checked' : ''}
                      data-q-idx="${idx}" data-opt-correct="${oIdx}" />
                    ${String.fromCharCode(65 + oIdx)}
                  </label>
                  <input type="text" class="form-control" style="padding:7px 10px;" value="${esc(opt)}"
                    placeholder="Teks opsi ${String.fromCharCode(65 + oIdx)}" data-q-idx="${idx}" data-opt-text="${oIdx}" />
                  <button type="button" class="btn-icon danger" title="Hapus Opsi"
                    data-q-idx="${idx}" data-remove-opt="${oIdx}" ${q.options.length <= 2 ? 'disabled' : ''}>${ICONS.trash}</button>
                </div>
              `).join('')}
              <button type="button" class="btn btn-outline btn-xs" data-q-idx="${idx}" data-add-opt="1">+ Tambah Opsi</button>
            </div>
          `;
        } else if (q.type === 'multiple_select') {
          bodyHtml = `
            <div class="form-group">
              <label>Pilihan Jawaban (Centang semua kunci yang benar)</label>
              ${q.options.map((opt, oIdx) => `
                <div class="option-row">
                  <label class="check-label">
                    <input type="checkbox" ${q.correctIndices.includes(oIdx) ? 'checked' : ''}
                      data-q-idx="${idx}" data-opt-multi="${oIdx}" />
                    ${String.fromCharCode(65 + oIdx)}
                  </label>
                  <input type="text" class="form-control" style="padding:7px 10px;" value="${esc(opt)}"
                    placeholder="Teks opsi ${String.fromCharCode(65 + oIdx)}" data-q-idx="${idx}" data-opt-text="${oIdx}" />
                  <button type="button" class="btn-icon danger" title="Hapus Opsi"
                    data-q-idx="${idx}" data-remove-opt="${oIdx}" ${q.options.length <= 2 ? 'disabled' : ''}>${ICONS.trash}</button>
                </div>
              `).join('')}
              <button type="button" class="btn btn-outline btn-xs" data-q-idx="${idx}" data-add-opt="1">+ Tambah Opsi</button>
            </div>
          `;
        } else if (q.type === 'short_answer') {
          bodyHtml = `
            <div class="form-group">
              <label>Jawaban yang Diterima (pisahkan dengan koma jika lebih dari satu variasi)</label>
              <input type="text" class="form-control" value="${esc((q.acceptedAnswers || []).join(', '))}"
                placeholder="Contoh: Jakarta, DKI Jakarta" data-q-idx="${idx}" data-q-field="acceptedAnswers" />
              <label class="check-label" style="margin-top:8px;">
                <input type="checkbox" ${q.caseSensitive ? 'checked' : ''} data-q-idx="${idx}" data-q-field="caseSensitive" />
                Peka huruf besar/kecil (Case Sensitive)
              </label>
            </div>
          `;
        } else if (q.type === 'matching') {
          bodyHtml = `
            <div class="form-group">
              <label>Pasangan Pernyataan &harr; Jawaban Benar</label>
              ${q.pairs.map((p, pIdx) => `
                <div class="pair-row">
                  <input type="text" class="form-control" style="padding:7px 10px;" value="${esc(p.left)}"
                    placeholder="Pernyataan kiri ${pIdx + 1}" data-q-idx="${idx}" data-pair-side="left" data-pair-idx="${pIdx}" />
                  <span style="color:var(--text-muted); font-weight:700;">&harr;</span>
                  <input type="text" class="form-control" style="padding:7px 10px;" value="${esc(p.right)}"
                    placeholder="Pasangan kanan ${pIdx + 1}" data-q-idx="${idx}" data-pair-side="right" data-pair-idx="${pIdx}" />
                  <button type="button" class="btn-icon danger" title="Hapus Pasangan"
                    data-q-idx="${idx}" data-remove-pair="${pIdx}" ${q.pairs.length <= 2 ? 'disabled' : ''}>${ICONS.trash}</button>
                </div>
              `).join('')}
              <button type="button" class="btn btn-outline btn-xs" data-q-idx="${idx}" data-add-pair="1">+ Tambah Pasangan</button>
            </div>
          `;
        }

        return `
          <div class="question-item">
            <div class="question-head">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="badge badge-primary">Soal ${idx + 1}</span>
                <span class="badge badge-info">${QUESTION_TYPE_LABELS[q.type] || q.type}</span>
                <label style="font-size:12px; color:var(--text-muted); display:inline-flex; align-items:center; gap:4px; margin-left:6px;">
                  Poin:
                  <input type="number" min="1" max="100" value="${esc(q.points)}" class="form-control"
                    style="width:68px; padding:4px 7px; font-size:12.5px;" data-q-idx="${idx}" data-q-field="points" />
                </label>
              </div>
              <div style="display:flex; gap:4px;">
                <button type="button" class="btn-icon" title="Naikkan" data-q-move="up" data-q-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                <button type="button" class="btn-icon" title="Turunkan" data-q-move="down" data-q-idx="${idx}" ${idx === APP.draftQuestions.length - 1 ? 'disabled' : ''}>&darr;</button>
                <button type="button" class="btn-icon danger" title="Hapus Soal" data-q-delete="${idx}">${ICONS.trash}</button>
              </div>
            </div>

            <div class="form-group">
              <label>Pertanyaan</label>
              <textarea class="form-control" rows="2" placeholder="Tuliskan pertanyaan soal di sini..."
                data-q-idx="${idx}" data-q-field="prompt">${esc(q.prompt)}</textarea>
            </div>

            ${bodyHtml}
          </div>
        `;
      }).join('');
    }

    function saveQuiz(e) {
      e.preventDefault();
      const editId = $('quiz-edit-id').value.trim();
      const mode = $('quiz-form-mode').value === 'html' ? 'html' : 'structured';
      const title = $('quiz-form-title').value.trim();
      const classId = $('quiz-form-class').value;
      const rawDuration = Number($('quiz-form-duration').value);
      if (!Number.isInteger(rawDuration) || rawDuration < 1 || rawDuration > 240) {
        showToast('Batas waktu kuis harus bilangan bulat 1–240 menit.', 'warning');
        $('quiz-form-duration').focus();
        return;
      }
      const durationMinutes = rawDuration;
      const status = $('quiz-form-status').value === 'draft' ? 'draft' : 'published';
      const description = $('quiz-form-description').value.trim();
      const htmlContent = $('quiz-form-html').value;

      if (!title || !classId) {
        showToast('Judul kuis dan target kelas wajib diisi.', 'warning');
        return;
      }

      if (mode === 'structured') {
        if (APP.draftQuestions.length === 0) {
          showToast('Tambahkan minimal satu pertanyaan pada kuis terstruktur.', 'warning');
          return;
        }
        for (let i = 0; i < APP.draftQuestions.length; i += 1) {
          const q = APP.draftQuestions[i];
          if (!q.prompt.trim()) {
            showToast(`Pertanyaan Soal ${i + 1} masih kosong.`, 'warning');
            return;
          }
          if (q.prompt.length > 2000) {
            showToast(`Pertanyaan Soal ${i + 1} maksimal 2000 karakter.`, 'warning');
            return;
          }
          if (!(q.points >= 1 && q.points <= 100)) {
            showToast(`Poin Soal ${i + 1} harus 1–100.`, 'warning');
            return;
          }
          if (q.type === 'multiple_choice' && (q.options.length < 2 || q.options.length > 8)) {
            showToast(`Soal ${i + 1} (PG) butuh 2–8 opsi.`, 'warning');
            return;
          }
          if (q.type === 'multiple_choice' && q.options.some((o) => !o.trim())) {
            showToast(`Lengkapi seluruh opsi pada Soal ${i + 1} (PG).`, 'warning');
            return;
          }
          if (q.type === 'multiple_select') {
            if (q.options.length < 2 || q.options.length > 8) {
              showToast(`Soal ${i + 1} (PGK) butuh 2–8 opsi.`, 'warning');
              return;
            }
            if (q.options.some((o) => !o.trim())) {
              showToast(`Lengkapi seluruh opsi pada Soal ${i + 1} (PGK).`, 'warning');
              return;
            }
            if (!q.correctIndices || q.correctIndices.length === 0) {
              showToast(`Pilih minimal satu kunci jawaban benar pada Soal ${i + 1} (PGK).`, 'warning');
              return;
            }
          }
          if (q.type === 'short_answer' && (!q.acceptedAnswers || q.acceptedAnswers.filter((a) => a.trim()).length === 0)) {
            showToast(`Isi minimal satu kunci jawaban pada Soal ${i + 1} (Isian Singkat).`, 'warning');
            return;
          }
          if (q.type === 'matching' && q.pairs.some((p) => !p.left.trim() || !p.right.trim())) {
            showToast(`Lengkapi seluruh pasangan pada Soal ${i + 1} (Menjodohkan).`, 'warning');
            return;
          }
        }
      } else {
        if (!htmlContent.trim() && !(editId && getQuizById(editId)?.hasHtml)) {
          showToast('Kode HTML kuis tidak boleh kosong.', 'warning');
          return;
        }
      }

      const nowIso = new Date().toISOString();
      const payloadQuestions = mode === 'structured'
        ? APP.draftQuestions.map((q) => ({
            ...q,
            acceptedAnswers: q.type === 'short_answer' ? q.acceptedAnswers.map((a) => a.trim()).filter(Boolean) : undefined
          }))
        : [];

      if (editId) {
        const target = getQuizById(editId);
        if (target) {
          target.title = title;
          target.classId = classId;
          target.durationMinutes = durationMinutes;
          target.status = status;
          target.description = description;
          target.mode = mode;
          target.questions = payloadQuestions;
          target.htmlContent = mode === 'html' ? htmlContent : '';
          if (mode === 'html' && htmlContent.trim()) target.hasHtml = true;
          target.updatedAt = nowIso;
          showToast('Kuis diperbarui. Jangan lupa Simpan ke Server.', 'success');
        }
      } else {
        APP.data.quizzes.push({
          id: uid(''),
          classId,
          title,
          description,
          mode,
          status,
          durationMinutes,
          date: todayISO(),
          questions: payloadQuestions,
          htmlContent: mode === 'html' ? htmlContent : '',
          hasHtml: mode === 'html' && Boolean(htmlContent.trim()),
          createdAt: nowIso,
          updatedAt: nowIso
        });
        showToast('Kuis baru berhasil dibuat. Jangan lupa Simpan ke Server.', 'success');
      }

      closeModal('modal-quiz');
      markDirty();
      renderAllAdmin();
    }

        function deleteQuiz(quizId) {
      const quiz = getQuizById(quizId);
      if (!quiz) return;
      confirmAction(
        'Hapus Kuis Secara Permanen?',
        `Hapus "${quiz.title}"? Penghapusan ini juga menghapus jawaban, token, timer, dan nilai yang terkait. Tindakan ini tidak dapat dibatalkan.`,
        async () => {
          try {
            if (APP.isDirty && !(await saveAdminState(true))) return;
            await ApiClient.deleteQuiz(quizId);
            await loadAdminState(true);
            showToast(`Kuis "${quiz.title}" dan seluruh data terkait berhasil dihapus.`, 'success', 4500);
          } catch (err) {
            showToast(`Gagal menghapus kuis: ${err.message}`, 'error');
          }
        },
        'Hapus Permanen'
      );
    }

            async function toggleQuizPublished(quizId) {
      const quiz = getQuizById(quizId);
      if (!quiz) return;

      const next = quiz.status !== 'published';
      try {
        if (APP.isDirty && !(await saveAdminState(true))) return;
        const res = await ApiClient.setPublished(quizId, next);
        quiz.status = res.published ? 'published' : 'draft';
        loadAdminAssessments();
        populateQuizSelects();
        showToast(res.published ? 'Kuis dipublikasikan ke murid.' : 'Kuis disembunyikan dari murid.', 'success');
      } catch (err) {
        showToast(`Gagal mengubah status publikasi: ${err.message}`, 'error');
      }
    }

    function resetQuizResults(quizId) {
      const quiz = getQuizById(quizId);
      if (!quiz) return;
      confirmAction('Reset Hasil Kuis?', `Hapus semua jawaban, token, dan nilai kuis "${quiz.title}"? Tindakan ini tidak dapat dibatalkan.`, async () => {
        try {
          const res = await ApiClient.resetQuizResults(quizId);
          showToast(`Hasil direset: ${res.reset ?? 0} jawaban, ${res.revokedTokens ?? 0} token dicabut.`, 'success');
          await loadAdminState(true);
        } catch (err) {
          showToast(`Gagal reset hasil: ${err.message}`, 'error');
        }
      }, 'Reset Hasil');
    }

    function legacyQuizAnswerLabel(question) {
      const options = Array.isArray(question.options) ? question.options : [];
      if (question.type === 'mcq' || question.type === 'multiple_choice' || question.type === 'multi' || question.type === 'multiple_select') {
        const ids = Array.isArray(question.correct) ? question.correct : [];
        return ids.map((id) => options.find((option) => option.id === id)?.text || id).join('; ') || 'Kunci belum diisi';
      }
      if (question.type === 'short' || question.type === 'short_answer') {
        return (question.accepted || question.acceptedAnswers || []).join(' / ') || 'Kunci belum diisi';
      }
      if (question.type === 'essay') return 'Dinilai oleh guru.';
      return 'Periksa kunci pada sumber soal.';
    }

    function renderLegacyQuizAnswerPreview(questions) {
      if (!Array.isArray(questions) || !questions.length) {
        return '<div class="alert alert-info">Kunci jawaban terstruktur tidak tersedia untuk kuis ini.</div>';
      }
      return '<div class="answer-preview-list">' + questions.map((question, index) =>
        '<article class="answer-preview-item"><strong>Soal ' + (index + 1) + '</strong><p>' +
        esc(question.prompt || question.question || '') + '</p><div class="answer-preview-key"><strong>Kunci jawaban:</strong> ' +
        esc(legacyQuizAnswerLabel(question)) + '</div></article>'
      ).join('') + '</div>';
    }

    async function previewExistingQuiz(quizId) {
      try {
        const result = await ApiClient.getQuizPreview(quizId);
        const quiz = result.quiz || {};
        $('modal-preview-title').textContent = 'Pratinjau + Kunci Jawaban — ' + (quiz.title || 'Kuis');
        const frame = $('preview-html-frame');
        const answerPanel = $('preview-answer-key-panel');
        const answerContent = $('preview-answer-key-content');
        frame.srcdoc = result.html || '';
        frame.classList.toggle('hidden', !result.html);
        answerPanel.classList.remove('hidden');
        if (quiz.mode === 'structured') {
          answerContent.innerHTML = renderLegacyQuizAnswerPreview(result.questions);
        } else if (result.assessmentConfig?.questions?.length) {
          answerContent.innerHTML = renderAssessmentAnswerKeyPreview(result.assessmentConfig);
        } else {
          answerContent.innerHTML = '<div class="alert alert-info">File HTML dapat dipratinjau, tetapi tidak menyediakan metadata kunci jawaban terstruktur yang dapat dibaca MINOVA.</div>';
        }
        openModal('modal-preview-html');
      } catch (err) {
        showToast(`Gagal memuat pratinjau kuis: ${err.message}`, 'error');
      }
    }

    // Riwayat nilai Latihan, urut dari percobaan pertama. Kosong jika baru sekali.
    const scoreHistory = (scores) => (scores?.length > 1 ? `Riwayat: ${scores.map((score) => score ?? '—').join(' → ')}` : '');

    async function previewSavedAssessment(id, returnView = 'admin') {
      try {
        const forStudent = returnView === 'student';
        const response = forStudent ? await ApiClient.getStudentAssessmentReview(id) : await ApiClient.getAssessmentDetail(id);
        const assessment = forStudent ? response.assessment : response.assessment?.config;
        if (!assessment || !Array.isArray(assessment.questions) || !assessment.questions.length) {
          throw new Error('Konfigurasi soal dan kunci jawaban tidak tersedia.');
        }
        if (APP.assessmentRunner.timer) clearInterval(APP.assessmentRunner.timer);
        APP.assessmentRunner = {
          active: true, previewOnly: true, showAnswerKey: true, returnView,
          assessment, answers: {}, markedDoubt: [], currentIndex: 0, deadline: null,
          timer: null, submitting: false, submitted: false,
        };
        $('assessment-runner-title').textContent = (forStudent ? 'Kunci Jawaban — ' : 'Pratinjau + Kunci — ') + (assessment.title || 'Asesmen MINOVA');
        $('assessment-runner-meta').textContent =
          (assessment.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia') +
          ' • Kelas ' + (assessment.grade || 6) + ' • ' + assessment.questions.length + ' soal' + (forStudent ? '' : ' • Khusus admin/guru');
        $('assessment-runner-timer-pill').classList.add('hidden');
        $('assessment-runner-exit').textContent = 'Kembali';
        $('assessment-runner-result').classList.add('hidden');
        $('assessment-runner-content').classList.remove('hidden');
        $('assessment-runner-time-alert').classList.add('hidden');
        switchView('assessment-runner');
        renderAssessmentQuestion();
      } catch (err) {
        showToast(`Gagal memuat pratinjau asesmen: ${err.message}`, 'error');
      }
    }

    function renderAssessmentAnswerKeyPreview(config) {
      const questions = Array.isArray(config?.questions) ? config.questions : [];
      if (!questions.length) return '<div class="alert alert-info">Kunci jawaban tidak tersedia.</div>';
      return '<div class="answer-preview-list">' + questions.map((question, index) =>
        '<article class="answer-preview-item"><strong>Soal ' + (index + 1) + '</strong><p>' +
        esc(question.prompt || '') + '</p><div class="answer-preview-key"><strong>Kunci jawaban:</strong> ' +
        esc(assessmentAnswerKeyLabel(question)) + '</div></article>'
      ).join('') + '</div>';
    }

    function assessmentContentTypeLabel(contentType, programKind) {
      if (programKind === 'DIAGNOSIS') return 'Diagnosis Program TKA';
      if (programKind === 'STRATEGY_CARD') return 'Kartu Jurus';
      return ({ PRACTICE: 'Latihan', EXAM: 'Ujian', MATERIAL: 'Materi' })[contentType] || 'Tidak dikenali';
    }

    // Lama pengerjaan Latihan per percobaan, urut dari yang pertama.
    function durationNote(durations) {
      if (!durations?.some(Boolean)) return '';
      const text = durations.map((s) => !s ? '—' : s < 60 ? `${s} dtk` : `${Math.floor(s / 60)} mnt ${s % 60} dtk`).join(', ');
      return `<div class="item-sub">Durasi: ${esc(text)}</div>`;
    }

    // Bintang dan rekor pribadi Latihan, dihitung dari riwayat nilai (urut dari percobaan pertama).
    function practiceReward(history) {
      const scores = (history || []).filter(Number.isFinite);
      if (!scores.length) return '';
      const marks = [50, 75, 90];
      const latest = scores[scores.length - 1], best = Math.max(...scores);
      const stars = marks.filter((mark) => best >= mark).length;
      const gain = Math.round((best - scores[0]) * 10) / 10;
      const notes = [
        scores.length > 1 && latest > Math.max(...scores.slice(0, -1)) ? `Rekor baru: ${best}!` : `Rekor ${best}`,
        gain > 0 ? `naik ${gain} poin dari percobaan pertama` : '',
        stars < 3 ? `raih ${marks[stars]} untuk bintang berikutnya` : '',
      ].filter(Boolean).join(' · ');
      return `<div class="practice-reward"><span class="practice-stars" role="img" aria-label="${stars} dari 3 bintang">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span><span>${notes}</span></div>`;
    }

    function assessmentDurationLabel(duration) {
      const minutes = Number(duration);
      return Number.isInteger(minutes) && minutes > 0 ? minutes + ' menit' : 'Belum ditentukan';
    }

    // Materi tidak punya durasi, soal, atau kunci.
    function applyImportType(contentType) {
      const material = contentType === 'MATERIAL';
      $('assessment-import-duration-group').classList.toggle('hidden', material);
      $('assessment-import-minimum-access-group').classList.toggle('hidden', !material);
      $('assessment-import-summary-duration').parentElement.classList.toggle('hidden', material);
      $('assessment-import-summary-questions').parentElement.classList.toggle('hidden', material);
      $('btn-preview-assessment-runner').classList.toggle('hidden', material);
      $('assessment-import-material-preview').classList.add('hidden');
    }


    function renderMaterialSlideReview() {
      const wrap = $('assessment-import-material-slides');
      const list = $('assessment-import-material-slide-list');
      const slides = APP.adminHtmlAssessmentPreview?.material_slides;
      if (!wrap || !list) return;
      if (!Array.isArray(slides) || !slides.length) { wrap.classList.add('hidden'); list.innerHTML = ''; return; }
      wrap.classList.remove('hidden');
      list.innerHTML = slides.map((slide, index) => '<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--border);"><div style="flex:1;min-width:0"><strong>' + (index + 1) + '. ' + esc(slide.title || 'Slide') + '</strong><div class="form-hint">' + esc([slide.topic, slide.subtopic].filter(Boolean).join(' / ')) + '</div></div><button type="button" class="btn btn-outline btn-xs" data-material-slide-move="' + index + '" data-direction="-1" ' + (index === 0 ? 'disabled' : '') + ' aria-label="Naikkan slide">↑</button><button type="button" class="btn btn-outline btn-xs" data-material-slide-move="' + index + '" data-direction="1" ' + (index === slides.length - 1 ? 'disabled' : '') + ' aria-label="Turunkan slide">↓</button></div>').join('');
    }
    function moveInspectedMaterialSlide(index, delta) {
      const slides = APP.adminHtmlAssessmentPreview?.material_slides;
      const target = index + delta;
      if (!Array.isArray(slides) || target < 0 || target >= slides.length) return;
      [slides[index], slides[target]] = [slides[target], slides[index]];
      renderMaterialSlideReview();
    }

    // File baru berarti durasi dan hasil pemeriksaan lama tidak berlaku.
    function clearImportInspection() {
      APP.adminHtmlAssessmentPreview = null;
      const materialPreview = $('assessment-import-material-preview');
      materialPreview.classList.add('hidden');
      materialPreview.removeAttribute('srcdoc');
      $('assessment-import-duration').value = '';
      $('assessment-import-minimum-access').value = '0';
      $('assessment-import-material-slides')?.classList.add('hidden');
      if ($('assessment-import-material-slide-list')) $('assessment-import-material-slide-list').innerHTML = '';
      $('btn-preview-assessment-runner').disabled = true;
      $('btn-preview-assessment-student').disabled = true;
      resetAssessmentImportSummary();
      applyImportType();
    }

    function resetAssessmentImportSummary() {
      const summary = $('assessment-import-summary');
      if (summary) summary.classList.add('hidden');
      [
        'assessment-import-summary-status',
        'assessment-import-summary-title',
        'assessment-import-summary-type',
        'assessment-import-summary-duration',
        'assessment-import-summary-subject',
        'assessment-import-summary-questions',
      ].forEach((id) => {
        const element = $(id);
        if (element) element.textContent = '—';
      });
    }

    function openAssessmentImportModal() {
      if (!APP.data.classes.length) {
        showToast('Tambahkan minimal satu kelas sebelum mengimpor asesmen.', 'warning');
        return;
      }
      populateClassDropdowns();
      const preferredClassId = APP.selectedClassId && APP.data.classes.some((item) => item.id === APP.selectedClassId)
        ? APP.selectedClassId : APP.data.classes[0].id;
      renderAssessmentImportClassOptions([preferredClassId]);
      $('assessment-import-filename').value = '';
      $('assessment-import-html').value = '';
      $('assessment-import-html-file').value = '';
      $('html-assessment-reviewed').checked = false;
      $('html-assessment-inspection').classList.add('hidden');
      $('html-assessment-inspection').textContent = '';
      $('html-assessment-import-result').classList.add('hidden');
      $('html-assessment-import-result').textContent = '';
      $('btn-preview-assessment-runner').disabled = true;
      $('btn-preview-assessment-student').disabled = true;
      clearImportInspection();
      openModal('modal-assessment-import');
    }

    document.addEventListener('click', (event) => {
      const eye = event.target.closest('[data-toggle-password]');
      if (eye) {
        togglePasswordVisibility(eye.dataset.togglePassword, eye);
        return;
      }
      const move = event.target.closest('[data-material-slide-move]');
      if (move) moveInspectedMaterialSlide(Number(move.dataset.materialSlideMove), Number(move.dataset.direction));
    });

    async function importUploadedHtmlAssessment() {
      const html = $('assessment-import-html').value || '';
      const classIds = getSelectedAssessmentImportClassIds();
      const reviewed = $('html-assessment-reviewed').checked;
      const button = $('btn-import-html-assessment');
      const output = $('html-assessment-import-result');
      if (!html.trim()) { showToast('Muat file HTML terlebih dahulu.', 'warning'); return; }
      if (!classIds.length) { showToast('Centang minimal satu kelas tujuan.', 'warning'); return; }
      if (!reviewed) { showToast('Centang konfirmasi bahwa isi dan kunci sudah diperiksa.', 'warning'); return; }

      setButtonLoading(button, true, 'Mengimpor...');
      output.classList.remove('hidden');
      const successes = [];
      const failures = [];
      try {
        for (const [index, classId] of classIds.entries()) {
          const klass = APP.data.classes.find((item) => String(item.id) === String(classId));
          output.textContent = 'Mengimpor ke kelas ' + (klass?.name || classId) + ' (' + (index + 1) + '/' + classIds.length + ')...';
          try {
            const response = await ApiClient.importHtmlAssessment(html, classId, true, $('assessment-import-duration').value, APP.adminHtmlAssessmentPreview?.content_type === 'MATERIAL' ? $('assessment-import-minimum-access').value : 0, APP.adminHtmlAssessmentPreview?.content_type === 'MATERIAL' ? APP.adminHtmlAssessmentPreview.material_slides : undefined);
            successes.push({ item: response.assessment || {}, className: klass?.name || classId });
          } catch (err) {
            const inspection = err.payload?.inspection;
            failures.push({
              className: klass?.name || classId,
              message: err.message + (inspection?.errors?.length ? ': ' + inspection.errors.join('; ') : '')
            });
          }
        }

        const lines = [
          successes.length === classIds.length ? 'IMPOR BERHASIL — SEMUA DRAFT TERSIMPAN' :
            successes.length ? 'IMPOR SEBAGIAN BERHASIL — PERIKSA HASIL PER KELAS' : 'IMPOR GAGAL — TIDAK ADA DRAFT YANG TERSIMPAN',
          'Berhasil: ' + successes.length + ' dari ' + classIds.length + ' kelas',
          ...(() => {
            const saved = successes[0]?.item;
            const type = saved?.contentType || APP.adminHtmlAssessmentPreview?.content_type;
            const minutes = saved?.durationMinutes || APP.adminHtmlAssessmentPreview?.duration_minutes;
            return ['Jenis dokumen: ' + assessmentContentTypeLabel(type, saved?.programKind),
              ...(type === 'MATERIAL' ? [] : ['Batas waktu: ' + (type === 'PRACTICE' ? 'Tanpa batas' : assessmentDurationLabel(minutes))])];
          })(),
          ''
        ];
        successes.forEach(({ item, className }) => {
          lines.push(
            'BERHASIL — ' + (item.className || className),
            'Judul: ' + (item.title || '-'),
            'ID: ' + (item.id || '-'),
            'Mata pelajaran: ' + (item.subject || '-'),
            'Jumlah soal: ' + (item.questionCount ?? 0),
            'Jumlah stimulus: ' + (item.stimulusCount ?? 0),
            ''
          );
        });
        failures.forEach(({ className, message }) => lines.push('GAGAL — ' + className + ': ' + message));
        lines.push(
          'Kunci jawaban tersimpan di server dan tidak dikirim ke murid.',
          'Semua asesmen yang berhasil diimpor berstatus Draft dan belum dapat dikerjakan murid.',
          'Langkah berikutnya: buka Manajemen Asesmen dan terbitkan setiap Draft yang diperlukan.'
        );
        output.textContent = lines.join('\n');
        if (successes.length && APP.role === 'admin') loadAdminAssessments();

        if (successes.length === classIds.length) {
          showToast('Asesmen berhasil diimpor ke ' + successes.length + ' kelas sebagai Draft.', 'success');
        } else if (successes.length) {
          showToast('Impor berhasil sebagian. Periksa rincian setiap kelas.', 'warning');
        } else {
          showToast('Impor asesmen gagal untuk semua kelas.', 'error');
        }
      } finally {
        setButtonLoading(button, false);
      }
    }


    // Extra diagnostics for large inline image data; never mutate stimulus references.
    function stimulusRenderWarnings(config, html) {
      const warnings = [];
      const source = typeof html === 'string' ? html : '';
      const compactSource = source.replace(/\s/g, '');
      const stimuli = Array.isArray(config?.stimuli) ? config.stimuli : [];
      const seenPayloads = new Set();

      for (const stimulus of stimuli) {
        if (typeof stimulus?.content !== 'string') continue;
        const matches = stimulus.content.matchAll(/data:[^,;]+;base64,([A-Za-z0-9+/=\r\n]{16384,})/gi);
        for (const match of matches) {
          const payload = match[1].replace(/\s/g, '');
          if (seenPayloads.has(payload)) continue;
          seenPayloads.add(payload);
          const occurrences = compactSource.split(payload).length - 1;
          if (occurrences > 1) {
            warnings.push(
              'Payload base64 besar pada stimulus ' + (stimulus.id || '(tanpa ID)') +
              ' muncul lebih dari sekali di HTML. Saat minova-config tersedia, parser memakai konfigurasi JSON; isi body tidak dipakai untuk membentuk config. Duplikasi di body dapat dihapus hanya bila tidak diperlukan untuk pratinjau, tetapi referensi di config.stimuli harus dipertahankan.'
            );
          }
        }
      }

      if (new TextEncoder().encode(source).length > MAX_PAYLOAD_BYTES) {
        warnings.push('Ukuran HTML melampaui batas parser 1 MiB. Hapus salinan payload base64 yang tidak diperlukan dari body atau kompres gambar; pertahankan referensi stimulus di minova-config.');
      }

      const serializedConfig = JSON.stringify(config || {});
      let configBytes = serializedConfig.length;
      try {
        configBytes = new TextEncoder().encode(serializedConfig).length;
      } catch {
        // Fall back to character length in browsers without TextEncoder.
      }
      if (configBytes > 800 * 1024) {
        warnings.push('Ukuran konfigurasi hasil parsing melampaui 800 KiB; endpoint impor membatasi config pada 800 KiB. Kurangi duplikasi atau kompres data gambar tanpa menghapus referensi stimulus yang masih dipakai.');
      }
      return warnings;
    }

    async function inspectUploadedHtmlAssessment() {
      const html = $('assessment-import-html').value || '';
      const output = $('html-assessment-inspection');
      const button = $('btn-inspect-html-assessment');
      if (!html.trim()) {
        showToast('Muat file HTML atau isi kode HTML terlebih dahulu.', 'warning');
        return;
      }
      setButtonLoading(button, true, 'Memeriksa...');
      output.classList.remove('hidden');
      output.textContent = 'Memeriksa struktur HTML dan metadata asesmen...';
      try {
        const response = await ApiClient.inspectHtmlAssessment(html, $('assessment-import-duration').value);
        const result = response.inspection || {};
        const config = result.config || {};
        // Format HTML biasa berstatus needs_review; tetap bisa dipratinjau jika tanpa kesalahan.
        const material = config.content_type === 'MATERIAL';
        const validPreview = Boolean(result.config) && !(result.errors || []).length;
        APP.adminHtmlAssessmentPreview = validPreview ? config : null;
        renderMaterialSlideReview();
        applyImportType(config.content_type);
        if (!material && config.duration_minutes) $('assessment-import-duration').value = config.duration_minutes;
        $('btn-preview-assessment-runner').disabled = !validPreview;
        $('btn-preview-assessment-student').disabled = !validPreview;
        const summary = $('assessment-import-summary');
        const hasSummary = Boolean(config.title || config.content_type || config.duration_minutes || config.subject);
        summary.classList.toggle('hidden', !hasSummary);
        $('assessment-import-summary-status').className = validPreview ? 'badge badge-success' : 'badge badge-warning';
        $('assessment-import-summary-status').textContent = validPreview ? (result.status === 'valid' ? 'VALID' : 'PERIKSA ISI & KUNCI') : 'BELUM VALID';
        $('assessment-import-summary-title').textContent = config.title || '—';
        $('assessment-import-summary-type').textContent = assessmentContentTypeLabel(config.content_type, config.program?.kind);
        $('assessment-import-summary-duration').textContent = assessmentDurationLabel(config.duration_minutes);
        $('assessment-import-summary-subject').textContent = config.subject === 'MAT' ? 'Matematika' : config.subject === 'IND' ? 'Bahasa Indonesia' : '—';
        $('assessment-import-summary-questions').textContent = String(Array.isArray(config.questions) ? config.questions.length : 0);
        const questions = Array.isArray(config.questions) ? config.questions : [];
        const stimuli = Array.isArray(config.stimuli) ? config.stimuli : [];
        const count = (type) => questions.filter((q) => q.type === type).length;
        const keyLines = questions.map((q, index) => {
          const answer = Array.isArray(q.answer) ? q.answer.join(', ') : '';
          const categories = Array.isArray(q.statements)
            ? q.statements.map((s) => s.id + ' → ' + s.answer).join('; ')
            : '';
          return 'Soal ' + (index + 1) + ' (' + q.id + '): ' + (answer || categories || 'Kunci belum terbaca');
        });
        const lines = [
          'STATUS: ' + String(result.status || 'unknown').toUpperCase(),
          'Sumber format: ' + (result.source || 'unknown'),
          'Judul: ' + (config.title || '-'),
          'Jenis dokumen: ' + assessmentContentTypeLabel(config.content_type, config.program?.kind),
          ...(config.program?.id ? ['Kode paket Program TKA: ' + config.program.id, 'Setelah terbit, paket tersedia melalui Program TKA.'] : []),
          'Batas waktu: ' + (config.content_type === 'PRACTICE' ? 'Tanpa batas' : assessmentDurationLabel(config.duration_minutes)),
          'Mata pelajaran: ' + (config.subject || '-'),
          'Kelas: ' + (config.grade || '-'),
          'Stimulus: ' + stimuli.length,
          'Jumlah soal: ' + questions.length + ' (MCQ ' + count('MCQ') + ', MCMA ' + count('MCMA') + ', CATEGORY ' + count('CATEGORY') + ')',
          'Soal GROUP: ' + questions.filter((q) => q.structure === 'GROUP').length,
          '',
          'KUNCI UNTUK PEMERIKSAAN GURU:',
          ...(keyLines.length ? keyLines : ['Tidak ada kunci soal yang terbaca.']),
          '',
          'KESALAHAN:',
          ...((result.errors || []).length ? result.errors : ['Tidak ada kesalahan struktur yang terdeteksi.']),
          '',
          'PERINGATAN:',
          ...(() => {
            const warnings = [
              ...(Array.isArray(result.warnings) ? result.warnings : []),
              ...stimulusRenderWarnings(config, html)
            ];
            return warnings.length ? warnings : ['Tidak ada peringatan tambahan.'];
          })(),
          '',
          'Catatan: pemeriksaan ini tidak menyimpan, menerbitkan, atau menjalankan file HTML.',
          'Status VALID hanya memastikan struktur/schema dapat dibaca; belum menjadikan HTML ini layar ujian interaktif.',
          'Berkas sumber tetap privat. Sesudah publikasi, Materi tampil di Materi Belajar, Latihan dan Try Out di Asesmen MINOVA, serta Diagnosis dan Kartu Jurus di Program TKA.'
        ];
        output.textContent = lines.join('\n');
        if (result.status === 'valid') showToast('Struktur asesmen valid. Tetap periksa isi dan kunci sebelum digunakan.', 'success');
        else showToast('Pemeriksaan selesai. Perhatikan status, kesalahan, dan peringatan.', 'warning');
      } catch (err) {
        APP.adminHtmlAssessmentPreview = null;
        $('btn-preview-assessment-runner').disabled = true;
        $('btn-preview-assessment-student').disabled = true;
        resetAssessmentImportSummary();
        const localWarnings = stimulusRenderWarnings({}, html);
        output.textContent = 'Pemeriksaan gagal: ' + err.message +
          (localWarnings.length ? '\n\nPERINGATAN:\n' + localWarnings.join('\n') : '');
        showToast('Gagal memeriksa HTML: ' + err.message, 'error');
      } finally {
        setButtonLoading(button, false);
      }
    }

    function previewInspectedHtmlAssessment(showAnswerKey = true) {
      const config = APP.adminHtmlAssessmentPreview;
      if (config?.content_type === 'MATERIAL') {
        const frame = $('assessment-import-material-preview');
        const slides = config.material_slides?.length ? config.material_slides : config.stimuli;
        const content = slides.map((item) => {
          if (item.type === 'svg' || item.type === 'image') return assessmentMediaHtml(item) || item.content;
          if (item.type === 'text') return '<p>' + esc(item.content) + '</p>';
          return item.content;
        }).join('\n');
        frame.srcdoc = buildAssessmentStimulusDocument({ type: 'html', content });
        frame.classList.remove('hidden');
        return;
      }
      if (!config || !Array.isArray(config.questions) || !config.questions.length) {
        showToast('Periksa file terlebih dahulu hingga tidak ada kesalahan.', 'warning');
        return;
      }
      if (APP.assessmentRunner.timer) clearInterval(APP.assessmentRunner.timer);
      const assessment = JSON.parse(JSON.stringify(config));
      APP.assessmentRunner = {
        active: true, previewOnly: true, showAnswerKey: Boolean(showAnswerKey), returnView: 'admin',
        returnModal: 'modal-assessment-import', assessment, answers: {}, markedDoubt: [],
        currentIndex: 0, deadline: null, timer: null, submitting: false, submitted: false
      };
      const subject = assessment.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia';
      const typeLabel = assessmentContentTypeLabel(assessment.content_type);
      const durationLabel = assessmentDurationLabel(assessment.duration_minutes);
      $('assessment-runner-title').textContent = showAnswerKey
        ? 'Pratinjau + Kunci — ' + (assessment.title || 'Asesmen MINOVA')
        : 'Lihat sebagai Murid — ' + (assessment.title || 'Asesmen MINOVA');
      $('assessment-runner-meta').textContent = [
        typeLabel, durationLabel, subject, 'Kelas ' + (assessment.grade || 6),
        assessment.questions.length + ' soal',
        showAnswerKey ? 'Pratinjau guru + kunci' : 'Simulasi murid • tanpa kunci • timer tidak berjalan',
      ].join(' • ');
      $('assessment-runner-timer-pill').classList.add('hidden');
      $('assessment-runner-exit').textContent = 'Kembali ke Impor Asesmen';
      $('assessment-runner-result').classList.add('hidden');
      $('assessment-runner-content').classList.remove('hidden');
      $('assessment-runner-time-alert').classList.add('hidden');
      closeModal('modal-assessment-import');
      switchView('assessment-runner');
      renderAssessmentQuestion();
    }

    function previewHtmlString(title, htmlContent) {
      $('modal-preview-title').textContent = title || 'Pratinjau Kuis HTML';
      const frame = $('preview-html-frame');
      $('preview-answer-key-panel').classList.add('hidden');
      frame.classList.remove('hidden');
      frame.srcdoc = htmlContent || '<p style="font-family:sans-serif; padding:20px;">Tidak ada konten HTML.</p>';
      openModal('modal-preview-html');
    }

    /* =========================================================
       13. MODUL TOKEN PUBLIK KUIS (24 KARAKTER, SEKALI PAKAI)
       ========================================================= */
    async function openTokensModal(quizId) {
      const quiz = getQuizById(quizId);
      if (!quiz) return;
      APP.tokenModalQuizId = quizId;
      APP.generatedTokens = {};
      $('modal-tokens-title').textContent = `Token Akses Publik — ${quiz.title}`;

      const students = getStudentsByClass(quiz.classId);
      const checklist = $('token-students-checklist');
      if (students.length === 0) {
        checklist.innerHTML = '<div style="padding:12px; color:var(--text-muted); font-size:13px;">Belum ada murid di kelas kuis ini.</div>';
      } else {
        checklist.innerHTML = students.map((s) => `
          <label class="student-check-row">
            <span style="display:inline-flex; align-items:center; gap:8px;">
              <input type="checkbox" value="${esc(s.id)}" data-token-stu-check />
              <strong>${esc(s.number)}.</strong> ${esc(s.name)}
            </span>
            <span class="mono" style="font-size:11px; color:var(--text-muted);">${esc(s.id.slice(0, 8))}</span>
          </label>
        `).join('');
      }

      openModal('modal-tokens');
      await loadQuizTokens(quizId);
    }

    async function loadQuizTokens(quizId) {
      const tbody = $('tokens-table-body');
      const emptyEl = $('tokens-empty');
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Memuat daftar token...</td></tr>';
      emptyEl.classList.add('hidden');

      try {
        const res = await ApiClient.listQuizTokens(quizId);
        const list = Array.isArray(res) ? res : (res?.tokens || []);
        APP.tokensCache = list;

        if (list.length === 0) {
          tbody.innerHTML = '';
          emptyEl.classList.remove('hidden');
          return;
        }

        tbody.innerHTML = list.map((t) => {
          const sid = t.studentId || t.student_id || '';
          const stu = getStudentById(sid);
          const studentName = t.name || t.studentName || stu?.name || 'Murid';
          const num = t.number ?? stu?.number ?? '';
          const gen = APP.generatedTokens?.[sid];
          const tokenVal = t.token || gen?.token || '';
          const used = Boolean(t.usedAt || t.used_at);
          const revoked = Boolean(t.revokedAt || t.revoked_at);
          const exp = t.expiresAt || t.expires_at;
          const expired = exp && new Date(exp).getTime() < Date.now();
          const link = tokenVal && !revoked ? `${window.location.origin}/join/${tokenVal}` : '';

          let statusBadge = '<span class="badge badge-success">Aktif</span>';
          if (revoked) statusBadge = '<span class="badge badge-muted">Dicabut</span>';
          else if (used) statusBadge = '<span class="badge badge-muted">Sudah Dipakai</span>';
          else if (expired) statusBadge = '<span class="badge badge-danger">Kedaluwarsa</span>';

          return `
            <tr>
              <td><strong>${esc(num ? `${num}. ` : '')}${esc(studentName)}</strong></td>
              <td>
                ${tokenVal ? `<div class="password-wrapper" style="min-width:190px; max-width:230px;">
                  <input id="quiz-token-${esc(t.id || sid)}" type="password" class="form-control mono" value="${esc(tokenVal)}" readonly aria-label="Token akses kuis" style="min-height:34px; padding:6px 40px 6px 9px; font-size:12px;" />
                  <button type="button" class="eye-toggle-btn" data-toggle-password="quiz-token-${esc(t.id || sid)}" aria-label="Lihat token" title="Lihat token">${ICONS.eye}</button>
                </div>` : '<span class="badge badge-muted">Token lama tidak dapat dipulihkan</span>'}
              </td>
              <td>${statusBadge}</td>
              <td>${exp ? formatDateTimeID(exp) : '30 hari'}</td>
              <td style="text-align:right; white-space:nowrap;">
                ${tokenVal && !revoked
                  ? `<button class="btn btn-outline btn-xs" data-copy-token="${esc(tokenVal)}">Salin</button>
                     <button class="btn btn-soft btn-xs" data-copy-link="${esc(link)}">Tautan</button>`
                  : !tokenVal ? `<button class="btn btn-outline btn-xs" data-regen-token="${esc(sid)}">Buat Ulang</button>` : ''}
              </td>
            </tr>
          `;
        }).join('');
      } catch (err) {
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        emptyEl.textContent = `Gagal memuat token: ${err.message}`;
        showToast(`Gagal memuat token: ${err.message}`, 'error');
      }
    }

    async function generateSelectedTokens(studentIds = null) {
      if (!APP.tokenModalQuizId) return;
      const selected = studentIds || $$('[data-token-stu-check]:checked').map((el) => el.value);
      if (selected.length === 0) {
        showToast('Pilih minimal satu murid untuk dibuatkan token.', 'warning');
        return;
      }

      const btn = studentIds ? null : $('btn-token-generate');
      if (btn) setButtonLoading(btn, true, 'Membuat...');
      try {
        const res = await ApiClient.createQuizTokens(APP.tokenModalQuizId, selected);
        const tokens = res?.tokens || [];
        APP.generatedTokens = APP.generatedTokens || {};
        tokens.forEach((t) => {
          if (t.student?.id) {
            APP.generatedTokens[t.student.id] = { token: t.token, link: `${window.location.origin}/join/${t.token}` };
          }
        });
        if (!studentIds) $$('[data-token-stu-check]:checked').forEach((el) => { el.checked = false; });
        showToast(`${tokens.length} token berhasil dibuat dan tersimpan di riwayat.`, 'success', 5000);
        await loadQuizTokens(APP.tokenModalQuizId);
      } catch (err) {
        showToast(`Gagal membuat token: ${err.message}`, 'error');
      } finally {
        if (btn) setButtonLoading(btn, false);
      }
    }

    /* =========================================================
       14. HASIL PENGERJAAN KUIS (ADMIN)
       ========================================================= */
    async function initAttemptsSection(preferredQuizId = null) {
      populateQuizSelects();
      const sel = $('attempt-quiz-select');
      if (!sel) return;
      if (preferredQuizId && APP.data.quizzes.some((q) => q.id === preferredQuizId)) {
        sel.value = preferredQuizId;
      }
      if (sel.value) {
        await loadQuizAttempts(sel.value);
      } else {
        APP.attemptsQuizId = null;
        APP.attemptsCache = [];
        renderAttemptsTable();
      }
    }

    async function loadQuizAttempts(quizId) {
      if (!quizId) return;
      APP.attemptsQuizId = quizId;
      const tbody = $('attempts-table-body');
      const emptyEl = $('attempts-empty');
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">Memuat daftar pengerjaan...</td></tr>';
      emptyEl.classList.add('hidden');

      try {
        const res = await ApiClient.listQuizAttempts(quizId);
        const list = Array.isArray(res) ? res : (res?.attempts || res?.data || []);
        APP.attemptsCache = list;
        renderAttemptsTable();
      } catch (err) {
        APP.attemptsCache = [];
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        emptyEl.textContent = `Gagal memuat hasil kuis: ${err.message}`;
        showToast(`Gagal memuat hasil: ${err.message}`, 'error');
      }
    }

    function normalizeAttemptStatus(a) {
      return a?.submittedAt || a?.submitted_at ? 'submitted' : 'in_progress';
    }

    function renderAttemptsTable() {
      const fStatus = $('attempt-status-filter')?.value || 'all';
      const fSearch = ($('attempt-search')?.value || '').trim().toLowerCase();
      const tbody = $('attempts-table-body');
      const emptyEl = $('attempts-empty');
      const all = APP.attemptsCache;
      const completedCount = all.filter((a) => normalizeAttemptStatus(a) === 'submitted').length;
      const progressCount = all.length - completedCount;
      const scored = all.filter((a) => a.score !== null && a.score !== undefined && !Number.isNaN(Number(a.score)));
      const avg = scored.length ? (scored.reduce((sum, a) => sum + Number(a.score), 0) / scored.length).toFixed(1) : '-';
      $('att-stat-total').textContent = all.length;
      $('att-stat-completed').textContent = completedCount;
      $('att-stat-avg').textContent = avg;
      $('att-stat-progress').textContent = progressCount;

      const filtered = all.filter((a) => {
        const st = normalizeAttemptStatus(a);
        if (fStatus !== 'all' && st !== fStatus) return false;
        if (fSearch) {
          const stu = getStudentById(a.studentId || a.student_id);
          const hay = `${a.name || a.studentName || stu?.name || ''} ${a.mode || ''}`.toLowerCase();
          if (!hay.includes(fSearch)) return false;
        }
        return true;
      });
      if (!filtered.length) {
        tbody.innerHTML = '';
        emptyEl.classList.remove('hidden');
        emptyEl.textContent = all.length ? 'Tidak ada pengerjaan yang sesuai filter.' : 'Belum ada pengerjaan yang masuk untuk kuis ini.';
        return;
      }
      emptyEl.classList.add('hidden');
      tbody.innerHTML = filtered.map((a) => {
        const id = a.id || a.attemptId || a.attempt_id;
        const stu = getStudentById(a.studentId || a.student_id);
        const name = a.name || a.studentName || stu?.name || 'Peserta';
        const isHtml = a.mode !== 'structured';
        const stBadge = normalizeAttemptStatus(a) === 'submitted'
          ? '<span class="badge badge-success">Selesai</span>'
          : '<span class="badge badge-info">Sedang Dikerjakan</span>';
        const scoreText = a.score !== null && a.score !== undefined ? Number(a.score).toFixed(1).replace(/\.0$/, '') : '-';
        const submitted = a.submittedAt || a.submitted_at ? formatDateTimeID(a.submittedAt || a.submitted_at) : 'Belum';
        return `<tr><td><strong>${esc(name)}</strong></td><td><span class="badge badge-muted">${isHtml ? 'Kuis HTML' : 'Terstruktur'}</span></td><td>${stBadge}</td><td><strong>${esc(scoreText)}</strong></td><td style="font-size:12.5px;">Kumpul: ${esc(submitted)}</td><td style="text-align:right;"><button class="btn btn-outline btn-xs" data-view-attempt="${esc(id)}">Detail</button></td></tr>`;
      }).join('');
    }

    function formatAttemptAnswer(q, ans) {
      if (ans === undefined || ans === null || ans === '') return '(tidak dijawab)';
      if (q.type === 'multiple_choice') {
        const idx = Array.isArray(q.optionIds) ? q.optionIds.indexOf(String(ans)) : -1;
        return idx >= 0 ? `${String.fromCharCode(65 + idx)}. ${q.options?.[idx] ?? ''}` : String(ans);
      }
      if (q.type === 'multiple_select') {
        const arr = Array.isArray(ans) ? ans : [];
        if (!arr.length) return '(tidak dijawab)';
        return arr.map((id) => {
          const idx = Array.isArray(q.optionIds) ? q.optionIds.indexOf(String(id)) : -1;
          return idx >= 0 ? `${String.fromCharCode(65 + idx)}. ${q.options?.[idx] ?? ''}` : String(id);
        }).join('\n');
      }
      return String(ans);
    }

    function openAttemptDetailModal(attemptId) {
      if (!APP.attemptsQuizId || !attemptId) return;
      const attempt = APP.attemptsCache.find((a) => (a.id || a.attemptId || a.attempt_id) === attemptId);
      if (!attempt) { showToast('Data pengerjaan tidak ditemukan.', 'error'); return; }
      const body = $('attempt-detail-questions');
      const meta = $('attempt-detail-meta');
      const quiz = getQuizById(APP.attemptsQuizId);
      const stu = getStudentById(attempt.studentId || attempt.student_id);
      const name = attempt.name || attempt.studentName || stu?.name || 'Peserta';
      $('modal-attempt-title').textContent = `Detail Pengerjaan — ${name}`;
      meta.innerHTML = `<strong>Kuis:</strong> ${esc(quiz?.title || '-')} • <strong>Skor:</strong> ${esc(attempt.score ?? '-')} • <strong>Mode:</strong> ${attempt.mode === 'structured' ? 'Terstruktur' : 'HTML'}`;
      if (attempt.mode !== 'structured' || !quiz || quiz.mode !== 'structured') {
        body.innerHTML = `<div class="attempt-q-card"><div style="font-weight:700; margin-bottom:6px;">Jawaban Kuis HTML</div><div class="attempt-answer-box mono">${esc(typeof attempt.answer === 'string' ? attempt.answer : JSON.stringify(attempt.answer ?? {}, null, 2))}</div>${attempt.clientScore !== undefined && attempt.clientScore !== null ? `<div class="form-hint">Skor dari kuis (referensi): ${esc(attempt.clientScore)}</div>` : ''}</div>`;
        openModal('modal-attempt-detail');
        return;
      }
      const responses = attempt.responses || {};
      const scores = attempt.scores || {};
      body.innerHTML = (quiz.questions || []).map((q, idx) => {
        const maxPoints = Number(q.points ?? 10);
        const score = scores[q.id];
        return `<div class="attempt-q-card"><div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:6px;"><div><span class="badge badge-primary">Soal ${idx + 1}</span> <span class="badge badge-info">${QUESTION_TYPE_LABELS[q.type] || q.type}</span></div><span class="badge badge-muted">Maks: ${maxPoints} poin</span></div><div style="font-weight:600; font-size:14px;">${esc(q.prompt || '')}</div><div class="attempt-answer-box">${esc(formatAttemptAnswer(q, responses[q.id]))}</div><div class="form-hint">Poin tercatat: ${score === undefined || score === null ? '-' : esc(score)} / ${maxPoints}</div></div>`;
      }).join('');
      openModal('modal-attempt-detail');
    }

    /* =========================================================
       15. MODUL LIVE SESSION HTML (KODE 6 DIGIT, ADMIN)
       ========================================================= */
    function stopAdminLivePolling() {
      if (APP.liveAdminPollTimer) {
        clearInterval(APP.liveAdminPollTimer);
        APP.liveAdminPollTimer = null;
      }
    }

    function startAdminLivePolling() {
      stopAdminLivePolling();
      if (!$('live-auto-poll')?.checked) return;
      if (!APP.activeLiveSession) return;
      APP.liveAdminPollTimer = setInterval(() => {
        if (APP.currentSection === 'live' && APP.activeLiveSession && $('live-auto-poll')?.checked) {
          pollActiveLiveSession(true);
        }
      }, 4000);
    }

    async function initLiveAdminSection() {
      populateQuizSelects();
      if (APP.activeLiveSession) {
        renderActiveLiveStage();
        await pollActiveLiveSession(true);
        startAdminLivePolling();
      }
    }

    async function handleCreateLiveSession(e) {
      e.preventDefault();
      const quizId = $('live-quiz-select').value;
      const title = $('live-title-input').value.trim();
      if (!quizId) {
        showToast('Pilih kuis HTML yang sudah dipublikasikan.', 'warning');
        return;
      }
      const quiz = getQuizById(quizId);
      if (!quiz) return;

      const btn = e.target.querySelector('button[type="submit"]');
      setButtonLoading(btn, true, 'Membuat...');
      try {
        let html = quiz.htmlContent || '';
        if (!html) {
          const res = await ApiClient.getQuizHtml(quiz.id);
          html = res.html || '';
        }
        if (!html) throw Error('HTML kuis kosong.');
        const created = await ApiClient.createLiveSession({ title: title || quiz.title, html, duration: quiz.durationMinutes });
        APP.activeLiveSession = {
          code: created.code,
          title: created.title || quiz.title,
          joinPath: created.joinPath || `/join/${created.code}`,
          quizId: quiz.id,
          attempts: []
        };
        $('live-title-input').value = '';
        showToast(`Live Session dibuat! Kode: ${created.code}`, 'success');
        renderActiveLiveStage();
        await pollActiveLiveSession(true);
        startAdminLivePolling();
      } catch (err) {
        showToast(`Gagal membuat Live Session: ${err.message}`, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    }

    async function pollActiveLiveSession(silent = false) {
      const active = APP.activeLiveSession;
      if (!active?.code) return;
      try {
        const res = await ApiClient.getLiveAttempts(active.code);
        active.attempts = Array.isArray(res?.attempts) ? res.attempts : [];
        renderActiveLiveStage();
      } catch (err) {
        if (!silent) showToast(`Gagal memperbarui sesi: ${err.message}`, 'error');
      }
    }

    function renderActiveLiveStage() {
      const active = APP.activeLiveSession;
      const emptyEl = $('live-admin-empty');
      const stage = $('live-admin-stage');
      if (!active) {
        emptyEl.classList.remove('hidden');
        stage.classList.add('hidden');
        return;
      }
      emptyEl.classList.add('hidden');
      stage.classList.remove('hidden');

      $('live-stage-code').textContent = active.code || '------';
      $('live-stage-quiz-title').textContent = active.title || '';
      const badge = $('live-stage-status');
      badge.textContent = 'AKTIF';
      badge.className = 'badge badge-success';
      const linkEl = $('live-stage-link');
      if (linkEl) linkEl.textContent = `${window.location.origin}/join/${active.code}`;

      const attempts = Array.isArray(active.attempts) ? active.attempts : [];
      $('live-stage-meta').textContent = `${attempts.length} peserta bergabung • Diperbarui ${formatDateTimeID(new Date().toISOString())}`;
      const tbody = $('live-participants-body');
      const pEmpty = $('live-participants-empty');
      if (attempts.length === 0) {
        tbody.innerHTML = '';
        pEmpty.classList.remove('hidden');
        return;
      }
      pEmpty.classList.add('hidden');
      tbody.innerHTML = attempts.map((p, idx) => `
        <tr>
          <td><strong>${idx + 1}</strong></td>
          <td><strong>${esc(p.name || 'Peserta')}</strong></td>
          <td style="font-size:12.5px;">${formatDateTimeID(p.joinedAt)}</td>
          <td><span class="badge ${p.submitted ? 'badge-success' : 'badge-info'}">${p.submitted ? 'Jawaban Terkirim' : 'Baru Bergabung'}</span></td>
        </tr>
      `).join('');
    }

    function copyActiveLiveCode() {
      if (APP.activeLiveSession?.code) copyText(APP.activeLiveSession.code, 'Kode Live Session');
    }

    function copyActiveLiveLink() {
      if (APP.activeLiveSession?.code) copyText(`${window.location.origin}/join/${APP.activeLiveSession.code}`, 'Tautan Live Session');
    }

    /* =========================================================
       16. PORTAL KUIS MURID (LOGIN MURID)
       ========================================================= */
    function showLoadError(listId, emptyId) {
      $(listId).insertAdjacentHTML('afterbegin', '<div class="alert alert-danger">Data gagal dimuat. Tekan Muat Ulang.</div>');
      $(emptyId).classList.add('hidden');
    }

    function renderTodo(role, items) {
      $(`${role}-todo`).innerHTML = items.filter(([count]) => count > 0).map(([count, label, section]) =>
        `<button type="button" class="portal-todo-item" data-portal-role="${role}" data-portal-section="${section}"><strong>${count}</strong><span>${label}</span></button>`
      ).join('') || '<p class="card-subtitle">Tidak ada yang perlu dikerjakan sekarang.</p>';
    }

    function renderTeacherTodo() {
      const sessions = APP.teacherAttendanceSessions || [];
      renderTodo('teacher', [
        [sessions.reduce((sum, s) => sum + s.students.filter((st) => st.attendance?.status === 'pending').length, 0), 'check-in menunggu verifikasi', 'attendance'],
        [sessions.filter((s) => s.checkInOpen).length, 'sesi check-in masih dibuka', 'attendance'],
        [(APP.teacherAssessments || []).filter((a) => a.status !== 'published').length, 'asesmen masih draf', 'quizzes']
      ]);
    }

    function renderStudentTodo() {
      const open = (APP.studentAttendanceSessions || []).filter((s) => s.checkInOpen && ['not_checked_in', 'not_open'].includes(s.status));
      const unfinished = (APP.studentAssessments || []).filter((item) => !item.submitted);
      renderTodo('student', [
        [open.length, 'kehadiran belum check-in', 'attendance'],
        [unfinished.length, 'asesmen belum dikerjakan', 'quizzes']
      ]);
    }

    async function loadStudentPortal(silent = false) {
      syncPendingAttemptRecoveries();
      if (APP.studentPortalLoading) return;
      APP.studentPortalLoading = true;
      const btn = $('btn-student-refresh');
      if (!silent) setButtonLoading(btn, true, 'Memuat...');
      try {
        const [assessmentResult, attendanceResult, materialResult] = await Promise.allSettled([
          ApiClient.getStudentAssessments(),
          ApiClient.getStudentAttendance(),
          ApiClient.getStudentMaterials()
        ]);
        APP.studentMaterials = materialResult.status === 'fulfilled' ? (materialResult.value?.materials || []) : [];
        APP.studentAssessments = assessmentResult.status === 'fulfilled'
          ? (assessmentResult.value?.assessments || []) : [];
        APP.studentAttendanceSessions = attendanceResult.status === 'fulfilled' ? (attendanceResult.value?.sessions || []) : [];
        if (assessmentResult.status === 'rejected' && assessmentResult.reason?.status !== 404) throw assessmentResult.reason;
        const p = APP.studentProfile || {};
        APP.studentProfile = { ...p };
        const nameLabel = `${APP.studentProfile.name || p.name || 'Murid'} (Absen ${APP.studentProfile.number ?? p.number ?? '-'})`;
        const clsLabel = APP.studentProfile.className || APP.studentProfile.class_name || '';
        $('student-portal-identity').textContent = `${nameLabel}${clsLabel ? ` • ${clsLabel}` : ''}`;
        $('student-profile-details').innerHTML = `<p><strong>Nama:</strong> ${esc(APP.studentProfile.name || '—')}</p><p><strong>Kelas:</strong> ${esc(APP.studentProfile.className || APP.studentProfile.class_name || '—')}</p><p><strong>Nomor Absen:</strong> ${esc(APP.studentProfile.number ?? '—')}</p>`;
        renderStudentPortal();
        renderStudentAttendance();
        renderStudentResults();
        renderStudentTodo();
        renderStudentMaterials();
        if (materialResult.status === 'rejected') showLoadError('student-materials-list', 'student-materials-empty');
        const assessmentFailed = assessmentResult.status === 'rejected' && assessmentResult.reason?.status !== 404;
        if (assessmentFailed) {
          showLoadError('student-quizzes-grid', 'student-quizzes-empty');
          showLoadError('student-results-list', 'student-results-empty');
        }
        if (attendanceResult.status === 'rejected') showLoadError('student-attendance-list', 'student-attendance-empty');
        if (assessmentFailed || attendanceResult.status === 'rejected') {
          $('student-todo').textContent = 'Sebagian data gagal dimuat. Tekan Muat Ulang.';
        }
        if (!APP.studentPortalRefreshTimer) {
          APP.studentPortalRefreshTimer = setInterval(() => {
            if (APP.role !== 'student') {
              clearInterval(APP.studentPortalRefreshTimer);
              APP.studentPortalRefreshTimer = null;
              return;
            }
            if (APP.assessmentRunner.active || $('student-home')?.classList.contains('hidden')) return;
            loadStudentPortal(true);
          }, 30000);
        }
      } catch (err) {
        if (err.status === 401) {
          APP.role = null;
          switchView('auth');
          showToast('Sesi murid berakhir. Silakan login kembali.', 'warning');
          return;
        }
        if (!silent) showToast(`Gagal memuat portal murid: ${err.message}`, 'error');
      } finally {
        APP.studentPortalLoading = false;
        if (!silent) setButtonLoading(btn, false);
      }
    }

        function renderStudentPortal() {
      const grid = $('student-quizzes-grid');
      const qEmpty = $('student-quizzes-empty');
      const assessments = APP.studentAssessments || [];
      const doneCount = assessments.filter((item) => item.submitted).length;
      const totalCount = assessments.length;
      $('student-stat-available').textContent = totalCount;
      $('student-stat-done').textContent = doneCount;

      if (totalCount === 0) {
        grid.innerHTML = '';
        qEmpty.classList.remove('hidden');
        return;
      }
      qEmpty.classList.add('hidden');
      const assessmentCards = assessments.map((item) => {
        const done = Boolean(item.submitted);
        const expired = Boolean(item.expired);
        const started = Boolean(item.started);
        const subject = item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia';
        const typeLabel = item.contentType === 'EXAM' ? 'Ujian' : 'Latihan';
        const needsToken = item.contentType === 'EXAM' && !started;
        const tokenUnavailable = needsToken && !item.accessTokenActive;
        const locked = Boolean(item.locked);
        const statusLabel = locked ? 'Materi Prasyarat Belum Selesai' : done ? 'Selesai' : expired ? 'Waktu Habis' : started ? 'Sedang Dikerjakan' : tokenUnavailable ? 'Menunggu Token Guru' : needsToken ? 'Token Try Out Aktif' : typeLabel;
        const statusClass = done ? 'badge-success' : expired || tokenUnavailable ? 'badge-warning' : started ? 'badge-info' : 'badge-gold';
        const buttonLabel = locked ? 'Selesaikan Materi Dahulu' : done ? 'Sudah Dikumpulkan' : expired ? 'Waktu Habis' : started ? 'Lanjutkan Asesmen' : tokenUnavailable ? 'Token Belum Dibuka' : needsToken ? 'Masukkan Token' : 'Mulai Latihan';
        return `
          <article class="quiz-card assessment-card">
            <div style="display:flex; justify-content:space-between; gap:6px; flex-wrap:wrap;">
              <span class="badge badge-primary">Asesmen MINOVA</span>
              <span class="badge ${statusClass}">${statusLabel}</span>
            </div>
            <div>
              <div class="quiz-card-title">${esc(item.title || 'Asesmen')}</div>
              <div class="quiz-card-meta" style="margin-top:5px;">
                <span>${esc(subject)}</span><span>${esc(item.questionCount)} soal</span>
                <span>${item.contentType === 'PRACTICE' ? 'Tanpa batas waktu' : `${esc(item.durationMinutes || 30)} menit`}</span>
              </div>
            </div>
            ${item.contentType === 'PRACTICE' ? practiceReward(item.history) : ''}
            ${locked ? `<div class="alert alert-info" style="margin:0;">Materi yang harus diselesaikan: ${esc((item.missingPrerequisites || []).map((entry) => entry.title).join(', '))}</div>` : ''}
            ${done && item.result ? `<div class="alert alert-success" style="margin:0;">Nilai: <strong>${esc(item.result.score ?? '—')}</strong>${scoreHistory(item.history) ? `<br>${esc(scoreHistory(item.history))}` : ''}</div>` : ''}
            <div class="quiz-card-actions">
              ${done && item.contentType === 'PRACTICE' && !locked ? `
              <button class="btn btn-primary btn-sm" data-start-student-assessment="${esc(item.id)}">Ulangi Latihan</button>
              <button class="btn btn-soft btn-sm" data-review-student-assessment="${esc(item.id)}">Lihat Kunci</button>` : `
              <button class="btn ${done || expired ? 'btn-outline' : 'btn-primary'} btn-sm btn-full"
                data-start-student-assessment="${esc(item.id)}" ${(done || expired || tokenUnavailable || locked) ? 'disabled' : ''}>
                ${buttonLabel}
              </button>`}
            </div>
          </article>
        `;
      }).join('');
      grid.innerHTML = assessmentCards;
    }

        async function startStudentAssessmentAttempt(id, token = '') {
      try {
        const item = (APP.studentAssessments || []).find((assessment) => assessment.id === id);
        if (!item) throw new Error('Penugasan asesmen tidak ditemukan. Muat ulang portal murid.');
        if (item.submitted && item.contentType !== 'PRACTICE') {
          showToast('Asesmen ini sudah kamu kumpulkan.', 'info');
          closeModal('modal-student-assessment-token');
          await loadStudentPortal();
          return;
        }
        if (!item.started && item.contentType !== 'PRACTICE' && !window.confirm('Timer pengerjaan dimulai setelah Anda melanjutkan. Waktu setiap murid dihitung secara terpisah. Mulai sekarang?')) return;
        const started = await ApiClient.startStudentAssessment(id, token);
        // Token hanya dikirim saat pertama masuk Ujian, jadi pesan ini tampil sekali setelah token diterima.
        if (token) window.alert('Kerjakan sendiri. Jangan keluar dari halaman ini, karena setiap kali keluar akan dicatat dan terlihat oleh guru. Mulai kali kedua, layar soal dikunci sementara.');
        const res = await ApiClient.getStudentAssessment(id);
        if (res.submitted) {
          closeModal('modal-student-assessment-token');
          showToast('Asesmen ini sudah kamu kumpulkan.', 'info');
          await loadStudentPortal();
          return;
        }
        // Proyeksi murid tidak memuat id; tanpa ini pengiriman jawaban menuju /undefined.
        const assessment = res.assessment && { ...res.assessment, id };
        if (assessment) {
          assessment.exam = item.contentType === 'EXAM';
          assessment.untimed = item.contentType === 'PRACTICE';
        }
        if (!assessment || !Array.isArray(assessment.questions) || !assessment.questions.length) {
          throw new Error('Konten asesmen belum lengkap.');
        }
        const deadline = Number(started.deadline || res.deadline) || null;
        if (!deadline) throw new Error('Server belum memberikan batas waktu pengerjaan.');
        if (APP.assessmentRunner.timer) clearInterval(APP.assessmentRunner.timer);
        const assessmentDraft = loadAssessmentDraft(draftKey('asm', assessment.id), deadline);
        let recoveryDraft = null;
        try {
          recoveryDraft = (await listAttemptRecoveries(APP.studentProfile?.studentId || '')).find((item) => item.kind === 'draft' && item.assessmentId === assessment.id && item.deadline === deadline) || null;
        } catch { /* regular local draft remains available */ }
        APP.assessmentRunner = {
          active: true, previewOnly: false, returnView: 'student', assessment, answers: recoveryDraft?.responses || assessmentDraft.answers, pendingSubmissionId: recoveryDraft?.submissionId || null,
          itemTimes: Object.assign(Object.create(null), assessmentDraft.time_spent_ms || recoveryDraft?.time_spent_ms),
          markedDoubt: assessmentDraft.markedDoubt.filter((qid) => assessment.questions.some((question) => question.id === qid)),
          currentIndex: 0, deadline, pausedMs: Number(started.pausedMs || res.pausedMs) || 0, timer: null, submitting: false, submitted: false
        };
        APP.studentAssessmentTokenId = null;
        closeModal('modal-student-assessment-token');
        showStudentAssessmentRunner();
        startAssessmentCountdown();
        trackAssessmentItemTime();
      } catch (err) {
        const message = err.message || 'Terjadi kesalahan.';
        if (APP.studentAssessmentTokenId === id) {
          $('student-assessment-token-error').textContent = message;
          $('student-assessment-token-error').classList.remove('hidden');
        } else showToast(`Tidak dapat membuka asesmen: ${message}`, 'error');
      }
    }

    function showStudentAssessmentRunner() {
      const { assessment, diagnosis } = APP.assessmentRunner;
      $('assessment-runner-timer-pill').classList.toggle('hidden', assessment.untimed);
      $('assessment-runner-exit').textContent = 'Keluar';
      $('assessment-runner-title').textContent = assessment.title || 'Asesmen MINOVA';
      const subject = assessment.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia';
      $('assessment-runner-meta').textContent = `${diagnosis ? 'Diagnosis • ' : ''}${subject} • Kelas 6 • ${assessment.questions.length} soal`;
      $('assessment-runner-submit').textContent = diagnosis ? 'Kirim Diagnosis' : 'Kumpulkan Jawaban';
      $('assessment-runner-result').classList.add('hidden');
      $('assessment-runner-time-alert').classList.add('hidden');
      $('assessment-result-reward').innerHTML = '';
      $('assessment-runner-content').classList.remove('hidden');
      switchView('assessment-runner');
      renderAssessmentQuestion();
    }

    async function handleStartStudentAssessment(id) {
      const item = (APP.studentAssessments || []).find((assessment) => assessment.id === id);
      if (!item) { showToast('Asesmen tidak ditemukan. Muat ulang portal murid.', 'warning'); return; }
      if (item.contentType === 'EXAM' && !item.started) {
        if (!item.accessTokenActive) {
          showToast('Token Try Out belum diaktifkan oleh guru.', 'warning');
          return;
        }
        APP.studentAssessmentTokenId = id;
        $('student-assessment-token-title').textContent = item.title || 'Try Out';
        $('student-assessment-token-value').value = '';
        $('student-assessment-token-error').textContent = '';
        $('student-assessment-token-error').classList.add('hidden');
        openModal('modal-student-assessment-token');
        $('student-assessment-token-value').focus();
        return;
      }
      await startStudentAssessmentAttempt(id);
    }

    function buildAssessmentStimulusDocument(stimulus) {
      const raw = String(stimulus?.content ?? '');
      const type = String(stimulus?.type || 'html').toLowerCase();
      const parsed = new DOMParser().parseFromString(raw, 'text/html');

      // Image stimuli may store a data URI directly rather than an <img> fragment.
      if (type === 'image' && /^data:image\/[a-z0-9.+-]+(?:;charset=[a-z0-9._-]+)?(?:;base64)?,/i.test(raw.trim())) {
        const image = parsed.createElement('img');
        image.src = raw.trim();
        image.alt = 'Stimulus gambar';
        parsed.body.replaceChildren(image);
      }

      // A read-only allowlist-like cleanup, backed by an opaque-origin sandbox and CSP.
      parsed.querySelectorAll('script, iframe, frame, frameset, object, embed, applet, portal, link, meta, base, form, input, button, select, textarea, foreignObject')
        .forEach((element) => element.remove());
      parsed.querySelectorAll('*').forEach((element) => {
        [...element.attributes].forEach((attribute) => {
          const name = attribute.name.toLowerCase();
          const value = attribute.value.trim();
          if (name.startsWith('on') || ['srcdoc', 'formaction', 'action', 'srcset'].includes(name) ||
              /^data-(?:answer|correct|points|scoring|indicator|cognitive-level)(?:-|$)/i.test(name)) {
            element.removeAttribute(attribute.name);
            return;
          }
          if (name === 'href' || name === 'xlink:href') {
            const localReference = value.startsWith('#');
            const embeddedImage = /^data:image\//i.test(value);
            if (element.tagName.toLowerCase() === 'a' || (!localReference && !embeddedImage)) {
              element.removeAttribute(attribute.name);
              return;
            }
          }
          if (name === 'src' || name === 'poster') {
            if (!/^data:(?:image|audio|video)\//i.test(value)) element.removeAttribute(attribute.name);
          }
        });
      });

      const styles = [...parsed.head.querySelectorAll('style')].map((element) => element.outerHTML).join('\n');
      const body = parsed.body.innerHTML.trim() || '<p>Stimulus belum memiliki konten yang dapat ditampilkan.</p>';
      const policy = "default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline' data:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
      return '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<meta name="referrer" content="no-referrer">' +
        '<meta http-equiv="Content-Security-Policy" content="' + esc(policy) + '">' +
        '<style>html,body{margin:0;padding:0;font:14px/1.7 system-ui,sans-serif;color:#1f2937;overflow-wrap:anywhere}body{padding:4px}img,svg,video{max-width:100%;height:auto}table{border-collapse:collapse;width:100%;max-width:100%}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;vertical-align:top}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>' +
        styles + '</head><body>' + body + '</body></html>';
    }

    // Anti-cheat hanya untuk Ujian yang sedang dikerjakan murid.
    function isExamRunning() {
      const state = APP.assessmentRunner;
      return Boolean(state.active && !state.previewOnly && !state.submitted && state.assessment?.exam);
    }

    function renderExamGuard() {
      $('assessment-runner-question-card').classList.toggle('exam-guard', isExamRunning());
    }

    // Keluar kurang dari 1 detik diabaikan. Hukuman berjenjang: peringatan, 30 dtk, 1 mnt, lalu 3 mnt.
    function endExamAbsence(lock, now) {
      const { awaySince, ...rest } = lock;
      if (!awaySince || now - awaySince < 1000) return rest;
      const count = (rest.count || 0) + 1;
      const until = now + [0, 30, 60, 180][Math.min(count, 4) - 1] * 1000;
      // Timer hanya berhenti pada penalti pertama (mis. telepon masuk); penalti berikutnya waktunya tetap jalan.
      return { ...rest, count, until, ...(count === 2 ? { pauseUntil: until, pausedMs: until - now } : {}) };
    }

    // Disimpan di perangkat agar muat ulang atau offline tidak menghapus kunci.
    const examLockMemory = {};
    const examLockKey = () => `tka-exam-lock:${APP.studentProfile?.studentId || ''}:${APP.assessmentRunner.assessment?.id}`;
    function readExamLock() {
      const key = examLockKey();
      try { return JSON.parse(localStorage.getItem(key)) || examLockMemory[key] || {}; } catch { return examLockMemory[key] || {}; }
    }
    function writeExamLock(lock) {
      const key = examLockKey();
      examLockMemory[key] = lock;
      try { localStorage.setItem(key, JSON.stringify(lock)); } catch { /* memori tetap dipakai */ }
    }

    function examLeft() {
      // Fokus ke iframe stimulus juga memicu blur; hasFocus() tetap true untuk kasus itu.
      if (!isExamRunning() || APP.assessmentRunner.submitting || (document.visibilityState === 'visible' && document.hasFocus())) return;
      const lock = readExamLock();
      if (!lock.awaySince) writeExamLock({ ...lock, awaySince: Date.now() });
    }

    function examReturned() {
      if (!isExamRunning() || document.visibilityState !== 'visible') return;
      const before = readExamLock();
      if (!before.awaySince) return;
      const lock = endExamAbsence(before, Date.now());
      writeExamLock(lock);
      if (lock.count === before.count) return;
      saveAssessmentRunnerDraft(); // draf offline ikut membawa jeda waktu
      if (lock.count === 1) showToast('Peringatan: kamu keluar dari halaman ujian. Jika terulang, layar soal akan dikunci.', 'warning', 7000);
      renderExamLock();
      syncExamLock();
    }

    function renderExamLock() {
      const lock = isExamRunning() ? readExamLock() : {};
      const left = Math.min(180, Math.ceil(((lock.until || 0) - Date.now()) / 1000));
      $('exam-lock').classList.toggle('hidden', !(left > 0));
      $('view-assessment-runner').inert = left > 0;
      if (!(left > 0)) return;
      if ($('assessment-media-zoom').open) $('assessment-media-zoom').close();
      $('exam-lock-time').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      $('exam-lock-count').textContent = lock.count;
      $('exam-lock-timer-note').textContent = (lock.pauseUntil || 0) > Date.now() ? 'Waktu ujian dijeda.' : 'Waktu ujian tetap berjalan.';
    }

    // Akhir waktu pengerjaan termasuk jeda penalti pertama.
    function assessmentEndsAt() {
      const state = APP.assessmentRunner;
      return state.deadline + Math.max(state.pausedMs || 0, state.assessment?.exam ? readExamLock().pausedMs || 0 : 0);
    }

    // Kirim total keluar halaman dan jeda waktu ke server; diulang sampai tersambung.
    async function syncExamLock() {
      if (!isExamRunning()) return;
      const id = APP.assessmentRunner.assessment.id;
      const sent = readExamLock();
      if ((sent.count || 0) <= (sent.synced || 0)) return;
      try {
        const server = await ApiClient.reportAssessmentLeave(id, sent.count);
        if (!isExamRunning() || APP.assessmentRunner.assessment.id !== id) return;
        const lock = readExamLock();
        lock.synced = server.recorded === false ? sent.count : server.count;
        lock.count = Math.max(lock.count || 0, server.count || 0);
        writeExamLock(lock);
      } catch (error) { console.warn('Gagal menyinkronkan kunci ujian', error); }
    }

    let examTicks = 0;
    function examTick() {
      if (isExamRunning() && document.hasFocus()) examReturned();
      renderExamLock();
      trackAssessmentItemTime();
      if (isExamRunning() && ++examTicks % 5 === 0) syncExamLock();
    }

    // Bacaan pendek tanpa gambar/tabel tampil langsung; yang lain dibuka lewat pop-up di layar sempit.
    function isLongStimulus(stimulus) {
      if (stimulus.type === 'image') return true;
      const raw = String(stimulus.content ?? '');
      if (stimulus.type === 'text') return raw.trim().length > 200;
      const body = new DOMParser().parseFromString(raw, 'text/html').body;
      body.querySelectorAll('style,script').forEach((element) => element.remove());
      return Boolean(body.querySelector('img,table,svg,video,audio')) || body.textContent.trim().length > 200;
    }

    // Tombol "kembali" di HP menutup pop-up, bukan meninggalkan halaman.
    function setStimulusReading(open) {
      const wrap = $('assessment-runner-stimulus-wrap');
      const column = $('assessment-runner-stimulus-column');
      wrap.classList.toggle('is-reading', open);
      $('assessment-stimulus-open').setAttribute('aria-expanded', String(open));
      [...column.parentElement.children].forEach((element) => { if (element !== column) element.inert = open; });
      if (open) {
        if (!history.state?.reading) history.pushState({ reading: true }, '');
        wrap.querySelector('.assessment-stimulus-close').focus({ preventScroll: true });
      } else if (history.state?.reading) history.back();
    }

    function setReadingScale(step) {
      const sizes = [1, 1.15, 1.3, 1.5];
      let index = 0;
      try { index = Math.max(0, sizes.indexOf(Number(localStorage.getItem('tka-reading-scale')))); } catch { /* ukuran awal */ }
      index = Math.max(0, Math.min(sizes.length - 1, index + step));
      try { localStorage.setItem('tka-reading-scale', sizes[index]); } catch { /* berlaku untuk halaman ini saja */ }
      const wrap = $('assessment-runner-stimulus-wrap');
      wrap.style.setProperty('--read-scale', sizes[index]);
      wrap.querySelector('[data-reading-size="-1"]').disabled = index === 0;
      wrap.querySelector('[data-reading-size="1"]').disabled = index === sizes.length - 1;
    }

    function setAssessmentQuestionScale(action) {
      const scales = [0.9, 1, 1.2, 1.4];
      let index = APP.assessmentQuestionScale ?? 1;
      index = action === 'reset' ? 1 : Math.max(0, Math.min(scales.length - 1, index + Number(action)));
      APP.assessmentQuestionScale = index;
      $('assessment-runner-question-card').style.setProperty('--question-scale', scales[index]);
      document.querySelector('[data-question-size="-1"]').disabled = index === 0;
      document.querySelector('[data-question-size="1"]').disabled = index === scales.length - 1;
    }

    function assessmentMathHtml(value) {
      return esc(value)
        .replace(/&amp;((?:amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[\da-f]{1,6});)/gi, '&$1')
        .replace(/&lt;(\/?(?:sup|sub|strong|em|span)|br\s*\/?)&gt;/gi, '<$1>');
    }

    function assessmentMediaHtml(media, zoom = false) {
      if (!media || typeof media.content !== 'string') return '';
      const source = media.type === 'svg' ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(media.content)
        : /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(media.content) ? media.content : '';
      if (!source) return esc(media.alt || '');
      const alt = media.alt || 'Stimulus gambar';
      const image = `<img class="assessment-media-image" src="${esc(source)}" alt="${esc(alt)}" decoding="async">`;
      return zoom ? `<button type="button" class="assessment-media-trigger" data-assessment-zoom aria-haspopup="dialog" aria-label="Perbesar: ${esc(alt)}">${image}</button>` : image;
    }

    function openAssessmentMediaZoom(trigger) {
      const content = $('assessment-media-zoom-content');
      const image = trigger.querySelector('img');
      const frame = trigger.closest('.assessment-stimulus-content')?.querySelector('iframe');
      if (!image && !frame) return;
      content.replaceChildren((image || frame).cloneNode(true));
      content.classList.remove('is-magnified');
      $('assessment-media-double').setAttribute('aria-pressed', 'false');
      $('assessment-media-zoom').showModal();
    }

    function renderAssessmentStimulus(stimulus) {
      const state = APP.assessmentRunner;
      const container = $('assessment-runner-stimulus');
      const wrap = $('assessment-runner-stimulus-wrap');
      if (!stimulus) { setStimulusReading(false); return; }
      // Bacaan yang sama tidak dibuat ulang, supaya posisi gulirnya tetap.
      const key = `${stimulus.id}:${isExamRunning()}`;
      if (state.stimulusKey === key && container.dataset.content === String(stimulus.content ?? '')) return;
      state.stimulusKey = key;
      container.dataset.content = String(stimulus.content ?? '');
      container.replaceChildren();
      const long = isLongStimulus(stimulus);
      wrap.classList.toggle('is-long', long);
      const visual = ['svg', 'image'].includes(stimulus.type) ? assessmentMediaHtml(stimulus, true) : '';
      wrap.classList.toggle('is-frame', !visual && stimulus.type !== 'text');
      setReadingScale(0);
      // Pop-up terbuka otomatis sekali untuk tiap bacaan.
      state.openedStimuli ||= new Set();
      const firstTime = long && !state.openedStimuli.has(stimulus.id);
      state.openedStimuli.add(stimulus.id);
      setStimulusReading(firstTime && window.matchMedia('(max-width: 767px)').matches);
      if (stimulus.type === 'text') {
        container.textContent = String(stimulus.content ?? '');
        return;
      }
      if (visual) {
        container.innerHTML = visual;
        return;
      }
      const frame = document.createElement('iframe');
      frame.className = 'assessment-stimulus-frame';
      frame.setAttribute('sandbox', '');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      frame.setAttribute('title', 'Tampilan stimulus visual');
      frame.srcdoc = buildAssessmentStimulusDocument(stimulus)
        + (isExamRunning() ? '<style>*{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none}</style>' : '');
      container.appendChild(frame);
      // The legacy document remains opaque; zoom opens a larger sandboxed copy.
      if (long) container.insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-outline btn-sm assessment-zoom-frame" data-assessment-zoom aria-haspopup="dialog">Perbesar stimulus</button>');
    }

    function assessmentAnswered(question) {
      const { answers, diagnosis } = APP.assessmentRunner;
      const value = answers[question.id];
      if (question.type === 'MCMA') return Array.isArray(value) && value.length >= (diagnosis ? 1 : 2);
      if (question.type === 'CATEGORY') return value && Array.isArray(question.statements) && question.statements.length > 0 && question.statements.every((statement) => typeof value[statement.id] === 'string' && value[statement.id].length > 0);
      return typeof value === 'string' && value.length > 0;
    }

    function renderAssessmentQuestion() {
      const state = APP.assessmentRunner, assessment = state.assessment;
      if (!assessment || !assessment.questions.length) return;
      const idx = Math.max(0, Math.min(assessment.questions.length - 1, state.currentIndex));
      state.currentIndex = idx;
      const q = assessment.questions[idx], value = state.answers[q.id];
      const nav = assessment.questions.map((item, i) => `
        <button type="button" class="q-nav-pill ${assessmentAnswered(item) ? 'answered' : ''} ${assessmentMarkedDoubt(item) ? 'flagged' : ''} ${i === idx ? 'current' : ''}"
          data-assessment-goto="${i}" aria-label="Buka soal ${i + 1}${assessmentMarkedDoubt(item) ? ', ditandai ragu' : ''}"${i === idx ? ' aria-current="true"' : ''}>${i + 1}</button>`).join('');
      $('assessment-runner-nav').innerHTML = nav;
      const answered = assessment.questions.filter(assessmentAnswered).length;
      const flaggedCount = assessment.questions.filter(assessmentMarkedDoubt).length;
      $('assessment-runner-progress').textContent = `${answered} dari ${assessment.questions.length} soal terjawab · ${flaggedCount} ditandai ragu`;
      $('assessment-runner-progress-fill').style.width = `${Math.round(answered / assessment.questions.length * 100)}%`;
      $('assessment-runner-nav-open').textContent = `Daftar Soal · ${answered}/${assessment.questions.length}`;
      $('assessment-runner-nav-open').disabled = state.submitting || state.submitted;
      $('assessment-runner-number').textContent = `Soal ${idx + 1} / ${assessment.questions.length}`;
      const visualSchema = assessment.schema_version === '1.2';
      const prompt = $('assessment-runner-prompt');
      if (visualSchema) prompt.innerHTML = assessmentMathHtml(q.prompt_html ?? q.prompt);
      else prompt.textContent = q.prompt || '';

      const stimulus = q.structure === 'GROUP'
        ? assessment.stimuli.find((item) => item.id === q.stimulus_id)
        : visualSchema && q.media ? { ...q.media, id: `single:${q.id}` } : null;
      $('assessment-runner-stimulus-column').classList.toggle('hidden', !stimulus);
      $('assessment-runner-question-card').classList.toggle('has-stimulus', Boolean(stimulus));
      renderAssessmentStimulus(stimulus);
      renderExamGuard();

      const pointsBadge = $('assessment-runner-points');
      pointsBadge.textContent = '';
      pointsBadge.classList.add('hidden');

      const disabled = state.submitting || state.submitted;
      const answeredCurrent = assessmentAnswered(q);
      const flaggedCurrent = assessmentMarkedDoubt(q);
      const statusElement = $('assessment-runner-status');
      statusElement.textContent = (answeredCurrent ? 'Terjawab' : 'Belum dijawab') + (flaggedCurrent ? ' · Ditandai ragu' : '');
      statusElement.classList.toggle('is-answered', answeredCurrent);
      statusElement.classList.toggle('is-flagged', flaggedCurrent);
      const flagButton = $('assessment-runner-flag');
      flagButton.textContent = flaggedCurrent ? 'Hapus Ragu' : 'Ragu-ragu';
      flagButton.classList.toggle('is-flagged', flaggedCurrent);
      flagButton.setAttribute('aria-pressed', String(flaggedCurrent));
      flagButton.disabled = disabled;
      const area = $('assessment-runner-answer');
      if (q.type === 'MCQ' || q.type === 'MCMA') {
        const multiple = q.type === 'MCMA';
        const hasImages = visualSchema && q.options.some((option) => option.media);
        area.innerHTML = `
          <p class="form-hint">${multiple ? 'Pilih semua jawaban yang benar — jawaban benar lebih dari satu.' : 'Pilih satu jawaban.'}</p>
          <div class="${hasImages ? 'assessment-option-grid' : 'assessment-option-list'}">
          ${(q.options || []).map((option, optionIndex) => {
            const checked = multiple ? (Array.isArray(value) && value.includes(option.id)) : value === option.id;
            const label = String.fromCharCode(65 + optionIndex);
            const text = visualSchema ? assessmentMathHtml(option.text_html ?? option.text) : esc(option.text);
            const media = visualSchema && option.media ? assessmentMediaHtml(option.media, true) : '';
            return `${hasImages ? `<div class="assessment-option-card ${checked ? 'selected' : ''}">` : ''}
              <label class="runner-option ${checked ? 'selected' : ''}">
                <input type="${multiple ? 'checkbox' : 'radio'}" name="assessment-${esc(q.id)}"
                  value="${esc(option.id)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}
                  ${media && !option.text ? `aria-label="${label}. ${esc(option.media.alt)}"` : ''} data-assessment-choice="1" />
                <span><strong>${label}.</strong> ${text}</span>
              </label>${hasImages ? media + '</div>' : ''}`;
          }).join('')}</div>`;
      } else if (q.type === 'CATEGORY') {
        const categories = q.categories || [];
        area.innerHTML = `
          <p class="form-hint">Pilih satu kategori untuk setiap pernyataan.</p>
          <div class="category-matrix-wrap">
            <table class="category-matrix">
              <thead><tr>
                <th scope="col">Pernyataan</th>
                ${categories.map((category) => `<th scope="col">${esc(category.label)}</th>`).join('')}
              </tr></thead>
              <tbody>${(q.statements || []).map((statement, statementIndex) => `
                <tr>
                  <th scope="row">${statementIndex + 1}. ${visualSchema ? assessmentMathHtml(statement.text_html ?? statement.text) : esc(statement.text)}
                    ${visualSchema ? assessmentMediaHtml(statement.media, true) : ''}</th>
                  ${categories.map((category) => `<td><label>
                    <input type="radio" name="assessment-${esc(q.id)}-${esc(statement.id)}" value="${esc(category.id)}"
                      data-assessment-category="${esc(statement.id)}" aria-label="${esc(category.label)}, pernyataan ${statementIndex + 1}"
                      ${value?.[statement.id] === category.id ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
                  </label></td>`).join('')}
                </tr>`).join('')}
              </tbody>
            </table>
          </div>`;
      } else {
        area.textContent = 'Jenis soal belum didukung pada viewer ini.';
      }
      const keyPanel = $('assessment-runner-answer-key');
      if (keyPanel) {
        const showKey = state.previewOnly === true && state.showAnswerKey === true;
        keyPanel.classList.toggle('hidden', !showKey);
        keyPanel.innerHTML = showKey
          ? '<strong>' + (state.returnView === 'student' ? 'Kunci Jawaban' : 'Kunci Jawaban — Khusus Admin/Guru') + '</strong><p>' + esc(assessmentAnswerKeyLabel(q)) + '</p>'
            + (q.explanation ? '<p><strong>Pembahasan</strong> ' + esc(q.explanation) + '</p>' : '')
          : '';
      }
      $('assessment-runner-prev').disabled = idx === 0;
      $('assessment-runner-next').classList.toggle('hidden', idx === assessment.questions.length - 1);
      $('assessment-runner-submit').classList.toggle('hidden', state.previewOnly || idx !== assessment.questions.length - 1);
      $('assessment-runner-submit').disabled = Boolean(state.diagnosis && disabled);
    }

    function assessmentMarkedDoubt(question) {
      return Array.isArray(APP.assessmentRunner.markedDoubt) && APP.assessmentRunner.markedDoubt.includes(question.id);
    }

    function trackAssessmentItemTime() {
      const state = APP.assessmentRunner;
      if (!state.active || state.previewOnly || state.diagnosis || state.submitted) return;
      const now = performance.now();
      const previous = state.itemTimeSample;
      if (previous) {
        const elapsed = Math.min(2000, Math.max(0, Math.round(now - previous.at)));
        state.itemTimes[previous.id] = (state.itemTimes[previous.id] || 0) + elapsed;
      }
      const question = state.assessment.questions[state.currentIndex];
      const visible = !document.hidden && !$('view-assessment-runner').inert && !state.submitting;
      state.itemTimeSample = visible && question ? { id: question.id, at: now } : null;
      if (state.itemTimeSample && now >= (state.itemTimeCheckpoint || 0)) {
        state.itemTimeCheckpoint = now + 15000;
        saveAssessmentRunnerDraft(true);
      }
    }

    function saveAssessmentRunnerDraft(telemetryCheckpoint = false) {
      const state = APP.assessmentRunner;
      if (state.previewOnly || !state.assessment?.id) return;
      if (state.diagnosis) {
        saveAssessmentDraft(state.diagnosis.draftKey, null, state.answers, state.markedDoubt);
        return;
      }
      saveAssessmentDraft(draftKey('asm', state.assessment.id), state.deadline, state.answers, state.markedDoubt, state.itemTimes);
      if (telemetryCheckpoint && !Object.keys(state.answers).length && !state.markedDoubt.length) return;
      const studentId = APP.studentProfile?.studentId;
      if (studentId && state.deadline) {
        putAttemptRecovery({
          kind: 'draft', studentId, assessmentId: state.assessment.id, deadline: state.deadline, pausedMs: assessmentEndsAt() - state.deadline, untimed: Boolean(state.assessment.untimed),
          submissionId: assessmentRecoveryDraftId(studentId, state.assessment.id, state.deadline),
          responses: state.answers, markedDoubt: state.markedDoubt, time_spent_ms: state.itemTimes, updatedAt: Date.now(),
        }).catch(() => {});
      }
    }

    function toggleAssessmentDoubt() {
      const state = APP.assessmentRunner;
      const question = state.assessment?.questions?.[state.currentIndex];
      if (!question || state.submitting || state.submitted) return;
      const marked = new Set(Array.isArray(state.markedDoubt) ? state.markedDoubt : []);
      if (marked.has(question.id)) marked.delete(question.id);
      else marked.add(question.id);
      state.markedDoubt = [...marked];
      saveAssessmentRunnerDraft();
      renderAssessmentQuestion();
      $('assessment-runner-flag')?.focus();
    }

    function navigateAssessmentQuestion(index) {
      const state = APP.assessmentRunner;
      const total = state.assessment?.questions?.length || 0;
      const target = Number(index);
      if (!state.active || state.submitting || state.submitted || !Number.isInteger(target) || target < 0 || target >= total) return;
      state.currentIndex = target;
      trackAssessmentItemTime();
      saveAssessmentRunnerDraft(true);
      closeModal('modal-assessment-question-nav');
      renderAssessmentQuestion();
      if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) {
        $('assessment-runner-question-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    function startAssessmentCountdown() {
      if (APP.assessmentRunner.previewOnly) return;
      if (APP.assessmentRunner.assessment?.untimed) return startPracticeStopwatch();
      const tick = () => {
        const state = APP.assessmentRunner;
        if (!state.active || state.submitted) return;
        // Selama penalti pertama, hitungan berhenti di sisa waktu saat penalti berakhir.
        const pauseUntil = state.assessment?.exam ? readExamLock().pauseUntil || 0 : 0;
        const remaining = assessmentEndsAt() - Math.max(Date.now(), pauseUntil);
        $('assessment-runner-timer').textContent = remaining > 0 ? formatTimer(remaining) : '00:00';
        $('assessment-runner-timer-pill').classList.toggle('danger', remaining <= 60000);
        if (remaining <= 0 && !state.submitting) {
          $('assessment-runner-time-alert').classList.remove('hidden');
          $('assessment-runner-answer').querySelectorAll('input,select,textarea').forEach((el) => { el.disabled = true; });
          const timerId = state.timer;
          state.timer = null;
          if (timerId) clearInterval(timerId);
          setTimeout(() => submitStudentAssessment(true), 1200);
        }
      };
      APP.assessmentRunner.timer = setInterval(tick, 1000);
      tick();
    }

    function startStudentDiagnosis({ diagnosis, packageId }, subject) {
      if (APP.role !== 'student' || APP.assessmentRunner.active || !diagnosis?.questions?.length) return;
      const id = `diagnosis:${subject}:${packageId}`;
      const key = draftKey('program', id);
      const draft = loadAssessmentDraft(key, null);
      const source = diagnosis.source;
      // Paket bawaan memakai opsi bernomor dan satu tabel bersama.
      const stimuli = source ? [{ id: 'pilot-source', type: 'html',
        content: `<table><caption>${esc(source.title)}</caption>
          <thead><tr>${source.head.map((label) => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
          <tbody>${source.rows.map(([label, ...values]) => `<tr><th scope="row">${esc(label)}</th>${values.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>`,
      }] : diagnosis.stimuli || [];
      const legacy = !diagnosis.schema_version;
      const questions = legacy ? diagnosis.questions.map((question) => ({
        ...question, type: 'MCQ', structure: source ? 'GROUP' : 'SINGLE', stimulus_id: source ? 'pilot-source' : undefined,
        options: question.options.map((text, index) => ({ id: String(index), text })),
      })) : diagnosis.questions;
      if (APP.assessmentRunner.timer) clearInterval(APP.assessmentRunner.timer);
      APP.assessmentRunner = {
        active: true, assessment: { ...diagnosis, id, subject, title: diagnosis.title || 'Diagnosis awal', untimed: true, stimuli, questions },
        diagnosis: { packageId, subject, legacy, draftKey: key },
        answers: draft.answers, markedDoubt: draft.markedDoubt, currentIndex: 0,
      };
      showStudentAssessmentRunner();
      if (!$('assessment-runner-stimulus-wrap').classList.contains('is-reading')) {
        $('assessment-runner-question-card').focus();
      }
    }

    async function submitStudentDiagnosis(confirmed) {
      const state = APP.assessmentRunner;
      const firstUnanswered = state.assessment.questions.findIndex((question) => !assessmentAnswered(question));
      if (firstUnanswered !== -1) {
        navigateAssessmentQuestion(firstUnanswered);
        if (!$('assessment-runner-stimulus-wrap').classList.contains('is-reading')) {
          $('assessment-runner-question-card').focus();
        }
        showToast('Jawab semua soal sebelum mengirim diagnosis.', 'warning');
        return;
      }
      if (!confirmed) {
        openStudentSubmitConfirmation();
        return;
      }
      const { packageId, subject, legacy, draftKey: key } = state.diagnosis;
      const answers = Object.fromEntries(state.assessment.questions.map(({ id }) => [
        id, legacy ? Number(state.answers[id]) : state.answers[id],
      ]));
      state.submitting = true;
      renderAssessmentQuestion();
      try {
        await ApiClient.submitTkaProgram({ action: 'diagnose', answers, subject, packageId });
      } catch (error) {
        state.submitting = false;
        renderAssessmentQuestion();
        $('assessment-runner-submit').focus();
        showToast(error.message || 'Diagnosis belum bisa dikirim. Coba lagi.', 'error');
        return;
      }
      clearDraft(key);
      state.submitting = false;
      state.submitted = true;
      state.active = false;
      setStimulusReading(false);
      switchView('student');
      showToast('Diagnosis berhasil dikirim.', 'success');
      await loadStudentTkaProgram(true);
    }

    // Latihan tanpa batas waktu; yang dicatat hanya lamanya halaman soal terlihat (per perangkat).
    function startPracticeStopwatch() {
      const state = APP.assessmentRunner;
      const key = `tka-duration:${APP.studentProfile?.studentId || ''}:${state.assessment.id}:${state.deadline}`;
      try { state.durationSeconds = Number(localStorage.getItem(key)) || 0; } catch { state.durationSeconds = 0; }
      state.timer = setInterval(() => {
        if (!state.active || state.submitting || state.submitted || document.hidden) return;
        state.durationSeconds += 1;
        try { localStorage.setItem(key, state.durationSeconds); } catch { /* memori tetap dipakai */ }
      }, 1000);
    }

    function openStudentSubmitConfirmation() {
      const state = APP.assessmentRunner;
      if (!state.active || state.previewOnly || state.submitting || state.submitted) return;
      const typeLabel = state.diagnosis ? 'diagnosis' : state.assessment?.contentType === 'EXAM' ? 'ujian' : 'latihan';
      APP.studentSubmitConfirmationId = state.assessment?.id || null;
      $('student-submit-confirm-title').textContent = `Konfirmasi Pengumpulan ${typeLabel[0].toUpperCase() + typeLabel.slice(1)}`;
      $('student-submit-confirm-message').textContent = `Anda akan mengirim jawaban ${typeLabel}. Setelah dikirim, jawaban tidak dapat diubah. Pastikan Anda sudah menuntaskan dan memeriksa semua jawaban.`;
      $('student-submit-confirm-input').value = '';
      $('btn-student-submit-confirm').disabled = true;
      $('student-submit-confirm-error').classList.add('hidden');
      openModal('modal-student-submit-confirm');
      $('student-submit-confirm-input').focus();
    }

    async function submitStudentAssessment(auto = false, confirmed = false) {
      const state = APP.assessmentRunner;
      if (!state.active || state.previewOnly || state.submitting || state.submitted) return;
      if (state.diagnosis) {
        if (!auto) await submitStudentDiagnosis(confirmed);
        return;
      }
      if (!auto && !confirmed) {
        openStudentSubmitConfirmation();
        return;
      }
      state.submitting = true;
      trackAssessmentItemTime();
      const itemTimes = { ...state.itemTimes };
      // Stopwatch Latihan dibiarkan agar tetap menghitung bila pengiriman gagal.
      if (state.timer && !state.assessment.untimed) clearInterval(state.timer);
      const submissionId = state.pendingSubmissionId || uid('sub');
      state.pendingSubmissionId = submissionId;
      try {
        const draftSubmissionId = assessmentRecoveryDraftId(APP.studentProfile?.studentId, state.assessment.id, state.deadline);
        await putAttemptRecovery({ kind: 'submission', submissionId, draftSubmissionId, studentId: APP.studentProfile?.studentId, assessmentId: state.assessment.id, deadline: state.deadline, pausedMs: assessmentEndsAt() - state.deadline, durationSeconds: state.durationSeconds, capturedAt: Date.now(), responses: state.answers, time_spent_ms: itemTimes });
        await deleteAttemptRecovery(draftSubmissionId);
      } catch {
        state.submitting = false;
        showToast('Cadangan offline gagal disimpan. Jangan tutup halaman; periksa ruang penyimpanan browser.', 'error', 6500);
        return;
      }
      try {
        await syncExamLock(); // server perlu tahu jeda waktu sebelum menilai terlambat atau tidak
        const result = await ApiClient.submitStudentAssessment(state.assessment.id, state.answers, submissionId, !state.assessment.untimed && Date.now() > assessmentEndsAt() + 30000, state.durationSeconds, itemTimes);
        await deleteAttemptRecovery(submissionId);
        await deleteAttemptRecovery(assessmentRecoveryDraftId(APP.studentProfile?.studentId, state.assessment.id, state.deadline));
        state.submitted = true;
        state.active = false;
        setStimulusReading(false);
        clearDraft(draftKey('asm', state.assessment.id));
        $('assessment-runner-content').classList.add('hidden');
        $('assessment-runner-result').classList.remove('hidden');
        const card = (APP.studentAssessments || []).find((item) => item.id === state.assessment.id);
        const practice = card?.contentType === 'PRACTICE';
        $('assessment-result-reward').innerHTML = practice ? practiceReward([...(card.history || []), result.result?.score]) : '';
        $('assessment-runner-review').classList.toggle('hidden', !practice);
        $('assessment-result-score').textContent = result.result?.score ?? '—';
        $('assessment-result-detail').textContent = result.lateRecovery ? 'Jawaban dipulihkan setelah koneksi kembali dan tercatat terlambat.' : `Jawaban tersimpan. Skor ${result.result?.earned ?? 0} dari ${result.result?.maximum ?? 0} poin.`;
        $('assessment-runner-time-alert').classList.add('hidden');
        showToast(auto ? 'Waktu habis. Jawaban berhasil dikumpulkan.' : 'Asesmen berhasil dikumpulkan.', 'success');
      } catch (err) {
        state.submitting = false;
        showToast('Jawaban tersimpan di perangkat dan menunggu sinkronisasi. ' + (err.message || ''), 'warning', 6500);
      }
    }

    function exitAssessmentRunner() {
      const state = APP.assessmentRunner;
      if (state.diagnosis && state.submitting) return;
      setStimulusReading(false);
      if (state.previewOnly) {
        if (state.timer) clearInterval(state.timer);
        state.active = false;
        state.previewOnly = false;
        switchView(state.returnView || 'admin');
        if (state.returnView === 'student') loadStudentPortal();
        $('assessment-runner-time-alert').classList.add('hidden');
        $('assessment-runner-timer-pill').classList.remove('hidden');
        $('assessment-runner-exit').textContent = 'Keluar';
        if (state.returnModal) openModal(state.returnModal);
        return;
      }
      const exitNote = state.assessment?.untimed ? 'Jawaban tersimpan di perangkat ini dan bisa dilanjutkan.' : 'Waktu tetap berjalan.';
      if (state.active && !state.submitted && !window.confirm(`Keluar dari asesmen? Jawaban belum dikumpulkan. ${exitNote}`)) return;
      if (state.active && !state.submitted) {
        trackAssessmentItemTime();
        saveAssessmentRunnerDraft(true);
      }
      if (state.timer) clearInterval(state.timer);
      state.active = false;
      switchView('student');
      if (state.diagnosis) loadStudentTkaProgram(true);
      else loadStudentPortal();
    }

    /* =========================================================
       17. QUIZ RUNNER (HTML/STRUCTURED + TIMER + GRACE 30 DTK)
       ========================================================= */
    function normalizeRunnerQuestions(list) {
      return (Array.isArray(list) ? list : []).map((item) => {
        const type = BACKEND_QUESTION_TYPES[item?.type] || 'multiple_choice';
        const base = {
          id: item.id || uid('q'),
          type,
          prompt: String(item.prompt || ''),
          points: Math.max(1, Number(item.points ?? 10))
        };
        if (type === 'multiple_choice' || type === 'multiple_select') {
          const opts = Array.isArray(item.options) ? item.options : [];
          return {
            ...base,
            options: opts.map((o) => String(o?.text ?? o)),
            optionIds: opts.map((o) => String(o?.id ?? '')),
          };
        }
        return base;
      });
    }

    function clearRunnerTimers() {
      if (APP.runner.timerInterval) {
        clearInterval(APP.runner.timerInterval);
        APP.runner.timerInterval = null;
      }
      if (APP.runner.graceTimeout) {
        clearTimeout(APP.runner.graceTimeout);
        APP.runner.graceTimeout = null;
      }
      if (APP.runner.autosaveTimeout) {
        clearTimeout(APP.runner.autosaveTimeout);
        APP.runner.autosaveTimeout = null;
      }
    }

    function openQuizRunner(cfg) {
      clearRunnerTimers();
      const serverDeadline = Number(cfg.expiresAt);
      if (!Number.isFinite(serverDeadline) || serverDeadline <= 0) throw new Error('Batas waktu dari server tidak tersedia. Kuis tidak dapat dimulai.');
      APP.runner = {
        active: true,
        source: cfg.source,
        quiz: cfg.quiz,
        attemptId: cfg.attemptId || null,
        tokenValue: cfg.tokenValue || null,
        questions: cfg.questions || [],
        answers: Object.assign({}, cfg.initialAnswers || {}),
        currentIndex: 0,
        expiresAtMs: serverDeadline,
        graceStarted: false,
        submitting: false,
        submitted: false,
        timerInterval: null,
        graceTimeout: null,
        autosaveTimeout: null
      };

      APP.runner.draftKey = cfg.source === 'token' ? draftKey('token', cfg.tokenValue) : draftKey('quiz', cfg.quiz.id);
      Object.assign(APP.runner.answers, loadDraft(APP.runner.draftKey, APP.runner.expiresAtMs));

      $('runner-quiz-title').textContent = cfg.quiz.title || 'Kuis';
      const participantText = cfg.participantLabel
        || (APP.studentProfile?.name ? `${APP.studentProfile.name} (Absen ${APP.studentProfile.number ?? '-'})` : 'Peserta Kuis');
      $('runner-participant-meta').textContent = participantText;
      $('runner-grace-alert').classList.add('hidden');
      $('runner-result-wrap').classList.add('hidden');
      $('runner-timer-pill').className = 'timer-pill';

      const isHtml = cfg.quiz.mode === 'html';
      $('runner-structured-wrap').classList.toggle('hidden', isHtml);
      $('runner-html-wrap').classList.toggle('hidden', !isHtml);

      switchView('quiz-runner');

      if (isHtml) {
        $('runner-html-iframe').srcdoc = withDraftBridge(cfg.quiz.htmlContent || '<p style="font-family:sans-serif; padding:24px;">Konten HTML kuis belum tersedia.</p>', APP.runner.answers);
      } else {
        renderRunnerStructured();
      }

      startRunnerCountdown();
    }

    function startRunnerCountdown() {
      const tick = () => {
        if (!APP.runner.active || APP.runner.submitted) return;
        const remaining = APP.runner.expiresAtMs - Date.now();
        const pill = $('runner-timer-pill');
        const text = $('runner-timer-text');

        if (remaining <= 0) {
          text.textContent = '00:00';
          pill.className = 'timer-pill danger';
          if (!APP.runner.graceStarted) {
            APP.runner.graceStarted = true;
            $('runner-grace-alert').classList.remove('hidden');
            // Kunci input & submit otomatis dalam rentang awal grace period 30 detik server
            $$('#runner-q-input-area input, #runner-q-input-area textarea, #runner-q-input-area select').forEach((el) => {
              el.disabled = true;
            });
            APP.runner.graceTimeout = setTimeout(() => {
              submitRunnerQuiz(true);
            }, 1500);
          }
          return;
        }

        text.textContent = formatTimer(remaining);
        if (remaining <= 60 * 1000) pill.className = 'timer-pill danger';
        else if (remaining <= 5 * 60 * 1000) pill.className = 'timer-pill warning';
        else pill.className = 'timer-pill';
      };

      tick();
      APP.runner.timerInterval = setInterval(tick, 1000);
    }

    function isRunnerQuestionAnswered(q, idx) {
      const qKey = q.id || String(idx);
      const ans = APP.runner.answers[qKey];
      if (ans === undefined || ans === null) return false;
      if (typeof ans === 'string') return ans.trim().length > 0;
      if (Array.isArray(ans)) return ans.length > 0;
      if (typeof ans === 'object') return Object.values(ans).some((v) => String(v || '').trim().length > 0);
      return true;
    }

    function renderRunnerStructured() {
      const qs = APP.runner.questions;
      if (qs.length === 0) {
        $('runner-q-prompt').textContent = 'Tidak ada soal yang tersedia pada kuis ini.';
        $('runner-q-input-area').innerHTML = '';
        return;
      }

      const idx = Math.max(0, Math.min(qs.length - 1, APP.runner.currentIndex));
      APP.runner.currentIndex = idx;
      const q = qs[idx];
      const qKey = q.id || String(idx);
      const currentAns = APP.runner.answers[qKey];

      // Progress & Navigation Grid
      let answeredCount = 0;
      const navHtml = qs.map((item, i) => {
        const done = isRunnerQuestionAnswered(item, i);
        if (done) answeredCount += 1;
        return `<button type="button" class="q-nav-pill ${done ? 'answered' : ''} ${i === idx ? 'current' : ''}"
          data-runner-goto="${i}">${i + 1}</button>`;
      }).join('');
      $('runner-q-nav').innerHTML = navHtml;
      $('runner-progress-text').textContent = `${answeredCount} / ${qs.length} terjawab`;
      $('runner-progress-fill').style.width = `${Math.round((answeredCount / qs.length) * 100)}%`;

      $('runner-q-badge').textContent = `Soal ${idx + 1} / ${qs.length}`;
      $('runner-q-type-badge').textContent = QUESTION_TYPE_LABELS[q.type] || q.type || 'PG';
      $('runner-q-points-badge').textContent = `${q.points ?? 10} poin`;
      $('runner-q-prompt').textContent = q.prompt || q.question || '';

      const area = $('runner-q-input-area');
      const disabledAttr = APP.runner.graceStarted ? 'disabled' : '';

      if (q.type === 'multiple_choice') {
        const opts = Array.isArray(q.options) ? q.options : [];
        area.innerHTML = opts.map((opt, oIdx) => {
          const selected = currentAns !== undefined && Number(currentAns) === oIdx;
          return `
            <label class="runner-option ${selected ? 'selected' : ''}">
              <input type="radio" name="runner-mc-${esc(qKey)}" value="${oIdx}" ${selected ? 'checked' : ''} ${disabledAttr}
                data-runner-mc="${esc(qKey)}" />
              <span><strong>${String.fromCharCode(65 + oIdx)}.</strong> ${esc(opt)}</span>
            </label>
          `;
        }).join('');
      } else if (q.type === 'multiple_select') {
        const opts = Array.isArray(q.options) ? q.options : [];
        const picked = Array.isArray(currentAns) ? currentAns.map(Number) : [];
        area.innerHTML = `
          <div class="form-hint" style="margin-bottom:8px;">Pilih satu atau lebih jawaban yang benar.</div>
          ${opts.map((opt, oIdx) => {
            const selected = picked.includes(oIdx);
            return `
              <label class="runner-option ${selected ? 'selected' : ''}">
                <input type="checkbox" value="${oIdx}" ${selected ? 'checked' : ''} ${disabledAttr}
                  data-runner-ms="${esc(qKey)}" />
                <span><strong>${String.fromCharCode(65 + oIdx)}.</strong> ${esc(opt)}</span>
              </label>
            `;
          }).join('')}
        `;
      } else if (q.type === 'short_answer') {
        area.innerHTML = `
          <div class="form-group">
            <label for="runner-short-input">Jawaban Singkat</label>
            <input id="runner-short-input" type="text" class="form-control" placeholder="Ketik jawaban singkat Anda..."
              value="${esc(currentAns || '')}" ${disabledAttr} data-runner-text="${esc(qKey)}" />
          </div>
        `;
      } else if (q.type === 'matching') {
        const pairs = Array.isArray(q.pairs) ? q.pairs : [];
        const rightChoices = Array.isArray(q.rightOptions) && q.rightOptions.length > 0
          ? q.rightOptions
          : [...pairs.map((p) => p.right)].sort();
        const curMap = currentAns && typeof currentAns === 'object' ? currentAns : {};
        area.innerHTML = pairs.map((p, pIdx) => {
          const val = curMap[p.left] || '';
          return `
            <div class="matching-row">
              <div style="font-weight:600;">${pIdx + 1}. ${esc(p.left)}</div>
              <select class="form-control" ${disabledAttr} data-runner-match="${esc(qKey)}" data-match-left="${esc(p.left)}">
                <option value="">-- Pilih pasangan --</option>
                ${rightChoices.map((rc) => `<option value="${esc(rc)}" ${val === rc ? 'selected' : ''}>${esc(rc)}</option>`).join('')}
              </select>
            </div>
          `;
        }).join('');
      } else {
          area.innerHTML = `
          <div class="form-group">
            <label for="runner-short-input">Jawaban Singkat</label>
            <input id="runner-short-input" type="text" class="form-control" placeholder="Ketik jawaban singkat Anda..."
              value="${esc(currentAns || '')}" ${disabledAttr} data-runner-text="${esc(qKey)}" />
          </div>
        `;
      }

      $('btn-runner-prev').disabled = idx === 0;
      const isLast = idx === qs.length - 1;
      $('btn-runner-next').classList.toggle('hidden', isLast);
      $('btn-runner-submit').classList.toggle('hidden', !isLast);
    }

    // Draf jawaban disimpan di perangkat agar muat ulang tidak menghapusnya.
    // Tenggat dari server menandai sesi pengerjaan: tenggat beda berarti draf lama diabaikan.
    function draftKey(kind, id) {
      return `tka-draft:${APP.studentProfile?.studentId || 'tamu'}:${kind}:${id}`;
    }

    function saveDraft(key, deadline, answers) {
      try { localStorage.setItem(key, JSON.stringify({ deadline, answers })); } catch { /* penyimpanan diblokir */ }
    }

    function loadDraft(key, deadline) {
      try {
        const draft = JSON.parse(localStorage.getItem(key));
        return draft?.deadline === deadline ? draft.answers || {} : {};
      } catch { return {}; }
    }

    // Antrean pengumpulan offline disimpan di IndexedDB sampai server mengonfirmasi.
    const ATTEMPT_RECOVERY_DB = 'tka-minova-attempt-recovery';
    let attemptRecoveryDbPromise = null;
    function openAttemptRecoveryDb() {
      if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB tidak tersedia.'));
      if (attemptRecoveryDbPromise) return attemptRecoveryDbPromise;
      attemptRecoveryDbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(ATTEMPT_RECOVERY_DB, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('submissions')) request.result.createObjectStore('submissions', { keyPath: 'submissionId' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Gagal membuka penyimpanan pemulihan.'));
      });
      return attemptRecoveryDbPromise;
    }
    async function putAttemptRecovery(record) {
      const db = await openAttemptRecoveryDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('submissions', 'readwrite');
        tx.objectStore('submissions').put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan antrean.'));
        tx.onabort = () => reject(tx.error || new Error('Penyimpanan antrean dibatalkan.'));
      });
    }
    async function listAttemptRecoveries(studentId) {
      const db = await openAttemptRecoveryDb();
      return new Promise((resolve, reject) => {
        const request = db.transaction('submissions', 'readonly').objectStore('submissions').getAll();
        request.onsuccess = () => resolve((request.result || []).filter((item) => item.studentId === studentId));
        request.onerror = () => reject(request.error || new Error('Gagal membaca antrean.'));
      });
    }
    async function deleteAttemptRecovery(submissionId) {
      const db = await openAttemptRecoveryDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('submissions', 'readwrite');
        tx.objectStore('submissions').delete(submissionId);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('Gagal menghapus antrean.'));
      });
    }
    async function syncPendingLiveRecoveries() {
      if (!navigator.onLine) return;
      let pending = [];
      try { pending = await listAttemptRecoveries('live'); } catch { return; }
      for (const item of pending) {
        try {
          await ApiClient.submitLiveAttempt(item.code, { name: item.name, answer: item.answer, submissionId: item.submissionId });
          await deleteAttemptRecovery(item.submissionId);
          if (APP.liveRunner?.code === item.code) {
            APP.liveRunner.submitted = true;
            if (APP.liveRunner.timerInterval) clearInterval(APP.liveRunner.timerInterval);
            $('live-frame-wrap')?.classList.add('hidden');
            $('live-done-wrap')?.classList.remove('hidden');
            $('live-done-title').textContent = 'Jawaban berhasil disinkronkan';
            $('live-session-iframe').srcdoc = '';
          }
          showToast('Jawaban Live Session berhasil disinkronkan.', 'success');
        } catch { break; }
      }
    }
    let attemptRecoverySyncPromise = null;
    function assessmentRecoveryDraftId(studentId, assessmentId, deadline) {
      return `draft_${String(studentId || '').slice(0, 10)}_${String(assessmentId || '').slice(-16)}_${Number(deadline) || 0}`;
    }

    async function syncPendingAttemptRecoveries() {
      const studentId = APP.studentProfile?.studentId;
      if (!studentId || !navigator.onLine || attemptRecoverySyncPromise) return attemptRecoverySyncPromise;
      attemptRecoverySyncPromise = (async () => {
        let pending = [];
        try { pending = await listAttemptRecoveries(studentId); } catch { return; }
        for (let item of pending) {
          if (item.kind === 'draft') {
            if (item.untimed) continue;
            if (Date.now() <= Number(item.deadline || 0) + 30000 + Number(item.pausedMs || 0)) continue;
            if (pending.some((queued) => queued.kind === 'submission' && queued.draftSubmissionId === item.submissionId)) continue;
            const draftSubmissionId = item.submissionId;
            item = { ...item, kind: 'submission', submissionId: uid('sub'), draftSubmissionId, capturedAt: item.updatedAt || Date.now() };
            try {
              await putAttemptRecovery(item);
              await deleteAttemptRecovery(draftSubmissionId);
            } catch { break; }
          }
          try {
            const result = await ApiClient.submitStudentAssessment(item.assessmentId, item.responses, item.submissionId, true, item.durationSeconds, item.time_spent_ms);
            await deleteAttemptRecovery(item.submissionId);
            if (item.draftSubmissionId) await deleteAttemptRecovery(item.draftSubmissionId);
            if (APP.assessmentRunner?.assessment?.id === item.assessmentId) {
              APP.assessmentRunner.submitted = true;
              APP.assessmentRunner.active = false;
              APP.assessmentRunner.submitting = false;
              $('assessment-runner-content')?.classList.add('hidden');
              $('assessment-runner-result')?.classList.remove('hidden');
              $('assessment-result-score').textContent = result.result?.score ?? '—';
              $('assessment-result-detail').textContent = result.lateRecovery ? 'Jawaban dipulihkan setelah koneksi kembali dan tercatat terlambat.' : 'Jawaban berhasil disinkronkan ke server.';
            }
            showToast('Jawaban tersimpan berhasil disinkronkan.', 'success');
          } catch {
            if (APP.assessmentRunner?.assessment?.id === item.assessmentId) {
              APP.assessmentRunner.submitting = false;
              showToast('Jawaban aman tersimpan di perangkat dan menunggu sinkronisasi.', 'warning', 5000);
            }
            break;
          }
        }
      })().finally(() => { attemptRecoverySyncPromise = null; });
      return attemptRecoverySyncPromise;
    }

    function saveAssessmentDraft(key, deadline, answers, markedDoubt, time_spent_ms) {
      try {
        localStorage.setItem(key, JSON.stringify({ deadline, answers, markedDoubt: Array.isArray(markedDoubt) ? markedDoubt : [], time_spent_ms }));
      } catch { /* penyimpanan lokal mungkin diblokir */ }
    }

    function loadAssessmentDraft(key, deadline) {
      try {
        const draft = JSON.parse(localStorage.getItem(key));
        if (draft?.deadline !== deadline) return { answers: {}, markedDoubt: [] };
        return {
          answers: draft.answers && typeof draft.answers === 'object' && !Array.isArray(draft.answers) ? draft.answers : {},
          markedDoubt: Array.isArray(draft.markedDoubt) ? draft.markedDoubt.filter((id) => typeof id === 'string') : [],
          time_spent_ms: draft.time_spent_ms,
        };
      } catch { return { answers: {}, markedDoubt: [] }; }
    }

    // Draf Live Session menyimpan nama dan batas waktu, sehingga muat ulang tidak memberi waktu tambahan.
    const liveDraftKey = (code) => `tka-draft:live:${code}`;
    function readLiveDraft(code) {
      try {
        const draft = JSON.parse(localStorage.getItem(liveDraftKey(code)));
        return draft?.deadline && draft.answers?.name ? draft : null;
      } catch { return null; }
    }

    function clearDraft(key) {
      try { localStorage.removeItem(key); } catch { /* penyimpanan diblokir */ }
    }

    // Dijalankan DI DALAM bingkai kuis HTML, jadi tidak boleh memakai apa pun di luar fungsi ini.
    // Bingkai terisolasi tidak punya localStorage; isian dititipkan ke halaman induk.
    // shortcut: hanya kolom yang sudah ada saat halaman dimuat; soal yang digambar belakangan memakai window.tkaDraft.
    function htmlDraftBridge(saved) {
      const fields = saved.fields || {};
      let state = saved.state ?? null;
      let initial = [];
      const send = () => parent.postMessage({ type: 'tka-draft', draft: { fields, state } }, '*');
      window.tkaDraft = { load: () => state, save: (value) => { state = value; send(); } };
      const isToggle = (el) => el.type === 'radio' || el.type === 'checkbox';
      const read = (el) => isToggle(el) ? el.checked : el.multiple ? [...el.selectedOptions].map((o) => o.value) : el.value;
      const record = () => {
        if (!initial.length) return;
        initial.forEach(([key, el]) => { if (el.isConnected) fields[key] = read(el); });
        send();
      };
      document.addEventListener('input', record, true);
      document.addEventListener('change', record, true);
      // Setelah 'load', agar penangan milik kuis sudah terpasang saat isian dipulihkan.
      window.addEventListener('load', () => setTimeout(() => {
        const seen = {};
        initial = [...document.querySelectorAll('input,select,textarea')]
          .filter((el) => !/^(password|file|hidden|submit|button|reset|image)$/.test(el.type))
          .map((el) => {
            const base = [el.type, el.name || el.id, isToggle(el) ? el.value : ''].join('|');
            seen[base] = (seen[base] || 0) + 1;
            return [`${base}|${seen[base]}`, el];
          });
        const restore = initial.filter(([key]) => key in fields).map(([key, el]) => [el, fields[key]]);
        restore.forEach(([el, value]) => {
          if (isToggle(el)) {
            // click() juga memicu onclick/onchange milik kuis.
            if (el.checked !== value && (value || el.type === 'checkbox')) el.click();
            return;
          }
          if (JSON.stringify(read(el)) === JSON.stringify(value)) return;
          if (el.multiple) [...el.options].forEach((o) => { o.selected = value.includes(o.value); });
          else el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }, 0));
    }

    function withDraftBridge(html, saved) {
      const script = `<script>(${htmlDraftBridge})(${JSON.stringify(saved).replace(/</g, '\\u003c')})</script>`;
      // Disisipkan setelah <head> atau doctype supaya halaman tidak jatuh ke quirks mode.
      const anchor = /<head(\s[^>]*)?>/i.exec(html) || /<!doctype[^>]*>/i.exec(html);
      const at = anchor ? anchor.index + anchor[0].length : 0;
      return html.slice(0, at) + script + html.slice(at);
    }

    function scheduleRunnerAutosave() {
      saveDraft(APP.runner.draftKey, APP.runner.expiresAtMs, APP.runner.answers);
    }

    async function submitRunnerQuiz(isAutoSubmit = false, extra = {}) {
      if (!APP.runner.active || APP.runner.submitting || APP.runner.submitted) return;
      APP.runner.submitting = true;
      clearRunnerTimers();

      const isHtml = APP.runner.quiz?.mode === 'html';
      const submitBtn = isHtml ? $('btn-runner-html-submit') : $('btn-runner-submit');
      setButtonLoading(submitBtn, true, 'Mengumpulkan...');

      try {
        let payload;
        if (isHtml) {
          const result = extra.result !== undefined ? extra.result : { completed: true };
          payload = { answer: JSON.stringify(result).slice(0, 20000) };
          if (typeof extra.score === 'number' && Number.isFinite(extra.score)) payload.score = extra.score;
        } else {
          const responses = {};
          APP.runner.questions.forEach((q, idx) => {
            const key = q.id || String(idx);
            const ans = APP.runner.answers[key];
            if (ans === undefined || ans === null) return;
            if (q.type === 'multiple_choice') {
              const picked = q.optionIds?.[Number(ans)];
              if (picked) responses[key] = picked;
            } else if (q.type === 'multiple_select') {
              const picked = (Array.isArray(ans) ? ans : [])
                .map((i) => q.optionIds?.[Number(i)])
                .filter(Boolean);
              if (picked.length) responses[key] = picked;
            } else {
              const text = String(ans).trim();
              if (text) responses[key] = text;
            }
          });
          payload = { responses };
        }

        const res = APP.runner.source === 'token'
          ? await ApiClient.submitQuizByToken(APP.runner.tokenValue, payload)
          : await ApiClient.submitStudentQuiz(APP.runner.quiz.id, payload);

        APP.runner.submitted = true;
        APP.runner.active = false;
        clearDraft(APP.runner.draftKey);
        showRunnerResult(res, isAutoSubmit);
        showToast(isAutoSubmit ? 'Waktu habis! Jawaban dikumpulkan otomatis.' : 'Kuis berhasil dikumpulkan.', 'success');
      } catch (err) {
        APP.runner.submitting = false;
        showToast(`Gagal mengumpulkan kuis: ${err.message}`, 'error', 5000);
      } finally {
        setButtonLoading(submitBtn, false);
      }
    }

    function showRunnerResult(res, isAutoSubmit) {
      $('runner-structured-wrap').classList.add('hidden');
      $('runner-html-wrap').classList.add('hidden');
      $('runner-html-iframe').srcdoc = '';
      $('runner-grace-alert').classList.add('hidden');
      $('runner-result-wrap').classList.remove('hidden');

      const attempt = res?.attempt || res?.result || res?.data || {};
      const hasScore = typeof attempt.score === 'number';
      const isHtml = APP.runner.quiz?.mode === 'html';

      $('runner-result-score').textContent = hasScore ? attempt.score : '—';
      $('runner-result-title').textContent = isAutoSubmit ? 'Kuis Dikumpulkan Otomatis' : 'Jawaban Berhasil Dikumpulkan';
      $('runner-result-desc').textContent = hasScore
        ? 'Terima kasih telah menyelesaikan kuis. Nilai Anda telah tercatat di sistem.'
        : 'Jawaban Anda telah tersimpan. Nilai akan diumumkan guru setelah diperiksa.';

      const badges = [];
      if (isAutoSubmit) badges.push('<span class="badge badge-warning">Auto-Submit Waktu Habis</span>');
      if (hasScore) badges.push('<span class="badge badge-success">Dinilai Otomatis</span>');
      else if (isHtml) badges.push('<span class="badge badge-info">Menunggu Pemeriksaan Guru</span>');
      $('runner-result-badges').innerHTML = badges.join(' ');
    }

    function exitQuizRunner() {
      const doExit = async () => {
        clearRunnerTimers();
        APP.runner.active = false;
        $('runner-html-iframe').srcdoc = '';
        if (APP.role === 'student') {
          switchView('student');
          await loadStudentPortal();
        } else {
          APP.role = null;
          switchView('auth');
        }
      };

      if (APP.runner.active && !APP.runner.submitted) {
        confirmAction(
          'Tutup Halaman Kuis?',
          'Waktu ujian tetap berjalan di server. Anda yakin ingin keluar sebelum mengumpulkan jawaban?',
          doExit,
          'Ya, Tutup'
        );
      } else {
        doExit();
      }
    }

    /* =========================================================
       18. LIVE SESSION RUNNER PESERTA (KUIS HTML, KODE 6 DIGIT)
       ========================================================= */
    async function startLiveJoinFlow(code, name) {
      try {
        const session = await ApiClient.getLiveSession(code);
        APP.role = 'live_guest';
        APP.liveRunner = {
          active: true,
          code: session.code || code,
          title: session.title || 'Live Session',
          duration: Number(session.duration) || 30,
          html: session.html || '',
          name: (name || '').trim(),
          started: false,
          submitted: false,
          deadline: 0,
          startedAt: 0,
          timerInterval: null,
          lastResult: null
        };
        $('live-runner-code').textContent = APP.liveRunner.code;
        $('live-runner-title').textContent = APP.liveRunner.title;
        $('live-runner-status-badge').textContent = 'SIAP';
        $('live-runner-status-badge').className = 'badge badge-gold';
        $('live-join-name').value = APP.liveRunner.name || readLiveDraft(APP.liveRunner.code)?.answers.name || '';
        $('live-join-form-wrap').classList.remove('hidden');
        $('live-frame-wrap').classList.add('hidden');
        $('live-done-wrap').classList.add('hidden');
        switchView('live-runner');
      } catch (err) {
        showToast(`Sesi Live tidak ditemukan: ${err.message}`, 'error');
        switchView('auth');
      }
    }

    function startLiveFrame() {
      const r = APP.liveRunner;
      if (!r?.active || !r.html) return;
      const name = ($('live-join-name').value || r.name || '').trim();
      if (!name) { showToast('Masukkan nama lengkap Anda.', 'warning'); return; }
      r.name = name;
      r.started = true;
      syncPendingLiveRecoveries();
      r.startedAt = Date.now();
      const saved = readLiveDraft(r.code);
      const resume = saved?.answers.name === name ? saved : null;
      r.deadline = resume ? resume.deadline : r.startedAt + r.duration * 60 * 1000;
      r.sheet = resume?.answers.sheet || {};
      saveDraft(liveDraftKey(r.code), r.deadline, { name, sheet: r.sheet });
      $('live-join-form-wrap').classList.add('hidden');
      $('live-frame-wrap').classList.remove('hidden');
      $('live-runner-status-badge').textContent = 'BERLANGSUNG';
      $('live-runner-status-badge').className = 'badge badge-success';
      $('live-runner-name-label').textContent = name;
      $('live-session-iframe').srcdoc = withDraftBridge(r.html, r.sheet);
      startLiveTimer();
    }

    function startLiveTimer() {
      const r = APP.liveRunner;
      if (r.timerInterval) clearInterval(r.timerInterval);
      const tick = () => {
        if (!r.active || r.submitted) return;
        const left = r.deadline - Date.now();
        $('live-join-timer').textContent = formatTimer(Math.max(0, left));
        if (left <= 0) {
          clearInterval(r.timerInterval);
          r.timerInterval = null;
          submitLiveAttempt(true);
        }
      };
      tick();
      r.timerInterval = setInterval(tick, 1000);
    }

    async function submitLiveAttempt(auto = false) {
      const r = APP.liveRunner;
      if (!r?.active || r.submitted) return;
      const btn = $('btn-live-submit');
      setButtonLoading(btn, true, 'Mengirim...');
      const submissionId = r.pendingSubmissionId || uid('live');
      r.pendingSubmissionId = submissionId;
      const payload = { completed: true, submittedAt: new Date().toISOString(), result: r.lastResult ?? r.sheet ?? null };
      const answer = JSON.stringify(payload).slice(0, 20000);
      try {
        await putAttemptRecovery({ kind: 'live', studentId: 'live', submissionId, code: r.code, name: r.name, answer, capturedAt: Date.now() });
        await ApiClient.submitLiveAttempt(r.code, { name: r.name, answer, submissionId });
        await deleteAttemptRecovery(submissionId);
        r.submitted = true;
        clearDraft(liveDraftKey(r.code));
        if (r.timerInterval) { clearInterval(r.timerInterval); r.timerInterval = null; }
        $('live-runner-status-badge').textContent = 'SELESAI';
        $('live-runner-status-badge').className = 'badge badge-muted';
        $('live-frame-wrap').classList.add('hidden');
        $('live-done-wrap').classList.remove('hidden');
        $('live-done-title').textContent = auto ? 'Waktu Habis — Jawaban Terkirim' : 'Jawaban Terkirim';
        $('live-session-iframe').srcdoc = '';
        showToast(auto ? 'Waktu habis. Jawaban dikirim otomatis.' : 'Jawaban berhasil dikirim.', 'success');
      } catch (err) {
        showToast('Jawaban Live Session tersimpan di perangkat dan menunggu sinkronisasi saat koneksi kembali.', 'warning', 6500);
      } finally {
        setButtonLoading(btn, false);
      }
    }

    function leaveLiveRunner() {
      const r = APP.liveRunner;
      if (r?.timerInterval) clearInterval(r.timerInterval);
      const frame = $('live-session-iframe');
      if (frame) frame.srcdoc = '';
      APP.liveRunner = { active: false };
      APP.role = null;
      switchView('auth');
    }


    function renderAssessmentAccessTokenStatus(access) {
      const status = $('assessment-access-token-status');
      const active = Boolean(access?.active);
      const configured = Boolean(access?.configured);
      status.className = active ? 'alert alert-success' : configured ? 'alert alert-warning' : 'alert alert-info';
      status.textContent = active
        ? (access?.token ? 'Token Try Out aktif. Tekan ikon mata untuk melihat token dan gunakan Salin bila diperlukan.' : 'Token Try Out aktif, tetapi dibuat sebelum fitur pemulihan token. Tetapkan token baru agar dapat dilihat kembali.')
        : configured ? 'Token sebelumnya nonaktif. Riwayat token tetap tersedia di bawah.' : 'Belum ada token untuk Try Out ini.';
      $('btn-disable-assessment-access-token').disabled = !active;

      const issued = $('assessment-access-token-issued');
      const value = $('assessment-access-token-value');
      const history = $('assessment-access-token-history');
      if (access?.token) {
        value.value = access.token;
        value.type = 'password';
        $('assessment-access-token-eye').innerHTML = ICONS.eye;
        $('assessment-access-token-eye').setAttribute('aria-label', 'Lihat token aktif');
        $('assessment-access-token-eye').setAttribute('title', 'Lihat token');
        issued.classList.remove('hidden');
        $('assessment-access-token-issued-title').textContent = active ? 'Token aktif' : 'Token terakhir (nonaktif)';
      } else {
        value.value = '';
        issued.classList.add('hidden');
      }

      const entries = Array.isArray(access?.history) ? access.history : [];
      history.innerHTML = entries.length ? entries.map((entry, index) => {
        const inputId = 'assessment-access-token-history-' + index;
        return `<div class="assessment-token-history-row">
          <div class="assessment-token-history-meta"><strong>Token sebelumnya</strong><span>${esc(entry.createdAt ? formatDateTimeID(new Date(entry.createdAt).toISOString()) : '-')} · Diganti ${esc(entry.replacedAt ? formatDateTimeID(new Date(entry.replacedAt).toISOString()) : '-')}</span></div>
          ${entry.token ? `<div class="password-wrapper assessment-token-history-value"><input id="${inputId}" class="form-control mono" type="password" value="${esc(entry.token)}" readonly aria-label="Token Try Out sebelumnya" /><button type="button" class="eye-toggle-btn" data-toggle-password="${inputId}" aria-label="Lihat token sebelumnya" title="Lihat token">${ICONS.eye}</button></div><button type="button" class="btn btn-outline btn-xs" data-copy-assessment-history="${esc(entry.token)}">Salin</button>` : '<span class="badge badge-muted">Token lama tidak dapat dipulihkan</span>'}
        </div>`;
      }).join('') : '<p class="form-hint">Belum ada riwayat penggantian token.</p>';
    }

    async function openAssessmentAccessTokenModal(id, title) {
      APP.assessmentTokenManager = { assessmentId: id, title: title || 'Try Out' };
      $('assessment-access-token-title').textContent = `Token Try Out — ${title || 'Asesmen'}`;
      $('assessment-access-token-input').value = '';
      $('assessment-access-token-issued').classList.add('hidden');
      $('assessment-access-token-value').value = '';
      $('assessment-access-token-history').innerHTML = '<p class="form-hint">Memuat riwayat token...</p>';
      $('assessment-access-token-status').textContent = 'Memuat status token...';
      $('assessment-access-token-status').className = 'alert alert-info';
      $('btn-disable-assessment-access-token').disabled = true;
      openModal('modal-assessment-access-token');
      try {
        const response = await ApiClient.getAssessmentAccessToken(id);
        renderAssessmentAccessTokenStatus(response.accessToken);
      } catch (err) {
        $('assessment-access-token-status').className = 'alert alert-danger';
        $('assessment-access-token-status').textContent = `Gagal memuat status token: ${err.message}`;
      }
    }

    async function saveAssessmentAccessToken(tokenOrGenerate) {
      const id = APP.assessmentTokenManager.assessmentId;
      if (!id) return;
      try {
        const payload = tokenOrGenerate === true ? { generate: true } : { token: tokenOrGenerate };
        const response = await ApiClient.setAssessmentAccessToken(id, payload);
        renderAssessmentAccessTokenStatus(response.accessToken);
        $('assessment-access-token-input').value = '';
        if (APP.role === 'teacher') await loadTeacherPortal();
        else await loadAdminAssessments();
        showToast('Token Try Out berhasil disimpan.', 'success');
      } catch (err) {
        showToast(`Gagal menyimpan token: ${err.message}`, 'error');
      }
    }

    async function disableAssessmentAccessToken() {
      const id = APP.assessmentTokenManager.assessmentId;
      if (!id || !window.confirm('Nonaktifkan token Try Out ini? Murid baru tidak dapat memulai pengerjaan. Attempt yang sudah dimulai tetap dapat dilanjutkan.')) return;
      try {
        const response = await ApiClient.setAssessmentAccessToken(id, { active: false });
        renderAssessmentAccessTokenStatus(response.accessToken);
        $('assessment-access-token-issued').classList.add('hidden');
        if (APP.role === 'teacher') await loadTeacherPortal();
        else await loadAdminAssessments();
        showToast('Token Try Out dinonaktifkan.', 'success');
      } catch (err) {
        showToast(`Gagal menonaktifkan token: ${err.message}`, 'error');
      }
    }

    async function loadAdminAssessments() {
      const grid = $('admin-assessments-grid'), empty = $('admin-assessments-empty');
      try {
        const all = (await ApiClient.listHtmlAssessments()).assessments || [];
        APP.adminAssessments = all.filter((item) => ['PRACTICE', 'EXAM', 'MATERIAL'].includes(item.contentType));
        const fClass = $('quiz-filter-class')?.value || 'all';
        const fType = $('quiz-filter-mode')?.value || 'all';
        const fStatus = $('quiz-filter-status')?.value || 'all';
        const fSearch = ($('quiz-filter-search')?.value || '').trim().toLowerCase();
        const list = APP.adminAssessments.filter((item) => {
          if (fClass !== 'all' && item.classId !== fClass) return false;
          if (fType !== 'all' && (item.programKind || item.contentType) !== fType) return false;
          if (fStatus !== 'all' && item.status !== fStatus) return false;
          const text = (item.title + ' ' + item.className + ' ' + item.subject).toLowerCase();
          return !fSearch || text.includes(fSearch);
        });
        const badges = { published: ['badge-success', 'Terbit'], archived: ['badge-muted', 'Arsip'], draft: ['badge-warning', 'Draf'] };
        grid.innerHTML = list.sort((a, b) => b.createdAt - a.createdAt).map((item) => {
          const [tone, label] = badges[item.status] || badges.draft;
          const material = item.contentType === 'MATERIAL';
          const data = `data-id="${esc(item.id)}" data-title="${esc(item.title)}"`;
          const type = assessmentContentTypeLabel(item.contentType, item.programKind);
          const button = (tone, action, text, style = '') => `<button class="btn ${tone} btn-xs" data-action="${action}" ${data}${style}>${text}</button>`;
          return `
        <article class="quiz-card ${item.status === 'published' ? '' : 'draft'}">
          <div style="display:flex; justify-content:space-between; align-items:start; gap:8px;">
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              <span class="badge badge-primary">Asesmen</span>
              <span class="badge ${tone}">${label}</span>
              <span class="badge badge-info">${type}</span>
            </div>
            <span class="mono" style="font-size:11px; color:var(--text-muted);" title="${esc(item.id)}">${esc(item.id.replace('asm_', '').slice(0, 8))}…</span>
          </div>
          <div class="quiz-card-title">${esc(item.title)}</div>
          <div class="quiz-card-meta">
            <span><strong>Kelas:</strong> ${esc(item.className || '-')}</span>
            <span><strong>Mapel:</strong> ${item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'}</span>
            ${material ? '' : `<span><strong>Soal:</strong> ${esc(item.questionCount)} butir</span>`}
            <span><strong>Dibuat:</strong> ${esc(new Date(item.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))}</span>
          </div>
          <div class="quiz-card-actions">
            ${material ? button('btn-soft', 'material', 'Lihat isi')
    : button('btn-soft', 'preview', 'Pratinjau + Kunci') + (item.programKind ? '' : button('btn-outline', 'results', 'Lihat hasil'))}
            ${item.contentType === 'EXAM' && item.status !== 'archived' ? button('btn-soft', 'access-token', item.accessTokenActive ? 'Kelola Token' : 'Atur Token Try Out') : ''}
            ${item.status === 'archived' ? '' : item.status === 'published' ? button('btn-outline', 'unpublish', 'Tarik terbit') : button('btn-primary', 'publish', 'Terbitkan')}
            ${item.status === 'archived' ? '' : button('btn-outline', 'edit', 'Edit')}
            ${button('btn-danger', 'delete', item.status === 'archived' ? 'Hapus Permanen' : 'Hapus', ' style="margin-left:auto;"')}
          </div>
        </article>`;
        }).join('');
        empty.textContent = 'Tidak ada Asesmen MINOVA yang sesuai dengan filter.';
        empty.classList.toggle('hidden', list.length > 0);
        const stat = $('stat-quizzes');
        if (stat) stat.textContent = APP.adminAssessments.filter((item) => item.status === 'published' && item.contentType !== 'MATERIAL').length;
      } catch (err) {
        grid.innerHTML = '';
        empty.textContent = `Gagal memuat Asesmen TKA: ${err.message}`;
        empty.classList.remove('hidden');
        const stat = $('stat-quizzes');
        if (stat) stat.textContent = '—';
      }
    }

    function openAssessmentEdit(id) {
      const item = APP.adminAssessments.find((entry) => entry.id === id);
      if (!item) return;
      const material = item.contentType === 'MATERIAL';
      $('form-assessment-edit').dataset.id = id;
      $('assessment-edit-title').value = item.title || '';
      $('assessment-edit-duration').value = item.durationMinutes || '';
      $('assessment-edit-minimum-access').value = String(item.minimumAccessMinutes || 0);
      $('assessment-edit-minimum-access-group').classList.toggle('hidden', !material);
      $('assessment-edit-duration').required = !material;
      const prereqWrap = $('assessment-edit-prerequisites');
      const selectedPrereqs = new Set(item.prerequisiteMaterialIds || []);
      const eligible = (APP.adminAssessments || []).filter((entry) => entry.contentType === 'MATERIAL' && entry.status === 'published' && entry.classId === item.classId && entry.subject === item.subject);
      prereqWrap.innerHTML = eligible.length ? eligible.map((entry) => '<label class="check-label" style="display:flex;gap:8px;margin:6px 0;"><input type="checkbox" value="' + esc(entry.id) + '" ' + (selectedPrereqs.has(entry.id) ? 'checked' : '') + '><span>' + esc(entry.title) + '</span></label>').join('') : '<div class="form-hint">Belum ada materi terbit pada kelas dan mata pelajaran ini.</div>';
      $('assessment-edit-prerequisites-group').classList.toggle('hidden', material);
      $('assessment-edit-duration-group').classList.toggle('hidden', material);
      $('assessment-edit-hint').textContent = item.contentType === 'EXAM'
        ? 'Durasi Ujian terkunci begitu ada murid yang mengerjakan.'
        : material ? '' : 'Durasi baru berlaku untuk pengerjaan berikutnya.';
      openModal('modal-assessment-edit');
    }

    async function saveAssessmentEdit(event) {
      event.preventDefault();
      const form = event.target, button = form.querySelector('button[type="submit"]');
      setButtonLoading(button, true, 'Menyimpan...');
      try {
        await ApiClient.updateAssessment(form.dataset.id, {
          title: $('assessment-edit-title').value, durationMinutes: $('assessment-edit-duration').value,
          minimumAccessMinutes: $('assessment-edit-minimum-access').value,
          prerequisiteMaterialIds: Array.from($('assessment-edit-prerequisites').querySelectorAll('input[type="checkbox"]:checked')).map((input) => input.value),
        });
        closeModal('modal-assessment-edit');
        showToast('Perubahan disimpan.', 'success');
        await loadAdminAssessments();
      } catch (err) { showToast(err.message, 'error', 5000); }
      finally { setButtonLoading(button, false); }
    }

    async function handleAdminAssessmentClick(e) {
      const button = e.target.closest('[data-action]');
      if (!button) return;
      const { action, id, title } = button.dataset;
      if (action === 'preview') return previewSavedAssessment(id, 'admin');
      if (action === 'material') return openMaterial('admin', id);
      if (action === 'edit') return openAssessmentEdit(id);
      if (action === 'access-token') return openAssessmentAccessTokenModal(id, title);
      if (action === 'results') {
        if (switchAdminSection('quizzes') === false) return;
        APP.assessmentResultsCurrent = { assessment: { id } };
        const panel = $('admin-assessment-results-panel');
        panel.classList.remove('hidden');
        await initAssessmentResultsSection();
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (action === 'delete' && APP.adminAssessments?.find((item) => item.id === id)?.status === 'archived') {
        openArchiveDelete(id, title);
        return;
      }
      if (action === 'delete' && !window.confirm(`Hapus "${title}"?\n\nJika sudah ada nilai murid, asesmen diarsipkan (hanya admin yang bisa melihat). Jika belum ada nilai, dihapus permanen, dan jawaban murid yang masih mengerjakan tidak bisa dikirim.`)) return;
      button.disabled = true;
      try {
        if (action === 'delete') {
          const result = await ApiClient.deleteAssessment(id);
          showToast(result.archived ? 'Sudah ada nilai murid, jadi asesmen diarsipkan.' : 'Asesmen dihapus.', 'success', 4000);
        } else {
          await ApiClient.setAssessmentPublished(id, action === 'publish');
          showToast(action === 'publish' ? 'Asesmen diterbitkan.' : 'Asesmen ditarik dari portal murid.', 'success');
        }
      } catch (err) { showToast(err.message, 'error'); }
      await loadAdminAssessments();
    }

    // Pengelola sandi kadang mengisi nama pengguna ke kolom pencarian. Kolom baru bisa diisi
    // setelah disentuh, dan isian yang datang tanpa fokus pengguna dibuang.
    function guardSearchInput(input) {
      const unlock = () => { input.readOnly = false; };
      input.readOnly = true;
      input.addEventListener('pointerdown', unlock);
      input.addEventListener('focus', unlock);
      input.addEventListener('blur', () => { input.readOnly = true; });
      input.addEventListener('input', () => { if (document.activeElement !== input) input.value = ''; });
    }

    function openArchiveDelete(id, title) {
      $('form-assessment-purge').reset();
      $('form-assessment-purge').dataset.id = id;
      $('assessment-purge-title').textContent = title;
      $('assessment-purge-submit').disabled = true;
      openModal('modal-assessment-purge');
      $('assessment-purge-word').focus();
    }

    async function submitArchiveDelete(event) {
      event.preventDefault();
      const word = $('assessment-purge-word').value.trim();
      if (word !== 'SETUJU') return;
      $('assessment-purge-submit').disabled = true;
      try {
        await ApiClient.deleteAssessment($('form-assessment-purge').dataset.id, word);
        closeModal('modal-assessment-purge');
        if (APP.assessmentResultsCurrent?.assessment?.id === $('form-assessment-purge').dataset.id) {
          APP.assessmentResultsCurrent = null;
          $('admin-assessment-results-panel').classList.add('hidden');
        }
        showToast('Arsip dan nilainya sudah dihapus permanen.', 'success', 4000);
      } catch (err) {
        $('assessment-purge-submit').disabled = false;
        showToast(err.message, 'error');
      }
      await loadAdminAssessments();
    }

    async function initAssessmentResultsSection() {
      const select = $('assessment-results-select');
      if (!select) return;
      select.innerHTML = '<option value="">Memuat daftar asesmen...</option>';
      $('assessment-results-summary').innerHTML = '';
      $('assessment-results-participants').innerHTML = '';
      $('assessment-results-items').innerHTML = '';
      try {
        const response = await ApiClient.listHtmlAssessments();
        APP.assessmentResultsList = response.assessments || [];
        const options = APP.assessmentResultsList.filter((item) => item.contentType !== 'MATERIAL');
        select.innerHTML = '<option value="">-- Pilih asesmen --</option>' + options.map((item) =>
          `<option value="${esc(item.id)}">${esc(item.title)} — ${esc(item.className || '')} (${esc({ published: 'Terbit', archived: 'Arsip' }[item.status] || 'Draf')})</option>`).join('');
        if (!options.length) {
          $('assessment-results-empty').textContent = 'Belum ada asesmen latihan atau ujian yang diimpor.';
          $('assessment-results-empty').classList.remove('hidden');
          return;
        }
        $('assessment-results-empty').classList.add('hidden');
        const preferred = APP.assessmentResultsCurrent?.assessment?.id;
        if (preferred && options.some((item) => item.id === preferred)) select.value = preferred;
        else select.value = options[0].id;
        await loadAssessmentResults(select.value);
      } catch (err) {
        select.innerHTML = '<option value="">Gagal memuat asesmen</option>';
        $('assessment-results-empty').textContent = `Gagal memuat daftar asesmen: ${err.message}`;
        $('assessment-results-empty').classList.remove('hidden');
      }
    }

    async function loadAssessmentResults(id) {
      if (!id) return;
      const summary = $('assessment-results-summary');
      summary.innerHTML = '<div class="alert alert-info">Memuat hasil dan analisis...</div>';
      $('assessment-results-empty').classList.add('hidden');
      try {
        APP.assessmentResultsCurrent = await ApiClient.getHtmlAssessmentResults(id);
        renderAssessmentResults();
      } catch (err) {
        summary.innerHTML = '';
        $('assessment-results-empty').textContent = `Gagal memuat hasil asesmen: ${err.message}`;
        $('assessment-results-empty').classList.remove('hidden');
      }
    }

    function assessmentResponseLabel(question, result) {
      if (!result || result.response === null || result.response === undefined) return 'Belum menjawab';
      if (question.type === 'MCQ') return assessmentChoiceLabel(question.options.find((item) => item.id === result.response)) || String(result.response);
      if (question.type === 'MCMA') {
        const ids = Array.isArray(result.response) ? result.response : [];
        return ids.length ? ids.map((id) => assessmentChoiceLabel(question.options.find((item) => item.id === id)) || id).join('; ') : 'Tidak memilih';
      }
      if (question.type === 'CATEGORY') {
        const pairs = Object.entries(result.response || {});
        return pairs.length ? pairs.map(([sid, cid]) => {
          const statement = question.statements.find((item) => item.id === sid);
          const category = question.categories.find((item) => item.id === cid);
          return `${assessmentChoiceLabel(statement) || sid}: ${category?.label || cid}`;
        }).join(' | ') : 'Belum mengisi kategori';
      }
      return '—';
    }

    const assessmentChoiceLabel = (choice) => choice?.text?.trim() || choice?.media?.alt || '';

    function assessmentAnswerKeyLabel(question) {
      if (question.type === 'MCQ') return assessmentChoiceLabel(question.options.find((item) => item.id === question.answer?.[0])) || '—';
      if (question.type === 'MCMA') return (question.answer || []).map((id) => assessmentChoiceLabel(question.options.find((item) => item.id === id)) || id).join('; ');
      if (question.type === 'CATEGORY') return (question.statements || []).map((statement) => {
        const category = question.categories.find((item) => item.id === statement.answer);
        return `${assessmentChoiceLabel(statement)}: ${category?.label || statement.answer}`;
      }).join(' | ');
      return '—';
    }

    function renderAssessmentResults() {
      const current = APP.assessmentResultsCurrent;
      if (!current?.analysis) return;
      const { assessment, analysis } = current;
      const s = analysis.summary;
      $('assessment-results-summary').innerHTML = [
        ['Peserta terdaftar', s.total], ['Sudah mengumpulkan', s.submitted],
        ['Belum mengumpulkan', s.notSubmitted], ['Partisipasi', `${s.participationRate}%`],
        ['Rata-rata nilai', s.averageScore === null ? '—' : s.averageScore],
        ['Nilai tertinggi', s.highestScore === null ? '—' : s.highestScore],
      ].map(([label, value]) => `<div class="card stat-card"><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div></div>`).join('');

      $('assessment-results-meta').textContent = `${assessment.title} • ${assessment.className || 'Kelas'} • ${assessment.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'} • ${assessment.questionCount} soal`;
      $('assessment-results-participants').innerHTML = analysis.participants.map((person) => {
        const status = person.status === 'submitted' ? 'Sudah mengumpulkan' : person.status === 'in_progress' ? 'Sedang mengerjakan' : 'Belum mulai';
        const detail = person.status === 'submitted' ? `
          <details class="assessment-result-detail">
            <summary>Lihat rincian jawaban</summary>
            <div class="table-wrap"><table><thead><tr><th>No.</th><th>Pertanyaan</th><th>Jawaban murid</th><th>Kunci</th><th>Hasil</th></tr></thead><tbody>
            ${analysis.questions.map((q, index) => {
              const result = person.responses?.[q.id];
              return `<tr><td>${index + 1}</td><td>${esc(q.prompt)}</td><td>${esc(assessmentResponseLabel(q, result))}</td><td>${esc(assessmentAnswerKeyLabel(q))}</td><td>${result?.correct ? '<span class="badge badge-success">Benar</span>' : '<span class="badge badge-danger">Belum tepat</span>'} (${Number(result?.score) || 0}/${q.points})</td></tr>`;
            }).join('')}
            </tbody></table></div>
          </details>` : '';
        return `<tr><td>${esc(person.number ?? '—')}</td><td>${esc(person.name)}</td><td>${esc(status)}${person.lateRecovery ? '<div class="item-sub">Pemulihan offline · terlambat</div>' : ''}${person.leaveCount ? `<div class="item-sub">Keluar halaman ${esc(person.leaveCount)}×</div>` : ''}</td><td>${person.score === null ? '—' : esc(person.score)}<div class="item-sub">${esc(scoreHistory(person.history))}</div>${durationNote(person.durations)}</td><td>${person.submittedAt ? esc(new Date(person.submittedAt).toLocaleString('id-ID')) : '—'}</td></tr><tr><td colspan="5">${detail}</td></tr>`;
      }).join('');
      $('assessment-results-items').innerHTML = analysis.questions.map((q, index) => {
        const rate = q.facilityIndex === null ? 'Belum ada data' : `${q.facilityIndex}%`;
        const difficulty = q.facilityIndex === null ? 'Belum dianalisis' : q.facilityIndex >= 70 ? 'Mudah' : q.facilityIndex >= 40 ? 'Sedang' : 'Sulit';
        return `<tr><td>${index + 1}</td><td>${esc(q.prompt)}</td><td>${esc(q.indicator || '—')}</td><td>${esc(q.cognitiveLevel || '—')}</td><td>${q.correctCount}/${analysis.summary.submitted}</td><td>${esc(rate)}</td><td>${esc(difficulty)}</td><td>${esc(assessmentAnswerKeyLabel(q))}</td></tr>`;
      }).join('');
      $('assessment-results-empty').classList.toggle('hidden', analysis.participants.length > 0);
      $('assessment-results-analytics').innerHTML = assessmentAnalyticsHtml(analysis);
    }

    function assessmentAnalyticsHtml(analysis) {
      if (!analysis.summary.submitted) return '<p class="form-hint">Distribusi jawaban muncul setelah ada murid yang mengumpulkan.</p>';
      const pct = (value) => value === null || value === undefined ? '—' : `${value}%`;
      const cell = (stat) => `${esc(stat.count)} (${esc(pct(stat.percentage))})`;
      const table = (head, rows) => `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
      const title = (text) => `<h3 style="font-size:15px; margin:22px 0 10px;">${text}</h3>`;
      const groupTable = (label, groups) => table([label, 'Jumlah soal', 'Penguasaan', 'Zona'], (groups || []).map((g) =>
        `<tr><td>${esc(g.key || '—')}</td><td>${esc(g.questionCount)}</td><td>${esc(pct(g.percentage))}</td><td>${window.Recap.masteryZoneBadge(g.zone)}</td></tr>`).join(''));
      const choice = (item) => esc(item.text) + (item.media
        ? assessmentMediaHtml(item.media) + `<small class="assessment-media-alt">${esc(item.media.alt)}</small>` : '');
      const items = analysis.questions.map((q, index) => {
        let body = '';
        if (q.optionStats) {
          body = table(['Opsi', 'Dipilih', 'Status'], q.optionStats.map((o) =>
            `<tr><td>${choice(o)}</td><td>${cell(o)}</td><td>${o.isKey ? '<strong>Kunci</strong>' : 'Pengecoh'}</td></tr>`).join(''));
        } else if (q.statementStats) {
          body = table(['Pernyataan', ...q.categories.map((c) => c.label), 'Kosong'], q.statementStats.map((s) =>
            `<tr><td>${choice(s)}</td>${s.categories.map((c) => `<td>${c.isKey ? '✓ ' : ''}${cell(c)}</td>`).join('')}<td>${cell(s.unanswered)}</td></tr>`).join(''));
        }
        const timing = q.timing?.samples
          ? `<p class="form-hint">Rata-rata ${formatTimer(q.timing.averageMs)} · ${esc(q.timing.overThresholdCount)}/${esc(q.timing.samples)} murid lebih dari 2 menit 30 detik.</p>`
          : '<p class="form-hint">Durasi butir belum tercatat.</p>';
        return `<details class="assessment-result-detail"><summary>Soal ${index + 1} (${esc(q.type)}): ${esc(q.prompt)}</summary>${timing}${body}</details>`;
      }).join('');
      return title('Penguasaan per Level Kognitif') + groupTable('Level', analysis.byCognitiveLevel)
        + title('Penguasaan per Sub-elemen / Indikator')
        + (analysis.summary.smallSample ? '<p class="alert alert-warning">Kurang dari 10 murid telah mengumpulkan. Gunakan zona sebagai indikasi awal.</p>' : '')
        + '<p class="form-hint">Hijau ≥ 80%, Kuning 50% hingga di bawah 80%, Merah &lt; 50%.</p>'
        + groupTable('Indikator', analysis.byIndicator)
        + title('Distribusi Jawaban per Butir') + '<p class="form-hint">Tanda ✓ pada tabel kategori menunjukkan kunci.</p>' + items;
    }


    function renderTeacherAssignmentCheckboxes(container, selected = []) {
      const selectedKeys = new Set(selected.map((item) => `${item.classId}:${String(item.subject || '').toUpperCase()}`));
      container.innerHTML = APP.data.classes.length ? APP.data.classes.map((klass) => {
        const indChecked = selectedKeys.has(`${klass.id}:IND`) ? ' checked' : '';
        const matChecked = selectedKeys.has(`${klass.id}:MAT`) ? ' checked' : '';
        return `
          <div class="teacher-assignment-class">
            <strong>${esc(klass.name)}</strong>
            <label><input type="checkbox" data-teacher-class="${esc(klass.id)}" data-teacher-subject="IND"${indChecked}> Bahasa Indonesia</label>
            <label><input type="checkbox" data-teacher-class="${esc(klass.id)}" data-teacher-subject="MAT"${matChecked}> Matematika</label>
          </div>`;
      }).join('') : '<p class="form-hint">Buat kelas terlebih dahulu sebelum menambahkan guru.</p>';
    }
    async function initTeacherManagementSection() {
      renderTeacherAssignmentCheckboxes($('teacher-assignment-options'));
      try { const response = await ApiClient.listTeachers(); APP.teachers = response.teachers || []; renderTeacherAccounts(); }
      catch (err) { showToast(`Gagal memuat akun guru: ${err.message}`, 'error'); }
    }
    function renderTeacherAccounts() {
      $('teacher-accounts-body').innerHTML = APP.teachers.map((teacher) => {
        const assignments = (teacher.assignments || []).map((item) => {
          const klass = APP.data.classes.find((c) => c.id === item.classId);
          return `${esc(klass?.name || item.classId)} (${item.subject === 'MAT' ? 'MAT' : 'IND'})`;
        }).join('<br>') || '—';
        const statusTitle = teacher.active ? 'Klik untuk menonaktifkan akun' : 'Klik untuk mengaktifkan akun';
        const statusBadge = `<button type="button" class="badge ${teacher.active ? 'badge-success' : 'badge-danger'} teacher-status-toggle" data-teacher-toggle="${esc(teacher.id)}" data-active="${teacher.active ? 'true' : 'false'}" title="${statusTitle}">${teacher.active ? 'Aktif' : 'Nonaktif'}</button>`;
        return `<tr>
          <td>${esc(teacher.name)}</td>
          <td><code>${esc(teacher.username)}</code></td>
          <td><span class="pin-value" title="PIN tidak dapat ditampilkan">${teacher.pinConfigured ? 'Tersimpan aman' : 'Belum diatur'}</span></td>
          <td>${assignments}</td>
          <td>${statusBadge}</td>
          <td style="text-align:right;">
            <div class="teacher-actions">
              <button type="button" class="btn-icon" title="Edit Akun Guru" aria-label="Edit Akun Guru ${esc(teacher.name)}" data-edit-teacher="${esc(teacher.id)}">${ICONS.edit}</button>
              <button type="button" class="btn-icon danger" title="Hapus Akun Guru" aria-label="Hapus Akun Guru ${esc(teacher.name)}" data-delete-teacher="${esc(teacher.id)}">${ICONS.trash}</button>
            </div>
          </td>
        </tr>`;
      }).join('');
      $('teacher-accounts-empty').classList.toggle('hidden', APP.teachers.length > 0);
    }
    function openTeacherEditModal(teacherId) {
      const teacher = APP.teachers.find((item) => item.id === teacherId);
      if (!teacher) { showToast('Akun guru tidak ditemukan.', 'warning'); return; }
      $('teacher-edit-id').value = teacher.id;
      $('teacher-edit-name').value = teacher.name || '';
      $('teacher-edit-username').value = teacher.username || '';
      const pinInput = $('teacher-edit-pin');
      pinInput.value = '';
      pinInput.type = 'password';
      const eyeBtn = pinInput.parentElement?.querySelector('.eye-toggle-btn');
      if (eyeBtn) { eyeBtn.innerHTML = ICONS.eye; eyeBtn.setAttribute('aria-label', 'Lihat PIN baru'); eyeBtn.title = 'Lihat PIN baru'; }
      $('teacher-edit-active').checked = teacher.active !== false;
      renderTeacherAssignmentCheckboxes($('teacher-edit-assignments'), teacher.assignments || []);
      openModal('modal-teacher');
    }
    async function handleSaveTeacher(event) {
      event.preventDefault();
      const id = $('teacher-edit-id').value;
      const name = $('teacher-edit-name').value.trim();
      const pin = $('teacher-edit-pin').value;
      const assignments = [...$('teacher-edit-assignments').querySelectorAll('[data-teacher-class]:checked')]
        .map((el) => ({ classId: el.dataset.teacherClass, subject: el.dataset.teacherSubject }));
      if (!name) { showToast('Nama guru wajib diisi.', 'warning'); return; }
      if (assignments.length === 0) { showToast('Pilih minimal satu penugasan kelas dan mata pelajaran.', 'warning'); return; }
      if (pin && !/^\d{6}$/.test(pin)) { showToast('PIN guru baru harus tepat 6 digit angka.', 'warning'); return; }
      const payload = { name, assignments, active: $('teacher-edit-active').checked };
      if (pin) payload.pin = pin;
      const button = $('btn-save-teacher'); setButtonLoading(button, true, 'Menyimpan...');
      try {
        await ApiClient.updateTeacher(id, payload);
        closeModal('modal-teacher');
        await initTeacherManagementSection();
        showToast(pin ? 'Akun guru dan PIN diperbarui.' : 'Akun guru berhasil diperbarui.', 'success');
      } catch (err) {
        showToast(`Gagal memperbarui akun guru: ${err.message}`, 'error');
      } finally {
        setButtonLoading(button, false);
      }
    }
    async function handleCreateTeacher(event) {
      event.preventDefault();
      const assignments = [...$('teacher-assignment-options').querySelectorAll('[data-teacher-class]:checked')]
        .map((el) => ({ classId: el.dataset.teacherClass, subject: el.dataset.teacherSubject }));
      const pin = $('teacher-form-pin').value;
      if (!/^\d{6}$/.test(pin)) { showToast('PIN guru harus tepat 6 digit angka.', 'warning'); return; }
      const payload = { name: $('teacher-form-name').value.trim(), username: $('teacher-form-username').value.trim(), pin, assignments };
      const button = $('btn-create-teacher'); setButtonLoading(button, true, 'Menyimpan...');
      try { await ApiClient.createTeacher(payload); $('form-create-teacher').reset(); await initTeacherManagementSection(); showToast('Akun guru berhasil dibuat.', 'success'); }
      catch (err) { showToast(`Gagal membuat akun guru: ${err.message}`, 'error'); }
      finally { setButtonLoading(button, false); }
    }
    async function loadTeacherPortal() {
      $('teacher-portal-identity').textContent = APP.teacherProfile?.name || 'Guru Mapel';
      $('teacher-assessments-grid').innerHTML = '<div class="alert alert-info">Memuat asesmen yang ditugaskan...</div>';
      $('teacher-results-content').innerHTML = '<div class="empty-state">Pilih asesmen dari menu Manajemen Asesmen untuk melihat analisis.</div>';
      const [assessmentResult, classResult, attendanceResult] = await Promise.allSettled([
        ApiClient.listHtmlAssessments(), ApiClient.getTeacherClasses(), ApiClient.getTeacherAttendanceSessions()
      ]);
      if (assessmentResult.status === 'fulfilled') {
        const all = assessmentResult.value.assessments || [];
        APP.teacherAssessments = all.filter((a) => a.contentType !== 'MATERIAL' && !a.programKind);
        APP.teacherMaterials = all.filter((a) => a.contentType === 'MATERIAL');
        renderTeacherMaterials();
      } else $('teacher-assessments-grid').innerHTML = `<div class="alert alert-danger">${esc(assessmentResult.reason.message)}</div>`;
      if (classResult.status === 'fulfilled') APP.teacherClasses = classResult.value.classes || [];
      else APP.teacherClasses = [];
      $('btn-teacher-create-assessment').disabled = APP.teacherClasses.length === 0;
      if (attendanceResult.status === 'fulfilled') APP.teacherAttendanceSessions = attendanceResult.value.sessions || [];
      else APP.teacherAttendanceSessions = [];
      renderTeacherAssessments();
      renderTeacherClasses();
      renderTeacherAttendance();
      renderTeacherTodo();
      if (assessmentResult.status === 'rejected') {
        showLoadError('teacher-assessments-grid', 'teacher-assessments-empty');
        showLoadError('teacher-monitoring-grid', 'teacher-monitoring-empty');
        showLoadError('teacher-materials-grid', 'teacher-materials-empty');
      }
      if (classResult.status === 'rejected') showLoadError('teacher-classes-grid', 'teacher-classes-empty');
      if (attendanceResult.status === 'rejected') showLoadError('teacher-attendance-list', 'teacher-attendance-empty');
      if ([assessmentResult, classResult, attendanceResult].some((r) => r.status === 'rejected')) {
        $('teacher-todo').textContent = 'Sebagian data gagal dimuat. Tekan Muat Ulang.';
      }
      $('teacher-stat-assignments').textContent = APP.teacherClasses.length;
      $('teacher-stat-assessments').textContent = APP.teacherAssessments.length;
      $('teacher-stat-attendance').textContent = APP.teacherAttendanceSessions.length;
      $('teacher-profile-details').innerHTML = `<p><strong>Nama:</strong> ${esc(APP.teacherProfile?.name || '—')}</p><p><strong>ID Guru:</strong> ${esc(APP.teacherProfile?.teacherId || '—')}</p><p><strong>Penugasan:</strong> ${APP.teacherClasses.map((item) => esc(item.name) + ' — ' + esc(item.subjectName)).join('<br>') || 'Belum ada penugasan'}</p>`;
      const classSelect = $('teacher-attendance-class');
      const selected = classSelect.value;
      classSelect.innerHTML = APP.teacherClasses.map((item) => `<option value="${esc(item.id)}|${esc(item.subject)}">${esc(item.name)} — ${esc(item.subjectName)}</option>`).join('') || '<option value="">Belum ada penugasan kelas</option>';
      if (selected && Array.from(classSelect.options).some((option) => option.value === selected)) classSelect.value = selected;
      $('form-teacher-attendance').querySelector('button[type="submit"]').disabled = APP.teacherClasses.length === 0;
      const materialSelect = $('material-class');
      const materialSelected = materialSelect.value;
      materialSelect.innerHTML = classSelect.innerHTML;
      if (materialSelected && Array.from(materialSelect.options).some((o) => o.value === materialSelected)) materialSelect.value = materialSelected;
      $('form-teacher-material').querySelector('button[type="submit"]').disabled = APP.teacherClasses.length === 0;
    }
    function openRecap(role) {
      const admin = role === 'admin';
      const classes = admin
        ? APP.data.classes.flatMap((c) => ['IND', 'MAT', ''].map((subject) => ({ id: c.id, name: c.name, subject })))
        : (APP.teacherClasses || []);
      window.Recap.mount($(admin ? 'recap-admin-root' : 'recap-teacher-root'), {
        classes, admin, today: todayISO(), toast: showToast,
        request: (path, options) => ApiClient.request(path, options),
      });
    }

    function switchPortalSection(role, section) {
      if (!['teacher', 'student'].includes(role)) return;
      const root = $(role === 'teacher' ? 'teacher-home' : 'student-home');
      if (!root || APP.role !== role) return;
      if (role === 'teacher') {
        const activeGroup = root.querySelector(`.role-portal-nav[data-portal-section="${section}"]`)?.closest('.nav-group');
        if (activeGroup) {
          activeGroup.querySelector('.nav-group-items').hidden = false;
          activeGroup.querySelector('.nav-group-toggle').setAttribute('aria-expanded', 'true');
        }
        setTeacherMenuOpen(false);
      }
      root.querySelectorAll('.role-portal-nav').forEach((button) => {
        const active = button.dataset.portalSection === section;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
      root.querySelectorAll('.role-portal-section').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `${role}-section-${section}`);
      });
      if (role === 'teacher' && section === 'attendance') loadTeacherAttendance();
      if (role === 'teacher' && section === 'recap') openRecap('teacher');
      if (role === 'teacher') {
        stopTeacherLivePolling();
        if (section === 'live') startTeacherLive();
      }
      if (role === 'student' && section === 'attendance') loadStudentAttendance();
      if (role === 'student' && ['dashboard', 'tka-program'].includes(section)) loadTkaCatalog();
      if (role === 'student' && section === 'tka-program') loadStudentTkaProgram();
      if (role === 'teacher' && section === 'tka-program') {
        const field = $('teacher-tka-class');
        const previous = field.value;
        field.replaceChildren(...(APP.teacherClasses || []).map(({ id, name, subject, subjectName }) => {
          const option = new Option(`${name} · ${subjectName}`, JSON.stringify([id, subject]));
          option.dataset.classId = id;
          option.dataset.subject = subject;
          return option;
        }));
        if ([...field.options].some(({ value }) => value === previous)) field.value = previous;
        loadTeacherTkaProgram();
      }
    }

    const tkaDateLabel = new Intl.DateTimeFormat('id-ID', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
    });

    async function loadTkaCatalog() {
      if (APP.tkaCatalogLoading) return;
      APP.tkaCatalogLoading = true;
      const dates = $('student-tka-dates');
      const matrices = $('student-tka-matrices');
      try {
        const { data } = await ApiClient.getTkaCatalog();
        dates.innerHTML = `<ul class="tka-program-dates">${data.schedule.map(({ name, focus, date, daysLeft }) => {
          const status = daysLeft > 0 ? `${daysLeft} hari lagi` : daysLeft === 0 ? 'Hari ini' : 'Tanggal telah lewat';
          return `<li><div><strong>${esc(name)} · ${esc(focus)}</strong><time datetime="${esc(date)}">${esc(tkaDateLabel.format(new Date(date)))}</time></div><span>${esc(status)}</span></li>`;
        }).join('')}</ul>`;
        matrices.innerHTML = data.matrices.map(({ title, groups }) => `<details class="tka-program-matrix">
          <summary>${esc(title)}</summary>
          ${groups.map((group) => `<h3>${esc(group.title)}</h3><ul>${group.topics.map((topic) => `<li>${esc(topic)}</li>`).join('')}</ul>`).join('')}
        </details>`).join('');
      } catch {
        const retry = '<button type="button" class="btn btn-outline btn-sm" data-tka-catalog-retry>Muat ulang</button>';
        dates.innerHTML = '<p class="form-hint" role="status">Jadwal TKA belum bisa dimuat.</p>' + retry;
        matrices.innerHTML = '<p class="form-hint" role="status">Kisi-kisi belum bisa dimuat.</p>' + retry;
      } finally { APP.tkaCatalogLoading = false; }
    }

    function tkaQuestionFields(questions) {
      return questions.map((item, index) => `<fieldset class="tka-program-question">
        <legend>${index + 1}. ${esc(item.prompt)}</legend>
        ${item.options.map((option, value) => `<label><input type="radio" name="${esc(item.id)}" value="${value}" required> ${esc(option)}</label>`).join('')}
      </fieldset>`).join('');
    }

    function tkaDocumentFields(assessment) {
      const stimuli = new Map(assessment.stimuli.map((item) => [item.id, item]));
      const shown = new Set();
      return assessment.questions.map((item, index) => {
        const stimulus = stimuli.get(item.stimulus_id);
        let visual = assessmentMediaHtml(item.media);
        if (stimulus && !shown.has(stimulus.id)) {
          shown.add(stimulus.id);
          visual = ['svg', 'image'].includes(stimulus.type) ? assessmentMediaHtml(stimulus)
            : stimulus.type === 'text' ? `<p class="tka-program-stimulus">${esc(stimulus.content)}</p>`
              : `<iframe class="tka-program-frame" title="Stimulus soal ${index + 1}" sandbox="" referrerpolicy="no-referrer" srcdoc="${esc(buildAssessmentStimulusDocument(stimulus))}"></iframe>`;
        }
        const choiceLabel = (option) => assessmentMathHtml(option.text_html ?? option.text) + assessmentMediaHtml(option.media);
        const options = item.type === 'CATEGORY' ? item.statements.map((statement, row) => `
          <fieldset class="tka-program-category" data-tka-statement="${esc(statement.id)}">
            <legend>Pernyataan ${row + 1} ${assessmentMathHtml(statement.text_html ?? statement.text)}</legend>
            ${assessmentMediaHtml(statement.media)}
            ${item.categories.map(({ id, label }) => `<label><input type="radio" name="${esc(item.id)}:${esc(statement.id)}" value="${esc(id)}" required> ${esc(label)}</label>`).join('')}
          </fieldset>`).join('') : item.options.map((option) => `
          <label><input type="${item.type === 'MCMA' ? 'checkbox' : 'radio'}" name="${esc(item.id)}" value="${esc(option.id)}" ${item.type === 'MCQ' ? 'required' : ''}>
            <span>${choiceLabel(option)}</span></label>`).join('');
        return `${visual}<fieldset class="tka-program-question" data-tka-item="${esc(item.id)}" data-type="${item.type}">
          <legend>${index + 1}. ${assessmentMathHtml(item.prompt_html ?? item.prompt)}</legend>
          ${item.type === 'MCMA' ? '<p class="form-hint">Pilih semua jawaban yang benar.</p>' : ''}${options}
        </fieldset>`;
      }).join('');
    }

    function readTkaAnswers(form, values) {
      const items = [...form.querySelectorAll('[data-tka-item]')];
      if (!items.length) return Object.fromEntries([...values].map(([id, option]) => [id, Number(option)]));
      return Object.fromEntries(items.map(({ dataset, children }) => {
        const id = dataset.tkaItem;
        if (dataset.type === 'MCMA') return [id, values.getAll(id)];
        if (dataset.type === 'CATEGORY') return [id, Object.fromEntries([...children]
          .filter((element) => element.hasAttribute('data-tka-statement'))
          .map(({ dataset: { tkaStatement } }) => [tkaStatement, values.get(`${id}:${tkaStatement}`)]))];
        return [id, values.get(id)];
      }));
    }

    function renderStudentTkaProgram(data, subject) {
      if (data.status === 'closed') return '<p class="form-hint">Guru belum membuka diagnosis untuk kelas Anda.</p><button type="button" class="btn btn-outline" data-tka-student-reload>Cek status kelas</button>';
      if (data.status === 'pending') return '<p>Diagnosis sudah masuk. Guru akan memeriksa hasil sebelum menetapkan latihan Anda.</p><button type="button" class="btn btn-outline" data-tka-student-reload>Lihat status terbaru</button>';
      if (data.status === 'card_unavailable') return '<p>Kartu Jurus yang ditetapkan belum tersedia. Hubungi guru.</p><button type="button" class="btn btn-outline" data-tka-student-reload>Cek status</button>';
      if (data.status === 'completed') return `<p class="badge badge-success">Cek ulang selesai</p><h3>${esc(data.lesson.title)}</h3>
        ${data.lesson.discussion ? `<div class="tka-program-strategy"><h4>Pembahasan</h4><p>${esc(data.lesson.discussion)}</p></div>` : ''}`;
      const context = `data-subject="${esc(subject)}" data-package-id="${esc(data.packageId)}"`;
      if (data.status === 'assigned') {
        const { lesson } = data;
        return `<h3>${esc(lesson.title)}</h3>
          <div class="tka-program-strategy"><h4>Kartu Jurus</h4><p>${esc(lesson.strategy)}</p><p><strong>Contoh</strong> ${esc(lesson.example)}</p></div>
          <form data-tka-student-action="check" ${context}><h4>Cek ulang</h4>
            ${lesson.schema_version ? tkaDocumentFields(lesson) : tkaQuestionFields(lesson.questions)}
            <p class="form-hint" role="status" data-tka-feedback></p>
            <button class="btn btn-primary" type="submit">Periksa jawaban</button>
          </form>`;
      }
      const { diagnosis } = data;
      if (!diagnosis?.questions?.length) return '<p class="form-hint">Belum ada paket diagnosis.</p>';
      return `<h3>${esc(diagnosis.title || 'Diagnosis awal')}</h3>
        <p>Kerjakan ${diagnosis.questions.length} soal. Hasilnya membantu guru memilih latihan yang sesuai.</p>
        <button class="btn btn-primary" type="button" data-start-student-diagnosis>Buka Diagnosis</button>`;
    }

    async function loadStudentTkaProgram(moveFocus = false) {
      const root = $('student-tka-program');
      const subject = $('student-tka-subject').value;
      const request = APP.studentTkaRequest = (APP.studentTkaRequest || 0) + 1;
      root.innerHTML = '<p class="form-hint" role="status">Memuat program TKA…</p>';
      try {
        const { data } = await ApiClient.getStudentTkaProgram(subject);
        if (request !== APP.studentTkaRequest) return;
        root.innerHTML = renderStudentTkaProgram(data, subject);
        root.querySelector('[data-start-student-diagnosis]')?.addEventListener('click', () => startStudentDiagnosis(data, subject));
      } catch {
        if (request !== APP.studentTkaRequest) return;
        root.innerHTML = '<p class="form-hint" role="status">Program TKA belum bisa dimuat.</p><button type="button" class="btn btn-outline" data-tka-student-reload>Muat ulang</button>';
      }
      if (moveFocus && !root.closest('.role-portal-section').classList.contains('hidden')) root.focus();
    }

    function renderTeacherTkaProgram(data, classId, subject) {
      const context = `data-class-id="${esc(classId)}" data-subject="${esc(subject)}"`;
      const picker = data.packages.length ? `
        <form class="tka-program-toolbar" data-tka-teacher-action="open" ${context}>
          <label for="teacher-tka-package">Paket diagnosis</label>
          <select id="teacher-tka-package" name="packageId" class="form-control" required>
            ${data.packages.map(({ id, title }) => `<option value="${esc(id)}"${id === data.packageId ? ' selected' : ''}>${esc(title)}</option>`).join('')}
          </select>
          <button class="btn ${data.opened ? 'btn-outline' : 'btn-primary'}" type="submit">${data.opened ? 'Aktifkan paket terpilih' : 'Buka diagnosis kelas'}</button>
          <p class="form-hint" role="status" data-tka-feedback></p>
        </form>` : '<p class="form-hint">Belum ada paket Diagnosis terbit untuk kelas dan mata pelajaran ini.</p>';
      if (!data.opened) return picker;
      if (!data.rows.length) return picker + '<p class="form-hint">Belum ada murid di kelas ini.</p>';
      const titleById = new Map(data.lessonOptions.map(({ id, title }) => [id, title]));
      return picker + `<p class="form-hint">Tinjau bukti diagnosis sebelum memilih Kartu Jurus.</p>
        <div class="table-wrap tka-program-review"><table>
          <thead><tr><th scope="col">Absen</th><th scope="col">Murid</th><th scope="col">Bukti diagnosis</th><th scope="col">Latihan tindak lanjut</th></tr></thead>
          <tbody>${data.rows.map((row) => {
            const evidence = row.evidence.length ? `<ul>${row.evidence.map(({ label, correct, total }) => `<li>${esc(label)} · ${esc(correct)}/${esc(total)}</li>`).join('')}</ul>` : 'Belum mengumpulkan';
            const suggestion = row.needsReview ? '<p class="form-hint">Perlu cek lagi</p>'
              : row.suggestedLesson ? `<p class="form-hint">Saran: ${esc(titleById.get(row.suggestedLesson))}</p>` : '';
            const next = row.assignedLesson ? `<p>${esc(row.assignedTitle || titleById.get(row.assignedLesson))}</p><span class="badge ${row.completed ? 'badge-success' : 'badge-warning'}">${row.completed ? 'Cek ulang selesai' : 'Menunggu cek ulang'}</span>`
              : row.evidence.length && data.lessonOptions.length ? `<form data-tka-teacher-action="assign" ${context} data-package-id="${esc(data.packageId)}" data-student-id="${esc(row.studentId)}">
                ${suggestion}
                <select name="lessonId" class="form-control" aria-label="Latihan untuk ${esc(row.name)}" required>
                  <option value="">Pilih latihan</option>
                  ${data.lessonOptions.map(({ id, title }) => `<option value="${esc(id)}"${id === row.suggestedLesson ? ' selected' : ''}>${esc(title)}</option>`).join('')}
                </select>
                <p class="form-hint" role="status" data-tka-feedback></p>
                <button type="submit" class="btn btn-outline btn-sm">Tetapkan latihan</button>
              </form>` : row.evidence.length ? 'Belum ada Kartu Jurus terbit.' : '—';
            return `<tr><td>${esc(row.number)}</td><th scope="row">${esc(row.name)}</th><td>${evidence}</td><td>${next}</td></tr>`;
          }).join('')}</tbody>
        </table></div>`;
    }

    async function loadTeacherTkaProgram(moveFocus = false) {
      const root = $('teacher-tka-program');
      const { classId, subject } = $('teacher-tka-class').selectedOptions[0]?.dataset || {};
      const request = APP.teacherTkaRequest = (APP.teacherTkaRequest || 0) + 1;
      $('teacher-tka-refresh').disabled = !classId;
      if (!classId) {
        root.innerHTML = '<p class="form-hint">Belum ada penugasan kelas dan mata pelajaran.</p>';
        return;
      }
      root.innerHTML = '<p class="form-hint" role="status">Memuat hasil kelas…</p>';
      try {
        const { data } = await ApiClient.getTeacherTkaProgram(classId, subject);
        if (request !== APP.teacherTkaRequest) return;
        root.innerHTML = renderTeacherTkaProgram(data, classId, subject);
      } catch (error) {
        if (request !== APP.teacherTkaRequest) return;
        root.innerHTML = `<p class="form-hint" role="status">${esc(error.message || 'Hasil kelas belum bisa dimuat.')}</p>`;
      }
      if (moveFocus && !root.closest('.role-portal-section').classList.contains('hidden')) root.focus();
    }

    async function submitTkaProgramForm(event) {
      const form = event.target.closest('[data-tka-student-action], [data-tka-teacher-action]');
      if (!form) return;
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const feedback = form.querySelector('[data-tka-feedback]');
      const values = new FormData(form);
      if (button.disabled) return;
      button.disabled = true;
      feedback.textContent = 'Menyimpan…';
      try {
        if (form.dataset.tkaStudentAction) {
          const { tkaStudentAction: action, subject, packageId } = form.dataset;
          const answers = readTkaAnswers(form, values);
          const { data } = await ApiClient.submitTkaProgram({ action, answers, subject, packageId });
          if (data.passed === false) feedback.textContent = 'Masih ada jawaban yang perlu diperiksa. Baca kembali contoh di Kartu Jurus, lalu coba lagi.';
          else await loadStudentTkaProgram(true);
        } else {
          const { tkaTeacherAction: action, classId, subject, studentId } = form.dataset;
          const packageId = values.get('packageId') || form.dataset.packageId;
          await ApiClient.updateTeacherTkaProgram({ action, classId, subject, packageId, studentId, lessonId: values.get('lessonId') });
          if ($('teacher-tka-class').value === JSON.stringify([classId, subject])) await loadTeacherTkaProgram(true);
        }
      } catch (error) {
        feedback.textContent = error.message || 'Perubahan belum bisa disimpan. Coba lagi.';
      } finally { button.disabled = false; }
    }

    /* ---------- Materi Pembelajaran ---------- */
    function renderTeacherMaterials() {
      const list = APP.teacherMaterials || [];
      $('teacher-materials-grid').innerHTML = list.map((item) => `
        <div class="card teacher-assessment-card">
          <div class="card-title">${esc(item.title)}</div>
          <div class="card-subtitle">${esc(item.className)} • ${item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'}</div>
          <div><span class="badge ${item.status === 'published' ? 'badge-success' : 'badge-warning'}">${item.status === 'published' ? 'Terbit' : 'Draf'}</span></div>
          <div class="teacher-assessment-actions">
            <button class="btn btn-outline btn-sm" data-material-open="${esc(item.id)}">Lihat isi</button>
            <button class="btn btn-primary btn-sm" data-teacher-publish="${esc(item.id)}" data-published="${item.status === 'published'}">${item.status === 'published' ? 'Tarik terbit' : 'Terbitkan'}</button>
          </div>
        </div>`).join('');
      $('teacher-materials-empty').classList.toggle('hidden', list.length > 0);
    }

    function renderStudentMaterials() {
      const list = APP.studentMaterials || [];
      $('student-materials-list').innerHTML = list.map((item) => `
        <button type="button" class="selectable-item" data-material-open="${esc(item.id)}">
          <div class="item-title">${esc(item.title)}</div>
          <div class="item-sub">${item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'}</div>
        </button>`).join('');
      $('student-materials-empty').classList.toggle('hidden', list.length > 0);
    }

    let studentMaterialOpenRequest = 0;
    let studentMaterialHeartbeatTimer = null;
    let activeStudentMaterialId = null;
    let studentMaterialHeartbeatPending = false;
    let activeMaterialSlides = [];
    let activeMaterialSlideIndex = 0;
    function stopStudentMaterialHeartbeat() {
      if (studentMaterialHeartbeatTimer) clearInterval(studentMaterialHeartbeatTimer);
      studentMaterialHeartbeatTimer = null;
      activeStudentMaterialId = null;
      studentMaterialHeartbeatPending = false;
    }
    function closeStudentMaterial() {
      stopStudentMaterialHeartbeat();
      studentMaterialOpenRequest += 1;
      const viewer = $('student-material-viewer');
      if (!viewer) return;
      const frame = viewer.querySelector('iframe');
      if (frame?._studentMaterialLoadTimer) clearTimeout(frame._studentMaterialLoadTimer);
      if (frame) { frame.onload = null; frame.srcdoc = ''; }
      viewer.classList.add('hidden');
      viewer.classList.remove('material-viewer-fullscreen', 'material-reading-scrolled');
      document.body.classList.remove('student-material-open');
      document.body.style.overflow = '';
      $('student-materials-list')?.focus?.();
    }


    function materialSlideDocument(slide) {
      return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        + '<style>html,body{min-height:100%;}body{font-family:system-ui,sans-serif;line-height:1.65;margin:clamp(16px,4vw,42px);overflow-wrap:anywhere;color:#172b25}img,video,svg{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>'
        + String(slide && slide.content || '');
    }
    function renderMaterialSlide(role) {
      const viewer = $(role + '-material-viewer');
      if (!viewer) return;
      const slide = activeMaterialSlides[activeMaterialSlideIndex];
      if (!slide) return;
      const frame = viewer.querySelector('iframe');
      const info = viewer.querySelector('[data-material-slide-info]');
      const count = viewer.querySelector('[data-material-slide-count]');
      const prev = viewer.querySelector('[data-material-prev]');
      const next = viewer.querySelector('[data-material-next]');
      if (info) info.textContent = [slide.topic, slide.subtopic].filter(Boolean).join(' / ') || slide.title || 'Materi';
      if (count) count.textContent = 'Slide ' + (activeMaterialSlideIndex + 1) + ' dari ' + activeMaterialSlides.length;
      const isFirstSlide = activeMaterialSlideIndex === 0;
      const isLastSlide = activeMaterialSlideIndex >= activeMaterialSlides.length - 1;
      viewer.classList.toggle('material-slide-first', isFirstSlide);
      viewer.classList.toggle('material-slide-last', isLastSlide);
      if (prev) { prev.disabled = isFirstSlide; prev.onclick = () => moveMaterialSlide(role, -1); }
      if (next) { next.disabled = isLastSlide; next.onclick = () => moveMaterialSlide(role, 1); }
      if (frame) frame.srcdoc = materialSlideDocument(slide);
    }
    function moveMaterialSlide(role, delta) {
      const next = activeMaterialSlideIndex + delta;
      if (next < 0 || next >= activeMaterialSlides.length) return;
      activeMaterialSlideIndex = next;
      renderMaterialSlide(role);
    }

    async function openMaterial(role, id) {
      const requestId = role === 'student' ? ++studentMaterialOpenRequest : 0;
      const viewer = $(`${role}-material-viewer`);
      const isStudent = role === 'student';
      const loading = isStudent ? $('student-material-loading') : null;
      const frame = viewer.querySelector('iframe');
      if (isStudent && frame && !frame._materialScrollLoadListener) {
        frame._materialScrollLoadListener = () => {
          const readingDocument = frame.contentDocument;
          if (!readingDocument) return;
          const getScrollY = () => Math.max(
            readingDocument.scrollingElement?.scrollTop || 0,
            readingDocument.documentElement?.scrollTop || 0,
            readingDocument.body?.scrollTop || 0
          );
          // Panel status mengambang: beri ruang di atas materi, dan tampilkan hanya saat berada di atas.
          viewer.classList.remove('material-reading-scrolled');
          const panel = viewer.querySelector('.material-slide-controls');
          const overlap = getComputedStyle(panel).position === 'absolute' ? panel.offsetTop + panel.offsetHeight - panel.offsetParent.offsetHeight : 0;
          if (readingDocument.body) readingDocument.body.style.paddingTop = Math.max(0, overlap) + 'px';
          readingDocument.addEventListener('scroll', () => {
            viewer.classList.toggle('material-reading-scrolled', getScrollY() > 12);
          }, { capture: true, passive: true });
        };
        frame.addEventListener('load', frame._materialScrollLoadListener);
      }
      if (isStudent) {
        viewer.classList.remove('hidden');
        viewer.classList.add('material-viewer-fullscreen');
        document.body.classList.add('student-material-open');
        document.body.style.overflow = 'hidden';
        viewer.querySelector('.card-title').textContent = 'Memuat materi...';
        if (frame) frame.classList.add('hidden');
        loading?.classList.remove('hidden');
        $('btn-close-student-material')?.focus();
      }
      try {
        if (isStudent) {
          stopStudentMaterialHeartbeat();
          const progress = await ApiClient.startStudentMaterial(id);
          activeStudentMaterialId = id;
          const progressNode = $('student-material-progress');
          const timerPill = $('student-material-timer-pill');
          const timerText = $('student-material-timer');
          const updateProgress = (value) => {
            if (!progressNode) return;
            const required = Number(value.requiredSeconds) || 0, elapsed = Math.min(required, Number(value.accumulatedSeconds) || 0);
            const completed = Boolean(value.completed) || required === 0;
            const remaining = Math.max(0, required - elapsed);
            if (timerPill && timerText) {
              timerPill.classList.toggle('hidden', required === 0);
              timerPill.classList.toggle('danger', !completed && remaining <= 60);
              timerPill.classList.toggle('is-complete', completed && required > 0);
              timerText.textContent = completed ? 'TERPENUHI' : `${formatTimer(elapsed * 1000)} / ${formatTimer(required * 1000)}`;
            }
            progressNode.textContent = required === 0 ? 'Tidak ada durasi minimum.' : completed ? 'Materi selesai dipelajari. Prasyarat sudah terpenuhi.' : 'Waktu akses dihitung selama halaman materi terlihat.';
          };
          updateProgress(progress);
          studentMaterialHeartbeatTimer = setInterval(async () => {
            if (studentMaterialHeartbeatPending || activeStudentMaterialId !== id || document.visibilityState !== 'visible' || $('student-material-viewer')?.classList.contains('hidden')) return;
            studentMaterialHeartbeatPending = true;
            try { updateProgress(await ApiClient.heartbeatStudentMaterial(id)); } catch (error) { console.warn('Gagal mencatat waktu akses materi', error); } finally { studentMaterialHeartbeatPending = false; }
          }, 10000);
        }
        const material = await ApiClient.getMaterial(id);
        if (isStudent && requestId !== studentMaterialOpenRequest) return;
        viewer.querySelector('.card-title').textContent = material.title;
        activeMaterialSlides = Array.isArray(material.slides) && material.slides.length ? material.slides : [{ title: 'Materi', topic: 'Materi', subtopic: '', content: (material.blocks || []).join('\\n') }];
        activeMaterialSlideIndex = 0;
        if (isStudent) {
          if (frame._studentMaterialLoadTimer) clearTimeout(frame._studentMaterialLoadTimer);
          frame.onload = () => {
            if (requestId !== studentMaterialOpenRequest) return;
            if (frame._studentMaterialLoadTimer) clearTimeout(frame._studentMaterialLoadTimer);
            frame._studentMaterialLoadTimer = null;
            loading?.classList.add('hidden');
          };
          frame.classList.remove('hidden');
          frame._studentMaterialLoadTimer = setTimeout(() => {
            if (requestId === studentMaterialOpenRequest) loading?.classList.add('hidden');
          }, 10000);
        }
        renderMaterialSlide(role);
        if (isStudent) {
          // Spinner disembunyikan oleh event load setelah dokumen iframe selesai diproses.
        } else {
          viewer.classList.remove('hidden');
          viewer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (err) {
        if (isStudent) closeStudentMaterial();
        showToast(err.message, 'error');
      }
    }

    // Membungkus isi guru ke format MATERIAL yang dikenali importir server.
    async function buildMaterialHtml(subject, title, text, file) {
      let content = `<div style="white-space:pre-wrap">${esc(text)}</div>`;
      if (file) {
        const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
        doc.querySelectorAll('script').forEach((el) => el.remove());
        doc.querySelectorAll('*').forEach((el) => [...el.attributes]
          .filter((attr) => attr.name.startsWith('data-minova-')).forEach((attr) => el.removeAttribute(attr.name)));
        content = [...doc.querySelectorAll('style')].map((el) => el.outerHTML).join('') + doc.body.innerHTML;
      }
      return `<!doctype html><html data-subject="${esc(subject)}" data-grade="6" data-content-type="MATERIAL"><head><title>${esc(title)}</title></head>`
        + `<body><div data-minova-material data-material-id="MATERI-1">${content}</div></body></html>`;
    }

    async function createTeacherMaterial(e) {
      e.preventDefault();
      const [classId, subject] = $('material-class').value.split('|');
      const minimumAccessMinutes = $('material-minimum-access').value;
      const text = $('material-text').value.trim();
      const file = $('material-file').files[0];
      if (!text && !file) { showToast('Isi materi atau pilih file HTML.', 'warning'); return; }
      const button = e.target.querySelector('button[type="submit"]');
      setButtonLoading(button, true, 'Menyimpan...');
      try {
        const html = await buildMaterialHtml(subject, $('material-title').value.trim(), text, file);
        await ApiClient.importHtmlAssessment(html, classId, true, '', minimumAccessMinutes);
        e.target.reset();
        await loadTeacherPortal();
        showToast('Materi tersimpan sebagai draf. Tekan Terbitkan agar murid bisa membacanya.', 'success');
      } catch (err) {
        const details = err.payload?.inspection?.errors?.join(' ') || '';
        showToast(`Gagal menyimpan materi: ${err.message} ${details}`, 'error');
      } finally {
        setButtonLoading(button, false);
      }
    }

    /* ---------- Live Session guru ---------- */
    const teacherLiveKey = () => `tka-live:${APP.teacherProfile?.teacherId || ''}`;

    function stopTeacherLivePolling() {
      clearInterval(APP.teacherLiveTimer);
      APP.teacherLiveTimer = null;
    }

    function startTeacherLive() {
      let live = null;
      try { live = JSON.parse(localStorage.getItem(teacherLiveKey())); } catch { /* penyimpanan diblokir */ }
      APP.teacherLive = live || APP.teacherLive || null;
      $('teacher-live-stage').classList.toggle('hidden', !APP.teacherLive);
      if (!APP.teacherLive) return;
      const { code, title } = APP.teacherLive;
      $('teacher-live-stage-title').textContent = title;
      $('teacher-live-code').textContent = code;
      $('teacher-live-link').textContent = `${window.location.origin}/join/${code}`;
      $('teacher-live-body').innerHTML = '';
      $('teacher-live-meta').textContent = 'Memuat peserta...';
      stopTeacherLivePolling();
      pollTeacherLive();
      APP.teacherLiveTimer = setInterval(pollTeacherLive, 5000);
    }

    async function pollTeacherLive() {
      const code = APP.teacherLive?.code;
      if (!code || APP.role !== 'teacher') return;
      try {
        const res = await ApiClient.getLiveAttempts(code);
        if (APP.teacherLive?.code !== code) return;
        const attempts = res.attempts || [];
        $('teacher-live-body').innerHTML = attempts.map((p, i) =>
          `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.submitted ? 'Jawaban terkirim' : 'Bergabung'}</td></tr>`).join('');
        $('teacher-live-meta').textContent = `${attempts.length} jawaban masuk`;
      } catch (err) {
        $('teacher-live-meta').textContent = `Gagal memuat peserta: ${err.message}`;
      }
    }

    async function createTeacherLive(e) {
      e.preventDefault();
      const file = $('teacher-live-file').files[0];
      if (!file) return;
      const button = e.target.querySelector('button[type="submit"]');
      setButtonLoading(button, true, 'Membuat...');
      try {
        const title = $('teacher-live-title').value.trim();
        const created = await ApiClient.createLiveSession({ title, html: await file.text(), duration: Number($('teacher-live-duration').value) });
        APP.teacherLive = { code: created.code, title };
        try { localStorage.setItem(teacherLiveKey(), JSON.stringify(APP.teacherLive)); } catch { /* penyimpanan diblokir */ }
        e.target.reset();
        startTeacherLive();
        showToast(`Live Session dibuat. Kode: ${created.code}`, 'success');
      } catch (err) {
        showToast(`Gagal membuat Live Session: ${err.message}`, 'error');
      } finally {
        setButtonLoading(button, false);
      }
    }

    function renderTeacherClasses() {
      const grid = $('teacher-classes-grid');
      grid.innerHTML = APP.teacherClasses.map((item) => `
        <article class="card">
          <div class="card-title">${esc(item.name)}</div>
          <div class="card-subtitle">${esc(item.subjectName)} • ${item.students.length} murid</div>
          <div class="table-wrap" style="margin-top:10px;"><table><thead><tr><th>Absen</th><th>Nama Murid</th></tr></thead><tbody>
            ${item.students.map((student) => `<tr><td>${esc(student.number)}</td><td>${esc(student.name)}</td></tr>`).join('')}
          </tbody></table></div>
        </article>`).join('');
      $('teacher-classes-empty').classList.toggle('hidden', APP.teacherClasses.length > 0);
    }

    function attendanceStatusLabel(status) {
      return ({ pending: 'Menunggu Verifikasi', awaiting_teacher: 'Menunggu Penetapan Guru', present: 'Hadir', late: 'Terlambat', sick: 'Sakit', excused: 'Izin', absent: 'Tidak Hadir', not_checked_in: 'Belum Check-in', not_open: 'Belum Dibuka' })[status] || 'Belum Dicatat';
    }

    async function loadTeacherAttendance() {
      try {
        const response = await ApiClient.getTeacherAttendanceSessions();
        APP.teacherAttendanceSessions = response.sessions || [];
        renderTeacherAttendance();
        renderTeacherTodo();
        $('teacher-stat-attendance').textContent = APP.teacherAttendanceSessions.length;
      } catch (err) {
        $('teacher-attendance-list').innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
      }
    }

    function renderTeacherAttendance() {
      const list = $('teacher-attendance-list');
      list.innerHTML = APP.teacherAttendanceSessions.map((session) => {
        const pending = session.students.filter((student) => student.attendance?.status === 'pending').length;
        const verified = session.students.filter((student) => ['present','late','sick','excused','absent'].includes(student.attendance?.status)).length;
        return `<button type="button" class="selectable-item teacher-attendance-session ${session.id === APP.selectedTeacherAttendanceId ? 'active' : ''}" data-teacher-attendance-select="${esc(session.id)}">
          <div class="item-title">${esc(session.topic)}</div><div class="item-sub">${esc(session.className)} • ${formatDateID(session.date)} • ${session.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'}</div>
          <div class="item-sub">${session.checkInOpen ? 'Check-in dibuka' : 'Check-in ditutup'} • ${pending} menunggu • ${verified} terverifikasi</div>
        </button>`;
      }).join('');
      $('teacher-attendance-empty').classList.toggle('hidden', APP.teacherAttendanceSessions.length > 0);
      if (APP.selectedTeacherAttendanceId && APP.teacherAttendanceSessions.some((item) => item.id === APP.selectedTeacherAttendanceId)) {
        renderTeacherAttendanceDetail(APP.teacherAttendanceSessions.find((item) => item.id === APP.selectedTeacherAttendanceId));
      } else {
        APP.selectedTeacherAttendanceId = null;
        $('teacher-attendance-detail-title').textContent = 'Pilih Sesi Pertemuan';
        $('teacher-attendance-detail').innerHTML = '<div class="empty-state">Pilih sesi untuk melihat dan memverifikasi kehadiran murid.</div>';
      }
    }

    function renderTeacherAttendanceDetail(session) {
      $('teacher-attendance-detail-title').textContent = session.topic;
      const box = $('teacher-attendance-detail');
      // Isian yang belum disimpan tidak boleh hilang saat tabel digambar ulang.
      const drafts = box.dataset.sessionId === session.id
        ? $$('tr[data-dirty]', box).map((tr) => [tr.dataset.student, tr.querySelector('select').value, tr.querySelector('input').value])
        : [];
      box.dataset.sessionId = session.id;
      const options = [
        ['present','Hadir'],['late','Terlambat'],['sick','Sakit'],['excused','Izin'],['absent','Tidak Hadir']
      ];
      const rows = session.students.map((student) => {
        const status = ['present','late','sick','excused','absent'].includes(student.attendance?.status) ? student.attendance.status : '';
        const note = student.attendance?.note || '';
        const statusOptions = [['','Pilih status'], ...options];
        return `<tr data-student="${esc(student.studentId)}"><td>${esc(student.number)}</td><td>${esc(student.name)}</td><td><span class="badge ${student.attendance?.status === 'pending' ? 'badge-warning' : student.attendance?.status === 'present' ? 'badge-success' : 'badge-muted'}">${attendanceStatusLabel(student.attendance?.status || 'not_checked_in')}</span></td>
          <td><select class="form-control" data-attendance-status="${esc(student.studentId)}">${statusOptions.map(([value,label]) => `<option value="${value}" ${status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></td>
          <td><input class="form-control" type="text" maxlength="300" value="${esc(note)}" placeholder="Catatan" data-attendance-note="${esc(student.studentId)}"></td>
          <td><button type="button" class="btn btn-outline btn-sm" data-attendance-verify="${esc(student.studentId)}">Simpan</button></td></tr>`;
      }).join('');
      box.innerHTML = `
        <div class="attendance-session-actions"><span class="badge ${session.checkInOpen ? 'badge-success' : 'badge-muted'}">${session.checkInOpen ? 'Check-in Dibuka' : 'Check-in Ditutup'}</span>
        <button type="button" class="btn ${session.checkInOpen ? 'btn-outline' : 'btn-primary'} btn-sm" data-attendance-toggle="${session.checkInOpen ? 'close' : 'open'}" data-session-id="${esc(session.id)}">${session.checkInOpen ? 'Tutup Check-in' : 'Buka Check-in'}</button>
        <button type="button" class="btn btn-outline btn-sm" data-attendance-all-present>Tandai semua hadir</button>
        <button type="button" class="btn btn-primary btn-sm" data-attendance-save-all>Simpan semua</button></div>
        <div class="table-wrap"><table><thead><tr><th>Absen</th><th>Nama Murid</th><th>Pengajuan</th><th>Status Final</th><th>Catatan</th><th>Aksi</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      drafts.forEach(([studentId, status, note]) => {
        const tr = box.querySelector(`tr[data-student="${CSS.escape(studentId)}"]`);
        if (!tr) return;
        tr.dataset.dirty = '1';
        tr.querySelector('select').value = status;
        tr.querySelector('input').value = note;
      });
    }

    async function createTeacherAttendance(e) {
      e.preventDefault();
      if (hasUnsavedAttendance() && !window.confirm('Ada kehadiran yang belum disimpan. Buat sesi baru dan buang perubahan?')) return;
      const [classId, subject] = $('teacher-attendance-class').value.split('|');
      const payload = { classId, subject, date: $('teacher-attendance-date').value, topic: $('teacher-attendance-topic').value.trim() };
      try {
        const created = await ApiClient.createTeacherAttendanceSession(payload);
        APP.selectedTeacherAttendanceId = created.session?.id || null;
        $('teacher-attendance-topic').value = '';
        await loadTeacherAttendance();
        showToast('Sesi pertemuan berhasil dibuat.', 'success');
      } catch (err) { showToast(err.message, 'error'); }
    }

    async function toggleTeacherAttendanceSession(id, action) {
      try {
        await ApiClient.setTeacherAttendanceSession(id, action);
        APP.selectedTeacherAttendanceId = id;
        await loadTeacherAttendance();
        showToast(action === 'open' ? 'Check-in pertemuan dibuka.' : 'Check-in pertemuan ditutup.', 'success');
      } catch (err) { showToast(err.message, 'error'); }
    }

    function hasUnsavedAttendance() {
      return Boolean(document.querySelector('#teacher-attendance-detail tr[data-dirty]'));
    }

    function markAllPresent() {
      let marked = 0;
      $$('#teacher-attendance-detail tr[data-student]').forEach((tr) => {
        const select = tr.querySelector('select');
        if (select.value) return;
        select.value = 'present';
        tr.dataset.dirty = '1';
        marked += 1;
      });
      showToast(marked ? `${marked} murid ditandai hadir. Periksa, lalu tekan Simpan semua.` : 'Semua murid sudah punya status.', 'info');
    }

    async function saveTeacherAttendanceRows(sessionId, rows, button) {
      const ready = rows.filter((tr) => tr.querySelector('select').value);
      if (!ready.length) {
        showToast(rows.length ? 'Pilih status kehadiran dulu.' : 'Tidak ada perubahan untuk disimpan.', 'warning');
        return;
      }
      setButtonLoading(button, true, 'Menyimpan...');
      let saved = 0;
      let failure = '';
      const saveRow = async (tr) => {
        const status = tr.querySelector('select').value;
        const note = tr.querySelector('input').value;
        try {
          await ApiClient.verifyTeacherAttendance(sessionId, tr.dataset.student, { status, note });
          // Diubah lagi saat sedang dikirim: tetap tandai belum disimpan.
          if (tr.querySelector('select').value === status && tr.querySelector('input').value === note) delete tr.dataset.dirty;
          saved += 1;
        } catch (err) { failure = err.message; }
      };
      // Lima murid sekaligus, bukan antre satu per satu.
      for (let i = 0; i < ready.length; i += 5) await Promise.all(ready.slice(i, i + 5).map(saveRow));
      setButtonLoading(button, false);
      APP.selectedTeacherAttendanceId = sessionId;
      await loadTeacherAttendance();
      const skipped = rows.length - ready.length;
      if (failure) showToast(`${saved} tersimpan, ${ready.length - saved} gagal: ${failure}`, 'error', 5000);
      else showToast(`Kehadiran ${saved} murid tersimpan.${skipped ? ` ${skipped} belum punya status.` : ''}`, 'success');
    }

    async function loadStudentAttendance() {
      try {
        const response = await ApiClient.getStudentAttendance();
        APP.studentAttendanceSessions = response.sessions || [];
        renderStudentAttendance();
        renderStudentTodo();
      } catch (err) { $('student-attendance-list').innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`; }
    }

    function studentAttendanceDisplayStatus(session) {
      if (session.status === 'awaiting_teacher') return 'awaiting_teacher';
      return session.status;
    }

    function renderStudentAttendance() {
      const sessions = APP.studentAttendanceSessions || [];
      const verifiedStatuses = ['present', 'late', 'sick', 'excused', 'absent'];
      const counts = {
        total: sessions.length,
        present: sessions.filter((item) => ['present', 'late'].includes(item.status)).length,
        absent: sessions.filter((item) => item.status === 'absent').length,
        pending: sessions.filter((item) => item.status === 'pending').length,
        awaiting: sessions.filter((item) => studentAttendanceDisplayStatus(item) === 'awaiting_teacher').length,
      };
      $('student-attendance-count-total').textContent = counts.total;
      $('student-attendance-count-present').textContent = counts.present;
      $('student-attendance-count-absent').textContent = counts.absent;
      $('student-attendance-count-pending').textContent = counts.pending + counts.awaiting;

      const month = $('student-attendance-filter-month').value;
      const subject = $('student-attendance-filter-subject').value;
      const filterStatus = $('student-attendance-filter-status').value;
      const filtered = sessions.filter((session) => {
        const status = studentAttendanceDisplayStatus(session);
        return (!month || String(session.date || '').startsWith(month)) &&
          (!subject || session.subject === subject) &&
          (!filterStatus || (filterStatus === 'present' ? ['present','late'].includes(status) : filterStatus === 'pending' ? ['pending','awaiting_teacher'].includes(status) : status === filterStatus));
      });
      const list = $('student-attendance-list');
      list.innerHTML = filtered.map((session) => {
        const status = studentAttendanceDisplayStatus(session);
        const badge = ['present','late'].includes(status) ? 'badge-success' : ['pending','awaiting_teacher'].includes(status) ? 'badge-warning' : status === 'absent' ? 'badge-danger' : 'badge-muted';
        return `<article class="selectable-item student-attendance-record">
          <div class="item-title">${esc(session.topic)}</div>
          <div class="item-sub">${formatDateID(session.date)} • ${session.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'}</div>
          <div class="attendance-student-actions"><span class="badge ${badge}">${status === 'awaiting_teacher' ? 'Menunggu Penetapan Guru' : attendanceStatusLabel(status)}</span>
          </div>
          ${session.submittedAt ? `<div class="item-sub">Check-in: ${formatDateTimeID(new Date(session.submittedAt).toISOString())}</div>` : ''}
          ${session.verifiedAt ? `<div class="item-sub">Diverifikasi: ${formatDateTimeID(new Date(session.verifiedAt).toISOString())}</div>` : ''}
          ${session.note ? `<div class="item-sub">Catatan guru: ${esc(session.note)}</div>` : ''}
        </article>`;
      }).join('');
      $('student-attendance-empty').classList.toggle('hidden', filtered.length > 0);
      $('student-attendance-empty').textContent = sessions.length ? 'Tidak ada riwayat yang sesuai dengan filter.' : 'Belum ada sesi pertemuan pembelajaran.';
    }

    function renderStudentResults() {
      const results = (APP.studentAssessments || []).filter((item) => item.submitted);
      const assessmentHtml = results.map((item) => `
        <div class="selectable-item"><div class="item-title">${esc(item.title)}</div>
          <div class="item-sub">${item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'} • ${item.contentType === 'EXAM' ? 'Ujian' : 'Latihan'}</div>
          <div><span class="badge badge-success">Selesai</span> ${item.result?.score !== null && item.result?.score !== undefined ? `<strong>Nilai: ${esc(item.result.score)}</strong> <span class="item-sub">${esc(scoreHistory(item.history))}</span>` : '<span class="item-sub">Nilai belum dipublikasikan</span>'}</div>
        </div>`).join('');
      $('student-results-list').innerHTML = assessmentHtml;
      $('student-results-empty').classList.toggle('hidden', results.length > 0);
    }

    function renderTeacherAssessments() {
      $('teacher-assessments-grid').innerHTML = APP.teacherAssessments.map((item) => `
        <div class="card teacher-assessment-card">
          <div class="card-title">${esc(item.title)}</div>
          <div class="card-subtitle">${esc(item.className)} • ${item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'} • ${item.questionCount} soal</div>
          <div><span class="badge ${item.status === 'published' ? 'badge-success' : 'badge-warning'}">${item.status === 'published' ? 'Terbit' : 'Draf'}</span></div>
          <div class="teacher-assessment-actions">
            <button class="btn btn-outline btn-sm" data-teacher-preview="${esc(item.id)}">Pratinjau + Kunci</button>
            <button class="btn btn-outline btn-sm" data-teacher-results="${esc(item.id)}">Lihat hasil</button>
            ${item.contentType === 'EXAM' ? `<button class="btn btn-soft btn-sm" data-teacher-access-token="${esc(item.id)}" data-assessment-title="${esc(item.title)}">${item.accessTokenActive ? 'Kelola Token' : 'Atur Token Try Out'}</button>` : ''}
            <button class="btn btn-primary btn-sm" data-teacher-publish="${esc(item.id)}" data-published="${item.status === 'published' ? 'true' : 'false'}">${item.status === 'published' ? 'Tarik terbit' : 'Terbitkan'}</button>
          </div>
        </div>`).join('');
      $('teacher-assessments-empty').classList.toggle('hidden', APP.teacherAssessments.length > 0);
      $('teacher-monitoring-grid').innerHTML = APP.teacherAssessments.map((item) => `
        <article class="card teacher-assessment-card">
          <div class="card-title">${esc(item.title)}</div>
          <div class="card-subtitle">${esc(item.className)} • ${item.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia'}</div>
          <div><span class="badge ${item.status === 'published' ? 'badge-success' : 'badge-warning'}">${item.status === 'published' ? 'Terbit' : 'Draf'}</span></div>
          <button class="btn btn-outline btn-sm" data-teacher-results="${esc(item.id)}">Lihat Monitoring dan Hasil</button>
        </article>`).join('');
      $('teacher-monitoring-empty').classList.toggle('hidden', APP.teacherAssessments.length > 0);
    }
    function assessmentBuilderNewQuestion(type) {
      const state = APP.assessmentBuilder;
      if (!state) return;
      if (state.questions.length >= 30) {
        showToast('Maksimal 30 soal dalam satu asesmen.', 'warning');
        return;
      }
      const optionIds = type === 'MCMA' ? ['A', 'B', 'C'] : type === 'MCQ' ? ['A', 'B', 'C', 'D'] : [];
      const question = {
        id: 'Q-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        type: type,
        structure: 'SINGLE',
        prompt: '',
        indicator: '',
        cognitive_level: 'KU',
        points: 1,
        options: optionIds.map((id) => ({ id: id, text: '' })),
        answer: [],
        categoryMode: 'truth',
        statements: [
          { id: 'S1', text: '', answer: '' },
          { id: 'S2', text: '', answer: '' },
          { id: 'S3', text: '', answer: '' },
        ],
      };
      state.questions.push(question);
      renderAssessmentBuilderQuestions();
    }

    function assessmentBuilderCategoryLabels(mode) {
      return mode === 'matching' ? ['Sesuai', 'Tidak Sesuai'] : ['Benar', 'Salah'];
    }

    function renderAssessmentBuilderQuestions() {
      const state = APP.assessmentBuilder;
      const container = $('assessment-builder-questions');
      if (!state || !container) return;
      $$('[data-add-assessment-question]').forEach((button) => { button.disabled = state.questions.length >= 30; });
      if (!state.questions.length) {
        container.innerHTML = '<div class="empty-state">Belum ada butir soal. Tambahkan PG, PGK, atau Kategori.</div>';
        return;
      }
      container.innerHTML = state.questions.map((question, index) => {
        const typeLabel = question.type === 'MCQ' ? 'Pilihan Ganda Sederhana' : question.type === 'MCMA' ? 'PG Kompleks / MCMA' : question.type === 'CATEGORY' ? 'PG Kompleks Kategori' : 'Tipe Tidak Didukung';
        let body = '';
        if (question.type === 'MCQ' || question.type === 'MCMA') {
          body += '<div class="form-group"><label>' +
            (question.type === 'MCQ' ? 'Empat opsi A–D — pilih satu kunci benar' : 'Tiga opsi A–C — centang minimal dua kunci benar') +
            '</label><div class="assessment-builder-questions">';
          body += question.options.map((option, optionIndex) => {
            const checked = question.answer.includes(option.id) ? ' checked' : '';
            const control = question.type === 'MCQ' ? 'radio' : 'checkbox';
            return '<div class="assessment-builder-option"><label class="check-label">' +
              '<input type="' + control + '" name="assessment-builder-answer-' + index + '" value="' + option.id +
              '" data-ab-question="' + index + '" data-ab-correct="1"' + checked + '><strong>' + option.id + '</strong></label>' +
              '<input class="form-control" type="text" maxlength="1000" value="' + esc(option.text) +
              '" placeholder="Teks opsi ' + option.id + '" aria-label="Teks opsi ' + option.id +
              '" data-ab-question="' + index + '" data-ab-option-text="' + optionIndex + '"></div>';
          }).join('');
          body += '</div></div>';
        } else if (question.type === 'CATEGORY') {
          const labels = assessmentBuilderCategoryLabels(question.categoryMode);
          body += '<div class="form-group"><label for="assessment-builder-category-mode-' + index + '">Pasangan Kategori</label>' +
            '<select id="assessment-builder-category-mode-' + index + '" class="form-control" data-ab-question="' + index + '" data-ab-category-mode>' +
            '<option value="truth"' + (question.categoryMode === 'truth' ? ' selected' : '') + '>Benar / Salah</option>' +
            '<option value="matching"' + (question.categoryMode === 'matching' ? ' selected' : '') + '>Sesuai / Tidak Sesuai</option></select></div>';
          body += '<div class="form-group"><label>Pernyataan dan kunci kategori</label><div class="assessment-builder-questions">';
          body += question.statements.map((statement, statementIndex) => {
            return '<div class="assessment-builder-statement">' +
              '<input type="text" class="form-control" maxlength="1000" value="' + esc(statement.text) +
              '" placeholder="Pernyataan ' + (statementIndex + 1) + '" aria-label="Pernyataan ' + (statementIndex + 1) +
              '" data-ab-question="' + index + '" data-ab-statement-text="' + statementIndex + '">' +
              '<select class="form-control" aria-label="Kunci pernyataan ' + (statementIndex + 1) +
              '" data-ab-question="' + index + '" data-ab-statement-answer="' + statementIndex + '">' +
              '<option value=""' + (!statement.answer ? ' selected' : '') + '>Pilih kategori</option>' +
              '<option value="first"' + (statement.answer === 'first' ? ' selected' : '') + '>' + labels[0] + '</option>' +
              '<option value="second"' + (statement.answer === 'second' ? ' selected' : '') + '>' + labels[1] + '</option></select></div>';
          }).join('');
          body += '</div></div>';
        } else {
          body += '<p class="form-hint" role="alert">Jenis soal tidak dikenali. Hapus butir ini dan tambahkan PG, PGK, atau Kategori.</p>';
        }

        return '<article class="assessment-builder-question">' +
          '<div class="assessment-builder-question-head"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<strong>Soal ' + (index + 1) + '</strong><span class="badge badge-primary">' + typeLabel + '</span></div>' +
          '<button type="button" class="btn-icon danger" data-ab-remove-question="' + index +
          '" aria-label="Hapus soal ' + (index + 1) + '" title="Hapus soal">&times;</button></div>' +
          '<div class="form-group"><label for="assessment-builder-prompt-' + index + '">Pertanyaan</label>' +
          '<textarea id="assessment-builder-prompt-' + index + '" class="form-control" rows="3" maxlength="4000" required ' +
          'placeholder="Tuliskan pertanyaan..." data-ab-question="' + index + '" data-ab-field="prompt">' +
          esc(question.prompt) + '</textarea></div>' + body +
          '<div class="form-row"><div class="form-group"><label for="assessment-builder-indicator-' + index +
          '">Indikator Soal</label><input id="assessment-builder-indicator-' + index + '" class="form-control" type="text" ' +
          'maxlength="200" required value="' + esc(question.indicator) + '" placeholder="Kemampuan yang diukur" ' +
          'data-ab-question="' + index + '" data-ab-field="indicator"></div>' +
          '<div class="form-group"><label for="assessment-builder-level-' + index + '">Level Kognitif</label>' +
          '<select id="assessment-builder-level-' + index + '" class="form-control" data-ab-question="' + index +
          '" data-ab-field="cognitive_level"><option value="KU"' + (question.cognitive_level === 'KU' ? ' selected' : '') +
          '>Knowing &amp; Understanding (KU)</option><option value="AP"' + (question.cognitive_level === 'AP' ? ' selected' : '') +
          '>Applying (AP)</option><option value="R"' + (question.cognitive_level === 'R' ? ' selected' : '') +
          '>Reasoning (R)</option></select></div></div>' +
          '<div class="form-row"><div class="form-group"><label for="assessment-builder-points-' + index +
          '">Bobot Internal (poin)</label><input id="assessment-builder-points-' + index +
          '" class="form-control" type="number" min="1" max="100" step="1" value="' + esc(question.points) +
          '" data-ab-question="' + index + '" data-ab-field="points"></div>' +
          '<div class="form-group"><label for="assessment-builder-structure-' + index +
          '">Struktur Soal</label><select id="assessment-builder-structure-' + index +
          '" class="form-control" data-ab-question="' + index + '" data-ab-structure>' +
          '<option value="SINGLE"' + (question.structure === 'SINGLE' ? ' selected' : '') + '>Soal Tunggal</option>' +
          '<option value="GROUP"' + (question.structure === 'GROUP' ? ' selected' : '') +
          (!$('assessment-builder-stimulus-enabled').checked ? ' disabled' : '') +
          '>Kelompok dengan Stimulus</option></select></div></div></article>';
      }).join('');
    }

    function openAssessmentBuilder() {
      if (!['admin', 'teacher'].includes(APP.role)) return;
      if (APP.role === 'teacher' && !APP.teacherClasses.length) {
        showToast('Belum ada penugasan kelas dan mata pelajaran untuk akun ini.', 'warning');
        return;
      }
      if (APP.role === 'admin' && !APP.data.classes.length) {
        showToast('Tambahkan kelas terlebih dahulu sebelum membuat asesmen.', 'warning');
        return;
      }
      APP.assessmentBuilder = { questions: [], stimulus: { enabled: false, type: 'text', content: '' } };
      $('form-assessment-builder').reset();
      $('assessment-builder-title').value = '';
      $('assessment-builder-content-type').value = 'EXAM';
      $('assessment-builder-duration').value = 30;
      $('assessment-builder-duration').max = 75;
      $('assessment-builder-subject').value = 'IND';
      $('assessment-builder-stimulus-enabled').checked = false;
      $('assessment-builder-stimulus-fields').classList.add('hidden');
      $('assessment-builder-stimulus-type').value = 'text';
      $('assessment-builder-stimulus-content-wrap').classList.remove('hidden');
      $('assessment-builder-image-wrap').classList.add('hidden');
      $('assessment-builder-stimulus-content').value = '';
      $('assessment-builder-image-file').value = '';
      $('assessment-builder-image-name').textContent = '';
      $('assessment-builder-reviewed').checked = false;
      $('assessment-builder-result').classList.add('hidden');
      $('assessment-builder-result').textContent = '';
      $('assessment-builder-preview').classList.add('hidden');
      $('btn-assessment-builder-preview').setAttribute('aria-expanded', 'false');
      $('btn-assessment-builder-preview').textContent = 'Lihat Pratinjau';
      const target = $('assessment-builder-class');
      if (APP.role === 'teacher') {
        $('assessment-builder-subject-wrap').classList.add('hidden');
        target.innerHTML = APP.teacherClasses.map((item) =>
          '<option value="' + esc(item.id) + '|' + esc(item.subject) + '">' +
          esc(item.name) + ' — ' + esc(item.subjectName) + '</option>'
        ).join('');
      } else {
        $('assessment-builder-subject-wrap').classList.remove('hidden');
        target.innerHTML = APP.data.classes.map((item) =>
          '<option value="' + esc(item.id) + '">' + esc(item.name) + '</option>'
        ).join('');
        if (APP.selectedClassId && APP.data.classes.some((item) => item.id === APP.selectedClassId)) target.value = APP.selectedClassId;
      }
      renderAssessmentBuilderQuestions();
      openModal('modal-assessment-builder');
    }

    function buildAssessmentBuilderConfig() {
      const state = APP.assessmentBuilder;
      if (!state) throw new Error('Builder asesmen belum dibuka.');
      const target = $('assessment-builder-class').value;
      let classId = target, subject = $('assessment-builder-subject').value;
      if (APP.role === 'teacher') {
        const split = target.split('|');
        classId = split[0];
        subject = split[1] || '';
      }
      const stimuli = state.stimulus.enabled ? [{
        id: 'ST-1', type: state.stimulus.type, content: state.stimulus.content.trim(),
      }] : [];
      const questions = state.questions.map((question) => {
        const base = {
          id: question.id, type: question.type, structure: question.structure,
          stimulus_id: question.structure === 'GROUP' ? 'ST-1' : null,
          prompt: question.prompt.trim(), indicator: question.indicator.trim(),
          cognitive_level: question.cognitive_level, points: Number(question.points), scoring: 'EXACT',
        };
        if (question.type === 'MCQ' || question.type === 'MCMA') {
          base.options = question.options.map((option) => ({ id: option.id, text: option.text.trim() }));
          base.answer = question.answer.slice();
        } else {
          const labels = assessmentBuilderCategoryLabels(question.categoryMode);
          const ids = question.categoryMode === 'matching' ? ['MATCH', 'NOT_MATCH'] : ['TRUE', 'FALSE'];
          base.categories = [{ id: ids[0], label: labels[0] }, { id: ids[1], label: labels[1] }];
          base.statements = question.statements.map((statement) => ({
            id: statement.id, text: statement.text.trim(), answer: statement.answer === 'second' ? ids[1] : statement.answer === 'first' ? ids[0] : '',
          }));
        }
        return base;
      });
      return {
        classId: classId,
        config: {
          schema_version: '1.1',
          content_type: $('assessment-builder-content-type').value,
          title: $('assessment-builder-title').value.trim(),
          subject: subject,
          grade: 6,
          duration_minutes: Number($('assessment-builder-duration').value),
          stimuli: stimuli,
          questions: questions,
        },
      };
    }

    function validateAssessmentBuilderDraft(config) {
      if (!config.title) throw new Error('Judul asesmen wajib diisi.');
      if (!config.subject || !config.questions.length) throw new Error('Pilih mata pelajaran dan tambahkan minimal satu soal.');
      if (config.questions.length > 30) throw new Error('Maksimal 30 soal dalam satu asesmen.');
      if (!Number.isInteger(config.duration_minutes) || config.duration_minutes < 1 || config.duration_minutes > 75) throw new Error('Durasi harus 1–75 menit.');
      if (APP.assessmentBuilder.stimulus.enabled && !APP.assessmentBuilder.stimulus.content.trim()) throw new Error('Isi stimulus belum diisi.');
      const groupCount = config.questions.filter((question) => question.structure === 'GROUP').length;
      if (groupCount === 1) throw new Error('Stimulus kelompok harus digunakan oleh minimal dua soal.');
      config.questions.forEach((question, index) => {
        const number = index + 1;
        if (!question.prompt) throw new Error('Pertanyaan soal ' + number + ' belum diisi.');
        if (!question.indicator || question.indicator.length > 200) throw new Error('Indikator soal ' + number + ' wajib diisi (maksimal 200 karakter).');
        if (!Number.isInteger(question.points) || question.points < 1 || question.points > 100) throw new Error('Bobot soal ' + number + ' harus 1–100.');
        if (question.type === 'MCQ' || question.type === 'MCMA') {
          const expectedOptions = question.type === 'MCQ' ? 4 : 3;
          if (question.options.length !== expectedOptions) throw new Error('Soal ' + number + ' harus memiliki tepat ' + expectedOptions + ' opsi.');
          if (question.options.some((option) => !option.text)) throw new Error('Lengkapi seluruh opsi pada soal ' + number + '.');
          if (question.type === 'MCQ' && question.answer.length !== 1) throw new Error('Pilih tepat satu kunci benar pada soal ' + number + '.');
          if (question.type === 'MCMA' && (question.answer.length < 2 || question.answer.length > 3)) throw new Error('Pilih dua atau tiga kunci benar pada soal ' + number + ' (MCMA).');
        } else {
          if (question.statements.length !== 3) throw new Error('Soal kategori ' + number + ' harus memiliki tepat tiga pernyataan.');
          if (question.statements.some((statement) => !statement.text)) throw new Error('Lengkapi ketiga pernyataan pada soal kategori ' + number + '.');
          if (question.statements.some((statement) => !['first', 'second'].includes(statement.answer))) throw new Error('Tentukan kategori untuk setiap pernyataan pada soal ' + number + '.');
        }
      });
    }

    function renderAssessmentBuilderPreview() {
      const preview = $('assessment-builder-preview');
      const draft = buildAssessmentBuilderConfig().config;
      if (!draft.questions.length) {
        preview.innerHTML = '<div class="empty-state">Tambahkan soal terlebih dahulu untuk melihat pratinjau.</div>';
        return;
      }
      const stimulus = draft.stimuli[0];
      preview.innerHTML = draft.questions.map((question, index) => {
        let stimulusHtml = '';
        if (question.structure === 'GROUP' && stimulus) {
          stimulusHtml = stimulus.type === 'text'
            ? '<div class="assessment-builder-preview-choice" style="white-space:pre-wrap;">' + esc(stimulus.content) + '</div>'
            : '<iframe class="assessment-builder-preview-frame" title="Pratinjau stimulus" sandbox="" srcdoc="' +
              esc(buildAssessmentStimulusDocument(stimulus)) + '"></iframe>';
        }
        let answersHtml = '';
        if (question.type === 'CATEGORY') {
          const labels = assessmentBuilderCategoryLabels(APP.assessmentBuilder.questions[index].categoryMode);
          answersHtml = '<div class="assessment-builder-preview-options">' + question.statements.map((statement, statementIndex) =>
            '<div class="assessment-builder-preview-item"><strong>' + (statementIndex + 1) + '. ' + esc(statement.text) +
            '</strong><div class="assessment-builder-preview-options">' + labels.map((label, labelIndex) =>
              '<label class="assessment-builder-preview-choice"><input type="radio" disabled aria-label="' + esc(label) +
              '"> ' + esc(label) + '</label>'
            ).join('') + '</div></div>'
          ).join('') + '</div>';
        } else {
          answersHtml = '<div class="assessment-builder-preview-options">' + question.options.map((option, optionIndex) =>
            '<label class="assessment-builder-preview-choice"><input type="' + (question.type === 'MCQ' ? 'radio' : 'checkbox') +
            '" disabled> <strong>' + String.fromCharCode(65 + optionIndex) + '.</strong> ' + esc(option.text) + '</label>'
          ).join('') + '</div>';
        }
        const keyText = question.type === 'CATEGORY'
          ? question.statements.map((statement) => {
              const labels = assessmentBuilderCategoryLabels(APP.assessmentBuilder.questions[index].categoryMode);
              return statement.text + ': ' + (statement.answer === 'first' ? labels[0] : labels[1]);
            }).join(' | ')
          : question.options.filter((option) => (question.answer || []).includes(option.id))
              .map((option) => option.id + '. ' + option.text).join('; ');
        return '<article class="assessment-builder-preview-item">' + stimulusHtml + '<strong>Soal ' +
          (index + 1) + '</strong><div>' + esc(question.prompt) + '</div>' + answersHtml +
          '<div class="assessment-builder-answer-key"><strong>Kunci jawaban:</strong> ' + esc(keyText || 'Belum diisi') + '</div></article>';
      }).join('');
    }

    async function saveAssessmentBuilder(event) {
      event.preventDefault();
      const button = $('btn-save-assessment-builder');
      const result = $('assessment-builder-result');
      if (!$('assessment-builder-reviewed').checked) {
        showToast('Centang konfirmasi setelah memeriksa isi soal dan kunci jawaban.', 'warning');
        return;
      }
      let payload;
      try {
        payload = buildAssessmentBuilderConfig();
        validateAssessmentBuilderDraft(payload.config);
        if (!payload.classId) throw new Error('Pilih kelas tujuan.');
        if (!payload.config.questions.every((question) => question.structure === 'SINGLE' ||
          (payload.config.stimuli.length && question.stimulus_id === 'ST-1'))) {
          throw new Error('Soal kelompok memerlukan stimulus yang aktif.');
        }
      } catch (error) {
        result.textContent = error.message;
        result.classList.remove('hidden');
        showToast(error.message, 'warning');
        return;
      }
      setButtonLoading(button, true, 'Menyimpan...');
      result.classList.add('hidden');
      try {
        await ApiClient.createAssessment(payload.config, payload.classId, true);
        closeModal('modal-assessment-builder');
        showToast('Draf asesmen berhasil disimpan. Periksa kembali sebelum diterbitkan.', 'success', 4000);
        if (APP.role === 'teacher') await loadTeacherPortal();
        else if (APP.role === 'admin') {
          if (APP.currentSection === 'quizzes') await loadAdminAssessments();
          else await initAssessmentResultsSection();
        }
      } catch (error) {
        const details = Array.isArray(error.errors) ? '\n' + error.errors.join('\n') : '';
        result.textContent = (error.message || 'Gagal menyimpan asesmen.') + details;
        result.classList.remove('hidden');
        showToast('Gagal menyimpan draf asesmen. Periksa pesan pada formulir.', 'error');
      } finally {
        setButtonLoading(button, false);
      }
    }


    async function loadTeacherResults(id) {
      $('teacher-results-content').innerHTML = '<div class="alert alert-info">Memuat hasil asesmen...</div>';
      try {
        const result = await ApiClient.getHtmlAssessmentResults(id), a = result.analysis, s = a.summary;
        const stats = [['Peserta', s.total], ['Mengumpulkan', s.submitted], ['Belum mengumpulkan', s.notSubmitted], ['Partisipasi', s.participationRate + '%'], ['Rata-rata', s.averageScore ?? '—']];
        const statHtml = stats.map(([label, value]) => `<div class="card stat-card"><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div></div>`).join('');
        const studentRows = a.participants.map((p) => `<tr><td>${esc(p.number ?? '—')}</td><td>${esc(p.name)}</td><td>${p.status === 'submitted' ? 'Mengumpulkan' : p.status === 'in_progress' ? 'Mengerjakan' : 'Belum mulai'}${p.leaveCount ? `<div class="item-sub">Keluar halaman ${esc(p.leaveCount)}×</div>` : ''}</td><td>${p.score === null ? '—' : esc(p.score)}<div class="item-sub">${esc(scoreHistory(p.history))}</div>${durationNote(p.durations)}</td></tr>`).join('');
        const questionRows = a.questions.map((q, i) => {
          const rate = q.facilityIndex === null ? '—' : q.facilityIndex + '%';
          const level = q.facilityIndex === null ? 'Belum dianalisis' : q.facilityIndex >= 70 ? 'Mudah' : q.facilityIndex >= 40 ? 'Sedang' : 'Sulit';
          return `<tr><td>${i + 1}</td><td>${esc(q.prompt)}</td><td>${q.correctCount}/${s.submitted}</td><td>${esc(rate)}</td><td>${esc(level)}</td></tr>`;
        }).join('');
        $('teacher-results-content').innerHTML = `<h3>${esc(result.assessment.title)}</h3><div class="stats-grid">${statHtml}</div>
          <h4>Rekap Murid</h4><div class="table-wrap"><table><thead><tr><th>Absen</th><th>Nama</th><th>Status</th><th>Nilai</th></tr></thead><tbody>${studentRows}</tbody></table></div>
          <h4>Analisis Butir Soal</h4><div class="table-wrap"><table><thead><tr><th>No.</th><th>Soal</th><th>Benar</th><th>Indeks</th><th>Kategori</th></tr></thead><tbody>${questionRows}</tbody></table></div>
          ${assessmentAnalyticsHtml(a)}`;
        $('teacher-results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) { $('teacher-results-content').innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`; }
    }

    /* =========================================================
       19. PENGIKATAN SELURUH EVENT LISTENER & BOOTSTRAP
       ========================================================= */
    function bindAllEvents() {
      initEyeButtons(document);
      $('teacher-tka-class').addEventListener('change', () => loadTeacherTkaProgram());
      $('student-tka-subject').addEventListener('change', () => loadStudentTkaProgram());
      $('teacher-tka-refresh').addEventListener('click', () => loadTeacherTkaProgram(true));
      $('teacher-tka-program').addEventListener('submit', submitTkaProgramForm);
      $('student-tka-program').addEventListener('submit', submitTkaProgramForm);
      $('student-home').addEventListener('click', (event) => {
        if (event.target.closest('[data-tka-student-reload]')) loadStudentTkaProgram(true);
        if (event.target.closest('[data-tka-catalog-retry]')) loadTkaCatalog();
      });

      $('form-login').addEventListener('submit', handleLogin);
      $('login-credential').addEventListener('input', () => filterNumericInput($('login-credential'), 8));
      $('btn-toggle-admin-pin-setup').addEventListener('click', () => {
        const panel = $('admin-pin-setup');
        const expanded = panel.classList.toggle('hidden') === false;
        $('btn-toggle-admin-pin-setup').setAttribute('aria-expanded', String(expanded));
        if (expanded) $('admin-bootstrap-credential').focus();
      });
      $('admin-bootstrap-pin').addEventListener('input', () => filterNumericInput($('admin-bootstrap-pin'), 8));
      $('admin-current-pin').addEventListener('input', () => filterNumericInput($('admin-current-pin'), 8));
      $('admin-new-pin').addEventListener('input', () => filterNumericInput($('admin-new-pin'), 8));
      $('form-admin-pin-change').addEventListener('submit', handleAdminPinChange);
      $('btn-initialize-admin-pin').addEventListener('click', initializeAdminPin);

      // Toggle password visibility (delegated)
      document.addEventListener('click', (e) => {
        const quickItem = e.target.closest('[data-quick-role][data-quick-section]');
        if (quickItem) {
          quickItem.closest('.quick-menu-dialog')?.close();
          if (quickItem.dataset.quickRole === 'admin') switchAdminSection(quickItem.dataset.quickSection);
          else switchPortalSection('teacher', quickItem.dataset.quickSection);
          return;
        }
        const portalNav = e.target.closest('[data-portal-role][data-portal-section]');
        if (portalNav) {
          switchPortalSection(portalNav.dataset.portalRole, portalNav.dataset.portalSection);
          return;
        }
        const eyeBtn = e.target.closest('[data-toggle-password]');
        if (eyeBtn) {
          togglePasswordVisibility(eyeBtn.dataset.togglePassword, eyeBtn);
          return;
        }

        const closeBtn = e.target.closest('[data-close-modal]');
        if (closeBtn) {
          closeModal(closeBtn.dataset.closeModal);
          return;
        }

        // Klik di luar dialog modal menutup modal
        if (e.target.classList && e.target.classList.contains('modal-overlay')) {
          closeModal(e.target.id);
        }
      });

      // Konfirmasi Modal
      $('btn-confirm-ok').addEventListener('click', () => {
        const cb = APP.confirmCallback;
        APP.confirmCallback = null;
        closeModal('modal-confirm');
        if (typeof cb === 'function') cb();
      });

      // Konfirmasi pengumpulan asesmen murid: wajib mengetik kata kapital secara tepat.
      $('student-submit-confirm-input').addEventListener('input', () => {
        const input = $('student-submit-confirm-input');
        const valid = input.value === 'SELESAI';
        $('btn-student-submit-confirm').disabled = !valid;
        $('student-submit-confirm-error').classList.toggle('hidden', !input.value || valid);
      });
      $('form-student-submit-confirm').addEventListener('submit', (event) => {
        event.preventDefault();
        const input = $('student-submit-confirm-input');
        const assessmentId = APP.studentSubmitConfirmationId;
        if (input.value !== 'SELESAI') {
          $('student-submit-confirm-error').classList.remove('hidden');
          $('btn-student-submit-confirm').disabled = true;
          input.focus();
          return;
        }
        const state = APP.assessmentRunner;
        closeModal('modal-student-submit-confirm');
        if (assessmentId && state.active && state.assessment?.id === assessmentId) {
          submitStudentAssessment(false, true);
        }
      });

      // Escape key menutup modal teratas atau drawer sidebar mobile
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if ($('assessment-media-zoom').open) return;
          if ($('assessment-runner-stimulus-wrap').classList.contains('is-reading')) return setStimulusReading(false);
          const openModals = $$('.modal-overlay:not(.hidden)');
          if (openModals.length > 0) {
            closeModal(openModals[openModals.length - 1].id);
          } else if ($('admin-sidebar')?.classList.contains('open')) {
            setMobileSidebarOpen(false);
            $('btn-menu-toggle')?.focus();
          } else if ($('teacher-sidebar')?.classList.contains('open')) {
            setTeacherMenuOpen(false);
            $('btn-teacher-menu')?.focus();
          }
        }
      });

      // Sidebar & Topbar Admin
      const sidebarMobileMq = window.matchMedia('(max-width: 900px)');
      const handleSidebarViewportChange = () => {
        if (!sidebarMobileMq.matches) {
          $('admin-sidebar')?.classList.remove('open');
          $('sidebar-backdrop')?.classList.remove('show');
        }
        syncMenuToggleState();
      };
      if (typeof sidebarMobileMq.addEventListener === 'function') {
        sidebarMobileMq.addEventListener('change', handleSidebarViewportChange);
      } else if (typeof sidebarMobileMq.addListener === 'function') {
        sidebarMobileMq.addListener(handleSidebarViewportChange);
      }
      syncMenuToggleState();

      $('btn-menu-toggle').addEventListener('click', () => {
        const shell = $('admin-shell');
        if (sidebarMobileMq.matches) {
          const willOpen = !$('admin-sidebar').classList.contains('open');
          setMobileSidebarOpen(willOpen);
        } else {
          const willCollapse = !shell.classList.contains('sidebar-collapsed');
          shell.classList.toggle('sidebar-collapsed', willCollapse);
          syncMenuToggleState();
        }
      });
      $('sidebar-backdrop').addEventListener('click', () => {
        setMobileSidebarOpen(false);
      });
      $$('#admin-nav .nav-group-toggle').forEach((btn) => {
        btn.addEventListener('click', () => {
          const group = btn.closest('.nav-group');
          const items = group?.querySelector('.nav-group-items');
          if (!items) return;
          const willOpen = items.hidden;
          items.hidden = !willOpen;
          btn.setAttribute('aria-expanded', String(willOpen));
        });
      });
      $$('#teacher-sidebar .nav-group-toggle').forEach((btn) => {
        btn.addEventListener('click', () => {
          const items = $(btn.getAttribute('aria-controls'));
          const willOpen = items.hidden;
          items.hidden = !willOpen;
          btn.setAttribute('aria-expanded', String(willOpen));
        });
      });
      $('btn-teacher-menu').addEventListener('click', () => setTeacherMenuOpen(!$('teacher-sidebar').classList.contains('open')));
      $('btn-teacher-menu-close').addEventListener('click', () => { setTeacherMenuOpen(false); $('btn-teacher-menu').focus(); });
      $('teacher-menu-backdrop').addEventListener('click', () => setTeacherMenuOpen(false));
      $$('#admin-nav .nav-item').forEach((btn) => {
        btn.addEventListener('click', () => switchAdminSection(btn.dataset.section));
      });
      $$('[data-goto]').forEach((btn) => {
        btn.addEventListener('click', () => switchAdminSection(btn.dataset.goto));
      });
      $('btn-admin-logout').addEventListener('click', handleLogout);
      $('btn-refresh-state').addEventListener('click', () => {
        if (APP.isDirty) {
          confirmAction('Muat Ulang dari Server?', 'Ada perubahan lokal yang belum disimpan dan akan tertimpa jika memuat ulang.', () => loadAdminState(false), 'Muat Ulang');
        } else {
          loadAdminState(false);
        }
      });
      $('btn-save-state').addEventListener('click', saveAdminState);

      // Overview quick links
      $('overview-classes-list').addEventListener('click', (e) => {
        const card = e.target.closest('[data-overview-open-class]');
        if (!card) return;
        APP.selectedClassId = card.dataset.overviewOpenClass;
        switchAdminSection('classes');
        renderClasses();
        renderStudents();
      });
      $('overview-recent-sessions').addEventListener('click', (e) => {
        const card = e.target.closest('[data-overview-open-session]');
        if (!card) return;
        APP.selectedSessionId = card.dataset.overviewOpenSession;
        switchAdminSection('sessions');
        renderSessions();
        renderSessionRecords();
      });

      // Classes & Students
      $('btn-add-class').addEventListener('click', () => openClassModal(null));
      $('form-class').addEventListener('submit', saveClass);
      $('classes-list-container').addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit-class]');
        if (editBtn) { e.stopPropagation(); openClassModal(editBtn.dataset.editClass); return; }
        const delBtn = e.target.closest('[data-delete-class]');
        if (delBtn) { e.stopPropagation(); deleteClass(delBtn.dataset.deleteClass); return; }
        const item = e.target.closest('[data-select-class]');
        if (item) selectClass(item.dataset.selectClass);
      });
      $('btn-import-class-students').addEventListener('click', () => $('file-import-class-students').click());
      $('btn-export-class-students').addEventListener('click', exportClassRoster);
      $('btn-download-class-template').addEventListener('click', downloadClassRosterTemplate);
      $('file-import-class-students').addEventListener('change', (e) => importClassRosterFile(e.target.files?.[0]));
      $('btn-add-student').addEventListener('click', () => openStudentModal(null));
      $('form-student').addEventListener('submit', saveStudent);
      $('student-form-pin').addEventListener('input', () => filterNumericInput($('student-form-pin'), 4));
      $('teacher-form-pin').addEventListener('input', () => filterNumericInput($('teacher-form-pin'), 6));
      $('teacher-edit-pin').addEventListener('input', () => filterNumericInput($('teacher-edit-pin'), 6));
      $('btn-generate-pin').addEventListener('click', () => {
        const values = new Uint32Array(1);
        crypto.getRandomValues(values);
        const randPin = String(values[0] % 10000).padStart(4, '0');
        $('student-form-pin').value = randPin;
        $('student-form-pin').type = 'text';
        const eye = $('student-form-pin').parentElement?.querySelector('.eye-toggle-btn');
        if (eye) eye.innerHTML = ICONS.eyeOff;
      });
      // Harus terpasang sebelum penyaring di bawah, agar isian otomatis dibuang lebih dulu.
      ['students-search', 'grade-filter-search', 'quiz-filter-search'].forEach((id) => guardSearchInput($(id)));
      $('students-search').addEventListener('input', renderStudents);
      $('students-table-body').addEventListener('click', (e) => {
        const copyBtn = e.target.closest('[data-copy-login-id]');
        if (copyBtn) { copyText(copyBtn.dataset.copyLoginId, 'ID Login Murid'); return; }
        const editBtn = e.target.closest('[data-edit-student]');
        if (editBtn) { openStudentModal(editBtn.dataset.editStudent); return; }
        const delBtn = e.target.closest('[data-delete-student]');
        if (delBtn) deleteStudent(delBtn.dataset.deleteStudent);
      });

      // Attendance Sessions
      $('btn-add-session').addEventListener('click', () => openSessionModal(null));
      $('form-session').addEventListener('submit', saveSession);
      $('session-class-select').addEventListener('change', () => { renderSessions(); renderSessionRecords(); });
      $('sessions-list-container').addEventListener('click', (e) => {
        const item = e.target.closest('[data-select-session]');
        if (item) selectSession(item.dataset.selectSession);
      });
      $('btn-mark-all-h').addEventListener('click', markAllHadir);
      $('btn-edit-session-meta').addEventListener('click', () => openSessionModal(APP.selectedSessionId));
      $('btn-delete-session').addEventListener('click', deleteSelectedSession);
      $('session-records-body').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-att-student]');
        if (btn) setAttendanceStatus(btn.dataset.attStudent, btn.dataset.attStatus);
      });
      $('session-records-body').addEventListener('change', (e) => {
        const inp = e.target.closest('[data-att-note]');
        if (inp) setAttendanceNote(inp.dataset.attNote, inp.value);
      });

      // Grades
      $('btn-add-grade').addEventListener('click', () => openGradeModal(null));
      $('btn-export-grades').addEventListener('click', exportGradesCSV);
      $('form-grade').addEventListener('submit', saveGrade);
      $('grade-form-class').addEventListener('change', (e) => populateGradeStudentOptions(e.target.value));
      $('grade-filter-class').addEventListener('change', renderGrades);
      $('grade-filter-type').addEventListener('change', renderGrades);
      $('grade-filter-search').addEventListener('input', renderGrades);
      $('grades-table-body').addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit-grade]');
        if (editBtn) { openGradeModal(editBtn.dataset.editGrade); return; }
        const delBtn = e.target.closest('[data-delete-grade]');
        if (delBtn) deleteGrade(delBtn.dataset.deleteGrade);
      });

      // Filter dan daftar Asesmen MINOVA.
      $('quiz-filter-class').addEventListener('change', loadAdminAssessments);
      $('quiz-filter-mode').addEventListener('change', loadAdminAssessments);
      $('quiz-filter-status').addEventListener('change', loadAdminAssessments);
      $('quiz-filter-search').addEventListener('change', loadAdminAssessments);
      // Impor HTML asesmen MINOVA, terpisah dari kuis kompatibilitas lama.
      $('btn-inspect-html-assessment').addEventListener('click', inspectUploadedHtmlAssessment);
      $('btn-preview-assessment-runner').addEventListener('click', () => previewInspectedHtmlAssessment(true));
      $('btn-preview-assessment-student').addEventListener('click', () => previewInspectedHtmlAssessment(false));
      $('btn-import-html-assessment').addEventListener('click', importUploadedHtmlAssessment);
      $('assessment-import-html-file').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 900 * 1024) { showToast('Ukuran file HTML maksimal 900 KB.', 'warning'); e.target.value = ''; return; }
        const reader = new FileReader();
        reader.onload = () => {
          $('assessment-import-html').value = String(reader.result || '');
          clearImportInspection();
          $('html-assessment-reviewed').checked = false;
          $('html-assessment-import-result').classList.add('hidden');
          $('html-assessment-import-result').textContent = '';
          if (!$('assessment-import-filename').value.trim()) $('assessment-import-filename').value = file.name.replace(/\\.html?$/i, '');
          showToast('File HTML asesmen dimuat. Periksa struktur dan kunci sebelum impor.', 'success', 2000);
        };
        reader.onerror = () => showToast('Gagal membaca file HTML.', 'error');
        reader.readAsText(file);
        e.target.value = '';
      });

      $('form-create-teacher').addEventListener('submit', handleCreateTeacher);
      $('form-edit-teacher').addEventListener('submit', handleSaveTeacher);
      $('teacher-accounts-body').addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-edit-teacher]');
        if (editBtn) { openTeacherEditModal(editBtn.dataset.editTeacher); return; }
        const deleteBtn = e.target.closest('[data-delete-teacher]');
        if (deleteBtn) {
          const teacher = APP.teachers.find((item) => item.id === deleteBtn.dataset.deleteTeacher);
          const label = teacher ? `${teacher.name} (${teacher.username})` : deleteBtn.dataset.deleteTeacher;
          confirmAction(
            'Hapus Akun Guru?',
            `Akun ${label} akan dihapus permanen dan tidak bisa masuk ke portal guru lagi.`,
            async () => {
              try {
                await ApiClient.deleteTeacher(deleteBtn.dataset.deleteTeacher);
                await initTeacherManagementSection();
                showToast('Akun guru berhasil dihapus.', 'success');
              } catch (err) {
                showToast(`Gagal menghapus akun guru: ${err.message}`, 'error');
              }
            },
            'Hapus'
          );
          return;
        }
        const button = e.target.closest('[data-teacher-toggle]'); if (!button) return;
        const active = button.dataset.active !== 'true';
        try { await ApiClient.updateTeacher(button.dataset.teacherToggle, { active }); await initTeacherManagementSection(); showToast(active ? 'Akun guru diaktifkan.' : 'Akun guru dinonaktifkan.', 'success'); }
        catch (err) { showToast(err.message, 'error'); }
      });
      $('btn-teacher-refresh').addEventListener('click', loadTeacherPortal);
      $('btn-teacher-logout').addEventListener('click', handleLogout);
      $('teacher-monitoring-grid').addEventListener('click', async (e) => {
        const results = e.target.closest('[data-teacher-results]');
        if (results) { switchPortalSection('teacher', 'analysis'); await loadTeacherResults(results.dataset.teacherResults); }
      });
      $('teacher-assessments-grid').addEventListener('click', async (e) => {
        const preview = e.target.closest('[data-teacher-preview]');
        if (preview) { await previewSavedAssessment(preview.dataset.teacherPreview, 'teacher'); return; }
        const accessToken = e.target.closest('[data-teacher-access-token]');
        if (accessToken) { await openAssessmentAccessTokenModal(accessToken.dataset.teacherAccessToken, accessToken.dataset.assessmentTitle); return; }
        const results = e.target.closest('[data-teacher-results]');
        if (results) { switchPortalSection('teacher', 'analysis'); await loadTeacherResults(results.dataset.teacherResults); return; }
        const publish = e.target.closest('[data-teacher-publish]');
        if (publish) {
          const next = publish.dataset.published !== 'true';
          try { await ApiClient.setAssessmentPublished(publish.dataset.teacherPublish, next); await loadTeacherPortal(); showToast(next ? 'Asesmen diterbitkan.' : 'Asesmen ditarik dari portal murid.', 'success'); }
          catch (err) { showToast(err.message, 'error'); }
        }
      });
      $('form-teacher-material').addEventListener('submit', createTeacherMaterial);
      $('teacher-materials-grid').addEventListener('click', async (e) => {
        const open = e.target.closest('[data-material-open]');
        if (open) { openMaterial('teacher', open.dataset.materialOpen); return; }
        const publish = e.target.closest('[data-teacher-publish]');
        if (publish) {
          const next = publish.dataset.published !== 'true';
          try { await ApiClient.setAssessmentPublished(publish.dataset.teacherPublish, next); await loadTeacherPortal(); showToast(next ? 'Materi diterbitkan.' : 'Materi ditarik dari portal murid.', 'success'); }
          catch (err) { showToast(err.message, 'error'); }
        }
      });
      const studentMaterialList = $('student-materials-list');
      const prefetchStudentMaterial = (event) => {
        const open = event.target.closest('[data-material-open]');
        if (!open || !studentMaterialList.contains(open)) return;
        ApiClient.prefetchMaterial(open.dataset.materialOpen);
      };
      studentMaterialList.addEventListener('pointerover', prefetchStudentMaterial);
      studentMaterialList.addEventListener('focusin', prefetchStudentMaterial);
      studentMaterialList.addEventListener('pointerdown', prefetchStudentMaterial);
      studentMaterialList.addEventListener('click', (e) => {
        const open = e.target.closest('[data-material-open]');
        if (open) openMaterial('student', open.dataset.materialOpen);
      });
      $('btn-close-student-material').addEventListener('click', closeStudentMaterial);
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && $('student-material-viewer')?.classList.contains('material-viewer-fullscreen')) {
          closeStudentMaterial();
        }
      });
      $('form-teacher-live').addEventListener('submit', createTeacherLive);
      $('btn-teacher-live-refresh').addEventListener('click', pollTeacherLive);
      $('btn-teacher-live-copy').addEventListener('click', () => copyText($('teacher-live-link').textContent, 'Tautan Live Session'));
      $('form-teacher-attendance').addEventListener('submit', createTeacherAttendance);
      $('teacher-attendance-date').value = todayISO();
      $('teacher-attendance-list').addEventListener('click', (e) => {
        const button = e.target.closest('[data-teacher-attendance-select]');
        if (!button) return;
        if (button.dataset.teacherAttendanceSelect !== APP.selectedTeacherAttendanceId
          && hasUnsavedAttendance()
          && !window.confirm('Ada kehadiran yang belum disimpan. Pindah sesi dan buang perubahan?')) return;
        APP.selectedTeacherAttendanceId = button.dataset.teacherAttendanceSelect;
        renderTeacherAttendance();
      });
      $('teacher-attendance-detail').addEventListener('click', (e) => {
        const toggle = e.target.closest('[data-attendance-toggle]');
        if (toggle) { toggleTeacherAttendanceSession(toggle.dataset.sessionId, toggle.dataset.attendanceToggle); return; }
        const verify = e.target.closest('[data-attendance-verify]');
        if (verify) { saveTeacherAttendanceRows(APP.selectedTeacherAttendanceId, [verify.closest('tr')], verify); return; }
        if (e.target.closest('[data-attendance-all-present]')) { markAllPresent(); return; }
        const saveAll = e.target.closest('[data-attendance-save-all]');
        if (saveAll) saveTeacherAttendanceRows(APP.selectedTeacherAttendanceId, $$('#teacher-attendance-detail tr[data-dirty]'), saveAll);
      });
      ['input', 'change'].forEach((type) => $('teacher-attendance-detail').addEventListener(type, (e) => {
        const row = e.target.closest('tr[data-student]');
        if (row) row.dataset.dirty = '1';
      }));

      // Hasil dan analisis asesmen MINOVA
      $('btn-create-assessment').addEventListener('click', () => openModal('modal-assessment-create'));
      $('btn-create-assessment-builder').addEventListener('click', () => {
        closeModal('modal-assessment-create');
        openAssessmentBuilder();
      });
      $('btn-create-assessment-import').addEventListener('click', () => {
        closeModal('modal-assessment-create');
        openAssessmentImportModal();
      });
      $('admin-assessments-grid').addEventListener('click', handleAdminAssessmentClick);
      $('form-assessment-edit').addEventListener('submit', saveAssessmentEdit);
      $('assessment-import-html').addEventListener('input', clearImportInspection);
      $('assessment-import-duration').addEventListener('input', (e) => {
        const preview = APP.adminHtmlAssessmentPreview;
        if (!preview) return;
        preview.duration_minutes = Number(e.target.value);
        $('assessment-import-summary-duration').textContent = assessmentDurationLabel(preview.duration_minutes);
      });
      $('form-assessment-access-token').addEventListener('submit', (event) => {
        event.preventDefault();
        const token = $('assessment-access-token-input').value.trim().toUpperCase();
        if (!/^[A-Z]{6}$/.test(token)) { showToast('Token harus tepat 6 huruf kapital A–Z.', 'warning'); return; }
        saveAssessmentAccessToken(token);
      });
      $('assessment-access-token-input').addEventListener('input', (event) => {
        event.target.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
      });
      $('btn-generate-assessment-access-token').addEventListener('click', () => saveAssessmentAccessToken(true));
      $('btn-disable-assessment-access-token').addEventListener('click', disableAssessmentAccessToken);
      $('btn-copy-assessment-access-token').addEventListener('click', () => copyText($('assessment-access-token-value').value, 'Token Try Out'));
      $('assessment-access-token-eye').addEventListener('click', (event) => togglePasswordVisibility('assessment-access-token-value', event.currentTarget));
      $('assessment-access-token-history').addEventListener('click', (event) => {
        const button = event.target.closest('[data-copy-assessment-history]');
        if (button) copyText(button.dataset.copyAssessmentHistory, 'Token Try Out sebelumnya');
      });
      $('form-student-assessment-token').addEventListener('submit', (event) => {
        event.preventDefault();
        const id = APP.studentAssessmentTokenId;
        const token = $('student-assessment-token-value').value.trim().toUpperCase();
        if (!id) return;
        if (!/^[A-Z]{6}$/.test(token)) {
          $('student-assessment-token-error').textContent = 'Masukkan tepat 6 huruf kapital A–Z.';
          $('student-assessment-token-error').classList.remove('hidden');
          return;
        }
        $('student-assessment-token-error').classList.add('hidden');
        startStudentAssessmentAttempt(id, token);
      });
      $('student-assessment-token-value').addEventListener('input', (event) => {
        event.target.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
      });
      $('btn-close-assessment-results').addEventListener('click', () => $('admin-assessment-results-panel').classList.add('hidden'));
      $('btn-teacher-create-assessment').addEventListener('click', openAssessmentBuilder);
      $('form-assessment-builder').addEventListener('submit', saveAssessmentBuilder);
      $$('[data-add-assessment-question]').forEach((button) => {
        button.addEventListener('click', () => assessmentBuilderNewQuestion(button.dataset.addAssessmentQuestion));
      });
      $('assessment-builder-stimulus-enabled').addEventListener('change', (event) => {
        const enabled = event.target.checked;
        APP.assessmentBuilder.stimulus.enabled = enabled;
        $('assessment-builder-stimulus-fields').classList.toggle('hidden', !enabled);
        if (!enabled) APP.assessmentBuilder.questions.forEach((question) => { if (question.structure === 'GROUP') question.structure = 'SINGLE'; });
        renderAssessmentBuilderQuestions();
      });
      $('assessment-builder-stimulus-type').addEventListener('change', (event) => {
        const type = event.target.value;
        APP.assessmentBuilder.stimulus.type = type;
        const isImage = type === 'image';
        $('assessment-builder-stimulus-content-wrap').classList.toggle('hidden', isImage);
        $('assessment-builder-image-wrap').classList.toggle('hidden', !isImage);
        APP.assessmentBuilder.stimulus.content = '';
        $('assessment-builder-stimulus-content').value = '';
        $('assessment-builder-image-file').value = '';
        $('assessment-builder-image-name').textContent = '';
      });
      $('assessment-builder-image-file').addEventListener('change', (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
          showToast('Gunakan gambar PNG, JPG, GIF, atau WebP.', 'warning');
          event.target.value = '';
          return;
        }
        if (file.size > 400 * 1024) {
          showToast('Ukuran gambar maksimal 400 KB.', 'warning');
          event.target.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          APP.assessmentBuilder.stimulus.content = String(reader.result || '');
          $('assessment-builder-image-name').textContent = file.name + ' — siap digunakan sebagai stimulus.';
        };
        reader.onerror = () => showToast('Gagal membaca file gambar.', 'error');
        reader.readAsDataURL(file);
      });
      $('assessment-builder-stimulus-content').addEventListener('input', (event) => {
        APP.assessmentBuilder.stimulus.content = event.target.value;
      });
      $('assessment-builder-questions').addEventListener('click', (event) => {
        const removeQuestion = event.target.closest('[data-ab-remove-question]');
        if (removeQuestion) {
          APP.assessmentBuilder.questions.splice(Number(removeQuestion.dataset.abRemoveQuestion), 1);
          renderAssessmentBuilderQuestions();
          return;
        }

      });
      $('assessment-builder-questions').addEventListener('input', (event) => {
        const element = event.target;
        const index = Number(element.dataset.abQuestion);
        if (!Number.isInteger(index)) return;
        const question = APP.assessmentBuilder && APP.assessmentBuilder.questions[index];
        if (!question) return;
        if (element.dataset.abField === 'prompt' || element.dataset.abField === 'indicator' || element.dataset.abField === 'cognitive_level') {
          question[element.dataset.abField] = element.value;
        } else if (element.dataset.abField === 'points') {
          question.points = Number(element.value);
        } else if (element.dataset.abOptionText !== undefined) {
          question.options[Number(element.dataset.abOptionText)].text = element.value;
        } else if (element.dataset.abStatementText !== undefined) {
          question.statements[Number(element.dataset.abStatementText)].text = element.value;
        }
      });
      $('assessment-builder-questions').addEventListener('change', (event) => {
        const element = event.target;
        const index = Number(element.dataset.abQuestion);
        if (!Number.isInteger(index)) return;
        const question = APP.assessmentBuilder && APP.assessmentBuilder.questions[index];
        if (!question) return;
        if (element.dataset.abField === 'cognitive_level') {
          question.cognitive_level = element.value;
        } else if (element.dataset.abField === 'points') {
          question.points = Number(element.value);
        } else if (element.dataset.abCorrect !== undefined) {
          const value = element.value;
          if (question.type === 'MCQ') question.answer = [value];
          else if (element.checked) {
            if (!question.answer.includes(value)) question.answer.push(value);
          } else question.answer = question.answer.filter((id) => id !== value);
        } else if (element.dataset.abStructure !== undefined) {
          question.structure = element.value;
        } else if (element.dataset.abCategoryMode !== undefined) {
          question.categoryMode = element.value;
          renderAssessmentBuilderQuestions();
        } else if (element.dataset.abStatementAnswer !== undefined) {
          question.statements[Number(element.dataset.abStatementAnswer)].answer = element.value;
        }
      });
      $('btn-assessment-builder-preview').addEventListener('click', () => {
        const preview = $('assessment-builder-preview');
        const opening = preview.classList.contains('hidden');
        if (opening) renderAssessmentBuilderPreview();
        preview.classList.toggle('hidden', !opening);
        $('btn-assessment-builder-preview').setAttribute('aria-expanded', String(opening));
        $('btn-assessment-builder-preview').textContent = opening ? 'Sembunyikan Pratinjau' : 'Lihat Pratinjau';
      });
      $('assessment-results-select').addEventListener('change', (e) => loadAssessmentResults(e.target.value));
      $('btn-preview-selected-assessment').addEventListener('click', () => {
        const id = $('assessment-results-select').value;
        if (id) previewSavedAssessment(id, 'admin');
        else showToast('Pilih asesmen terlebih dahulu.', 'warning');
      });
      $('btn-refresh-assessment-results').addEventListener('click', () => initAssessmentResultsSection());

      // Admin Live Session
      $('form-create-live').addEventListener('submit', handleCreateLiveSession);
      $('btn-copy-live-code').addEventListener('click', copyActiveLiveCode);
      $('btn-copy-live-link').addEventListener('click', copyActiveLiveLink);
      $('btn-live-poll-now').addEventListener('click', () => pollActiveLiveSession(false));
      $('live-auto-poll').addEventListener('change', (e) => {
        if (e.target.checked) startAdminLivePolling();
        else stopAdminLivePolling();
      });

      // Student Portal
      $('btn-student-refresh').addEventListener('click', loadStudentPortal);
      $('btn-student-logout').addEventListener('click', handleLogout);
      ['student-attendance-filter-month','student-attendance-filter-subject','student-attendance-filter-status'].forEach((id) => {
        $(id).addEventListener('change', renderStudentAttendance);
      });

      $('student-quizzes-grid').addEventListener('click', (e) => {
        const review = e.target.closest('[data-review-student-assessment]');
        if (review) return previewSavedAssessment(review.dataset.reviewStudentAssessment, 'student');
        const btn = e.target.closest('[data-start-student-assessment]');
        if (btn && !btn.disabled) handleStartStudentAssessment(btn.dataset.startStudentAssessment);
      });

      // Fullframe HTML assessment viewer (rendered from safe text projection)
      $('assessment-runner-question-card').addEventListener('click', (event) => {
        const zoom = event.target.closest('[data-assessment-zoom]');
        if (zoom) openAssessmentMediaZoom(zoom);
        const size = event.target.closest('[data-question-size]');
        if (size) setAssessmentQuestionScale(size.dataset.questionSize);
      });
      $('assessment-media-zoom').addEventListener('close', () => $('assessment-media-zoom-content').replaceChildren());
      $('assessment-media-double').addEventListener('click', () => {
        const magnified = $('assessment-media-zoom-content').classList.toggle('is-magnified');
        $('assessment-media-double').setAttribute('aria-pressed', String(magnified));
      });
      setAssessmentQuestionScale('reset');
      if (typeof ResizeObserver === 'function') {
        const topbar = $('assessment-runner-topbar');
        new ResizeObserver(() => {
          $('view-assessment-runner').style.setProperty('--assessment-stimulus-top', `${topbar.offsetHeight + 6}px`);
        }).observe(topbar, { box: 'border-box' });
      }
      $('assessment-runner-stimulus-wrap').addEventListener('click', (event) => {
        const size = event.target.closest('[data-reading-size]');
        if (size) setReadingScale(Number(size.dataset.readingSize));
        else if (event.target.closest('#assessment-stimulus-open')) setStimulusReading(true);
        else if (event.target.closest('.assessment-stimulus-close, .assessment-stimulus-answer')) setStimulusReading(false);
      });
      window.addEventListener('popstate', () => {
        if ($('assessment-runner-stimulus-wrap').classList.contains('is-reading')) setStimulusReading(false);
      });
      window.matchMedia('(max-width: 767px)').addEventListener('change', (event) => {
        if (!event.matches && $('assessment-runner-stimulus-wrap').classList.contains('is-reading')) setStimulusReading(false);
      });
      $('assessment-runner-nav-open').addEventListener('click', () => {
        if (!APP.assessmentRunner.active || APP.assessmentRunner.submitting || APP.assessmentRunner.submitted) return;
        openModal('modal-assessment-question-nav');
      });
      $('assessment-runner-nav').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-assessment-goto]');
        if (!btn) return;
        navigateAssessmentQuestion(btn.dataset.assessmentGoto);
      });
      $('assessment-runner-header-toggle').addEventListener('click', () => {
        const header = $('assessment-runner-topbar');
        const expanded = header.classList.toggle('is-expanded');
        $('assessment-runner-meta').classList.toggle('hidden', !expanded);
        $('assessment-runner-header-toggle').setAttribute('aria-expanded', String(expanded));
        $('assessment-runner-header-toggle').textContent = expanded ? 'Ringkas' : 'Detail';
      });
      $('assessment-runner-flag').addEventListener('click', toggleAssessmentDoubt);
      $('form-assessment-purge').addEventListener('submit', submitArchiveDelete);
      $('assessment-purge-word').addEventListener('input', (event) => {
        $('assessment-purge-submit').disabled = event.target.value.trim() !== 'SETUJU';
      });
      document.addEventListener('visibilitychange', () => {
        trackAssessmentItemTime();
        if (document.hidden) {
          const state = APP.assessmentRunner;
          if (state.active && !state.submitting && !state.submitted) saveAssessmentRunnerDraft(true);
          examLeft();
        } else examReturned();
      });
      window.addEventListener('blur', () => setTimeout(examLeft, 0));
      window.addEventListener('focus', examReturned);
      setInterval(examTick, 1000);
      ['copy', 'cut', 'contextmenu', 'dragstart'].forEach((type) => $('view-assessment-runner').addEventListener(type, (e) => {
        if (isExamRunning()) e.preventDefault();
      }));
      $('assessment-runner-answer').addEventListener('change', (e) => {
        const state = APP.assessmentRunner;
        const q = state.assessment?.questions?.[state.currentIndex];
        if (!q || state.submitting || state.submitted) return;
        if (e.target.matches('[data-assessment-choice]')) {
          if (q.type === 'MCMA') {
            const picked = [...$('assessment-runner-answer').querySelectorAll('[data-assessment-choice]:checked')].map((el) => el.value);
            state.answers[q.id] = picked;
          } else state.answers[q.id] = e.target.value;
          saveAssessmentRunnerDraft();
          renderAssessmentQuestion();
        } else if (e.target.matches('[data-assessment-category]')) {
          state.answers[q.id] = { ...(state.answers[q.id] || {}), [e.target.dataset.assessmentCategory]: e.target.value };
          saveAssessmentRunnerDraft();
          const { name, value } = e.target;
          renderAssessmentQuestion();
          [...$('assessment-runner-answer').querySelectorAll('[data-assessment-category]')]
            .find((el) => el.name === name && el.value === value)?.focus();
        }
      });
      $('assessment-runner-prev').addEventListener('click', () => {
        navigateAssessmentQuestion(APP.assessmentRunner.currentIndex - 1);
      });
      $('assessment-runner-next').addEventListener('click', () => {
        navigateAssessmentQuestion(APP.assessmentRunner.currentIndex + 1);
      });
      $('assessment-runner-submit').addEventListener('click', () => submitStudentAssessment(false));
      $('assessment-runner-review').addEventListener('click', () => previewSavedAssessment(APP.assessmentRunner.assessment.id, 'student'));
      $('assessment-runner-exit').addEventListener('click', exitAssessmentRunner);
      $('assessment-runner-back').addEventListener('click', () => { switchView('student'); loadStudentPortal(); });

      // Quiz Runner
      $('btn-runner-exit').addEventListener('click', exitQuizRunner);
      $('btn-runner-done-back').addEventListener('click', exitQuizRunner);
      $('runner-q-nav').addEventListener('click', (e) => {
        const pill = e.target.closest('[data-runner-goto]');
        if (!pill) return;
        APP.runner.currentIndex = Number(pill.dataset.runnerGoto);
        renderRunnerStructured();
      });
      $('btn-runner-prev').addEventListener('click', () => {
        if (APP.runner.currentIndex > 0) {
          APP.runner.currentIndex -= 1;
          renderRunnerStructured();
        }
      });
      $('btn-runner-next').addEventListener('click', () => {
        if (APP.runner.currentIndex < APP.runner.questions.length - 1) {
          APP.runner.currentIndex += 1;
          renderRunnerStructured();
        }
      });
      const askSubmitRunner = () => {
        const total = APP.runner.questions.length;
        const answered = APP.runner.questions.filter((q, i) => isRunnerQuestionAnswered(q, i)).length;
        const msg = answered < total
          ? `Baru ${answered} dari ${total} soal yang terjawab. Tetap kumpulkan sekarang?`
          : `Seluruh ${total} soal sudah terjawab. Yakin ingin mengumpulkan jawaban?`;
        confirmAction('Kumpulkan Jawaban?', msg, () => submitRunnerQuiz(false), 'Kumpulkan');
      };
      $('btn-runner-submit').addEventListener('click', askSubmitRunner);
      $('btn-runner-submit-side').addEventListener('click', askSubmitRunner);
      $('btn-runner-html-submit').addEventListener('click', () => {
        confirmAction('Kumpulkan Kuis HTML?', 'Pastikan Anda telah menyelesaikan kuis di dalam bingkai sebelum mengumpulkan.', () => submitRunnerQuiz(false), 'Kumpulkan');
      });

      const runnerInputArea = $('runner-q-input-area');
      runnerInputArea.addEventListener('change', (e) => {
        const el = e.target;
        if (el.dataset.runnerMc !== undefined) {
          APP.runner.answers[el.dataset.runnerMc] = Number(el.value);
          renderRunnerStructured();
          scheduleRunnerAutosave();
        } else if (el.dataset.runnerMs !== undefined) {
          const key = el.dataset.runnerMs;
          const val = Number(el.value);
          const cur = Array.isArray(APP.runner.answers[key]) ? [...APP.runner.answers[key]] : [];
          if (el.checked && !cur.includes(val)) cur.push(val);
          else if (!el.checked) APP.runner.answers[key] = cur.filter((x) => x !== val);
          if (el.checked) APP.runner.answers[key] = cur;
          renderRunnerStructured();
          scheduleRunnerAutosave();
        } else if (el.dataset.runnerMatch !== undefined) {
          const key = el.dataset.runnerMatch;
          const left = el.dataset.matchLeft;
          const cur = APP.runner.answers[key] && typeof APP.runner.answers[key] === 'object'
            ? { ...APP.runner.answers[key] }
            : {};
          cur[left] = el.value;
          APP.runner.answers[key] = cur;
          scheduleRunnerAutosave();
          // Perbarui indikator progress tanpa menggambar ulang select
          const answeredCount = APP.runner.questions.filter((q, i) => isRunnerQuestionAnswered(q, i)).length;
          $('runner-progress-text').textContent = `${answeredCount} / ${APP.runner.questions.length} terjawab`;
          $('runner-progress-fill').style.width = `${Math.round((answeredCount / APP.runner.questions.length) * 100)}%`;
        }
      });
      runnerInputArea.addEventListener('input', (e) => {
        const el = e.target;
        if (el.dataset.runnerText !== undefined) {
          APP.runner.answers[el.dataset.runnerText] = el.value;
          scheduleRunnerAutosave();
          const answeredCount = APP.runner.questions.filter((q, i) => isRunnerQuestionAnswered(q, i)).length;
          $('runner-progress-text').textContent = `${answeredCount} / ${APP.runner.questions.length} terjawab`;
          $('runner-progress-fill').style.width = `${Math.round((answeredCount / APP.runner.questions.length) * 100)}%`;
        }
      });

      // Listener postMessage dari iframe kuis HTML & live session
      window.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        const runnerFrame = $('runner-html-iframe');
        if (APP.runner.active && APP.runner.quiz?.mode === 'html' && runnerFrame && event.source === runnerFrame.contentWindow) {
          if (msg.type === 'tka-draft') {
            if (msg.draft && typeof msg.draft === 'object' && JSON.stringify(msg.draft).length <= 200000) {
              APP.runner.answers = msg.draft;
              scheduleRunnerAutosave();
            }
            return;
          }
          if (msg.type === 'TKA_QUIZ_SUBMIT' || msg.type === 'QUIZ_SUBMIT' || msg.type === 'tka-submit') {
            const extra = {};
            if (msg.result !== undefined) extra.result = msg.result;
            if (msg.score !== undefined && msg.score !== null && !Number.isNaN(Number(msg.score))) extra.score = Number(msg.score);
            if (msg.answers && typeof msg.answers === 'object') APP.runner.answers = msg.answers;
            submitRunnerQuiz(false, extra);
            return;
          }
        }

        const liveFrame = $('live-session-iframe');
        if (APP.liveRunner?.active && !APP.liveRunner.submitted && liveFrame && event.source === liveFrame.contentWindow) {
          if (msg.type === 'tka-draft' && APP.liveRunner.started) {
            if (msg.draft && typeof msg.draft === 'object' && JSON.stringify(msg.draft).length <= 200000) {
              APP.liveRunner.sheet = msg.draft;
              saveDraft(liveDraftKey(APP.liveRunner.code), APP.liveRunner.deadline, { name: APP.liveRunner.name, sheet: msg.draft });
            }
            return;
          }
          if (msg.type === 'tka-submit' || msg.type === 'TKA_QUIZ_SUBMIT' || msg.type === 'QUIZ_SUBMIT') {
            APP.liveRunner.lastResult = msg.result ?? msg.answers ?? msg;
            submitLiveAttempt(false);
          }
        }
      });

      // Live Runner Peserta (Kuis HTML)
      $('form-live-join').addEventListener('submit', (e) => { e.preventDefault(); startLiveFrame(); });
      $('btn-live-submit').addEventListener('click', () => {
        confirmAction('Kumpulkan Jawaban?', 'Pastikan Anda telah menyelesaikan kuis sebelum mengumpulkan.', () => submitLiveAttempt(false), 'Kumpulkan');
      });
      $('btn-live-leave').addEventListener('click', () => {
        confirmAction('Keluar Live Session?', 'Yakin ingin meninggalkan sesi live ini?', leaveLiveRunner, 'Keluar');
      });
      $('btn-live-done-home').addEventListener('click', leaveLiveRunner);

      window.addEventListener('online', () => { syncPendingAttemptRecoveries(); syncPendingLiveRecoveries(); });

      // Peringatan sebelum menutup tab jika ada perubahan belum disimpan / kuis aktif
      window.addEventListener('beforeunload', (e) => {
        if ((APP.role === 'admin' && APP.isDirty) || (APP.runner.active && !APP.runner.submitted)
          || (APP.assessmentRunner.active && !APP.assessmentRunner.submitted)
          || (APP.role === 'teacher' && hasUnsavedAttendance())
          || (APP.liveRunner?.active && APP.liveRunner.started && !APP.liveRunner.submitted)) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
    }

    document.addEventListener('DOMContentLoaded', () => {
      setTeacherMenuOpen(false);
      window.matchMedia('(max-width: 900px) and (orientation: portrait)').addEventListener('change', () => setTeacherMenuOpen(false));
      buildQuickMenu('admin', '#admin-nav .nav-item', 'admin-quick-menu');
      buildQuickMenu('teacher', '#teacher-sidebar .role-portal-nav', 'teacher-quick-menu');
      bindAllEvents();
      updateAdminPinSetupVisibility();
      restoreSessionOnBoot();
    });
