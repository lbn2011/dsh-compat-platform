// Embedded as source in the page's single inline script. Keep these functions self-contained.
export function operationInput(form, shim) {
  const input = {}
  for (const field of form.elements) {
    if (!field.name || field.disabled) continue
    const value = field.value.trim()
    if (field.type === 'checkbox') input[field.name] = field.checked
    else if (field.dataset.kind === 'combination' && form.querySelector(`[data-mode="${field.name}"]`).value === 'preset') {
      if (!value) throw new Error('请输入预设 ID')
      input[field.name] = value
    } else if (field.dataset.kind && (value || field.dataset.kind === 'combination')) {
      input[field.name] = value.split(/\r?\n/).map(item => item.trim()).filter(Boolean)
    } else if (value) input[field.name] = value
  }
  if (form.dataset.operation === 'shim_save') {
    if (!shim) throw new Error('请重新读取插件设置')
    if (!shim.adapterId) throw new Error('无匹配适配器')
    Object.assign(input, {pluginId: shim.pluginId, version: shim.version, adapterId: shim.adapterId, expectedRevision: shim.revision})
  }
  return input
}
export async function requestOperation(fetcher, operation, input) {
  const response = await fetcher('/api/workbench/operation', { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify({operation,input}) })
  let body
  try { body = await response.json() } catch { throw new Error('服务未返回 JSON · HTTP ' + response.status) }
  if (!response.ok || body?.ok !== true || !Object.hasOwn(body, 'result')) throw new Error([`HTTP ${response.status}`, typeof body?.error === 'object' ? JSON.stringify(body.error) : body?.error || '无法读取结果'].join(' · '))
  return body.result
}
export function shimPresentation(plugin, target) {
  const allowed = Boolean(target?.plugin && target.enabled === true)
  return {
    canSave: Boolean(plugin?.adapterId),
    label: plugin ? `${plugin.name} ${plugin.version} · ${plugin.pluginId} · ${plugin.adapterId || '无匹配适配器'}` : '',
    saved: plugin ? `已保存期望${plugin.enabled ? '启用' : '停用'} · ${plugin.observed === 'unsupported' ? '当前宿主不支持' : '运行时观测：' + (plugin.observed ?? '未知')}` : '未返回插件状态',
    allowed,
    targetLabel: target?.plugin ? `实验目标：${target.plugin} · 宿主 ${target.hostVersion}${allowed ? '' : ' · 无法运行：' + (target.reason || '原因未提供')}` : '实验目标不可用'
  }
}
export function conflictCounts(data) {
  const findings = data?.findings
  const hasRows = Array.isArray(findings) && findings.every(finding =>
    Array.isArray(finding?.rowIds) && finding.rowIds.every(id => typeof id === 'string'))
  return {
    findings: Array.isArray(findings) ? findings.length : null,
    rows: hasRows ? new Set(findings.flatMap(finding => finding.rowIds)).size : null,
    runtime: Array.isArray(data?.runtime?.conflicts) ? data.runtime.conflicts.length : null
  }
}
export function mountWorkbench(document, operationInput, requestOperation, shimPresentation, conflictCounts) {
  const byId = id => document.getElementById(id)
  const all = selector => Array.from(document.querySelectorAll(selector))
  const formOf = id => document.querySelector(`[data-operation="${id}"]`)
  const node = (tag, text) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; return el }
  const nav = byId('wb-nav')
  function show(id) {
    for (const section of all('[data-view]')) section.hidden = section.dataset.view !== id
    nav.value = id
  }
  nav.onchange = () => show(nav.value)
  for (const button of all('[data-go]')) button.onclick = () => { show(button.dataset.go); nav.focus() }
  byId('wb-check').onclick = () => { show('diagnostics'); formOf('check_conflicts').requestSubmit() }
  const density = byId('wb-density')
  try { if (localStorage.getItem('dsh.compat.workbench.density') === 'compact') density.value = 'compact' } catch { /* optional storage */ }
  function setDensity() { document.body.classList.toggle('wb-compact',density.value === 'compact') }
  setDensity()
  density.onchange = () => { setDensity(); try { localStorage.setItem('dsh.compat.workbench.density',density.value) } catch { /* optional storage */ } }

  const words = {profileId:'配置',baselineId:'基线',timestamp:'分析时间',evidenceSource:'证据来源',rowId:'插件行',path:'字段',code:'规则代码',severity:'严重程度',message:'说明',nextAction:'后续操作',consequence:'影响',findings:'发现',issues:'问题',declaration:'声明',observed:'运行时观测',status:'状态',reason:'原因',arms:'对照组',enabled:'期望启用',receipt:'加载回执',affectedRows:'受影响的行'}
  function evidence(value, depth = 0) {
    if (value == null) return node('span','未提供')
    if (typeof value !== 'object') return node('span',String(value))
    const entries = Object.entries(value)
    if (!entries.length) return node('span','无条目')
    if (depth >= 5) return node('span','见原始证据')
    const el = node('dl')
    for (const [key,item] of entries.slice(0,30)) {
      el.append(node('dt',Array.isArray(value) ? `第 ${Number(key)+1} 项` : Object.hasOwn(words,key) ? words[key] : key))
      const dd = node('dd'); dd.append(evidence(item,depth+1)); el.append(dd)
    }
    if (entries.length > 30) el.append(node('dd','其余条目见原始证据'))
    return el
  }
  function options(target,ids) {
    byId(target).replaceChildren(...Array.from(new Set(ids.filter(id => typeof id === 'string'))).map(id => { const el = node('option'); el.value = id; return el }))
  }
  let experimentAllowed = false
  let plugins = []
  const shimSelect = byId('wb-shim')
  const save = formOf('shim_save')
  const experiment = formOf('shim_experiment')
  const selected = () => shimSelect.value === '' ? null : plugins[Number(shimSelect.value)]
  function updateShim() {
    const p = selected()
    save.querySelector('button').disabled = !shimPresentation(p).canSave
    save.elements.enabled.disabled = !shimPresentation(p).canSave
    save.elements.enabled.checked = !!p?.enabled
    byId('wb-shim-detail').textContent = p ? `${p.name} ${p.version} · 宿主 ${p.hostVersion} · ${p.adapterId || '无匹配适配器'} · ${p.effect || '无已声明效果'} · 期望${p.enabled ? '启用' : '停用'} · 修订 ${p.revision} · ${p.observed === 'unsupported' ? '当前宿主不支持' : '运行时观测：' + (p.observed ?? '未知')}` : '没有可配置的插件'
  }
  shimSelect.onchange = updateShim
  function shimList(data) {
    plugins = data.plugins || []
    shimSelect.replaceChildren(...plugins.map((p,i) => { const el = node('option',shimPresentation(p).label); el.value = String(i); return el }))
    updateShim()
    const target = shimPresentation(null, data.experiment)
    experimentAllowed = target.allowed
    byId('wb-target').textContent = target.targetLabel
    experiment.querySelector('button').disabled = !experimentAllowed
    experiment.elements.confirm.disabled = !experimentAllowed
    experiment.elements.confirm.checked = false
  }
  function onResult(op,result) {
    const data = result?.data ?? result ?? {}
    if (op === 'shim_list') shimList(data)
    if (op === 'shim_save' && data.plugin) {
      plugins = plugins.map(p => p.pluginId === data.plugin.pluginId && p.adapterId === data.plugin.adapterId ? data.plugin : p)
      updateShim()
    }
    if (Array.isArray(data.rows)) options('wb-rows', data.rows.map(row => row.rowId ?? row.id))
    if (Array.isArray(data.snapshots)) options('wb-snapshots',data.snapshots.map(s => s.id ?? s.snapshotId))
    if (op === 'check_conflicts') {
      const counts = conflictCounts(data)
      byId('wb-home').textContent = `配置 ${result.profileId ?? '未知'} · 分析时间 ${result.timestamp ?? '未知'} · 静态问题 ${counts.findings ?? '未提供'} · 静态问题涉及的插件行 ${counts.rows ?? '未提供'} · 宿主运行时冲突 ${counts.runtime ?? '未提供'}`
    }
  }
  for (const form of all('[data-operation]')) {
    const op = form.dataset.operation
    const button = form.querySelector('button')
    const status = form.querySelector('[data-status]')
    const raw = form.querySelector('[data-raw]')
    const output = form.querySelector('[data-result]')
    form.onsubmit = async event => {
      event.preventDefault()
      if (button.disabled) return
      button.disabled = true
      status.textContent = '处理中…'; status.removeAttribute('data-error')
      raw.hidden = true; output.replaceChildren()
      try {
        const input = operationInput(form,selected())
        const result = await requestOperation(fetch,op,input)
        onResult(op,result)
        output.append(evidence(result)); raw.querySelector('pre').textContent = JSON.stringify(result,null,2); raw.hidden = false
        status.textContent = op === 'shim_save' ? shimPresentation((result?.data ?? result)?.plugin).saved : '已返回结果'
      } catch (error) {
        status.textContent = String(error.message); status.setAttribute('data-error','')
        if (op === 'check_conflicts') byId('wb-home').textContent = '最近检查失败 · ' + error.message
        if (op === 'shim_list' || op === 'shim_save') shimList({})
      } finally { button.disabled = (op === 'shim_save' && !shimPresentation(selected()).canSave) || (op === 'shim_experiment' && !experimentAllowed) }
    }
  }
}
