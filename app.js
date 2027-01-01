'use strict'
// بيقرا ملفات دفتر السكر من درايف صاحبها ويعرضها. الكتابة الوحيدة هي المفاتيح، في ملف لوحده. ومفتاح الدخول في الذاكرة وبيروح مع قفل الصفحة
const CLIENT = '908087392087-bvt058ug96gmarffb4jpo4d2gs9gbou6.apps.googleusercontent.com', SCOPE = 'https://www.googleapis.com/auth/drive.file'
const TAGS = { fast: 'صايم', postB: 'بعد الفطار', preL: 'قبل الغدا', postL: 'بعد الغدا', preD: 'قبل العشا', postD: 'بعد العشا', bed: 'قبل النوم', night: 'بالليل', other: 'وقت تاني' }
const NAMES = { vlow: 'هبوط شديد', low: 'هبوط', ok: 'في المدى', high: 'عالي', vhigh: 'عالي قوي' }, DAY = 864e5
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
let token = '', data = null, days = 30, timer
const toast = s => { const t = $('#toast'); ($('dialog[open]') ?? document.body).append(t); t.textContent = s; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 4000) }

/** أحدث نسخة من كل صف بتكسب، والممسوح بيختفي. نفس قاعدة البرنامج */
function book(rows) {
  const last = new Map(); for (const r of rows) if (!(last.get(r.i)?.u >= r.u)) last.set(r.i, r)
  const b = { bg: [], dose: [], ins: [], med: [], cfg: { lo: 70, hi: 180, vlo: 54, vhi: 250 }, keys: last.get('keys')?.x ? [] : (last.get('keys')?.j.keys ?? []), keysAt: last.get('keys')?.u ?? 0 }
  for (const r of last.values()) if (!r.x) { if (r.t === 'cfg') Object.assign(b.cfg, r.j); else if (r.t !== 'keys') b[r.t]?.push({ id: r.i, ...r.j }) }
  b.bg.sort((x, y) => x.at - y.at); return b
}
const level = (v, c) => v < c.vlo ? 'vlow' : v < c.lo ? 'low' : v <= c.hi ? 'ok' : v <= c.vhi ? 'high' : 'vhigh'
function stats(l, c) {
  const n = l.length, mean = n ? l.reduce((s, b) => s + b.v, 0) / n : 0, sd = n > 1 ? Math.sqrt(l.reduce((s, b) => s + (b.v - mean) ** 2, 0) / (n - 1)) : 0
  const by = Object.fromEntries(Object.keys(NAMES).map(k => [k, l.filter(b => level(b.v, c) === k).length]))
  return { n, mean, cv: mean ? sd / mean * 100 : 0, a1c: (mean + 46.7) / 28.7, min: Math.min(...l.map(b => b.v)), max: Math.max(...l.map(b => b.v)), by }
}

async function call(path, method = 'GET', body, type) {
  const r = await fetch('https://www.googleapis.com' + path, { method, body, headers: { Authorization: 'Bearer ' + token, ...(type && { 'Content-Type': type }) } })
  if (r.status === 401) { token = ''; throw Error('الدخول خلص وقته. ادخل تاني') } if (!r.ok) throw Error('جوجل ردّت بخطأ ' + r.status); return r
}
async function load(show = true) {
  const files = []; let page = ''
  do { const o = await (await call(`/drive/v3/files?pageSize=1000&spaces=drive&fields=${encodeURIComponent('nextPageToken,files(id,properties)')}&q=${encodeURIComponent("trashed=false and properties has { key='sokar' and value='rows' }")}${page ? '&pageToken=' + encodeURIComponent(page) : ''}`)).json(); files.push(...o.files); page = o.nextPageToken } while (page)
  const all = await Promise.all(files.map(async f => { const b = new Uint8Array(await (await call(`/drive/v3/files/${f.id}?alt=media`)).arrayBuffer())
    return (await (b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))) : new Response(b)).json()).rows }))
  data = book(all.flat()); mine = files.find(f => f.properties?.dev === 'web')?.id; if (show) view()
}

