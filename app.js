const CFG = {
  api: 'https://ptlapi.arthurzy-1234.workers.dev',
  branch: 'main',
  maxDays: 14,  // เลือกวันคืนได้ไม่เกินกี่วัน
  maxLoans: 3,  // ยืม/จองพร้อมกันได้สูงสุดกี่เล่ม
  freePages: 3, // อีบุ๊กอ่านฟรีกี่หน้าแรก
  landing: { user: 'news.html', admin: 'news.html' }, // หน้าแรกหลังเข้าสู่ระบบ (แอดมินอยากเข้า Admin.html ก่อน ให้แก้เป็น 'Admin.html')
  // TODO: ย้ายการตรวจรหัสแอดมินไปที่ Worker แล้วลบสองบรรทัดนี้ (ต้องแก้ login.html ด้วย)
  adminUser: 'admin',
  adminHash: 'bc78e58d55cde1346e68f8e5fe588dedf62fa457aa646a500a53347faff6ee24',
  mail: { service: '', template: '', key: '' }
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

const P = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  clock: 'M12 7v5l3 2M3 12a9 9 0 1018 0 9 9 0 00-18 0',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  out: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9',
  book: 'M4 4h12a4 4 0 014 4v13H8a4 4 0 01-4-4zM4 17a4 4 0 014-4h12',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  check: 'M5 12l5 5 9-10',
  file: 'M6 3h9l4 4v14H6zM14 3v5h5',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  edit: 'M4 20h4L19 9l-4-4L4 16z'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24"><path d="${P[n]}"/></svg>`;

const th = d => {
  if (!d) return '-';
  d = new Date(d);
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + (d.getFullYear() + 543);
};

// วันที่ตามเวลาเครื่อง (ไม่ใช้ UTC)
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const today = () => ymd(new Date());

// ตรวจวันเกิดแบบ dd/mm/yyyy (พ.ศ.) ว่าเป็นวันที่มีจริงและไม่ใช่อนาคต
const validDob = s => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || '');
  if (!m) return false;
  const d = +m[1], mo = +m[2], y = +m[3] - 543, t = new Date(y, mo - 1, d);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d && y >= 1950 && t <= new Date();
};

const sha = async s =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
    .map(x => x.toString(16).padStart(2, '0')).join('');

const me = () => {
  try { return JSON.parse(sessionStorage.me || 'null'); } catch { return null; }
};

const homeOf = r => CFG.landing[r === 'admin' ? 'admin' : 'user'] || 'news.html';

function guard(role) {
  const m = me();
  if (!m) { location.replace('login.html'); throw new Error('ต้องเข้าสู่ระบบก่อน'); }
  if (role !== '*' && m.role !== role) { location.replace(homeOf(m.role)); throw new Error('ไม่มีสิทธิ์เข้าหน้านี้'); }
  return m;
}

// ใช้ในหน้า login: ถ้าล็อกอินอยู่แล้วให้ไปหน้าของตัวเอง
function redirectIfIn() {
  const m = me();
  if (m) { location.replace(homeOf(m.role)); return true; }
  return false;
}

function logout() {
  sessionStorage.clear();
  location.href = 'login.html';
}

function nav(on) {
  const a = me().role === 'admin';
  const L = a
    ? [['news.html', 'file', 'ข่าวสาร'], ['Admin.html', 'shield', 'จัดการระบบ']]
    : [['news.html', 'file', 'ข่าวสาร'], ['borrow.html', 'book', 'ยืม-คืน'], ['History.html', 'clock', 'ประวัติ'], ['Register.html', 'user', 'โปรไฟล์']];
  document.body.insertAdjacentHTML('afterbegin',
    `<header class="top"><b>${ic('book')} ระบบยืมคืน</b>${L.map(([h, i, t]) =>
      `<a class="${h == on ? 'on' : ''}" href="${h}">${ic(i)}${t}</a>`).join('')}<button onclick="logout()">${ic('out')}ออก</button></header>`);
  overdueCheck();
}

/* ===== ข้อมูล: ผ่าน Cloudflare Worker เท่านั้น (ตัดโหมด GitHub token ออกแล้ว) ===== */
// แนบ token ที่ Worker ออกให้หลังล็อกอิน (ถ้า Worker ยังไม่ตรวจ ก็ไม่เสียหาย)
const HD = () => {
  const h = { 'Content-Type': 'application/json' };
  if (sessionStorage.tok) h.Authorization = 'Bearer ' + sessionStorage.tok;
  return h;
};

const b64 = s => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const unb = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));

