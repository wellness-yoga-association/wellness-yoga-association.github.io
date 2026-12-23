/* 웰니스요가협회 TTC 전용 수련앱 v1 — 수련생 4탭 + 선생님 모드
   서버: https://yelli-license-api.vercel.app/api/ttc/* (lib/ttc-api.js · inquiries 재사용)
   아사나: /ttc/poses-data.js (옐리노트 index.html 664종 POSES·SPRITE_TILE 읽기 전용 복사) */
(function () {
  'use strict';

  var API_DEFAULT = 'https://yelli-license-api.vercel.app';
  var qs = new URLSearchParams(location.search);
  var API_BASE = String(qs.get('api') || API_DEFAULT).replace(/\/+$/, '');
  var TOKEN_KEY = 'ttc_token_v1';
  var COHORT_KEY = 'ttc_admin_cohort_v1';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var KIND = {
    asana: { label: '아사나', emoji: '🧘', cls: 'k-asana' },
    bandha: { label: '반다', emoji: '🔒', cls: 'k-bandha' },
    mudra: { label: '무드라', emoji: '🤲', cls: 'k-mudra' },
    breath: { label: '호흡법', emoji: '🌬️', cls: 'k-breath' },
    philosophy: { label: '요가 철학', emoji: '📖', cls: 'k-philosophy' }
  };
  var KIND_LIST = ['asana', 'bandha', 'mudra', 'breath', 'philosophy'];
  var CAT_KO = { seated: '앉기', standing: '스탠딩', core: '코어', fold: '전굴', backbend: '후굴', hips: '골반' };
  var CHECK_POINTS = [
    '호흡이 흐르는지', '정렬이 무너지지 않는지', '양쪽 균형 비교', '시선(drishti) 고정',
    '큐잉 타이밍 연습', '손·발 위치 확인', '턱·어깨 긴장 풀기', '마무리 이완까지'
  ];
  var LOUNGE_TAGS = ['수련 인증', '오늘의 발견', '응원'];
  var TAG_CLASS = { '수련 인증': 'tag-proof', '오늘의 발견': 'tag-discovery', '응원': 'tag-cheer' };

  var POSE_MAP = {};
  (window.TTC_POSES || []).forEach(function (p) { POSE_MAP[p.id] = p; });

  var S = {
    token: null,
    role: null,
    state: null,
    adminState: null,
    adminCohortId: localStorage.getItem(COHORT_KEY) || '',
    tab: 'notes',
    filterKind: 'all',
    journalDraft: null,
    loungeTag: '',
    busy: false,
    adminTab: 'weeks',
    confirmCb: null,
    toastTimer: null
  };
  var A = {
    editor: null,
    picker: { open: false, query: '', cat: 'all' },
    inboxFilter: 'need',
    fbEditing: null,
    showNewCohort: false
  };

  // ---------------------------------------------------------------- 유틸

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function genId(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 10);
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayKst() {
    return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  function fmtDateKo(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' }).format(d);
    } catch (e) { return ''; }
  }
  function fmtDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    } catch (e) { return ''; }
  }
  function fmtAgo(iso) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    var diff = Date.now() - t;
    if (diff < 0) diff = 0;
    var min = Math.floor(diff / 60000);
    if (min < 1) return '방금 전';
    if (min < 60) return min + '분 전';
    var hr = Math.floor(min / 60);
    if (hr < 24) return hr + '시간 전';
    if (hr < 48) return '어제';
    var d = new Date(t);
    var kst = new Date(t + 9 * 60 * 60 * 1000);
    return (kst.getUTCMonth() + 1) + '/' + kst.getUTCDate() + ' ' + pad2(kst.getUTCHours()) + ':' + pad2(kst.getUTCMinutes());
  }
  function shortDate(ymd) {
    if (!ymd) return '';
    var p = String(ymd).split('-');
    if (p.length !== 3) return ymd;
    return Number(p[1]) + '/' + Number(p[2]);
  }
  function poseImgStyle(poseId, cat) {
    var sp = (window.TTC_SPRITE || {})[cat];
    var tile = (window.TTC_TILE || {})[poseId];
    if (!sp || !tile) return '';
    var col = tile[0], row = tile[1];
    var px = sp.cols > 1 ? (col / (sp.cols - 1)) * 100 : 0;
    var py = sp.rows > 1 ? (row / (sp.rows - 1)) * 100 : 0;
    return 'background-image:url(\'' + sp.src + '\');background-size:' + (sp.cols * 100) + '% ' + (sp.rows * 100) + '%;background-position:' + px.toFixed(3) + '% ' + py.toFixed(3) + '%;';
  }
  function emptyBox(ico, title, sub) {
    return '<div class="empty-box"><div class="empty-ico">' + ico + '</div><div class="empty-title">' + esc(title) + '</div><div class="empty-sub">' + esc(sub) + '</div></div>';
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(S.toastTimer);
    S.toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2300);
  }

  // ---------------------------------------------------------------- API

  function api(path, opts) {
    var o = opts || {};
    var headers = { Accept: 'application/json' };
    if (o.body !== undefined) headers['Content-Type'] = 'application/json';
    if (S.token && !o.noAuth) headers.Authorization = 'Bearer ' + S.token;
    return fetch(API_BASE + path, {
      method: o.method || 'GET',
      headers: headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined
    }).catch(function () {
      var err = new Error('인터넷 연결을 확인해 주세요.');
      err.network = true;
      throw err;
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }
        if (!res.ok || !data || data.ok === false) {
          var err = new Error((data && data.error) || ('요청을 처리하지 못했어요 (' + res.status + ')'));
          err.status = res.status;
          err.code = data && data.code;
          throw err;
        }
        return data;
      });
    });
  }

  function saveToken(t) {
    S.token = t || null;
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }

  // ---------------------------------------------------------------- 화면 전환·로그인

  function showScreen(id) {
    ['screenLogin', 'screenApp', 'screenAdmin'].forEach(function (x) {
      $('#' + x).classList.toggle('hidden', x !== id);
    });
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
  }

  function showLogin(msg) {
    S.state = null;
    S.adminState = null;
    S.role = null;
    S.journalDraft = null;
    S.adminTab = 'weeks';
    A.editor = null;
    A.fbEditing = null;
    $('#loginError').textContent = msg || '';
    $('#teacherError').textContent = '';
    showScreen('screenLogin');
  }

  function doEnter() {
    var code = ($('#loginCode').value || '').trim();
    var nick = ($('#loginNick').value || '').trim();
    var pin = ($('#loginPin').value || '').trim();
    var errEl = $('#loginError');
    errEl.textContent = '';
    if (!code) { errEl.textContent = '기수 초대 코드를 적어 주세요.'; return; }
    if (nick.length < 2 || nick.length > 12) { errEl.textContent = '별명은 2~12자로 적어 주세요.'; return; }
    if (!/^\d{4}$/.test(pin)) { errEl.textContent = 'PIN은 숫자 4자리로 정해 주세요.'; return; }
    var btn = $('#btnEnter');
    if (btn.disabled) return;
    btn.disabled = true;
    var orig = btn.textContent;
    btn.textContent = '입장하는 중…';
    api('/api/ttc/auth', {
      method: 'POST', noAuth: true,
      body: { action: 'enter', inviteCode: code, nickname: nick, pin: pin }
    }).then(function (data) {
      saveToken(data.token);
      var created = !!data.created;
      var nm = data.member ? data.member.nickname : nick;
      return loadStudent().then(function () {
        if (created) toast('환영해요, ' + nm + '님! 🌱 처음 등록됐어요');
      });
    }).catch(function (e) {
      errEl.textContent = e.message || '입장하지 못했어요.';
    }).then(function () {
      btn.disabled = false;
      btn.textContent = orig;
    });
  }

  function doTeacherLogin() {
    var pin = ($('#teacherPin').value || '').trim();
    var errEl = $('#teacherError');
    errEl.textContent = '';
    if (!pin) { errEl.textContent = '관리자 PIN을 적어 주세요.'; return; }
    var btn = $('#btnTeacherEnter');
    if (btn.disabled) return;
    btn.disabled = true;
    var orig = btn.textContent;
    btn.textContent = '확인하는 중…';
    api('/api/ttc/auth', { method: 'POST', noAuth: true, body: { action: 'admin_login', pin: pin } })
      .then(function (data) {
        saveToken(data.token);
        $('#teacherPin').value = '';
        return loadAdmin();
      })
      .catch(function (e) {
        errEl.textContent = e.message || '선생님 인증에 실패했어요.';
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = orig;
      });
  }

  function loadStudent() {
    return api('/api/ttc/state').then(function (data) {
      if (data.role === 'admin') {
        S.role = 'admin';
        return loadAdmin();
      }
      S.state = data;
      S.role = 'member';
      var cohortName = (data.cohort && data.cohort.name) ? data.cohort.name : '웰니스요가협회';
      $('#studentCohortLabel').textContent = cohortName + ' · ' + ((data.cohort && data.cohort.inviteCode) || '');
      $('#studentNickChip').textContent = '🌱 ' + ((data.member && data.member.nickname) || '');
      showScreen('screenApp');
      renderStudent();
    }).catch(function (e) {
      if (e.status === 401) {
        saveToken(null);
        showLogin(e.code === 'MEMBER_GONE' ? '수련생 정보를 찾을 수 없어요. 다시 입장해 주세요.' : '다시 입장해 주세요.');
        return;
      }
      throw e;
    });
  }

  function loadAdmin() {
    var q = S.adminCohortId ? ('?cohortId=' + encodeURIComponent(S.adminCohortId)) : '';
    return api('/api/ttc/state' + q).then(function (data) {
      if (data.role !== 'admin') {
        saveToken(null);
        showLogin('선생님 인증이 필요해요.');
        return;
      }
      S.adminState = data;
      S.role = 'admin';
      if (data.cohort && data.cohort.id) {
        S.adminCohortId = data.cohort.id;
        localStorage.setItem(COHORT_KEY, data.cohort.id);
      }
      $('#teacherError').textContent = '';
      showScreen('screenAdmin');
      renderAdminTop();
      renderAdminNav();
      renderAdminTab();
    }).catch(function (e) {
      if (e.status === 401 || e.status === 403) {
        saveToken(null);
        showLogin('선생님 인증이 끝났어요. 관리자 PIN으로 다시 들어와 주세요.');
        return;
      }
      throw e;
    });
  }

  // ---------------------------------------------------------------- 수련생 화면

  function switchTab(tab) {
    S.tab = tab;
    $$('.nav-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); });
    var ids = { notes: 'tabNotes', journal: 'tabJournal', lounge: 'tabLounge', me: 'tabMe' };
    Object.keys(ids).forEach(function (k) { $('#' + ids[k]).classList.toggle('hidden', k !== tab); });
    renderStudent();
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
  }

  function renderStudent() {
    if (!S.state) return;
    if (S.tab === 'notes') renderNotes();
    else if (S.tab === 'journal') renderJournal();
    else if (S.tab === 'lounge') renderLounge();
    else renderMe();
  }

  function poseOf(it) {
    if (!it) return null;
    return POSE_MAP[it.poseId] || null;
  }

  function noteCard(it, w) {
    var k = KIND[it.kind] || KIND.asana;
    var pose = it.kind === 'asana' ? poseOf(it) : null;
    var cat = it.cat || (pose && pose.cat) || '';
    var thumb = it.kind === 'asana'
      ? '<div class="pose-thumb" role="img" aria-label="' + esc(it.name) + ' 그림" style="' + poseImgStyle(it.poseId, cat) + '"></div>'
      : '';
    var sub = it.kind === 'asana' ? (it.sanskrit || (pose && pose.sanskrit) || '') : (it.sub || '');
    var html = '<article class="note-card">';
    html += '<div class="note-top">' + thumb + '<div class="note-heading">';
    html += '<span class="badge ' + k.cls + '">' + k.emoji + ' ' + k.label + '</span>';
    html += '<h4 class="note-name">' + esc(it.name) + '</h4>';
    if (sub) html += '<div class="note-sub">' + esc(sub) + '</div>';
    if (it.kind === 'asana' && pose && pose.dur) html += '<div class="note-dur">⏱ ' + esc(pose.dur) + '</div>';
    html += '</div></div>';
    if (it.desc) html += '<p class="note-desc">' + esc(it.desc) + '</p>';
    if (it.points) html += '<div class="mini-block"><div class="mini-label">🧭 정렬 포인트</div><div class="mini-text">' + esc(it.points) + '</div></div>';
    if (it.caution) html += '<div class="mini-block warn"><div class="mini-label">⚠️ 주의점</div><div class="mini-text">' + esc(it.caution) + '</div></div>';
    if (it.cue) html += '<div class="cue-block"><div class="cue-label">🎙️ 선생님 기본 큐잉</div><div class="cue-text">“' + esc(it.cue) + '”</div></div>';
    html += '<button class="btn soft small full" data-action="journal-from" data-week="' + esc(w.id) + '" data-item="' + esc(it.id) + '">✍️ 이 내용으로 일지 쓰기</button>';
    html += '</article>';
    return html;
  }

  function renderNotes() {
    var st = S.state;
    var el = $('#tabNotes');
    var weeks = st.weeks || [];
    var allItems = weeks.reduce(function (n, w) { return n + (w.items || []).length; }, 0);
    var html = '<div class="page-head"><h2 class="page-title">수업노트</h2>'
      + '<p class="page-sub">선생님이 <b>발행한 주차</b>만 차례로 열려요. 지난 주차는 복습으로 남아 있어요.</p></div>';
    html += '<div class="stat-strip">'
      + '<div class="stat-cell"><div class="stat-num">' + weeks.length + '<small>주차</small></div><div class="stat-label">발행된 주차</div></div>'
      + '<div class="stat-cell"><div class="stat-num">' + allItems + '<small>개</small></div><div class="stat-label">쌓인 수업 내용</div></div>'
      + '<div class="stat-cell"><div class="stat-num">' + (st.cohort.weeksTotal || 12) + '<small>주</small></div><div class="stat-label">전체 과정</div></div>'
      + '</div>';
    if (!weeks.length) {
      html += emptyBox('🌱', '아직 발행된 주차가 없어요', '선생님이 첫 주차를 발행하면 여기에 차곡차곡 보여요. 조금만 기다려 주세요!');
      el.innerHTML = html;
      return;
    }
    var counts = { all: allItems };
    KIND_LIST.forEach(function (k) { counts[k] = 0; });
    weeks.forEach(function (w) { (w.items || []).forEach(function (it) { counts[it.kind] = (counts[it.kind] || 0) + 1; }); });
    html += '<div class="chips-row" style="margin-bottom:4px">';
    ['all'].concat(KIND_LIST).forEach(function (k) {
      var label = k === 'all' ? '전체' : KIND[k].label;
      html += '<button class="chip ' + (S.filterKind === k ? 'on' : '') + '" data-action="filter-kind" data-kind="' + k + '">'
        + label + ' <span class="cnt">' + (counts[k] || 0) + '</span></button>';
    });
    html += '</div>';

    weeks.forEach(function (w) {
      var items = (w.items || []).filter(function (it) { return S.filterKind === 'all' || it.kind === S.filterKind; });
      if (!items.length) return;
      html += '<section class="week-block">';
      html += '<div class="week-head"><div class="week-num">' + w.order + '</div><div class="week-titles">'
        + '<div class="week-kicker">' + w.order + '주차 · 수업노트</div>'
        + '<h3 class="week-title">' + esc(w.title) + '</h3>'
        + (w.theme ? '<div class="week-theme">' + esc(w.theme) + '</div>' : '')
        + (w.note ? '<div class="week-note">' + esc(w.note) + '</div>' : '')
        + '</div></div>';
      html += '<div class="week-meta"><span class="badge k-open">✓ 발행됨</span><span class="week-count">'
        + items.length + '개 내용' + (S.filterKind !== 'all' ? ' · ' + KIND[S.filterKind].label : '') + '</span></div>';
      html += '<div class="note-list">';
      items.forEach(function (it) { html += noteCard(it, w); });
      html += '</div></section>';
    });
    el.innerHTML = html;
  }

  // ---- 수련일지

  function journalFormHtml(d) {
    var ref = d.ref;
    var checks = d.checks || [];
    var html = '<div class="card form-card" id="journalForm">';
    html += '<div class="form-head"><h3>' + (d.id ? '일지 고치기' : '새 수련일지') + '</h3>'
      + '<button class="btn mini plain" data-action="journal-cancel">취소</button></div>';
    if (ref) {
      html += '<div class="ref-chip">📎 ' + (ref.weekOrder ? ref.weekOrder + '주차 · ' : '') + esc(ref.itemTitle || ref.weekTitle || '') + '</div>';
    }
    html += '<div class="f-group"><div class="f-label">수련 장소</div><div class="chips-row">';
    ['타 요가원', '셀프 수련'].forEach(function (p) {
      html += '<button class="chip place-chip ' + (d.place === p ? 'on' : '') + '" data-action="place-chip" data-place="' + p + '">' + p + '</button>';
    });
    html += '</div></div>';
    html += '<div class="f-group"><div class="f-label">관찰 포인트 체크 <span class="f-hint">여러 개 고를 수 있어요</span></div><div class="chips-wrap">';
    CHECK_POINTS.forEach(function (c) {
      html += '<button class="chip check-chip ' + (checks.indexOf(c) !== -1 ? 'on' : '') + '" data-action="check-chip" data-check="' + esc(c) + '">' + esc(c) + '</button>';
    });
    // 이미 저장된 일지에 목록에 없는 체크가 있으면 함께 보여 준다
    checks.forEach(function (c) {
      if (CHECK_POINTS.indexOf(c) === -1) {
        html += '<button class="chip check-chip on" data-action="check-chip" data-check="' + esc(c) + '">' + esc(c) + '</button>';
      }
    });
    html += '</div></div>';
    html += '<div class="f-group"><label class="f-label" for="jFeeling">수련 후 느낌</label>'
      + '<textarea id="jFeeling" class="input area" maxlength="2000" placeholder="오늘 몸과 마음은 어땠나요? 자세히 쓰지 않아도 괜찮아요.">' + esc(d.feeling || '') + '</textarea></div>';
    html += '<div class="f-group"><label class="f-label" for="jQuestion">궁금한 점</label>'
      + '<textarea id="jQuestion" class="input area" maxlength="2000" placeholder="선생님께 물어보고 싶은 점을 적어 주세요.">' + esc(d.question || '') + '</textarea></div>';
    html += '<div class="f-group"><label class="f-label" for="jCueing">나만의 큐잉 연습</label>'
      + '<textarea id="jCueing" class="input area" maxlength="2000" placeholder="예: 숨을 내쉬며 어깨를 멀리 내려놓으세요.">' + esc(d.cueing || '') + '</textarea></div>';
    html += '<button class="btn primary big" data-action="journal-save"' + (S.busy ? ' disabled' : '') + '>'
      + (d.id ? '일지 고쳐 저장하기' : '일지 저장하기 🌱') + '</button>';
    html += '<div class="form-hint">일지를 저장할 때마다 내 기록의 수련 도장이 하나씩 찍혀요.</div>';
    html += '</div>';
    return html;
  }

  function journalCard(j) {
    var fb = j.feedbacks || [];
    var html = '<article class="card journal-card">';
    html += '<div class="journal-head"><div class="journal-date">' + fmtDateKo(j.createdAt) + '</div><div class="journal-badges">'
      + (j.place ? '<span class="badge place-badge">' + esc(j.place) + '</span>' : '')
      + (fb.length ? '<span class="badge fb-badge">🍀 선생님 피드백 ' + fb.length + '</span>' : '')
      + '</div></div>';
    if (j.ref) {
      html += '<div class="ref-chip">📎 ' + (j.ref.weekOrder ? j.ref.weekOrder + '주차 · ' : '') + esc(j.ref.itemTitle || j.ref.weekTitle || '') + '</div>';
    }
    if (j.checks && j.checks.length) {
      html += '<div class="check-tags">' + j.checks.map(function (c) { return '<span class="check-tag">✓ ' + esc(c) + '</span>'; }).join('') + '</div>';
    }
    if (j.feeling) html += '<div class="j-section"><div class="j-label">느낌</div><p class="j-text">' + esc(j.feeling) + '</p></div>';
    if (j.question) html += '<div class="j-section"><div class="j-label">궁금한 점</div><p class="j-text">' + esc(j.question) + '</p></div>';
    if (j.cueing) html += '<div class="j-section cue"><div class="j-label">🎙️ 나만의 큐잉 연습</div><p class="j-text">“' + esc(j.cueing) + '”</p></div>';
    if (fb.length) {
      html += '<div class="fb-block"><div class="fb-head">🍀 선생님의 1:1 피드백</div>';
      fb.forEach(function (f) {
        html += '<div class="fb-item"><p class="fb-text">' + esc(f.text) + '</p><div class="fb-date">' + fmtDateTime(f.createdAt) + '</div></div>';
      });
      html += '</div>';
    }
    html += '<div class="journal-actions">'
      + '<button class="btn mini plain" data-action="journal-edit" data-id="' + esc(j.id) + '">수정</button>'
      + '<button class="btn mini danger-soft" data-action="journal-delete" data-id="' + esc(j.id) + '">삭제</button>'
      + '</div>';
    html += '</article>';
    return html;
  }

  function renderJournal() {
    var st = S.state;
    var el = $('#tabJournal');
    var html = '<div class="page-head"><h2 class="page-title">수련일지 <span>🔒</span></h2>'
      + '<p class="page-sub">나만의 PIN으로 인증된 <b>내 일지</b>만 보여요. 선생님은 여기에 1:1로 피드백을 남겨요.</p></div>';
    html += '<div class="privacy-banner">🔒 <b>1:1 비밀</b> — 다른 수련생은 내 일지를 절대 볼 수 없어요.</div>';
    if (S.journalDraft) {
      html += journalFormHtml(S.journalDraft);
    } else {
      html += '<button class="btn primary big write-btn" data-action="journal-new">＋ 새 수련일지 쓰기</button>';
    }
    var journals = st.journals || [];
    if (!journals.length) {
      html += emptyBox('✍️', '아직 쓴 일지가 없어요', '수업노트의 내용을 눌러 바로 쓰거나, 위 버튼으로 첫 일지를 남겨 보세요.');
      el.innerHTML = html;
      return;
    }
    html += '<div class="section-row"><h3 class="section-title">내 일지</h3><span class="count-pill">' + journals.length + '</span></div>';
    journals.forEach(function (j) { html += journalCard(j); });
    el.innerHTML = html;
  }

  function readJournalForm() {
    var d = S.journalDraft || {};
    var placeEl = $('#journalForm .place-chip.on');
    var checks = $$('#journalForm .check-chip.on').map(function (b) { return b.dataset.check; });
    return {
      id: d.id || undefined,
      place: placeEl ? placeEl.dataset.place : '',
      checks: checks,
      feeling: ($('#jFeeling') && $('#jFeeling').value) || '',
      question: ($('#jQuestion') && $('#jQuestion').value) || '',
      cueing: ($('#jCueing') && $('#jCueing').value) || '',
      ref: d.ref || null
    };
  }

  function focusEl(sel, delay) {
    setTimeout(function () {
      var el = $(sel);
      if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
    }, delay || 40);
  }

  // ---- 공유방

  function postCard(p) {
    var me = S.state.member || {};
    var mine = p.memberId && p.memberId === me.id;
    var tagCls = TAG_CLASS[p.tag] || 'tag-proof';
    var html = '<article class="card post-card" data-post-id="' + esc(p.id) + '">';
    html += '<div class="post-head">';
    if (p.tag) html += '<span class="badge ' + tagCls + '">' + esc(p.tag) + '</span>';
    html += '<span class="post-nick' + (p.role === 'teacher' ? ' teacher' : '') + '">' + (p.role === 'teacher' ? '🍃 ' : '🌱 ') + esc(p.nickname) + '</span>';
    if (p.role === 'teacher') html += '<span class="badge k-open">진행 선생님</span>';
    html += '<span class="post-time">' + fmtAgo(p.createdAt) + '</span>';
    html += '</div>';
    html += '<p class="post-text">' + esc(p.text) + '</p>';
    if (mine) {
      html += '<div class="post-foot"><button class="btn mini plain" data-action="post-delete" data-id="' + esc(p.id) + '">지우기</button></div>';
    }
    html += '</article>';
    return html;
  }

  function renderLounge() {
    var st = S.state;
    var el = $('#tabLounge');
    var html = '<div class="page-head"><h2 class="page-title">공유방 <span>💬</span></h2>'
      + '<p class="page-sub">' + esc(st.cohort.name) + ' 수련생과 선생님이 수련 인증·발견·응원을 나눠요. 실명 없이 별명으로 보여요.</p></div>';
    if (st.notice && st.notice.text) {
      html += '<div class="notice-banner"><div class="notice-ico">📌</div><div class="notice-body">'
        + '<div class="notice-kicker">고정 공지</div><div class="notice-text">' + esc(st.notice.text) + '</div></div></div>';
    }
    html += '<div class="card compose-card">'
      + '<div class="compose-top"><span class="compose-me">' + esc(st.member.nickname) + '</span><span class="compose-hint">으로 올려요</span></div>'
      + '<textarea id="loungeText" class="input area" maxlength="1000" placeholder="오늘의 수련 인증, 새로 발견한 감각, 응원 한마디를 남겨 보세요 ✨"></textarea>'
      + '<div class="compose-row"><div class="chips-row" id="loungeTags">';
    LOUNGE_TAGS.forEach(function (t) {
      html += '<button class="chip tag-chip ' + (S.loungeTag === t ? 'on' : '') + '" data-action="lounge-tag" data-tag="' + esc(t) + '">' + esc(t) + '</button>';
    });
    html += '</div><button class="btn primary post-btn" data-action="lounge-post">올리기</button></div></div>';
    var posts = (st.lounge && st.lounge.posts) || [];
    html += '<div class="section-row"><h3 class="section-title">함께 나누기</h3><span class="count-pill">' + posts.length + '</span></div>';
    if (!posts.length) {
      html += emptyBox('💬', '아직 올라온 글이 없어요', '첫 수련 인증이나 오늘의 발견을 남겨 보세요. 선생님도 함께 읽고 응원해요.');
    }
    posts.forEach(function (p) { html += postCard(p); });
    el.innerHTML = html;
  }

  // ---- 내 기록

  function renderMe() {
    var st = S.state;
    var el = $('#tabMe');
    var sessions = st.sessions || [];
    var attList = st.attendance || [];
    var attSet = {};
    attList.forEach(function (a) { attSet[a.sessionId] = true; });
    var journals = st.journals || [];
    var stats = st.stats || {};
    var jCount = stats.journalCount || journals.length;
    var html = '<div class="page-head"><h2 class="page-title">내 기록</h2>'
      + '<p class="page-sub">출석과 일지 도장, 내가 쓴 큐잉과 받은 피드백을 모아 봤어요.</p></div>';
    html += '<div class="card me-card"><div class="me-ava">' + esc(String(st.member.nickname || '?').slice(0, 1)) + '</div>'
      + '<div class="me-info"><div class="me-name">' + esc(st.member.nickname) + '</div>'
      + '<div class="me-sub">' + esc(st.cohort.name) + ' · ' + fmtDateKo(st.member.joinedAt) + ' 입장</div></div></div>';
    html += '<div class="stats-grid">'
      + '<div class="stats-cell"><div class="stats-num">' + attList.length + '<small>/' + sessions.length + '</small></div><div class="stats-label">출석 도장</div></div>'
      + '<div class="stats-cell"><div class="stats-num">' + jCount + '<small>개</small></div><div class="stats-label">수련 일지</div></div>'
      + '<div class="stats-cell"><div class="stats-num">' + (stats.feedbackCount || 0) + '<small>개</small></div><div class="stats-label">받은 피드백</div></div>'
      + '</div>';

    // 주말 수업 출석 도장판
    html += '<section class="stamp-section"><div class="section-row"><h3 class="section-title">주말 수업 출석 도장판</h3>'
      + '<span class="count-pill sage">' + attList.length + '/' + sessions.length + '</span></div>';
    html += '<div class="stamp-grid">';
    if (!sessions.length) {
      html += '<div class="empty-inline">선생님이 주말 회차를 만들면 여기에 도장 칸이 생겨요.</div>';
    } else {
      sessions.forEach(function (s) {
        var done = !!attSet[s.id];
        html += '<div class="stamp-slot"><div class="stamp att ' + (done ? 'done' : '') + '">'
          + (done ? '✓' : '<span class="stamp-empty">·</span>') + '</div>'
          + '<div class="stamp-label">' + esc(s.label || '수업') + '</div>'
          + '<div class="stamp-date">' + esc(shortDate(s.date)) + '</div></div>';
      });
    }
    html += '</div></section>';

    // 수련 일지 도장판
    var total = Math.max(12, st.cohort.weeksTotal || 12, jCount);
    total = Math.min(total, 24);
    html += '<section class="stamp-section"><div class="section-row"><h3 class="section-title">수련 일지 도장판</h3>'
      + '<span class="count-pill lav">' + jCount + '개 적립</span></div>'
      + '<p class="section-hint">일지를 쓸 때마다 도장이 하나씩 찍혀요.</p><div class="stamp-grid">';
    for (var i = 1; i <= total; i += 1) {
      var doneJ = i <= jCount;
      html += '<div class="stamp-slot"><div class="stamp jr ' + (doneJ ? 'done' : '') + '">'
        + (doneJ ? '🌱' : '<span class="stamp-empty">·</span>') + '</div>'
        + '<div class="stamp-label">' + i + '개' + '</div></div>';
    }
    html += '</div></section>';

    // 내가 쓴 큐잉 연습
    var cues = journals.filter(function (j) { return j.cueing; });
    html += '<section class="stamp-section"><div class="section-row"><h3 class="section-title">내가 쓴 큐잉 연습</h3>'
      + '<span class="count-pill">' + cues.length + '</span></div>';
    if (!cues.length) {
      html += emptyBox('🎙️', '아직 쓴 큐잉이 없어요', '일지의 "나만의 큐잉 연습"에 한 문장만 적어도 여기 차곡차곡 모여요.');
    } else {
      html += '<div class="mini-list">';
      cues.forEach(function (j) {
        html += '<div class="mini-card cue"><div class="mini-card-date">' + fmtDateKo(j.createdAt)
          + (j.ref ? ' · ' + esc(j.ref.itemTitle || '') : '') + '</div>'
          + '<p class="mini-card-text">“' + esc(j.cueing) + '”</p></div>';
      });
      html += '</div>';
    }
    html += '</section>';

    // 받은 선생님 피드백
    var fbs = [];
    journals.forEach(function (j) {
      (j.feedbacks || []).forEach(function (f) { fbs.push({ f: f, j: j }); });
    });
    fbs.sort(function (a, b) { return String(b.f.createdAt || '').localeCompare(String(a.f.createdAt || '')); });
    html += '<section class="stamp-section"><div class="section-row"><h3 class="section-title">받은 선생님 피드백</h3>'
      + '<span class="count-pill sage">' + fbs.length + '</span></div>';
    if (!fbs.length) {
      html += emptyBox('🍀', '아직 받은 피드백이 없어요', '일지를 쓰면 선생님이 하나씩 1:1로 살펴보고 답해 줄 거예요.');
    } else {
      html += '<div class="mini-list">';
      fbs.forEach(function (x) {
        html += '<div class="mini-card fb"><div class="mini-card-date">' + fmtDateKo(x.j.createdAt)
          + (x.j.ref ? ' · ' + esc(x.j.ref.itemTitle || '') : '') + ' 일지</div>'
          + '<p class="mini-card-text">' + esc(x.f.text) + '</p></div>';
      });
      html += '</div>';
    }
    html += '</section>';

    html += '<div class="btn-logout-row"><button class="btn plain" data-action="logout">로그아웃</button></div>';
    el.innerHTML = html;
  }

  // ---------------------------------------------------------------- 선생님 화면

  function renderAdminTop() {
    var st = S.adminState;
    if (!st) return;
    var sel = $('#adminCohortSelect');
    sel.innerHTML = (st.cohorts || []).map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === S.adminCohortId ? ' selected' : '') + '>'
        + esc(c.name) + ' · ' + esc(c.inviteCode) + '</option>';
    }).join('');
    sel.onchange = function () {
      S.adminCohortId = sel.value;
      localStorage.setItem(COHORT_KEY, S.adminCohortId);
      A.editor = null;
      A.fbEditing = null;
      loadAdmin().catch(handleActionError);
    };
  }

  function renderAdminNav() {
    var st = S.adminState;
    if (!st) return;
    var need = (st.journals || []).filter(function (j) { return !(j.feedbacks || []).length; }).length;
    var tabs = [
      ['weeks', '📚 주차 발행'],
      ['attend', '✅ 출석 체크'],
      ['inbox', '🍀 1:1 피드백함', need],
      ['notice', '📌 공지 관리'],
      ['cohort', '🎓 기수·수련생']
    ];
    $('#adminNav').innerHTML = tabs.map(function (t) {
      return '<button class="anav-btn ' + (S.adminTab === t[0] ? 'active' : '') + '" data-atab="' + t[0] + '">'
        + t[1] + (t[2] ? '<span class="dot">' + t[2] + '</span>' : '') + '</button>';
    }).join('');
  }

  function renderAdminTab() {
    var panel = $('#adminPanel');
    if (!S.adminState) { panel.innerHTML = ''; return; }
    var html = '';
    if (S.adminTab === 'weeks') html = renderAdminWeeks();
    else if (S.adminTab === 'attend') html = renderAdminAttend();
    else if (S.adminTab === 'inbox') html = renderAdminInbox();
    else if (S.adminTab === 'notice') html = renderAdminNotice();
    else html = renderAdminCohort();
    panel.innerHTML = html;
  }

  // ---- 주차 발행

  function renderAdminWeeks() {
    if (A.editor) return weekEditorHtml();
    var st = S.adminState;
    var weeks = st.weeks || [];
    var html = '<div class="page-head"><h2 class="page-title">주차 발행</h2>'
      + '<p class="page-sub">주차를 만들고 <b>발행(오픈)</b>하면 그 주차부터 수련생 수업노트에 차례로 쌓여요. 임시저장 주차는 보이지 않아요.</p></div>'
      + '<button class="btn primary big" data-action="week-new">＋ 새 주차 만들기</button>';
    if (!weeks.length) {
      html += emptyBox('📚', '아직 만든 주차가 없어요', '첫 주차에 아사나·반다·무드라·호흡법·요가 철학을 담아 발행해 보세요.');
    }
    html += '<div class="section-row"><h3 class="section-title">' + esc(st.cohort.name) + ' 주차 목록</h3>'
      + '<span class="count-pill">' + weeks.length + '</span></div>';
    weeks.forEach(function (w) {
      var published = w.status === 'published';
      html += '<div class="card week-admin-card"><div class="week-admin-top">'
        + '<div class="week-admin-num">' + w.order + '</div>'
        + '<div class="week-admin-info"><div class="week-admin-title">' + esc(w.title) + '</div>'
        + '<div class="week-admin-meta">항목 ' + (w.items || []).length + '개' + (w.theme ? ' · ' + esc(w.theme) : '') + '</div>'
        + '<div class="week-admin-btns"><span class="badge ' + (published ? 'k-open' : 'k-draft') + '">'
        + (published ? '✓ 발행됨' : '임시저장') + '</span></div></div></div>'
        + '<div class="week-admin-btns">'
        + '<button class="btn mini plain" data-action="week-edit" data-id="' + esc(w.id) + '">✏️ 편집</button>'
        + '<button class="btn mini ' + (published ? 'plain' : 'sage') + '" data-action="week-toggle" data-id="' + esc(w.id) + '">'
        + (published ? '임시저장으로' : '발행하기 (오픈)') + '</button>'
        + '<button class="btn mini danger-soft" data-action="week-delete" data-id="' + esc(w.id) + '">삭제</button>'
        + '</div></div>';
    });
    return html;
  }

  function editorItemHtml(it, idx) {
    var k = KIND[it.kind] || KIND.asana;
    var isAsana = it.kind === 'asana';
    var thumb = isAsana ? '<div class="pose-thumb sm" style="' + poseImgStyle(it.poseId, it.cat) + '"></div>' : '';
    var html = '<div class="card ed-item" data-idx="' + idx + '"><div class="ed-item-head"><div class="ed-item-name">' + thumb + '<div style="min-width:0;flex:1">'
      + '<span class="badge ' + k.cls + '">' + k.emoji + ' ' + k.label + '</span>';
    if (isAsana) {
      html += '<div class="ed-item-title">' + esc(it.name) + '<span class="ed-item-sub"> ' + esc(it.sanskrit || '') + '</span></div>';
    } else {
      html += '<input class="input sm mt6" data-item="' + idx + '" data-field="name" value="' + esc(it.name || '') + '" placeholder="이름 (예: 우디야나 반다)">';
    }
    html += '</div></div><button class="btn mini danger-soft" data-action="item-remove" data-idx="' + idx + '">빼기</button></div>';
    if (!isAsana) {
      html += '<div class="field"><input class="input sm" data-item="' + idx + '" data-field="sub" value="' + esc(it.sub || '') + '" placeholder="부제 (선택 · 예: 배우리 올리기)"></div>';
    }
    html += '<div class="field"><label>설명</label><textarea class="input area sm" data-item="' + idx + '" data-field="desc" placeholder="무엇을, 왜 하는지">' + esc(it.desc || '') + '</textarea></div>';
    html += '<div class="field"><label>정렬·핵심 포인트</label><textarea class="input area xs" data-item="' + idx + '" data-field="points" placeholder="정렬 포인트·핵심">' + esc(it.points || '') + '</textarea></div>';
    html += '<div class="field"><label>주의점</label><textarea class="input area xs" data-item="' + idx + '" data-field="caution" placeholder="주의할 점·금기">' + esc(it.caution || '') + '</textarea></div>';
    html += '<div class="field"><label>선생님 기본 큐잉</label><textarea class="input area xs" data-item="' + idx + '" data-field="cue" placeholder="기본 큐잉 멘트">' + esc(it.cue || '') + '</textarea></div>';
    html += '</div>';
    return html;
  }

  function poseFiltered() {
    var p = A.picker || {};
    var q = String(p.query || '').trim().toLowerCase();
    var cat = p.cat && p.cat !== 'all' ? p.cat : null;
    return (window.TTC_POSES || []).filter(function (x) {
      if (cat && x.cat !== cat) return false;
      if (!q) return true;
      return String(x.name || '').toLowerCase().indexOf(q) !== -1
        || String(x.sanskrit || '').toLowerCase().indexOf(q) !== -1
        || String(x.id || '').toLowerCase().indexOf(q) !== -1;
    });
  }

  function poseListHtml() {
    var e = A.editor;
    if (!e) return '';
    var added = {};
    (e.items || []).forEach(function (x) { if (x.poseId) added[x.poseId] = true; });
    var all = poseFiltered();
    var list = all.slice(0, 40);
    if (!list.length) return '<div class="empty-inline">찾는 아사나가 없어요. 다른 이름으로 검색해 보세요.</div>';
    var html = '<div class="pose-count">' + (window.TTC_POSES || []).length + '종 중 ' + all.length + '개 찾음'
      + (all.length > 40 ? ' · 앞 40개 보여요' : '') + '</div>';
    list.forEach(function (p) {
      var isAdded = !!added[p.id];
      html += '<div class="pose-row"><div class="pose-thumb sm" style="' + poseImgStyle(p.id, p.cat) + '"></div>'
        + '<div class="pose-row-text"><div class="pose-row-name">' + esc(p.name) + '</div>'
        + '<div class="pose-row-sub">' + esc(p.sanskrit || '') + ' · ' + esc(CAT_KO[p.cat] || p.cat) + '</div></div>'
        + '<button class="btn mini ' + (isAdded ? 'plain' : 'soft') + '" data-action="pose-add" data-pose-id="' + esc(p.id) + '"'
        + (isAdded ? ' disabled' : '') + '>' + (isAdded ? '담김 ✓' : '담기') + '</button></div>';
    });
    return html;
  }

  function posePickerHtml() {
    var p = A.picker || { query: '', cat: 'all' };
    var cats = [['all', '전체'], ['seated', '앉기'], ['standing', '스탠딩'], ['core', '코어'], ['fold', '전굴'], ['backbend', '후굴'], ['hips', '골반']];
    var html = '<div class="card picker-card" id="posePicker">'
      + '<div class="picker-head"><h4>🧘 아사나 담기 — 옐리노트 664종</h4>'
      + '<button class="btn mini plain" data-action="picker-close">닫기</button></div>'
      + '<input id="poseSearch" class="input" placeholder="이름·산스크리트로 찾기 (예: 타다, warrior, cobra)" value="' + esc(p.query) + '" autocomplete="off">'
      + '<div class="chips-wrap picker-cats">';
    cats.forEach(function (c) {
      html += '<button class="chip ' + (p.cat === c[0] ? 'on' : '') + '" data-action="pose-cat" data-cat="' + c[0] + '">' + c[1] + '</button>';
    });
    html += '</div><div id="poseList" class="pose-list">' + poseListHtml() + '</div></div>';
    return html;
  }

  function weekEditorHtml() {
    var e = A.editor;
    var html = '<div class="ed-head"><button class="btn mini plain" data-action="week-back">← 주차 목록</button>'
      + '<span class="ed-status ' + (e.status === 'published' ? 'pub' : 'draft') + '">'
      + (e.status === 'published' ? '발행됨' : e.id ? '임시저장' : '새 주차') + '</span></div>';
    html += '<div class="card ed-card"><div class="ed-row2">'
      + '<div class="field sm"><label>주차 번호</label><input class="input" type="number" min="1" max="99" data-edit="order" value="' + esc(e.order) + '"></div>'
      + '<div class="field grow"><label>주차 제목</label><input class="input" data-edit="title" value="' + esc(e.title) + '" placeholder="예: 1주차 · 기초 정렬"></div></div>'
      + '<div class="field"><label>주제 (선택)</label><input class="input" data-edit="theme" value="' + esc(e.theme) + '" placeholder="예: 호흡과 정렬"></div>'
      + '<div class="field"><label>주차 메모 (선택)</label><textarea class="input area sm" data-edit="note" placeholder="복습 안내·과제 등">' + esc(e.note) + '</textarea></div></div>';
    html += '<div class="section-row"><h3 class="section-title">수업 내용</h3><span class="count-pill">' + (e.items || []).length + '</span></div>';
    html += '<div class="ed-items">';
    (e.items || []).forEach(function (it, idx) { html += editorItemHtml(it, idx); });
    if (!(e.items || []).length) {
      html += '<div class="empty-inline">아래 버튼으로 아사나·반다·무드라·호흡법·철학 카드를 담아 보세요.</div>';
    }
    html += '</div>';
    html += '<div class="add-row">'
      + '<button class="btn soft" data-action="picker-open">🧘 아사나 담기</button>'
      + '<button class="btn add-kind" data-action="add-item" data-kind="bandha">＋ 반다</button>'
      + '<button class="btn add-kind" data-action="add-item" data-kind="mudra">＋ 무드라</button>'
      + '<button class="btn add-kind" data-action="add-item" data-kind="breath">＋ 호흡법</button>'
      + '<button class="btn add-kind" data-action="add-item" data-kind="philosophy">＋ 요가 철학</button>'
      + '</div>';
    if (A.picker && A.picker.open) html += posePickerHtml();
    html += '<div class="ed-save-bar">'
      + '<button class="btn" data-action="week-save" data-status="draft"' + (S.busy ? ' disabled' : '') + '>임시저장</button>'
      + '<button class="btn primary" data-action="week-save" data-status="published"' + (S.busy ? ' disabled' : '') + '>저장하고 발행하기</button>'
      + '</div>';
    return html;
  }

  function syncEditorFromDom() {
    if (!A.editor) return;
    $$('#adminPanel [data-edit]').forEach(function (el) {
      A.editor[el.dataset.edit] = el.value;
    });
    $$('#adminPanel [data-item][data-field]').forEach(function (el) {
      var idx = Number(el.dataset.item);
      if (A.editor.items[idx]) A.editor.items[idx][el.dataset.field] = el.value;
    });
  }

  // ---- 출석 체크

  function renderAdminAttend() {
    var st = S.adminState;
    var members = st.members || [];
    var sessions = st.sessions || [];
    var attSet = {};
    (st.attendance || []).forEach(function (a) { attSet[a.sessionId + '|' + a.memberId] = true; });
    var html = '<div class="page-head"><h2 class="page-title">출석 체크</h2>'
      + '<p class="page-sub">주말 회차를 만들고 수련생 이름을 눌러 <b>출석 도장</b>을 찍어요. 다시 누르면 해제돼요.</p></div>'
      + '<div class="card"><div class="att-add-row">'
      + '<div class="field date"><label for="sessDate">날짜</label><input id="sessDate" class="input sm" type="date" value="' + todayKst() + '"></div>'
      + '<div class="field grow"><label for="sessLabel">회차 이름</label><input id="sessLabel" class="input sm" placeholder="예: ' + (sessions.length + 1) + '주차 토요일"></div>'
      + '<button class="btn sage small" data-action="session-add">＋ 회차 추가</button>'
      + '</div></div>';
    if (!sessions.length) html += emptyBox('✅', '아직 만든 회차가 없어요', '첫 주말 수업 날짜로 회차를 만들면 수련생 이름 옆에 도장 칸이 생겨요.');
    if (sessions.length && !members.length) html += emptyBox('🌱', '아직 등록된 수련생이 없어요', '수련생이 초대 코드로 입장하면 여기에 별명이 자동으로 나타나요.');
    sessions.forEach(function (s) {
      html += '<div class="card att-session"><div class="att-sess-head"><div>'
        + '<div class="att-sess-title">' + esc(s.label) + '</div><div class="att-sess-date">' + esc(s.date) + '</div></div>'
        + '<button class="btn mini danger-soft" data-action="session-delete" data-id="' + esc(s.id) + '">회차 삭제</button></div>'
        + '<div class="att-grid">';
      members.forEach(function (m) {
        var on = !!attSet[s.id + '|' + m.id];
        html += '<button class="att-cell ' + (on ? 'on' : '') + '" data-action="att-toggle" data-session="' + esc(s.id) + '" data-member="' + esc(m.id) + '">'
          + '<span class="stamp att ' + (on ? 'done' : '') + '">' + (on ? '✓' : '<span class="stamp-empty">·</span>') + '</span>'
          + '<span class="att-nick">' + esc(m.nickname) + '</span></button>';
      });
      html += '</div></div>';
    });
    return html;
  }

  // ---- 1:1 피드백함

  function inboxCard(j) {
    var fbs = j.feedbacks || [];
    var editing = A.fbEditing && A.fbEditing.journalId === j.id ? A.fbEditing : null;
    var html = '<div class="card inbox-card"><div class="inbox-head">'
      + '<span class="inbox-nick">🌱 ' + esc(j.nickname || '수련생') + '</span>'
      + (j.place ? '<span class="badge place-badge">' + esc(j.place) + '</span>' : '')
      + (fbs.length ? '<span class="badge fb-badge">답변함</span>' : '<span class="badge k-draft">답변 필요</span>')
      + '<span class="inbox-date">' + fmtDateTime(j.createdAt) + '</span></div>';
    if (j.ref) {
      html += '<div class="ref-chip">📎 ' + (j.ref.weekOrder ? j.ref.weekOrder + '주차 · ' : '') + esc(j.ref.itemTitle || j.ref.weekTitle || '') + '</div>';
    }
    if (j.checks && j.checks.length) {
      html += '<div class="check-tags">' + j.checks.map(function (c) { return '<span class="check-tag">✓ ' + esc(c) + '</span>'; }).join('') + '</div>';
    }
    if (j.feeling) html += '<div class="inbox-field"><div class="inbox-label">느낌</div><p class="inbox-text">' + esc(j.feeling) + '</p></div>';
    if (j.question) html += '<div class="inbox-field"><div class="inbox-label">궁금한 점</div><p class="inbox-text">' + esc(j.question) + '</p></div>';
    if (j.cueing) html += '<div class="inbox-field"><div class="inbox-label">🎙️ 나만의 큐잉 연습</div><p class="inbox-text">“' + esc(j.cueing) + '”</p></div>';
    if (fbs.length) {
      html += '<div class="fb-work"><div class="fb-work-label">🍀 보낸 피드백</div>';
      fbs.forEach(function (f) {
        if (editing && editing.id === f.id) {
          html += '<div class="fb-edit-box"><textarea id="fbEditText" class="input area sm">' + esc(f.text) + '</textarea>'
            + '<div class="fb-edit-btns"><button class="btn mini primary" data-action="fb-update" data-journal="' + esc(j.id) + '">저장</button>'
            + '<button class="btn mini plain" data-action="fb-cancel">취소</button></div></div>';
        } else {
          html += '<div class="fb-item-admin"><p class="fb-text">' + esc(f.text) + '</p>'
            + '<div class="fb-row"><span class="fb-date">' + fmtDateTime(f.createdAt) + '</span><span style="display:flex;gap:5px">'
            + '<button class="btn mini plain" data-action="fb-edit" data-id="' + esc(f.id) + '" data-journal="' + esc(j.id) + '">수정</button>'
            + '<button class="btn mini danger-soft" data-action="fb-delete" data-id="' + esc(f.id) + '">삭제</button>'
            + '</span></div></div>';
        }
      });
      html += '</div>';
    }
    if (!editing) {
      html += '<div class="fb-work"><div class="fb-work-label">✍️ 1:1 피드백 남기기</div>'
        + '<textarea id="fbText_' + esc(j.id) + '" class="input area sm" placeholder="이 수련생에게만 보이는 피드백을 적어 주세요"></textarea>'
        + '<div class="fb-edit-btns"><button class="btn sage small" data-action="fb-save" data-journal="' + esc(j.id) + '">피드백 등록</button></div></div>';
    }
    html += '</div>';
    return html;
  }

  function renderAdminInbox() {
    var st = S.adminState;
    var all = st.journals || [];
    var need = all.filter(function (j) { return !(j.feedbacks || []).length; });
    var list = A.inboxFilter === 'all' ? all : need;
    var sorted = list.slice().sort(function (a, b) {
      var an = (a.feedbacks || []).length ? 1 : 0;
      var bn = (b.feedbacks || []).length ? 1 : 0;
      if (an !== bn) return an - bn;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    var html = '<div class="page-head"><h2 class="page-title">1:1 피드백함</h2>'
      + '<p class="page-sub">수련생 일지·질문·큐잉 연습을 보고 <b>1:1 피드백</b>을 남겨요. 피드백은 그 수련생에게만 보여요.</p></div>'
      + '<div class="chips-row" style="margin-bottom:10px">'
      + '<button class="chip ' + (A.inboxFilter === 'need' ? 'on' : '') + '" data-action="inbox-filter" data-filter="need">답변 필요 <span class="cnt">' + need.length + '</span></button>'
      + '<button class="chip ' + (A.inboxFilter === 'all' ? 'on' : '') + '" data-action="inbox-filter" data-filter="all">전체 <span class="cnt">' + all.length + '</span></button>'
      + '</div>';
    if (!sorted.length) {
      html += emptyBox('🍀', A.inboxFilter === 'need' ? '답변을 기다리는 일지가 없어요' : '아직 올라온 일지가 없어요',
        '수련생이 일지를 쓰면 여기에 모여요.');
    }
    sorted.forEach(function (j) { html += inboxCard(j); });
    return html;
  }

  // ---- 공지 관리

  function renderAdminNotice() {
    var st = S.adminState;
    var n = st.notice;
    var html = '<div class="page-head"><h2 class="page-title">공지 관리</h2>'
      + '<p class="page-sub">공유방 맨 위에 <b>고정 공지 배너</b>로 크게 보여요. 중요한 일정·준비물·과제를 적어 주세요.</p></div>';
    if (n && n.text) {
      html += '<div class="notice-banner notice-preview"><div class="notice-ico">📌</div><div class="notice-body">'
        + '<div class="notice-kicker">지금 공유방에 보이는 공지</div><div class="notice-text">' + esc(n.text) + '</div></div></div>';
    } else {
      html += '<div class="card notice-preview"><div class="plain-text" style="color:var(--muted);font-weight:600">아직 고정 공지가 없어요.</div></div>';
    }
    html += '<div class="card"><div class="field"><label for="noticeText">공지 내용</label>'
      + '<textarea id="noticeText" class="input area" maxlength="1000" placeholder="예: 📌 12/27(토) 첫 수업 — 매트·수건·필기구를 챙겨 주세요.">' + esc(n ? n.text : '') + '</textarea></div>'
      + '<div style="display:flex;gap:6px"><button class="btn sage" style="flex:1" data-action="notice-save">공지 저장</button>'
      + (n && n.text ? '<button class="btn danger-soft" data-action="notice-clear">공지 해제</button>' : '')
      + '</div></div>';
    return html;
  }

  // ---- 기수·수련생

  function renderAdminCohort() {
    var st = S.adminState;
    var c = st.cohort;
    var members = st.members || [];
    var html = '<div class="page-head"><h2 class="page-title">기수 · 수련생</h2>'
      + '<p class="page-sub">기수 이름과 초대 코드를 고치고, 등록된 수련생을 관리해요.</p></div>';
    html += '<div class="code-big"><div><div class="cl">수련생에게 알려 줄 초대 코드</div>'
      + '<div class="cv">' + esc(c.inviteCode) + '</div>'
      + '<div class="cu">wellness-yoga-association.github.io/ttc/</div></div><div style="font-size:28px">🎓</div></div>';
    html += '<div class="card"><div class="field"><label for="cohortName">기수 이름</label>'
      + '<input id="cohortName" class="input" value="' + esc(c.name) + '"></div>'
      + '<div class="field-inline"><div class="field"><label for="cohortCode">초대 코드</label>'
      + '<input id="cohortCode" class="input code" value="' + esc(c.inviteCode) + '" maxlength="20"></div>'
      + '<div class="field"><label for="cohortWeeks">전체 주차 수</label>'
      + '<input id="cohortWeeks" class="input" type="number" min="1" max="52" value="' + esc(c.weeksTotal) + '"></div></div>'
      + '<div class="field-inline"><div class="field"><label for="cohortStart">시작일</label>'
      + '<input id="cohortStart" class="input" type="date" value="' + esc(c.startDate || '') + '"></div>'
      + '<div class="field"><label for="cohortMemo">메모</label>'
      + '<input id="cohortMemo" class="input" value="' + esc(c.memo || '') + '" placeholder="예: 주말 수업 · 지도자 과정"></div></div>'
      + '<button class="btn sage big" data-action="cohort-save">기수 정보 저장</button></div>';
    html += '<div class="section-row"><h3 class="section-title">등록된 수련생</h3><span class="count-pill">' + members.length + '</span></div>';
    html += '<div class="card">';
    if (members.length) {
      members.forEach(function (m) {
        html += '<div class="member-row"><div class="member-ava">' + esc(String(m.nickname || '?').slice(0, 1)) + '</div>'
          + '<div class="member-info"><div class="member-name">' + esc(m.nickname) + '</div>'
          + '<div class="member-meta">' + fmtDateKo(m.joinedAt) + ' 입장 · 일지 ' + (m.journalCount || 0) + '개</div></div>'
          + '<button class="btn mini danger-soft" data-action="member-remove" data-id="' + esc(m.id) + '" data-nick="' + esc(m.nickname) + '">내보내기</button></div>';
      });
    } else {
      html += '<div class="plain-text" style="color:var(--muted);font-weight:600;text-align:center;padding:8px 0">아직 등록된 수련생이 없어요. 초대 코드를 알려 주세요!</div>';
    }
    html += '</div>';
    html += '<div class="section-row"><h3 class="section-title">다른 기수</h3></div>'
      + '<button class="btn plain big" data-action="cohort-new-toggle">' + (A.showNewCohort ? '닫기' : '＋ 새 기수 만들기') + '</button>';
    if (A.showNewCohort) {
      html += '<div class="card" style="margin-top:8px"><div class="field"><label for="newCohortName">기수 이름</label>'
        + '<input id="newCohortName" class="input" placeholder="예: TTC 2기"></div>'
        + '<div class="field-inline"><div class="field"><label for="newCohortCode">초대 코드</label>'
        + '<input id="newCohortCode" class="input code" placeholder="예: TTC2" maxlength="20"></div>'
        + '<div class="field"><label for="newCohortWeeks">주차 수</label>'
        + '<input id="newCohortWeeks" class="input" type="number" value="12" min="1" max="52"></div></div>'
        + '<div class="field"><label for="newCohortStart">시작일</label>'
        + '<input id="newCohortStart" class="input" type="date" value="' + todayKst() + '"></div>'
        + '<button class="btn primary big" data-action="cohort-create">기수 만들기</button></div>';
    }
    return html;
  }

  // ---------------------------------------------------------------- 모달·오류 처리

  function showConfirm(opts) {
    S.confirmCb = opts.onOk || null;
    $('#modalRoot').innerHTML = '<div class="modal-overlay" id="modalOverlay"><div class="modal-card" role="dialog" aria-modal="true">'
      + '<h3 class="modal-title">' + esc(opts.title || '확인') + '</h3>'
      + '<p class="modal-msg">' + esc(opts.message || '') + '</p>'
      + '<div class="modal-btns"><button class="btn" data-action="modal-cancel">취소</button>'
      + '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-action="modal-ok">' + esc(opts.okLabel || '확인') + '</button></div></div></div>';
  }
  function closeModal() {
    $('#modalRoot').innerHTML = '';
    S.confirmCb = null;
  }

  function handleActionError(e) {
    if (e && (e.status === 401)) {
      saveToken(null);
      if (S.role === 'admin') showLogin('선생님 인증이 끝났어요. 관리자 PIN으로 다시 들어와 주세요.');
      else showLogin('다시 입장해 주세요.');
      return;
    }
    toast((e && e.message) || '문제가 생겼어요. 잠시 뒤 다시 해 보세요.');
  }

  // ---------------------------------------------------------------- 동작 처리

  function actJournalFrom(btn) {
    var st = S.state;
    var week = null, item = null;
    (st.weeks || []).forEach(function (w) {
      if (w.id !== btn.dataset.week) return;
      week = w;
      (w.items || []).forEach(function (x) { if (x.id === btn.dataset.item) item = x; });
    });
    if (!week || !item) return;
    S.journalDraft = {
      id: null, place: '', checks: [], feeling: '', question: '', cueing: '',
      ref: { weekId: week.id, weekOrder: week.order, weekTitle: week.title, itemId: item.id, itemKind: item.kind, itemTitle: item.name }
    };
    switchTab('journal');
    focusEl('#jFeeling', 60);
  }

  function saveJournal(btn) {
    if (S.busy || !S.journalDraft) return;
    var form = readJournalForm();
    if (!form.checks.length && !form.feeling.trim() && !form.question.trim() && !form.cueing.trim()) {
      toast('느낌·궁금한 점·큐잉 연습 중 하나는 적어 주세요.');
      return;
    }
    S.busy = true;
    if (btn) btn.disabled = true;
    api('/api/ttc/journal', { method: 'POST', body: Object.assign({ action: 'save' }, form) })
      .then(function () {
        S.journalDraft = null;
        return loadStudent().then(function () { toast('일지를 저장했어요 🌱 도장 하나 적립!'); });
      })
      .catch(handleActionError)
      .then(function () { S.busy = false; });
  }

  function saveWeek(btn) {
    if (S.busy || !A.editor) return;
    syncEditorFromDom();
    var e = A.editor;
    var status = btn.dataset.status === 'published' ? 'published' : 'draft';
    if (!String(e.title || '').trim()) { toast('주차 제목을 적어 주세요.'); return; }
    if (status === 'published' && !(e.items || []).length) { toast('내용을 하나 이상 담아야 발행할 수 있어요.'); return; }
    for (var i = 0; i < (e.items || []).length; i += 1) {
      var it = e.items[i];
      if (!it.name || !String(it.name).trim()) { toast((KIND[it.kind] ? KIND[it.kind].label : '내용') + ' 카드에 이름을 적어 주세요.'); return; }
    }
    S.busy = true;
    btn.disabled = true;
    api('/api/ttc/admin', {
      method: 'POST',
      body: {
        action: 'week.save', cohortId: S.adminCohortId,
        week: {
          id: e.id || undefined, order: Number(e.order) || 1, title: e.title, theme: e.theme, note: e.note,
          items: e.items, status: status
        }
      }
    }).then(function (res) {
      A.editor = null;
      A.picker.open = false;
      return loadAdmin().then(function () {
        toast(status === 'published' ? (res.week.order + '주차를 발행했어요 — 수련생이 이제 볼 수 있어요') : '주차를 임시저장했어요');
      });
    }).catch(handleActionError).then(function () { S.busy = false; });
  }

  function createSession(btn) {
    var date = ($('#sessDate') && $('#sessDate').value) || '';
    var label = (($('#sessLabel') && $('#sessLabel').value) || '').trim();
    if (!date) { toast('회차 날짜를 골라 주세요.'); return; }
    if (!label) label = shortDate(date) + ' 수업';
    btn.disabled = true;
    api('/api/ttc/admin', { method: 'POST', body: { action: 'session.save', cohortId: S.adminCohortId, session: { date: date, label: label } } })
      .then(function () { return loadAdmin().then(function () { toast('회차를 추가했어요'); }); })
      .catch(handleActionError)
      .then(function () { btn.disabled = false; });
  }

  function handleAction(act, btn) {
    // ---- 모달
    if (act === 'modal-ok') {
      var cb = S.confirmCb;
      closeModal();
      if (cb) return Promise.resolve(cb()).catch(handleActionError);
      return;
    }
    if (act === 'modal-cancel') { closeModal(); return; }

    // ---- 수련생
    if (act === 'refresh') {
      return loadStudent().then(function () { toast('새로 불러왔어요'); }).catch(handleActionError);
    }
    if (act === 'filter-kind') { S.filterKind = btn.dataset.kind; renderNotes(); return; }
    if (act === 'journal-from') { actJournalFrom(btn); return; }
    if (act === 'journal-new') {
      S.journalDraft = { id: null, place: '', checks: [], feeling: '', question: '', cueing: '', ref: null };
      renderJournal();
      focusEl('#jFeeling', 60);
      return;
    }
    if (act === 'journal-cancel') { S.journalDraft = null; renderJournal(); return; }
    if (act === 'place-chip') {
      var was = btn.classList.contains('on');
      $$('#journalForm .place-chip').forEach(function (b) { b.classList.remove('on'); });
      if (!was) btn.classList.add('on');
      return;
    }
    if (act === 'check-chip') { btn.classList.toggle('on'); return; }
    if (act === 'journal-save') { saveJournal(btn); return; }
    if (act === 'journal-edit') {
      var j = null;
      (S.state.journals || []).forEach(function (x) { if (x.id === btn.dataset.id) j = x; });
      if (!j) return;
      S.journalDraft = {
        id: j.id, place: j.place || '', checks: (j.checks || []).slice(),
        feeling: j.feeling || '', question: j.question || '', cueing: j.cueing || '', ref: j.ref || null
      };
      renderJournal();
      try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
      focusEl('#jFeeling', 60);
      return;
    }
    if (act === 'journal-delete') {
      var jid = btn.dataset.id;
      showConfirm({
        title: '일지를 지울까요?', message: '선생님이 남긴 피드백도 함께 사라져요. 되돌릴 수 없어요.',
        okLabel: '삭제', danger: true,
        onOk: function () {
          return api('/api/ttc/journal', { method: 'POST', body: { action: 'delete', id: jid } })
            .then(function () { return loadStudent().then(function () { toast('일지를 지웠어요'); }); });
        }
      });
      return;
    }
    if (act === 'lounge-tag') {
      S.loungeTag = S.loungeTag === btn.dataset.tag ? '' : btn.dataset.tag;
      $$('#loungeTags .tag-chip').forEach(function (b) { b.classList.toggle('on', b.dataset.tag === S.loungeTag); });
      return;
    }
    if (act === 'lounge-post') {
      var ta = $('#loungeText');
      var text = ta ? String(ta.value || '').trim() : '';
      if (!text) { toast('내용을 적어 주세요.'); return; }
      if (S.busy) return;
      S.busy = true; btn.disabled = true;
      api('/api/ttc/lounge', { method: 'POST', body: { action: 'post', text: text, tag: S.loungeTag } })
        .then(function () { S.loungeTag = ''; return loadStudent().then(function () { toast('공유방에 올렸어요 💬'); }); })
        .catch(handleActionError)
        .then(function () { S.busy = false; });
      return;
    }
    if (act === 'post-delete') {
      var pid = btn.dataset.id;
      showConfirm({
        title: '글을 지울까요?', message: '공유방에서 이 글을 지워요.', okLabel: '지우기', danger: true,
        onOk: function () {
          return api('/api/ttc/lounge', { method: 'POST', body: { action: 'delete', id: pid } })
            .then(function () { return loadStudent().then(function () { toast('글을 지웠어요'); }); });
        }
      });
      return;
    }
    if (act === 'logout') {
      showConfirm({
        title: '로그아웃할까요?', message: '다시 들어올 때는 기수 초대 코드·별명·PIN을 넣으면 돼요.', okLabel: '로그아웃',
        onOk: function () { saveToken(null); showLogin(); }
      });
      return;
    }

    // ---- 선생님
    if (act === 'admin-refresh') {
      return loadAdmin().then(function () { toast('새로 불러왔어요'); }).catch(handleActionError);
    }
    if (act === 'admin-logout') {
      showConfirm({
        title: '로그아웃할까요?', message: '선생님 모드를 나가요.', okLabel: '로그아웃',
        onOk: function () { saveToken(null); showLogin(); }
      });
      return;
    }
    if (act === 'week-new') {
      var maxOrder = (S.adminState.weeks || []).reduce(function (m, w) { return Math.max(m, w.order || 0); }, 0);
      A.editor = { id: null, order: maxOrder + 1, title: (maxOrder + 1) + '주차 · ', theme: '', note: '', items: [], status: 'draft' };
      A.picker = { open: false, query: '', cat: 'all' };
      renderAdminTab();
      try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
      return;
    }
    if (act === 'week-edit') {
      var w = null;
      (S.adminState.weeks || []).forEach(function (x) { if (x.id === btn.dataset.id) w = x; });
      if (!w) return;
      A.editor = {
        id: w.id, order: w.order, title: w.title, theme: w.theme || '', note: w.note || '',
        items: (w.items || []).map(function (x) { return Object.assign({}, x); }), status: w.status
      };
      A.picker = { open: false, query: '', cat: 'all' };
      renderAdminTab();
      try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
      return;
    }
    if (act === 'week-back') { A.editor = null; A.picker.open = false; renderAdminTab(); return; }
    if (act === 'week-save') { saveWeek(btn); return; }
    if (act === 'week-toggle') {
      var wt = null;
      (S.adminState.weeks || []).forEach(function (x) { if (x.id === btn.dataset.id) wt = x; });
      if (!wt) return;
      var next = wt.status === 'published' ? 'draft' : 'published';
      if (next === 'published' && !(wt.items || []).length) { toast('내용을 하나 이상 담아야 발행할 수 있어요.'); return; }
      btn.disabled = true;
      return api('/api/ttc/admin', { method: 'POST', body: { action: 'week.status', cohortId: S.adminCohortId, id: wt.id, status: next } })
        .then(function () {
          return loadAdmin().then(function () {
            toast(next === 'published'
              ? wt.order + '주차를 발행했어요 — 수련생이 이제 볼 수 있어요'
              : wt.order + '주차를 임시저장으로 내렸어요');
          });
        })
        .catch(handleActionError);
    }
    if (act === 'week-delete') {
      var wd = null;
      (S.adminState.weeks || []).forEach(function (x) { if (x.id === btn.dataset.id) wd = x; });
      if (!wd) return;
      showConfirm({
        title: wd.order + '주차를 삭제할까요?', message: '「' + wd.title + '」 주차와 담긴 내용이 모두 사라져요.', okLabel: '삭제', danger: true,
        onOk: function () {
          return api('/api/ttc/admin', { method: 'POST', body: { action: 'week.delete', cohortId: S.adminCohortId, id: wd.id } })
            .then(function () { return loadAdmin().then(function () { toast('주차를 삭제했어요'); }); });
        }
      });
      return;
    }
    if (act === 'picker-open') {
      A.picker = { open: true, query: '', cat: 'all' };
      renderAdminTab();
      setTimeout(function () {
        var ps = $('#poseSearch');
        if (ps) { try { ps.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        var pc = $('#posePicker');
        if (pc) { try { pc.scrollIntoView({ block: 'center' }); } catch (e) { /* ignore */ } }
      }, 40);
      return;
    }
    if (act === 'picker-close') { A.picker.open = false; renderAdminTab(); return; }
    if (act === 'pose-cat') { A.picker.cat = btn.dataset.cat; renderAdminTab(); return; }
    if (act === 'pose-add') {
      var p = POSE_MAP[btn.dataset.poseId];
      if (!p || !A.editor) return;
      if ((A.editor.items || []).some(function (x) { return x.poseId === p.id; })) return;
      A.editor.items.push({
        id: genId('it'), kind: 'asana', poseId: p.id, name: p.name, sanskrit: p.sanskrit || '', cat: p.cat,
        desc: '', points: '', caution: '', cue: p.cue || ''
      });
      renderAdminTab();
      setTimeout(function () {
        var ps = $('#poseSearch');
        if (ps) { try { ps.focus({ preventScroll: true }); ps.setSelectionRange(ps.value.length, ps.value.length); } catch (e) { /* ignore */ } }
      }, 30);
      return;
    }
    if (act === 'item-remove') {
      syncEditorFromDom();
      A.editor.items.splice(Number(btn.dataset.idx), 1);
      renderAdminTab();
      return;
    }
    if (act === 'add-item') {
      var e2 = A.editor;
      if (!e2) return;
      syncEditorFromDom();
      e2.items.push({ id: genId('it'), kind: btn.dataset.kind, name: '', sub: '', desc: '', points: '', caution: '', cue: '' });
      renderAdminTab();
      var idx = e2.items.length - 1;
      setTimeout(function () {
        var el = $('[data-item="' + idx + '"][data-field="name"]');
        if (el) { try { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); } catch (e) { /* ignore */ } }
      }, 40);
      return;
    }
    if (act === 'session-add') { createSession(btn); return; }
    if (act === 'session-delete') {
      var s = null;
      (S.adminState.sessions || []).forEach(function (x) { if (x.id === btn.dataset.id) s = x; });
      if (!s) return;
      showConfirm({
        title: '회차를 삭제할까요?', message: '「' + s.label + '」 회차와 찍힌 출석 도장이 함께 사라져요.', okLabel: '삭제', danger: true,
        onOk: function () {
          return api('/api/ttc/admin', { method: 'POST', body: { action: 'session.delete', cohortId: S.adminCohortId, id: s.id } })
            .then(function () { return loadAdmin().then(function () { toast('회차를 삭제했어요'); }); });
        }
      });
      return;
    }
    if (act === 'att-toggle') {
      var on = btn.classList.contains('on');
      btn.disabled = true;
      return api('/api/ttc/admin', {
        method: 'POST',
        body: { action: 'attendance.set', cohortId: S.adminCohortId, sessionId: btn.dataset.session, memberId: btn.dataset.member, present: !on }
      }).then(function () { return loadAdmin(); }).catch(handleActionError);
    }
    if (act === 'inbox-filter') { A.inboxFilter = btn.dataset.filter; A.fbEditing = null; renderAdminTab(); return; }
    if (act === 'fb-save') {
      var fj = btn.dataset.journal;
      var ta2 = $('#fbText_' + fj);
      var txt = ta2 ? String(ta2.value || '').trim() : '';
      if (!txt) { toast('피드백 내용을 적어 주세요.'); return; }
      btn.disabled = true;
      return api('/api/ttc/admin', { method: 'POST', body: { action: 'feedback.save', cohortId: S.adminCohortId, journalId: fj, text: txt } })
        .then(function () { return loadAdmin().then(function () { toast('1:1 피드백을 등록했어요 🍀'); }); })
        .catch(handleActionError);
    }
    if (act === 'fb-edit') {
      A.fbEditing = { id: btn.dataset.id, journalId: btn.dataset.journal };
      renderAdminTab();
      return;
    }
    if (act === 'fb-cancel') { A.fbEditing = null; renderAdminTab(); return; }
    if (act === 'fb-update') {
      var ta3 = $('#fbEditText');
      var txt2 = ta3 ? String(ta3.value || '').trim() : '';
      if (!txt2) { toast('피드백 내용을 적어 주세요.'); return; }
      if (!A.fbEditing) return;
      var editingId = A.fbEditing.id;
      btn.disabled = true;
      return api('/api/ttc/admin', {
        method: 'POST',
        body: { action: 'feedback.save', cohortId: S.adminCohortId, id: editingId, journalId: btn.dataset.journal, text: txt2 }
      }).then(function () { A.fbEditing = null; return loadAdmin().then(function () { toast('피드백을 고쳤어요'); }); })
        .catch(handleActionError);
    }
    if (act === 'fb-delete') {
      showConfirm({
        title: '피드백을 삭제할까요?', message: '수련생에게 보이던 피드백이 사라져요.', okLabel: '삭제', danger: true,
        onOk: function () {
          return api('/api/ttc/admin', { method: 'POST', body: { action: 'feedback.delete', cohortId: S.adminCohortId, id: btn.dataset.id } })
            .then(function () { return loadAdmin().then(function () { toast('피드백을 삭제했어요'); }); });
        }
      });
      return;
    }
    if (act === 'notice-save') {
      var nt = $('#noticeText');
      var ntext = nt ? String(nt.value || '').trim() : '';
      if (!ntext) { toast('공지 내용을 적어 주세요.'); return; }
      btn.disabled = true;
      return api('/api/ttc/admin', { method: 'POST', body: { action: 'notice.save', cohortId: S.adminCohortId, text: ntext } })
        .then(function () { return loadAdmin().then(function () { toast('고정 공지를 저장했어요 📌'); }); })
        .catch(handleActionError);
    }
    if (act === 'notice-clear') {
      showConfirm({
        title: '공지를 해제할까요?', message: '공유방 맨 위의 고정 공지 배너가 사라져요.', okLabel: '해제', danger: true,
        onOk: function () {
          return api('/api/ttc/admin', { method: 'POST', body: { action: 'notice.save', cohortId: S.adminCohortId, text: '' } })
            .then(function () { return loadAdmin().then(function () { toast('공지를 해제했어요'); }); });
        }
      });
      return;
    }
    if (act === 'cohort-save') {
      var body = {
        action: 'cohort.save', cohort: {
          id: S.adminState.cohort.id,
          name: ($('#cohortName') && $('#cohortName').value) || '',
          inviteCode: ($('#cohortCode') && $('#cohortCode').value) || '',
          weeksTotal: Number(($('#cohortWeeks') && $('#cohortWeeks').value) || 12),
          startDate: ($('#cohortStart') && $('#cohortStart').value) || '',
          memo: ($('#cohortMemo') && $('#cohortMemo').value) || ''
        }
      };
      btn.disabled = true;
      return api('/api/ttc/admin', { method: 'POST', body: body })
        .then(function () { return loadAdmin().then(function () { toast('기수 정보를 저장했어요'); }); })
        .catch(handleActionError);
    }
    if (act === 'cohort-new-toggle') { A.showNewCohort = !A.showNewCohort; renderAdminTab(); return; }
    if (act === 'cohort-create') {
      var nc = {
        name: ($('#newCohortName') && $('#newCohortName').value) || '',
        inviteCode: ($('#newCohortCode') && $('#newCohortCode').value) || '',
        weeksTotal: Number(($('#newCohortWeeks') && $('#newCohortWeeks').value) || 12),
        startDate: ($('#newCohortStart') && $('#newCohortStart').value) || ''
      };
      if (!String(nc.name).trim()) { toast('기수 이름을 적어 주세요.'); return; }
      if (!String(nc.inviteCode).trim()) { toast('초대 코드를 적어 주세요.'); return; }
      btn.disabled = true;
      return api('/api/ttc/admin', { method: 'POST', body: { action: 'cohort.save', cohort: nc } })
        .then(function (res) {
          A.showNewCohort = false;
          if (res.cohort && res.cohort.id) {
            S.adminCohortId = res.cohort.id;
            localStorage.setItem(COHORT_KEY, S.adminCohortId);
          }
          return loadAdmin().then(function () { toast('새 기수를 만들었어요 🎓'); });
        })
        .catch(handleActionError);
    }
    if (act === 'member-remove') {
      showConfirm({
        title: '수련생을 내보낼까요?',
        message: '「' + (btn.dataset.nick || '') + '」 별명의 수련생을 기수에서 내보내요. 이 기기의 입장은 풀리고, 남긴 일지는 선생님 화면에 남아요.',
        okLabel: '내보내기', danger: true,
        onOk: function () {
          return api('/api/ttc/admin', { method: 'POST', body: { action: 'member.remove', cohortId: S.adminCohortId, id: btn.dataset.id } })
            .then(function () { return loadAdmin().then(function () { toast('수련생을 내보냈어요'); }); });
        }
      });
      return;
    }
  }

  // ---------------------------------------------------------------- 이벤트 연결

  function bindEvents() {
    $('#btnEnter').addEventListener('click', doEnter);
    $('#btnTeacherEnter').addEventListener('click', doTeacherLogin);
    $('#btnTeacherMode').addEventListener('click', function () {
      $('#studentLoginCard').classList.add('hidden');
      $('#teacherLoginCard').classList.remove('hidden');
      $('#btnTeacherMode').classList.add('hidden');
      $('#btnStudentMode').classList.remove('hidden');
      focusEl('#teacherPin', 40);
    });
    $('#btnStudentMode').addEventListener('click', function () {
      $('#studentLoginCard').classList.remove('hidden');
      $('#teacherLoginCard').classList.add('hidden');
      $('#btnStudentMode').classList.add('hidden');
      $('#btnTeacherMode').classList.remove('hidden');
    });
    ['loginCode', 'loginNick', 'loginPin'].forEach(function (id) {
      $('#' + id).addEventListener('keydown', function (ev) { if (ev.key === 'Enter') doEnter(); });
    });
    $('#teacherPin').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') doTeacherLogin(); });
    $('#loginPin').addEventListener('input', function () {
      this.value = String(this.value || '').replace(/[^0-9]/g, '').slice(0, 4);
    });

    document.addEventListener('click', function (ev) {
      var navBtn = ev.target.closest ? ev.target.closest('.nav-btn') : null;
      if (navBtn) { switchTab(navBtn.dataset.tab); return; }
      var anav = ev.target.closest ? ev.target.closest('.anav-btn') : null;
      if (anav) {
        S.adminTab = anav.dataset.atab;
        A.editor = null;
        A.fbEditing = null;
        renderAdminNav();
        renderAdminTab();
        try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
        return;
      }
      var btn = ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!btn) return;
      ev.preventDefault();
      try {
        var maybe = handleAction(btn.dataset.action, btn);
        if (maybe && typeof maybe.then === 'function') maybe.catch(handleActionError);
      } catch (e) {
        handleActionError(e);
      }
    });

    // 모달 바깥(어두운 영역)을 누르면 닫기
    $('#modalRoot').addEventListener('click', function (ev) {
      if (ev.target && ev.target.id === 'modalOverlay') closeModal();
    });

    // 입력값을 편집기 상태로 즉시 반영 (재렌더링 전에 값이 사라지지 않게)
    document.addEventListener('input', function (ev) {
      var t = ev.target;
      if (!t || !t.dataset) return;
      if (t.id === 'poseSearch' && A.picker) {
        A.picker.query = t.value;
        var pl = $('#poseList');
        if (pl) pl.innerHTML = poseListHtml();
        return;
      }
      if (!A.editor) return;
      if (t.dataset.edit) {
        A.editor[t.dataset.edit] = t.value;
        return;
      }
      if (t.dataset.item !== undefined && t.dataset.field) {
        var idx = Number(t.dataset.item);
        if (A.editor.items[idx]) A.editor.items[idx][t.dataset.field] = t.value;
      }
    });
  }

  // ---------------------------------------------------------------- 시작

  function boot() {
    bindEvents();
    var saved = localStorage.getItem(TOKEN_KEY);
    if (saved) {
      S.token = saved;
      api('/api/ttc/state').then(function (data) {
        if (data.role === 'admin') {
          S.adminState = data;
          S.role = 'admin';
          if (data.cohort && data.cohort.id) {
            S.adminCohortId = data.cohort.id;
            localStorage.setItem(COHORT_KEY, data.cohort.id);
          }
          showScreen('screenAdmin');
          renderAdminTop();
          renderAdminNav();
          renderAdminTab();
          return;
        }
        S.state = data;
        S.role = 'member';
        $('#studentCohortLabel').textContent = ((data.cohort && data.cohort.name) || '웰니스요가협회') + ' · ' + ((data.cohort && data.cohort.inviteCode) || '');
        $('#studentNickChip').textContent = '🌱 ' + ((data.member && data.member.nickname) || '');
        showScreen('screenApp');
        renderStudent();
      }).catch(function (e) {
        if (e.status === 401) { saveToken(null); showLogin(); }
        else showLogin('연결이 잠시 불안정해요. 다시 시도해 주세요.');
      });
    } else {
      showLogin();
    }
  }

  window.TTC = { S: S, A: A, API_BASE: API_BASE, renderStudent: renderStudent };
  boot();
})();
