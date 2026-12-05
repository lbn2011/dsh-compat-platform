// Static markup only. Host evidence is rendered by the browser using DOM text nodes.
const row = (name = 'rowId', required = true) => `<label>插件行 ID<input name="${name}" list="wb-rows" ${required ? 'required' : ''}></label>`
const list = (name, label, kind = 'list') => `<label>${label}<textarea name="${name}" data-kind="${kind}" rows="2" placeholder="每行一个插件行 ID，保留顺序"></textarea></label>`
const snapshot = (name, label, required) => `<label>${label}<input name="${name}" list="wb-snapshots" ${required ? 'required' : ''}></label>`
const groups = [
  ['plugins','插件与依赖',[
    ['analyze_dependencies','分析依赖','查看当前组合中的行 ID、依赖与版本范围。'],
    ['visualize_plugins','查看依赖图','选择图表或可复制的文本格式。','<label>格式<select name="format"><option>dashboard</option><option>text</option><option>mermaid</option><option>dot</option><option>json</option><option value="html">HTML 源码（纯文本）</option></select></label>'],
    ['verify_rows','验证声明','留空检查所有行。静态声明与运行时观测分别列出。',row('rowId', false)]
  ]],
  ['diagnostics','诊断',[
    ['check_conflicts','检查插件组合','检查当前配置中的冲突与受影响的行。'],
    ['audit_configuration','审计配置','检查声明字段、规则及其影响。'],
    ['suggest_patch','预览补丁建议','选择插件行以查看建议。执行修复需要经过修复预览与审批。',row()]
  ]],
  ['simulate','组合预演',[
    ['simulate_combination','预演启停','以当前基线模拟下列改动。',list('enable','模拟启用')+list('disable','模拟停用')],
    ['preset_compare','比较组合','每侧选择行列表或输入一个预设 ID。',['left','right'].map((side,i)=>`<label>${i ? '右' : '左'}侧输入方式<select data-mode="${side}"><option value="rows">插件行列表</option><option value="preset">预设 ID</option></select></label>`+list(side, i ? '右侧组合' : '左侧组合','combination')).join('')]
  ]],
  ['history','快照历史',[
    ['archive_snapshot','归档当前组合','保存当前配置的组合快照。','<label>快照名称（可选）<input name="label"></label><label><input type="checkbox" name="dryRun"> 仅预览，不保存快照</label>'],
    ['snapshot_history','浏览快照','留空列出归档，或输入服务端返回的快照 ID 查看详情。',snapshot('id','快照 ID（可选）',false)],
    ['diff_combinations','比较快照','比较当前或已归档的组合与目标快照。',snapshot('fromId','起始快照 ID（留空使用当前组合）',false)+snapshot('toId','结束快照 ID',true)],
    ['history_stats','查看历史统计','查看已归档组合的变化。']
  ]],
  ['upgrade','升级预演',[
    ['check_upgrades','查询可用版本','查询注册表。留空查询前 12 行；每次最多查询 12 行。',list('rowIds','插件行（可选）')],
    ['plan_upgrade','预览升级计划','检查升级到指定版本的影响。',row()+'<label>目标版本<input name="targetVersion" placeholder="1.2.3" required></label>']
  ]],
  ['settings','设置',[
    ['shim_list','读取插件设置','载入支持的插件、适配器及隔离实验目标。'],
    ['shim_save','保存插件设置','设置绑定到所选插件版本与适配器。','<label>插件与适配器<select id="wb-shim" required><option value="">请先读取插件设置</option></select></label><p id="wb-shim-detail"></p><label><input type="checkbox" name="enabled"> 下次加载时启用</label>'],
    ['shim_experiment','运行隔离对照','固定目标的独立实验，两组输出分别保留。','<p id="wb-target">请先读取插件设置，确认实验目标。</p><label><input type="checkbox" name="confirm" required> 我确认运行此隔离实验</label>']
  ]]
]
const views = [['home','概览'], ...groups.map(([id,title]) => [id,title]), ['legacy','诊断信封与实时工具']]
function card([id,title,hint,fields = '']) {
  const blocked = ['shim_save','shim_experiment'].includes(id)
  return `<form data-operation="${id}" class="panel wb-card"><h3>${title}</h3><p class="muted">${hint}</p>${fields}<button type="submit" ${blocked ? 'disabled' : ''}>${title}</button><p role="status" data-status>尚未运行</p><div data-result></div><details data-raw hidden><summary>原始证据</summary><pre></pre></details></form>`
}
export function renderWorkbench() {
  return `<nav class="wb-nav" aria-label="工作台视图"><label>工作台视图 <select id="wb-nav">${views.map(([id,title])=>`<option value="${id}">${title}</option>`).join('')}</select></label><button data-go="settings">设置</button></nav>
  <datalist id="wb-rows"></datalist><datalist id="wb-snapshots"></datalist>
  <section data-view="home"><h2>组合概览</h2><p id="wb-home" role="status">尚未检查当前配置。</p><button id="wb-check" class="primary">检查插件组合</button><div class="wb-launch">${groups.slice(0,5).map(([id,title,ops])=>`<button data-go="${id}"><strong>${title}</strong><small>${ops.map(([,label])=>label).join(' · ')}</small></button>`).join('')}</div></section>
  ${groups.map(([id,title,ops])=>`<section data-view="${id}" hidden><h2>${title}</h2>${id === 'settings' ? '<label>显示偏好 <select id="wb-density"><option value="regular">标准间距</option><option value="compact">紧凑间距</option></select></label>' : ''}<div class="wb-grid">${ops.map(card).join('')}</div></section>`).join('')}`
}
export const workbenchStyles = `
[hidden]{display:none!important}.wb-nav{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:.6rem;padding:.65rem 0;background:var(--surface-1);border-bottom:1px solid var(--line)}
.wb-grid,.wb-launch{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr));align-items:start;margin:1rem 0}.wb-launch button{text-align:left;white-space:normal}.wb-launch small{display:block;margin-top:.35rem;color:var(--ink-soft)}.wb-card{min-width:0;display:grid;gap:.75rem}.wb-card>*{margin:0}.wb-card label{display:grid;gap:.3rem}.wb-card label:has(input[type=checkbox]){display:block}.wb-card input:not([type=checkbox]),.wb-card select,.wb-card textarea{width:100%;box-sizing:border-box;color:var(--ink);background:var(--surface-1);border:1px solid var(--line);border-radius:.4rem;padding:.45rem;font:inherit}.wb-card button{justify-self:start}.wb-card pre,.wb-card dd,.wb-card dt{white-space:pre-wrap;overflow-wrap:anywhere}.wb-card dl{padding-left:.7rem;border-left:2px solid var(--line)}.wb-card dt{font-weight:600}.wb-card dd{margin:.15rem 0 .5rem}.wb-card summary{cursor:pointer}.wb-card [data-status]{color:var(--ink-soft)}.wb-card [data-status][data-error]{color:var(--bad)}.wb-compact .wb-card{gap:.3rem;padding:.6rem}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`