async function load(n, def) {
  const r = await fetch(CFG.api + '?n=' + encodeURIComponent(n) + '&t=' + Date.now(), { headers: HD(), cache: 'no-store' });
  if (r.status == 404) return { d: def, sha: null };
  if (r.status == 401 || r.status == 403) {
    sessionStorage.removeItem('tok');
    throw new Error('เซิร์ฟเวอร์ปฏิเสธคำขอ กรุณาเข้าสู่ระบบใหม่');
  }
  if (!r.ok) throw new Error('เซิร์ฟเวอร์ตอบ ' + r.status);
  const j = await r.json();
  return { d: JSON.parse(unb(j.content)), sha: j.sha };
}

async function upd(n, def, fn) {
  for (let i = 0; i < 3; i++) {
    const { d, sha } = await load(n, def);
    const nd = fn(d) || d;
    const r = await fetch(CFG.api + '?n=' + encodeURIComponent(n), {
      method: 'PUT',
      headers: HD(),
      body: JSON.stringify({
        message: 'update ' + n,
        content: b64(JSON.stringify(nd, null, 1)),
        sha: sha || undefined,
        branch: CFG.branch
      })
    });
    if (r.ok) return nd;
    if (r.status == 401 || r.status == 403) throw new Error('ไม่มีสิทธิ์บันทึกข้อมูล กรุณาเข้าสู่ระบบใหม่');
    if (r.status != 409 && r.status != 422) throw new Error('เซิร์ฟเวอร์ตอบ ' + r.status);
  }
  throw new Error('บันทึกไม่สำเร็จ ลองใหม่');
}

async function mail(to, subject, p) {
  if (!CFG.mail.key || !to) return;
  await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: CFG.mail.service,
      template_id: CFG.mail.template,
      user_id: CFG.mail.key,
      template_params: { to_email: to, subject, message: Object.entries(p).map(([k, v]) => k + ': ' + v).join('\n') }
    })
  }).catch(() => {});
}

const LV = ['ปวช1', 'ปวช2', 'ปวช3', 'ปวส1', 'ปวส2'];

const FORM = (u = {}) => `<label>ชื่อ</label><input id="first" required value="${esc(u.first)}">
<label>นามสกุล</label><input id="last" required value="${esc(u.last)}">
<label>ระดับชั้น</label><select id="level">${LV.map(l => `<option ${u.level == l ? 'selected' : ''}>${l}</option>`).join('')}</select>
<label>กลุ่มเรียน</label><input id="group" required value="${esc(u.group)}">
<label>แผนกวิชา</label><input id="dept" required value="${esc(u.dept)}">
<label>สาขาวิชา</label><input id="major" required value="${esc(u.major)}">
<label>วันเดือนปีเกิด (เช่น 12/08/2551)</label><input id="dob" required pattern="\\d{2}/\\d{2}/\\d{4}" placeholder="12/08/2551" value="${esc(u.dob)}">
<label>อีเมล${CFG.mail.key?' (สำหรับรับแจ้งเตือน)':''}</label><input id="email" type="email" required value="${esc(u.email)}">`;

const GET = () => Object.fromEntries(
  ['first', 'last', 'level', 'group', 'dept', 'major', 'dob', 'email'].map(k => [k, $('#' + k).value.trim()])
);

