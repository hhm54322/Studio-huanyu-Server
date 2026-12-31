const $ = (s) => document.querySelector(s),
  el = (tag, value) => {
    const node = document.createElement(tag)
    if (value != null) node.textContent = value
    return node
  }
let state,
  editId,
  noticeTimer,
  params = ''
const base = '/admin/whatsapp/'
const names = {
  active: '启用',
  paused: '暂停',
  backup: '备用',
  restricted: '平台限制',
  new: '新分配',
  return: '回访复用',
  failed: '跳转失败',
}
const date = (v) => new Date(v).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
function notify(text) {
  const n = $('#notice')
  ;($('dialog[open]') || document.body).append(n)
  n.textContent = text
  n.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (n.hidden = true), 4000)
}
async function request(path, data) {
  const res = await fetch(
    base + path,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-WA-Admin': '1' },
          body: JSON.stringify(data),
        }
      : {},
  )
  const result = await res.json()
  if (res.status === 401) {
    $('#login').hidden = false
    $('#shell').hidden = true
    $('dialog').close()
  }
  if (!res.ok) throw Error(result.error || '请求失败')
  return result
}
window.addEventListener('unhandledrejection', (e) => {
  notify(e.reason.message)
  e.preventDefault()
})
function form(id, fn) {
  $(id).onsubmit = async (e) => {
    e.preventDefault()
    const b = e.submitter
    if (b) b.disabled = true
    try {
      await fn(Object.fromEntries(new FormData(e.target)))
    } finally {
      if (b) b.disabled = false
    }
  }
}
function btn(title, fn, cls = 'light') {
  const b = el('button', title)
  b.type = 'button'
  b.className = cls
  b.onclick = fn
  return b
}
function table(id, head, rows) {
  const target = $(id)
  target.replaceChildren()
  const t = el('table'),
    tr = t.createTHead().insertRow()
  for (const title of head) tr.append(el('th', title))
  const body = t.createTBody()
  for (const values of rows) {
    const r = body.insertRow()
    values.forEach((value, index) => {
      const cell = r.insertCell()
      cell.dataset.label = head[index]
      cell.append(value ?? '—')
    })
  }
  target.append(t)
  if (!rows.length) target.append(el('p', '暂无记录'))
}
async function tab(name) {
  document.querySelectorAll('section').forEach((n) => (n.hidden = n.id !== name))
  document
    .querySelectorAll('[data-tab]')
    .forEach((n) => n.classList.toggle('selected', n.dataset.tab === name))
  if (name === 'stats') await stats()
  if (name === 'audit') await audit()
  if (name === 'alerts') await load()
}
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => tab(b.dataset.tab)))
form('#login', async (data) => {
  await request('login', data)
  $('#login').reset()
  await load()
  await tab('lines')
})
$('#logout').onclick = async () => {
  await request('api/logout', {})
  location.reload()
}
async function save(s, fault) {
  if (
    !s.numbers.some(
      (n) => n.confirmed && n.status === 'active' && (s.mode !== 'fixed' || s.fixed === n.id),
    ) &&
    !fault &&
    !confirm('当前配置无法接待，将停止跳转。确认保存？')
  )
    return false
  await request('api/save', { settings: s, revision: state.revision, fault })
  $('dialog').close()
  await load()
  notify('配置已生效')
  return true
}
const copy = () => structuredClone(state.settings)
async function status(n, status, fault = false) {
  if (status === 'active' && !confirm('请确认限制已解除，且已用新客户身份完成双向收发测试。')) return
  const s = copy(),
    row = s.numbers.find((v) => v.id === n.id)
  row.status = status
  row.confirmed = status === 'active'
  await save(s, fault ? n.id : undefined)
}
function editor(n) {
  const f = $('#edit').elements
  editId = n?.id
  f.label.value = n?.name || ''
  f.phone.value = n ? '+' + n.phone : ''
  f.weight.value = n?.weight || 1
  f.status.value = n?.status || 'active'
  f.note.value = n?.note || ''
  f.routes.value = (n?.routes || []).join('\n')
  f.message.value = n?.message || ''
  f.confirmed.checked = n?.confirmed || false
  f.phone.oninput = f.status.onchange = () => (f.confirmed.checked = false)
  $('dialog').showModal()
}
const parseRoutes = (text) => [...new Set(text.split(/[，,;；\s]+/).filter(Boolean))]
$('#route-choice').onchange = (e) => {
  const field = $('#edit').elements.routes
  field.value = parseRoutes(field.value + '\n' + e.target.value).join('\n')
  e.target.value = ''
}
form('#preview', async ({ path }) => {
  const result = $('#decision')
  result.textContent = ''
  $('#candidates').replaceChildren()
  const url = new URL(path.trim(), location.origin)
  if (!/^https?:$/.test(url.protocol)) throw Error('请输入网站地址或页面路径')
  const lang = url.pathname.split('/')[1].toLowerCase()
  const country = url.searchParams.get('country')
  const { match, lines } = await request('api/preview', {
    path: url.pathname,
    lang: ['en', 'zh', 'ms', 'id', 'pt'].includes(lang) ? lang : 'en',
    country: country && /^[a-z]{2}$/i.test(country) ? country : undefined,
  })
  result.textContent = !lines.length ? '没有可用的接待号码' : match ? '匹配路径 ' + match : '使用全站通用账号'
  if (lines.length) table('#candidates', ['账号', '号码', '新访客分配', '预填消息'],
    lines.map(n => [n.name, '+' + n.phone, n.weight + ' / ' + n.total, n.text]))
})
$('#cancel').onclick = () => $('dialog').close()
$('#add').onclick = () => editor()
form('#edit', async (d) => {
  const s = copy(),
    id = editId || crypto.randomUUID()
  const line = {
    id,
    routes: parseRoutes(d.routes),
    name: d.label,
    phone: d.phone.replace(/[\s()-]/g, '').replace(/^\+/, ''),
    weight: Number(d.weight),
    status: d.status,
    confirmed: !!d.confirmed,
    note: d.note,
    message: d.message,
  }
  if (['active', 'backup'].includes(d.status) && !line.confirmed)
    throw Error('请先完成收发验证，或将号码设为暂停')
  if (editId) s.numbers = s.numbers.map((n) => (n.id === id ? line : n))
  else s.numbers.push(line)
  await save(s)
})
function buttons(n) {
  const box = el('div')
  box.append(btn('编辑', () => editor(n)))
  if (n.status === 'active') {
    box.append(
      btn('暂停', () => status(n, 'paused')),
      btn('技术故障', () => status(n, 'paused', true)),
      btn('平台限制', () => status(n, 'restricted'), 'red'),
    )
  } else box.append(btn('启用', () => status(n, 'active')))
  box.append(
    btn('明细', () => {
      $('#filters').reset()
      $('#filters').elements.phone.value = n.phone
      return tab('stats')
    }),
    btn(
      '删除',
      () => {
        if (!confirm('确认删除 ' + n.name + '？历史记录仍会保留。')) return
        const s = copy()
        s.numbers = s.numbers.filter((v) => v.id !== n.id)
        return save(s)
      },
      'red',
    ),
  )
  return box
}
function ruleFields() {
  const f = $('#rules').elements
  f.fixed.disabled = f.mode.value !== 'fixed'
  f.days.disabled = f.forever.checked
}
$('#rules').onchange = ruleFields
form('#rules', async (d) => {
  const s = copy()
  if (d.mode === 'fixed' && !d.fixed) throw Error('请选择固定接待号码')
  Object.assign(s, {
    mode: d.mode,
    fixed: d.fixed || null,
    auto: !!d.auto,
    days: d.forever ? null : Number(d.days),
  })
  await save(s)
})
form('#mail', async (d) => {
  const s = copy()
  s.emails = d.emails.split(/[,，;\s]+/).filter(Boolean)
  await save(s)
})
function showAlerts(data) {
  $('#warning').textContent = !data.available
    ? '接待已停止，请立即暂停相关广告并核对停投状态。'
    : !data.settings.emails.length
      ? '尚未设置通知邮箱，请在「异常通知」中添加收件人。'
      : !data.smtp
        ? '邮件告警暂不可用，请联系运维。'
        : ''
  if (data.available && !data.settings.numbers.some(n => n.status === 'active' && n.confirmed &&
      !n.routes?.length && (data.settings.mode !== 'fixed' || n.id === data.settings.fixed)))
    $('#warning').textContent = '当前没有全站通用账号，未匹配专属路由的页面无法接待。'
  $('#smtp').textContent = '当所有接待号码均不可用时，系统会向已保存的邮箱发送停投提醒。'
  table(
    '#history',
    ['时间', '告警', '已发送 / 收件人', '失败'],
    data.alerts.map((a) => [date(a.at), a.body, a.sent + ' / ' + a.total, a.failed]),
  )
}
async function load() {
  state = await request('api/state')
  $('#login').hidden = true
  $('#shell').hidden = false
  $('#actor').textContent = state.actor
  const s = state.settings,
    f = $('#rules').elements
  $('#decision').textContent = ''
  $('#candidates').replaceChildren()
  $('#route-choice').replaceChildren(new Option('选择页面添加，可多次选择', ''),
    ...Object.entries(state.routeChoices).map(([path, name]) => new Option(name + ' · ' + path, path)))
  const choices = () => s.numbers.map((n) => new Option(n.name + ' +' + n.phone, n.id))
  f.fixed.replaceChildren(new Option('未指定', ''), ...choices())
  f.fixed.value = s.fixed || ''
  f.mode.value = s.mode
  f.days.value = s.days ?? 7
  f.forever.checked = s.days === null
  f.auto.checked = s.auto
  ruleFields()
  const historical = state.lines.filter((v) => !s.numbers.some((n) => n.phone === v.phone))
  $('#filters').elements.phone.replaceChildren(
    new Option('全部号码', ''),
    ...s.numbers.map((n) => new Option(n.name + ' +' + n.phone, n.phone)),
    ...historical.map((v) => new Option('历史号码 +' + v.phone, v.phone)),
  )
  $('#mail').elements.emails.value = s.emails.join('\n')
  table(
    '#numbers',
    ['接待名称', '号码', '状态', '权重', '适用路由', '今日点击', '累计分配', '操作'],
    s.numbers.map((n) => {
      const a = state.lines.find((v) => v.phone === n.phone),
        badge = el('em', names[n.status])
      badge.className = n.status
      return [n.name, '+' + n.phone, badge, n.weight, n.routes?.join('\n') || '全站通用', a?.today || 0, a?.total || 0, buttons(n)]
    }),
  )
  showAlerts(state)
}
function pager(id, offset, size, fn) {
  const row = el('div')
  row.className = 'row'
  if (offset) row.append(btn('上一页', () => fn(offset - 50)))
  if (size === 50) row.append(btn('下一页', () => fn(offset + 50)))
  if (row.children.length) $(id).append(row)
}
form('#filters', () => stats())
function sourceCell(row) {
  const box = el('div')
  box.className = 'source'
  const { origin, channel, place } = row.description
  const heading = el('strong', channel)
  heading.prepend(el('span', origin))
  box.append(heading)
  if (row.source_context?.code) box.append(el('strong', row.source_context.code))
  if (place) box.append(el('div', place))
  if (row.utm_campaign) box.append(el('div', '广告活动 · ' + row.utm_campaign))
  const details = el('details')
  const fields = ['src', 'page', 'entry', 'utm_source', 'utm_medium', 'utm_campaign']
  const raw = fields.filter((k) => row[k]).map((k) => k + '=' + row[k])
  details.append(el('summary', '查看原始参数'), el('code', row.tracking || raw.join(' | ')))
  box.append(details)
  return box
}
function lineCell(row) {
  if (!row.phone) return '未分配'
  const line = el('div', row.name)
  line.append(el('small', '+' + row.phone))
  return line
}
async function stats(offset = 0) {
  if (!offset) params = new URLSearchParams(new FormData($('#filters'))).toString()
  const r = await request('api/stats?' + params + '&offset=' + offset)
  $('#export').href = base + 'api/export?' + params
  const labels = ['有效点击', '新分配', '回访复用', '独立访客', '跳转失败', '实际询盘']
  const hints = [
    '成功分配号码的点击，3 秒内连点只算一次',
    '首次分配或原绑定失效后重新分配',
    '再次点击，沿用原客服号码',
    '有效点击按浏览器标识去重',
    '没有可用号码，无法跳转',
    '尚未接入消息统计，请查看 WhatsApp 收件箱',
  ]
  const values = (v) => [v.clicks, v.fresh, v.reused, v.visitors, v.failed, v.inquiries]
  $('#metrics').replaceChildren(
    ...values(r.summary).map((value, i) => {
      const a = el('article', labels[i])
      a.append(el('strong', value), el('small', hints[i]))
      return a
    }),
  )
  table(
    '#totals',
    ['接待号码', '分配次数', ...labels],
    r.totals.map((v) => [lineCell(v), v.fresh + v.reused, ...values(v)]),
  )
  table(
    '#groups',
    ['来源与按钮', '接待号码', ...labels],
    r.groups.map((v) => [sourceCell(v), lineCell(v), ...values(v)]),
  )
  table(
    '#details',
    ['来源与按钮', '时间（北京时间）', '接待号码', '结果'],
    r.details.map((v) => [sourceCell(v), v.time, lineCell(v), names[v.kind]]),
  )
  pager('#details', offset, r.details.length, stats)
}
async function audit(offset = 0) {
  const data = await request('api/audit?offset=' + offset)
  table(
    '#logs',
    ['时间', '操作人', '动作', '变更记录'],
    data.map((v) => {
      const box = el('details')
      box.append(
        el('summary', '变更前后'),
        el('pre', JSON.stringify({ 变更前: v.old, 变更后: v.current }, null, 2)),
      )
      return [date(v.at), v.actor, v.action, v.old ? box : '—']
    }),
  )
  pager('#logs', offset, data.length, audit)
}
load().catch((e) => {
  if ($('#login').hidden) notify(e.message)
})
setInterval(async () => {
  if (!$('#shell').hidden && !document.hidden) showAlerts(await request('api/state'))
}, 30000)