// ---------- المفاتيح ----------
/** اسم الخدمة من أول المفتاح، ونفس الترتيب في البرنامج (Ai.service) */
const service = k => k.startsWith('gsk_') ? 'جروك' : k.startsWith('sk-ant-') ? 'كلود' : ''
let mine // ملف الصفحة دي على درايف
/** بيسأل الخدمة عن المفتاح من غير أي بيانات */
async function check(k) {
  const g = service(k) === 'جروك', r = await fetch(g ? 'https://api.groq.com/openai/v1/models' : 'https://api.anthropic.com/v1/models', { headers: g ? { Authorization: 'Bearer ' + k } : { 'x-api-key': k, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' } }).catch(() => { throw Error('مفيش نت. المفتاح ماتحفظش') })
  if (r.status === 401 || r.status === 403) throw Error('الخدمة رفضت المفتاح. انسخه تاني كامل'); if (!r.ok && r.status !== 429) throw Error('الخدمة ردّت بخطأ ' + r.status)
}
/** الصفحة بتكتب في ملفها هي بس، كأنها هاتف تاني، والبرنامج بيدمج الأحدث. [change] بياخد القايمة الحالية بعد ما تتقرا من جديد، فمفتاح اتضاف من الهاتف مايضيعش */
async function saveKeys(change) {
  await load(false); const keys = change(data.keys), u = Math.max(Date.now(), data.keysAt + 1), m = new Date(u).toISOString().slice(0, 7), b = 'sokar' + crypto.randomUUID()
  const gz = await new Response(new Blob([JSON.stringify({ v: 1, rows: [{ i: 'keys', t: 'keys', u, x: 0, j: { keys } }] })]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(), meta = { name: 'المفاتيح (صفحة الويب).json.gz', properties: { sokar: 'rows', m, dev: 'web' } }
  if (!mine) { const root = (await (await call(`/drive/v3/files?fields=files(id)&orderBy=createdTime&q=${encodeURIComponent("trashed=false and properties has { key='sokar' and value='root' }")}`)).json()).files[0]?.id; if (root) meta.parents = [root] }
  const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/gzip\r\n\r\n`, gz, `\r\n--${b}--`])
  mine = (await (await call(`/upload/drive/v3/files${mine ? '/' + mine : ''}?uploadType=multipart&fields=id`, mine ? 'PATCH' : 'POST', body, 'multipart/related; boundary=' + b)).json()).id
  data.keys = keys; data.keysAt = u; view()
}
const keysCard = () => `<section id="keys"><h2>المفاتيح</h2><p class="muted">بتشغّل الأسئلة والتقرير اليومي في البرنامج، وبتوصل لكل هاتف مربوط بنفس الحساب. البرنامج بيبدّل بينهم، ولو واحد خلص حده بيكمّل باللي بعده. مفاتيح جروك من نفس الحساب حدها واحد.</p>
${data.keys.map((k, i) => `<div class="keyrow"><b>${service(k) || 'مفتاح'}</b><span class="muted">آخره <bdi dir="ltr">${esc(k.slice(-4))}</bdi></span><button class="btn soft" data-del="${i}">امسح</button></div>`).join('') || '<p class="muted">مفيش مفاتيح لسه.</p>'}
<form id="kf"><input id="k" type="password" dir="ltr" autocomplete="off" spellcheck="false" maxlength="300" placeholder="الصق المفتاح هنا" aria-label="المفتاح"><button class="btn">جرّب واحفظ</button></form><p class="muted">مفتاح جروك المجاني من <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" dir="ltr">console.groq.com/keys</a></p></section>`
function wireKeys() {
  const busy = async (b, f, ok) => { if (!token) return toast('الدخول خلص وقته. دوس «حدّث» وادخل تاني'); const t = b.textContent; b.disabled = true; b.textContent = 'ثواني'; try { await f(); toast(ok) } catch (e) { toast(e.message || 'مفيش نت'); b.disabled = false; b.textContent = t } }
  $('#kf').onsubmit = e => { e.preventDefault(); const k = $('#k').value.replace(/\s/g, ''); if (!service(k)) return toast('المفتاح ده مش من جروك ولا كلود'); if (data.keys.includes(k)) return toast('المفتاح ده متضاف قبل كده')
    busy(e.submitter ?? $('#kf button'), async () => { await check(k); await saveKeys(l => l.includes(k) ? l : [...l, k]) }, 'اتحفظ، وهيوصل للبرنامج لوحده') }
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const k = data.keys[+b.dataset.del]; if (confirm('تمسح المفتاح من كل الهواتف؟')) busy(b, () => saveKeys(l => l.filter(x => x !== k)), 'اتمسح') })
}

const fmt = (t, o) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', o).format(t), units = u => String(+(+u).toFixed(1))
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` }, clock = m => fmt(new Date(2026, 0, 1, m / 60 | 0, m % 60), { hour: 'numeric', minute: '2-digit' })
function chart(l, c, from, to) {
  const W = Math.max(340, Math.min(1000, innerWidth - 60)), H = 260, top = Math.max(c.vhi + 20, ...l.map(b => b.v)) + 10, x = t => 40 + (t - from) / (to - from) * (W - 50), y = v => H - 10 - (v - 30) / (top - 30) * (H - 20)
  const pts = l.map(b => [x(b.at).toFixed(1), y(b.v).toFixed(1), b])
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="رسم القراءات في المدة"><rect x="40" width="${W - 50}" y="${y(c.hi)}" height="${y(c.lo) - y(c.hi)}" fill="var(--ok)" opacity=".16"/><text x="4" y="${y(c.hi) + 4}">${+c.hi}</text><text x="4" y="${y(c.lo) + 4}">${+c.lo}</text>
<polyline points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}" fill="none" stroke="var(--line)" stroke-width="1.5"/>${pts.map(([a, b, r]) => `<circle cx="${a}" cy="${b}" r="5" fill="var(--${level(r.v, c)})"><title>${+r.v}، ${esc(TAGS[r.tag] ?? TAGS.other)}، ${fmt(r.at, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</title></circle>`).join('')}</svg>`
}
// المؤثر على السكر الأول، والقطرات والكريمات في الآخر. الرقم من البرنامج، والقديم اللي من غيره بيتعرف من اسمه
const rank = m => m.rank ?? (/قطر|نقط|كريم|مرهم|دهان|غسول|شامبو|بخاخ/.test(`${m.name} ${m.dose ?? ''}`) ? 3 : 1)
function view() {
  const c = data.cfg, now = Date.now(), from = new Date(new Date().setHours(0, 0, 0, 0) - (days - 1) * DAY).getTime(), l = data.bg.filter(b => b.at >= from && b.at <= now), s = stats(l, c), pct = k => s.n ? Math.round(s.by[k] * 100 / s.n) : 0
  const head = `<header><h1>${esc(c.name ? 'دفتر سكر ' + c.name : 'دفتر السكر')}</h1><select id="days" aria-label="المدة">${[[7, 'أسبوع'], [14, 'أسبوعين'], [30, 'شهر'], [90, '3 شهور']].map(([d, t]) => `<option value="${d}"${d === days ? ' selected' : ''}>${t}</option>`).join('')}</select><button class="btn soft gear" id="set" aria-label="الإعدادات" title="الإعدادات"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M19.14 12.94a7 7 0 0 0 .05-.94 7 7 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.61l-1.92-3.32a.5.5 0 0 0-.59-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.48-.41h-3.84a.5.5 0 0 0-.47.41l-.36 2.54a7 7 0 0 0-1.62.94l-2.39-.96a.5.5 0 0 0-.59.22L2.74 8.87a.5.5 0 0 0 .12.61l2.03 1.58a7 7 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54a7 7 0 0 0 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.5.5 0 0 0-.12-.61zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/></svg></button></header>`
  if (!l.length) $('#app').innerHTML = head + `<div class="card">${data.bg.length ? 'مفيش قياسات في المدة دي.' : 'مفيش قراءات على الحساب ده. اتأكد إنه نفس الحساب المربوط في البرنامج.'}</div>`
  else {
    const by = new Map(); for (const b of l) { const k = dayKey(b.at); if (!by.has(k)) by.set(k, { at: b.at, bg: [], dose: [] }); by.get(k).bg.push(b) }
    for (const d of data.dose) if (d.at >= from && d.at <= now) { const k = dayKey(d.at); if (!by.has(k)) by.set(k, { at: d.at, bg: [], dose: [] }); by.get(k).dose.push(d) }
    const name = i => data.ins.find(x => x.id === i)?.name ?? 'أنسولين', tags = Object.keys(TAGS).filter(t => l.some(b => (TAGS[b.tag] ? b.tag : 'other') === t))
    $('#app').innerHTML = head + `<p class="muted" style="margin-bottom:12px">من ${fmt(from, { day: 'numeric', month: 'long', year: 'numeric' })} لحد ${fmt(now, { day: 'numeric', month: 'long', year: 'numeric' })}${c.doctor ? '، الدكتور المعالج: ' + esc(c.doctor) : ''}</p>
<section class="card"><div class="stats"><div><b class="${level(s.mean, c)}">${Math.round(s.mean)}</b><span>المتوسط</span></div><div><b dir="ltr">${s.a1c.toFixed(1)}%</b><span>تراكمي تقديري</span></div><div><b class="${level(s.min, c)}">${s.min}</b><span>أقل قراءة</span></div><div><b class="${level(s.max, c)}">${s.max}</b><span>أعلى قراءة</span></div><div><b dir="ltr">${Math.round(s.cv)}%</b><span>التذبذب</span></div><div><b>${s.n}</b><span>عدد القياسات</span></div></div>
<div class="bar">${Object.keys(NAMES).filter(k => s.by[k]).map(k => `<i style="flex:${s.by[k]};background:var(--${k})"></i>`).join('')}</div><div class="key">${Object.keys(NAMES).map(k => `<span class="${k}">${NAMES[k]} <b>${pct(k)}٪</b></span>`).join('')}</div></section>
<section class="card"><h2>القراءات</h2>${chart(l, c, from, now)}</section>
${data.ins.concat(data.med).some(x => x.on !== false) ? `<section class="card"><h2>خطة العلاج المسجلة</h2><ul class="plan">${data.ins.filter(x => x.on !== false).map(x => `<li>${esc(x.name)}: ${(x.plan ?? []).map(p => `${units(p.units)} وحدة ${clock(p.min)}`).join('، ')}</li>`).join('')}${data.med.filter(x => x.on !== false).sort((a, b) => rank(a) - rank(b)).map(x => `<li>${esc([x.name, x.dose].filter(Boolean).join('، '))}: ${(x.times ?? []).map((t, i) => `${pillWhen(x.whens?.[i])} ${clock(t)}`.trim()).join('، ')}</li>`).join('')}</ul></section>` : ''}
<section class="card"><h2>جدول اليوميات</h2><div class="wrap"><table class="days"><thead><tr><th>اليوم</th>${tags.map(t => `<th>${TAGS[t]}</th>`).join('')}<th>الأنسولين بالوحدة</th></tr></thead><tbody>${[...by.values()].sort((a, b) => b.at - a.at).map(d => `<tr><td>${fmt(d.at, { weekday: 'short', day: 'numeric', month: 'short' })}</td>${tags.map(t => `<td>${d.bg.filter(b => (TAGS[b.tag] ? b.tag : 'other') === t).sort((a, b) => a.at - b.at).map(b => `<b class="${level(b.v, c)}">${+b.v}</b>`).join('')}</td>`).join('')}<td class="dose">${d.dose.sort((a, b) => a.at - b.at).map(x => `<span><b>${units(x.units)}</b> ${esc(name(x.ins))}</span>`).join('')}</td></tr>`).join('')}</tbody></table></div></section>
<p class="muted">التراكمي محسوب من قياسات الإصبع ومش بديل لتحليل المعمل. الصفحة وصف للي اتسجل، مش تشخيص.</p>`
  }
  // الترس: كل الخيارات في مكان واحد. بيفضل مفتوح لو الصفحة اترسمت من جديد بعد حفظ مفتاح
  const was = $('#opts')?.open; document.body.append($('#toast')); $('#opts')?.remove()
  document.body.insertAdjacentHTML('beforeend', `<dialog id="opts" aria-label="الإعدادات"><div class="top"><h2>الإعدادات</h2><button class="btn soft" id="shut">اقفل</button></div><div class="acts"><button class="btn soft" id="re">حدّث القراءات</button><button class="btn soft" id="pr">اطبع للدكتور</button><button class="btn soft" id="out">خروج</button></div>${keysCard()}</dialog>`)
  const box = $('#opts'); if (was) box.showModal(); wireKeys(); $('#set').onclick = () => box.showModal(); $('#shut').onclick = () => box.close(); box.onclick = e => { if (e.target === box) box.close() }
  $('#out').onclick = () => location.reload() // المفتاح في الذاكرة بس، فالتحميل من جديد بيخرّج. من غير ما نلغي إذن البرنامج على الهاتف
  $('#days').onchange = e => { days = +e.target.value; view() }; $('#pr').onclick = () => { box.close(); print() }; $('#re').onclick = e => { e.target.disabled = true; token ? load().catch(x => { toast(x.message); view() }) : enter() }
}
let client
function enter() {
  if (!window.google?.accounts) return toast('دخول جوجل لسه بيحمّل. جرّب تاني بعد ثانية')
  client ??= google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPE, error_callback: () => { toast('الدخول ماكملش'); if (data) view() }, callback: r => {
    if (!r.access_token || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return toast('لازم توافق على ملفات دفتر السكر')
    token = r.access_token; toast('بيقرا الدفتر'); load().catch(e => toast(e.message || 'مفيش نت')) } })
  client.requestAccessToken()
}
if ($('#in')) $('#in').onclick = enter
// رابط متابعة: زرار يفتح البرنامج. اللي بعد # مابيوصلش لأي خادم
const join = /^#f=([\w-]{43})$/.exec(location.hash)
if (join && $('.acts')) { $('.hello p').textContent = 'حد ضافك تتابع قراءاته. لو البرنامج مش على هاتفك نزّله الأول، وبعدها ارجع هنا ودوس «ابدأ المتابعة».'
  const a = document.createElement('a'); a.className = 'btn'; a.textContent = 'ابدأ المتابعة'; a.href = `intent://follow/${join[1]}#Intent;scheme=sokar;package=com.adel.sokar;end`; $('.acts .btn').classList.add('soft'); $('.acts').prepend(a); $('#in').remove(); $('.hello small').textContent = 'الرابط ده ليك لوحدك، ماتبعتوش لحد.' }
// تجربة على جهاز المطوّر بس: ملف صفوف محلي بدل درايف
if (location.hostname === '127.0.0.1' && location.hash === '#demo') fetch('demo.json').then(r => r.json()).then(o => { data = book(o.rows); view() })
/** نفس حروف Pill.kt */
function pillWhen(w = '') { return w === 'S' ? 'قبل النوم' : w[0] === 'e' ? 'على الريق' : w.length < 2 ? '' : `${{ b: 'قبل', w: 'مع', a: 'بعد' }[w[0]] ?? ''} ${{ B: 'الفطار', L: 'الغدا', D: 'العشا' }[w[1]] ?? ''}` }