/* ===== รูปปก: รับทั้ง data URI และลิงก์ https ===== */
const okImg = v => typeof v === 'string' && (v.startsWith('data:image/') || /^https:\/\//.test(v));
const imgCss = v => "url('" + String(v).replace(/['"()\\\s<>]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) + "')";
const isNew = b => !!b.added && b.added >= ymd(addDays(-30));

/* ===== ISBN / บาร์โค้ด ===== */
// คืนค่า ISBN-13 ที่ถูกต้อง (แปลง ISBN-10 ให้) หรือ null
const isbnOK = s => {
  s = String(s || '').replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{13}$/.test(s)) {
    if (!/^97[89]/.test(s)) return null;
    let t = 0; for (let i = 0; i < 12; i++) t += +s[i] * (i % 2 ? 3 : 1);
    return (10 - t % 10) % 10 === +s[12] ? s : null;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    let t = 0; for (let i = 0; i < 9; i++) t += +s[i] * (10 - i);
    t += s[9] === 'X' ? 10 : +s[9];
    if (t % 11) return null;
    const b = '978' + s.slice(0, 9); let c = 0;
    for (let i = 0; i < 12; i++) c += +b[i] * (i % 2 ? 3 : 1);
    return b + (10 - c % 10) % 10;
  }
  return null;
};

// ดึงข้อมูลหนังสือจาก Google Books แล้วสำรองด้วย Open Library (หนังสือไทยบางเล่มอาจไม่มี)
async function lookupISBN(isbn) {
  const get = async u => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 7000);
    try { const r = await fetch(u, { signal: c.signal }); return r.ok ? await r.json() : null; }
    catch (e) { return null; } finally { clearTimeout(t); }
  };
  const yr = s => { const m = /(\d{4})/.exec(s || ''); if (!m) return ''; const n = +m[1]; return String(n >= 2400 ? n : n + 543); };
  let j = await get('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn);
  const v = j && j.items && j.items[0] && j.items[0].volumeInfo;
  if (v && v.title) return {
    title: v.title + (v.subtitle ? ' ' + v.subtitle : ''), author: (v.authors || []).join(', '), pub: v.publisher || '',
    year: yr(v.publishedDate), desc: (v.description || '').slice(0, 400), type: (v.categories || [])[0] || '',
    img: v.imageLinks ? String(v.imageLinks.thumbnail || v.imageLinks.smallThumbnail || '').replace(/^http:/, 'https:') : ''
  };
  j = await get('https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data');
  const o = j && j['ISBN:' + isbn];
  if (o && o.title) return {
    title: o.title, author: (o.authors || []).map(a => a.name).join(', '), pub: ((o.publishers || [])[0] || {}).name || '',
    year: yr(o.publish_date), desc: '', type: ((o.subjects || [])[0] || {}).name || '',
    img: o.cover ? (o.cover.medium || o.cover.small || '') : ''
  };
  return null;
}

async function startCam(video, got, msg) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Error('เบราว์เซอร์นี้ใช้กล้องไม่ได้');
  let nat = null;
  if ('BarcodeDetector' in window) { try { nat = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }); } catch (e) {} }
  if (nat) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .catch(() => { throw Error('เปิดกล้องไม่ได้ (ต้องอนุญาตให้ใช้กล้อง)'); });
    video.srcObject = stream; await video.play();
    const t = setInterval(async () => { try { for (const c of await nat.detect(video)) if (got(c.rawValue)) return; } catch (e) {} }, 300);
    return () => { clearInterval(t); stream.getTracks().forEach(x => x.stop()); };
  }
  if (!window.ZXing) await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
    s.onload = ok; s.onerror = () => no(Error('โหลดตัวสแกนไม่ได้')); document.head.append(s);
  });
  const r = new ZXing.BrowserMultiFormatReader();
  Promise.resolve(r.decodeFromVideoDevice(null, video, res => { if (res) got(res.getText()); }))
    .catch(() => { msg.textContent = 'เปิดกล้องไม่ได้ — พิมพ์เลข ISBN แทนได้'; });
  return () => { try { r.reset(); } catch (e) {} };
}

// เปิดหน้าสแกน คืน Promise<ISBN-13 | null>  (รองรับกล้อง, เครื่องยิงบาร์โค้ด USB และพิมพ์เอง)
function scanISBN() {
  return new Promise(resolve => {
    const o = document.createElement('div');
    o.className = 'scn';
    o.innerHTML = `<div class="scb"><video playsinline muted></video></div><small id="scm">เล็งบาร์โค้ด (ISBN) ด้านหลังเล่มให้อยู่กลางภาพ</small><form class="sr"><input inputmode="numeric" placeholder="หรือพิมพ์ / ยิงด้วยเครื่องสแกน แล้วกด Enter" aria-label="ISBN"><button class="btn">ตกลง</button></form><button type="button" class="btn g">ปิด</button>`;
    document.body.append(o);
    const v = o.querySelector('video'), inp = o.querySelector('input'), msg = o.querySelector('#scm');
    let stop = () => {}, done = false;
    const onKey = e => { if (e.key === 'Escape') finish(null); };
    const finish = r => { if (done) return; done = true; stop(); o.remove(); removeEventListener('keydown', onKey); resolve(r); };
    addEventListener('keydown', onKey);
    const got = raw => { const i = isbnOK(raw); if (i) finish(i); return !!i; };
    o.querySelector('form').onsubmit = e => { e.preventDefault(); if (!got(inp.value)) msg.textContent = 'ISBN ไม่ถูกต้อง ตรวจเลขอีกครั้ง'; };
    o.querySelector('button.g').onclick = () => finish(null);
    inp.focus();
    startCam(v, got, msg).then(s => { if (done) s(); else stop = s; }).catch(e => { msg.textContent = e.message + ' — พิมพ์เลข ISBN แทนได้'; });
  });
}

/* ===== อีบุ๊ก ===== */
const canRead = (loans, uid, id) => loans.some(l => l.uid === uid && l.itemId === id && l.status === 'borrowed' && l.due >= today());

// ยืมอีบุ๊ก: อนุมัติอัตโนมัติ ไม่จำกัดจำนวน คืนค่าวันครบกำหนด
async function borrowEbook(m, bk, days) {
  const due = ymd(addDays(Math.min(days, CFG.maxDays)));
  const u = (await load('users', {})).d[m.id];
  if (!u) throw new Error('ไม่พบบัญชีของคุณในระบบ (อาจถูกลบ)');
  await upd('loans', [], d => {
    if (d.some(l => l.uid === m.id && l.itemId === bk.id && l.status === 'borrowed' && l.due >= today())) throw new Error('คุณยืมอีบุ๊กเล่มนี้อยู่แล้ว');
    const n = Math.max(0, ...d.map(l => +String(l.no).slice(1) || 0)) + 1;
    d.push({ no: 'L' + String(n).padStart(4, '0'), uid: m.id, name: u.first + ' ' + u.last, level: u.level, group: u.group, dept: u.dept, major: u.major, item: bk.title, itemId: bk.id, ebook: true, borrowDate: today(), due, status: 'borrowed' });
  });
  return due;
}

/* ===== แจ้งเตือนคืนเกินกำหนด: แถบแดงทุกหน้า + หน้าต่างเด้งหนึ่งครั้งต่อการเข้าใช้ ===== */
async function overdueCheck() {
  try {
    const m = me();
    if (!m || m.role !== 'user') return;
    const L = (await load('loans', [])).d.filter(l => l.uid === m.id && l.status === 'borrowed' && !l.ebook && l.due && l.due < today());
    if (!L.length) return;
    const days = l => Math.max(1, Math.round((new Date(today()) - new Date(l.due)) / 864e5));
    const hd = document.querySelector('header.top');
    if (hd && !document.getElementById('odb')) hd.insertAdjacentHTML('afterend', `<div id="odb" class="odb">⚠ คุณมี ${L.length} รายการเกินกำหนดคืน กรุณานำมาคืนที่ห้องสมุดโดยเร็ว</div>`);
    const key = L.map(l => l.no).join(',');
    if (sessionStorage.odSeen === key) return;
    sessionStorage.odSeen = key;
    document.body.insertAdjacentHTML('beforeend', `<div class="odm" id="odm"><div class="odp" role="alertdialog" aria-modal="true"><h2>⚠ คืนหนังสือเกินกำหนด</h2><p>คุณมีหนังสือที่ต้องคืนแล้ว กรุณานำมาคืนที่ห้องสมุดโดยเร็ว</p><ul>${L.map(l => `<li><b>${esc(l.item)}</b><br><span>เกินกำหนด ${days(l)} วัน · กำหนดคืน ${th(l.due)}</span></li>`).join('')}</ul><button class="btn" onclick="document.getElementById('odm').remove()">รับทราบ</button></div></div>`);
  } catch (e) {}
}

document.head.append(Object.assign(document.createElement('style'), { textContent: `
.odb{background:#b3122d;color:#fff;text-align:center;padding:8px 14px;font-weight:600;font-size:.92rem}
.odm,.scn{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.78);backdrop-filter:blur(4px)}
.odp{width:min(440px,100%);background:#1c0b12;border:2px solid #ff3d58;border-radius:22px;padding:24px;color:#f6eeee;box-shadow:0 0 60px -10px rgba(255,61,88,.6);animation:up .3s both}
.odp h2{color:#ff6b80;margin:0 0 8px;font-size:1.4rem}.odp ul{margin:14px 0 18px 18px}.odp li{margin-bottom:8px}.odp li span{color:#c9abb0;font-size:.85rem}
.scn{flex-direction:column;gap:12px;z-index:95;background:rgba(0,0,0,.94)}
.scb{position:relative;width:min(460px,100%)}
.scb video{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;background:#000;display:block}
.scb::after{content:"";position:absolute;left:10%;right:10%;top:50%;height:2px;background:#ff3d58;box-shadow:0 0 12px #ff3d58;pointer-events:none}
.scn .sr{display:flex;gap:8px;width:min(460px,100%)}.scn small{color:#c9abb0;text-align:center;max-width:460px}
` }));

document.head.append(Object.assign(document.createElement('script'), { src: 'extras.js' }));
