(() => {

 'use strict';

 const page = document.body.dataset.bookPage;
 const home = '/zh/jisuanji/';
 const redirects = JSON.parse(document.getElementById('legacy-redirects').textContent);
 function fragment() {
  try { return decodeURIComponent(location.hash.slice(1)); }
  catch { return ''; }
 }
 function resolveBookmark(id, replaceCurrent = false) {
  const destination = Object.hasOwn(redirects, id) ? redirects[id] : null;
  if (!destination || destination === page + '#' + id) return id;
  if (destination.startsWith(page + '#')) {
   const hash = destination.slice(page.length);
   // Keep the current history entry and avoid a second hashchange for this alias.
   if (replaceCurrent) history.replaceState(history.state, '', hash);
   return decodeURIComponent(hash.slice(1));
  }
  location.replace(destination); // @online
  location.replace(literacyOffline.target(destination)); // @offline
  return null;
 }
 // A cross-page bookmark initializes its reader after the new document loads.
 if (resolveBookmark(fragment(), true) === null) return;

 document.querySelectorAll('.compat-nav').forEach(e=>e.open=false);

 const input=document.getElementById('search-input'),list=document.getElementById('search-results'),status=document.getElementById('search-status');

 let records;
 let requestState = 'idle';
 const retry = document.getElementById('search-retry');
 const indexUrl = document.body.dataset.searchIndex;
 function localRecords() {
  const units = Array.from(document.querySelectorAll('[data-search-record][id]'));
  units.sort((a, b) => Number(a.dataset.searchOrder) - Number(b.dataset.searchOrder));
  return units.map(element => {
   const metadata = JSON.parse(element.dataset.searchRecord);
   const clone = element.cloneNode(true);
   clone.querySelectorAll('noscript, [data-search-record], .search-unit, [data-noindex]').forEach(child => child.remove());
   return {
    ...metadata,
    id: element.id,
    text: clone.textContent.replace(/\s+/g, ' ').trim(),
    href: '#' + encodeURIComponent(element.id)
   };
  });
 }
 function loadIndex() {
  requestState = 'loading';
  fetch(indexUrl, {signal: AbortSignal.timeout(12000)}) // @online
  literacyOffline.loadIndex(indexUrl) // @offline
   .then(response => { // @online
    if (!response.ok) throw new Error('搜索索引请求失败'); // @online
    return response.json(); // @online
   }) // @online
   .then(data => {
    if (!Array.isArray(data.records) || !data.records.length || data.records.some(record =>
     typeof record.href !== 'string' || !record.href.startsWith(home) ||
     ['content_id','id','title','text','context','aliases','kind','parent_id'].some(field => typeof record[field] !== 'string')
    )) throw new Error('搜索索引格式不符');
    records = data.records;
    requestState = 'ready';
   })
   .catch(() => {
    records = localRecords();
    requestState = 'failed';
   })
   .finally(search);
 }
 retry.addEventListener('click', () => {
  if (requestState !== 'failed') return;
  requestState = 'idle';
  input.focus();
  search();
 });

 function displayContext(record) {

  if (record.kind === 'tech') return '技术档案';

  if (record.kind === 'tech-detail') return '技术档案详解';

  if (record.id.startsWith('term-')) return '术语解释';

  return record.context.replace(/\s*·\s*/g, '　');

 }

 const timelineControls = document.getElementById('timeline-controls');

 const domainInputs = [...(timelineControls?.querySelectorAll('input[type="checkbox"]') || [])];

 const timelineEvents = [...document.querySelectorAll('.layered-event')];

 function applyTimelineFilter() {

  const selected = new Set(domainInputs.filter(input => input.checked).map(input => input.value));

  let visible = 0;

  for (const event of timelineEvents) {

   event.hidden = event.dataset.level !== 'major' && !selected.has(event.dataset.domain);

   if (!event.hidden) visible++;

  }

  document.getElementById('timeline-count').textContent = `显示 ${visible} / ${timelineEvents.length} 个事件`;

 }

 function revealTimelineEvent(element) {

  const event = element.closest('.layered-event');

  if (!event || !event.hidden) return;

  const input = domainInputs.find(item => item.value === event.dataset.domain);

  if (input) input.checked = true;

  applyTimelineFilter();

 }

 if (timelineControls) {

  timelineControls.hidden = false;

  domainInputs.forEach(input => { input.checked = false; });

  applyTimelineFilter();

  timelineControls.addEventListener('change', applyTimelineFilter);

  timelineControls.addEventListener('click', event => {

   const action = event.target.closest('button[data-timeline]');

   if (!action) return;

   domainInputs.forEach(input => { input.checked = action.dataset.timeline === 'all'; });

   applyTimelineFilter();

  });

 }

 function reveal(el){if(el.id==="intro-route")el.open=true;cancelPendingReading();revealTimelineEvent(el);for(let p=el;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;markToc(el,true);el.scrollIntoView({block:'start'});const focus=el.matches('h2,h3,summary,input')?el:(el.querySelector('h2,h3,summary')||el);if(!focus.matches('a,button,input,select,textarea,summary'))focus.tabIndex=-1;focus.focus({preventScroll:true});focus.classList.add('target-flash');setTimeout(()=>focus.classList.remove('target-flash'),1500);}

 function go(id) {
  const target = resolveBookmark(id);
  if (target === null) return;
  const element = document.getElementById(target);
  if (!element) return;
  if (fragment() !== target || history.state?.intro) history.pushState(null, '', '#' + encodeURIComponent(target));
  showRoute();
  reveal(element);
 }

// 匹配经过验证的常见问法，其他问题继续使用关键词索引。

const spokenRoutes = [
 // Match combinations of concepts rather than whole example questions.
 {words:[/网站|网页|站点|页面|服务/, /缓慢|很慢|太慢|慢|卡顿|延迟|打不开|超时|访问不了|加载不出/], targets:['network-diagnose','ops-observability']},
 {words:[/域名|dns/i,/解析|绑定|指向|接入|网站|配置/], targets:['book-ref-ops-entry','tech-dns']},
 {words:[/网站|网页|站点|本地|项目|应用/, /放到网上|发布到|传到|部署|上线流程|上线步骤|(?:别人|其他人|朋友|用户|公网|外网).{0,10}(?:访问|打开|看到|使用)|对外开放/], targets:['ops-deploy','ops-release-chain']},
 {words:[/网站|网页|建站/,/服务器|托管|买主机/], targets:['ops-hosting','book-ref-ops-runtime-options']},
 {words:[/功能|需求|工具|产品|成品|软件|系统/,/自研|自己.{0,4}(?:做|开发|写)|自行开发|从头做|从零做/], targets:['web-build-or-buy','web-buy-options']},
 {words:[/安卓|android|手机|ios|苹果/i,/共用|共用代码|共享|一套代码|写两遍|跨平台/], targets:['mobile-cross','mobile-sharing-levels']},
 {words:[/两台|两个设备|多端|同时|不同设备/,/改|冲突|同步|覆盖/], targets:['mobile-conflicts','mobile-offline']},
 {words:[/个人|别人|他人|其他人|谁|用户/,/可见|权限|越权|能看|查看|看到.{0,6}(?:记录|资料|笔记|信息|文件)/], targets:['ops-identity','work-auth','pattern-identity']},
 {words:[/收费|收钱|付钱|付费|商业化/,/之前|前要|准备|先做|开始|检查/], targets:['stage-charge']},
 {words:[/ai|大模型|模型|问答|机器人|知识库/i,/资料|文档|文件|知识库|笔记|手册|馆藏/,/读|根据|回答|问|查|搜|理解|引用|找/], targets:['ai-retrieval','ai-rag-flow']},
 {words:[/ai|模型|回答|答案/i,/编造|胡说|乱编|幻觉|瞎说|捏造/], targets:['ai-facts-generation','ai-evaluation']},
 {words:[/ai|模型|回答|答案/i,/质量|效果|评估|判断|测试|好不好|准不准|靠不靠谱/], targets:['ai-quality-cases','ai-evaluation']},
 {words:[/ai|模型/i,/隐私|敏感|保密|个人信息|泄露/], targets:['ai-privacy-recovery','stage-ai']},
 {words:[/ai|模型|对话|聊天/i,/忘|记不住|记忆|上下文/], targets:['ai-visible-context','ai-models']},
 {words:[/token/i,/是什么|怎么数|多少|含义|意思|计费/], targets:['ai-token-meaning']},
 {words:[/发布|版本|更新|上线|新版|旧版|部署/,/回滚|退回|退到|撤回|还原|回退/], targets:['ops-rollouts','pattern-release']},
 {words:[/硬件|设备|原型|样机/,/生产|量产|批量/], targets:['equipment-product','stage-production']},
 {words:[/设备|电池|硬件|传感器|单片机/,/耗电|省电|功耗|续航|电量/], targets:['equipment-power-cycle']},


 {words:[/不开网|不联网|没有网|无网|没网|断网|离线|地铁|飞机上|没信号|没有信号|无信号|掉线|断线|(?:网络|连接|联网).{0,3}(?:中断|断开|失效|不通|不可用|断了)/,

  /笔记|写|记录|记的|记了|保存|编辑|草稿|同步|内容/], targets:["mobile-offline"]},

 {words:[/扣.{0,3}(钱|款)|收款|扣过|付.{0,4}(钱|款|费)|已付款|支付成功|交过费/,

  /没开|未开|还没开|没生效|未生效|用不了|不能用|还不能用|买了.{0,6}不能用/], targets:["payment-missing-access"]},

 {words:[/对账|结算|到账|拨款/, /订单|平台|收款|银行|少|实付|差|到账/], targets:["payment-reconcile"]},

 {words:[/下线|停服|停.{0,1}服务|停止服务|关[掉闭].{0,3}(?:服务|网站|站点)|关站|退役/,

  /带|拿|导[出走]|附件|文件|资料|数据|记录|交接|用户|通知/],

  targets:["retirement-handoff","stage-exit"]},

 {words:[/换(?:平台|服务商|供应商|云|工具|一[个家])|迁[移出走]|搬[家走]|下线|停服|退出|关[掉闭]服务/,

  /带|拿|导[出走]|附件|文件|资料|数据|记录|备份/],

  targets:["retirement-rehearsal","stage-exit","book-ref-web-buy-exit"]},

 {words:[/成品|现成|低代码|无代码|别人做好的|已经有的|直接用|订阅工具|能不能买|买来用/,

  /开发|(?:自己|从头|从零).{0,5}(?:写|做|搭)|自研|搭建|搭起|写代码/], targets:["web-build-or-buy"]},

 {words:[/备份|还原|恢复/, /附件|图片|文件/], targets:["ops-recovery"]},

 {words:[/保存|提交/, /没反应|卡住|再点|重来|网络.{0,3}断/], targets:["pattern-retry","work-save"]}

];

function spokenSections(query) {

 return spokenRoutes.filter(route => route.words.every(word=>word.test(query))).flatMap(route=>route.targets);

}

const searchExamples = {

 all: [

  '手机没信号的时候记的东西会丢吗',

  '客户已经扣了钱但功能没开通',

  '停服务之前用户的数据怎么交接',

  '先试成品还是自己写',

  '备份里有附件吗',

  '保存没反应能不能再点',

  '平台结算到账钱怎么少了',

  '换服务商时怎么带走附件'

 ],

 tech: ['订阅计费', '支付对账', 'RAG']

};

const searchSegmenter = typeof Intl.Segmenter === 'function'

 ? new Intl.Segmenter('zh-CN', {granularity:'word'})

 : null;

// Build the vocabulary lazily from the same records used offline and online.
// A concept contributes at most once even when several synonyms occur together.
const conceptGroups = [
 '身份认证 登录 登陆 登录验证 认证 身份验证', '注册 开户 创建账号', '账户 账号 帐号 帐户',
 '权限 授权 访问控制 访问权限 可见范围', '密码 口令', '密钥 秘钥 密匙',
 '前端 客户端 浏览器端', '后端 后台 服务端', '数据库 database', '表结构 数据表 表字段 表格结构',
 '字段 列名 加列 增加列 新增列 加一列 多一列', '关联 连接关系 关系表', '固定格式 格式约束 结构化输出 输出格式 格式化输出',
 '异步任务 后台任务 耗时任务 长任务 后台处理 排队处理', '耗时 很久 太久 等很久 时间长 耗时长',
 '队列 排队', '等待 等着 一直等', '并发 同一时间 同时', '抢占 争抢 争报 同时抢',
 '事务 原子性 全部成功 全成功 一起成功 全部取消 全取消 全部撤销', '误删 删错 不小心删 错删',
 '删除 删掉 删了 移除', '恢复 还原 找回 撤销 恢复数据', '回收站 垃圾箱 废纸篓',
 '点击 点了 点一下 按下', '无响应 没反应 没有反应 无反应 没动静 卡住 没有结果',
 '网页 页面 网站', '缓存 cache 旧内容 老页面 旧页面 老版本 没刷新 不刷新 没更新',
 '过期 过时 失效 陈旧', '故障 宕机 崩溃 崩了 挂了 出错 出问题 报错', '监控 监测 可观测性 观察 告警',
 '重复 重复提交 反复 多次 重复执行 重复请求 两次 两遍 双重', '扣款 扣钱 付款 支付 扣费',
 '退款 退钱 退费', '对账 账目 流水 查账 入账 核账 结算 账单', '收款 收钱 收费 收入',
 '停服 下线 停运 关闭服务 停止运营 停止服务 关停 停用', '迁移 搬迁 搬家 转移 转走 迁出 导出 搬走 带走',
 '多设备 手机和平板 平板 平板电脑 多端 不同设备 两台设备', '修改 编辑 改动 改了 改过',
 '对话 聊天 会话 聊天内容', '字数 字符数 文本单位 字数统计 token计量', '订阅 续费 续订', '退订 取消订阅', '邮件 电子邮件 邮箱',
 '微服务 服务拆分 拆服务', '单体 模块化单体', '负载均衡 分流 分摊 流量分配',
 '代码 源码 源程序', '版本控制 版本管理 提交历史', '回滚 回退 退回旧版 撤回版本 回到之前 还原版本 回到上个 降级版本 退版本',
 '部署 上线 发布到 发布网站 发布应用', '审核 送审 提审', '测量 测到 测出',
 '缺失值 空值 没测到 没测出 未测到 没有数据 缺数据', '零值 填零 填0 记成零 记成0',
 '备份 备份数据 备份文件', '上传 上传文件 上传图片', '图片 照片 图像', '定时 周期执行 定期 自动运行',
 '桌面软件 桌面应用 电脑软件 电脑程序 桌面程序', '跨平台 多平台 跨系统 多系统 多种系统 不同系统',
 'mac macos 苹果电脑', 'windows win电脑', '安卓 android', '苹果 ios iphone', '应用 app 应用程序',
 '离线 断网 没网 无网 没信号 掉线 网络中断', '同步 同步数据 云同步', '手机 移动端 手机端',
 '大模型 ai 人工智能 模型 语言模型 聊天机器人 助手', '智能体 agent 代理',
 '提示词 提示 prompt 指令', '提示注入 恶意指令 恶意提示 不可信指令 攻击指令',
 '知识库 馆藏 资料 文档 文件库 参考资料', '引用 原文 出处 来源 引文',
 '工具调用 调用工具 执行操作 操作 操作数据库 发邮件 发送邮件', '上下文 上下文窗口 历史对话 聊天记录',
 '幻觉 捏造 编造 瞎编 编出 杜撰 虚构 乱编 不存在 假信息',
 '协作 多人 合作 一起 合作开发', '丢失 丢了 遗失 丢掉', '试用 先试 试点 少量 小范围 灰度 少数',
 '本地运行 本机运行 本地部署 本地模型 本地推理 设备端 离线推理 端侧 跑模型', '云端 云上 云服务',
 '硬件 设备', '停电 断电 掉电', '耗电 电量 功耗 续航', '升级 更新 更新版本',
 '内存 ram 运行内存', '硬盘 磁盘 持久存储 外存', '无障碍 可访问性 辅助功能',
];
const ignoredWords = new Set((
 '为什么 为啥 大家 别人 怎么办 怎样 如何 怎么 具体 直接 之前 之后 以后 时候 现在 目前 '+
 '哪些 什么 那个 怎么样 哪个 多少 为何 一开始 开始 这个 这些 我们 我想 我们想 帮我 请问 如何才能 '+
 '想要 能不能 可以 可不可以 是否 需要 不要 要不要 还是 知道 看到 应该 可能 防止 什么时候 不知道 为什么要 怎样让 怎么让 会不会 会有 已经 不用 如果 不能 有没有 '+
 '这么 那么 这样子 那样子 分清 决定 办法 了解 由于 针对 发现 然后 以前 过的 这类 用来 出了 换了 变成 '+
 '我的 你的 他的 自己 所有 是谁 哪一 一半 突然 不同 相同 再给 传到 哪儿 哪里 怎么做 方法 做法 挑选 什么样 能够 今天 明天 昨天 平常 周末 哪些地方 '+
 '一个 两个 一下 东西 加上 这样 实现 处理 那些 就做 一直 每次 才能 都能 得到 进行 还有 时候 问题'
).split(' '));
const genericWords = new Set('用户 产品 设备 系统 应用 软件 网页 页面 网站 个人 操作 数据 资料 文件 服务 记录 内容 功能 使用 程序 工具 平台 保留 核对 信息 代码 更新 恢复 修改 模型 大模型 ai 返回 上线 发布 电脑 手机'.split(' '));
const compactName = v=>v.toLowerCase().replace(/[\s.，、？?！!：:“”‘’/]/g,'');
const synonymLists = new Map();
for(const group of conceptGroups) {
 const list=group.split(' ');
 for(const term of list) synonymLists.set(term,list);
}
const libraries=new WeakMap();

function searchLibrary(source) {
 if(libraries.has(source)) return libraries.get(source);
 const vocabulary=new Set(synonymLists.keys());
 const rows=source.map(record=>{
  const title=record.title.toLowerCase(), aliases=record.aliases.toLowerCase();
  const names=title+' '+aliases;
  const labels=aliases.split(/[\s,，;；、|/]+/).filter(Boolean);
  for(const label of [...labels,...title.split(/[\s/、·，：]+/)]) {
   if(label.length<2 || label.length>10 || !/^\p{Script=Han}+$/u.test(label)) continue;
   // Sentence fragments from long aliases are not technical names.
   if(/^(?:同一|这一|这些|那些|多个|两个|哪种|第[一二三四五六七])/.test(label)) continue;
   vocabulary.add(label);
  }
  return {record,title,aliases,labels,names,compact:compactName(names),body:record.text.toLowerCase()};
 });
 const dictionary=new Map();
 for(const word of vocabulary) {
  if(!/^\p{Script=Han}+$/u.test(word) || ignoredWords.has(word) || /^(?:怎样|怎么|为何|为什么|如何|什么)/.test(word)) continue;
  if(!dictionary.has(word[0])) dictionary.set(word[0],[]);
  dictionary.get(word[0]).push(word);
 }
 for(const words of dictionary.values()) words.sort((a,b)=>b.length-a.length);
 const library={rows,dictionary};
 libraries.set(source,library);
 return library;
}

// Preserve long technical names first. Segment the remaining Chinese text,
// with a character-pair fallback for engines without a Chinese segmenter.
function queryConcepts(q,dictionary) {
 const tokens=new Set();
 const add=t=>{if(t.length>1 && !ignoredWords.has(t)) tokens.add(t);};
 function segment(s) {
  if(!s) return;
  if(searchSegmenter) {
   for(const x of searchSegmenter.segment(s)) if(x.isWordLike) add(x.segment);
  } else {
   for(let i=0;i<s.length-1;i++) add(s.slice(i,i+2));
  }
 }
 for(const chunk of q.match(/[\p{Script=Han}]+|[a-z0-9][a-z0-9+#]*(?:[.-][a-z0-9]+)*/gu)||[]) {
  if(/^[a-z0-9]/.test(chunk)){ add(chunk); continue; }
  let start=0;
  for(let i=0;i<chunk.length;){
   const word=dictionary.get(chunk[i])?.find(w=>chunk.startsWith(w,i));
   if(!word){i++;continue;}
   segment(chunk.slice(start,i));
   add(word);
   i+=word.length;
   start=i;
  }
  segment(chunk.slice(start));
 }
 const groups=new Map();
 for(const token of tokens) {
  const synonyms=synonymLists.get(token)||[token];
  if(!groups.has(synonyms[0])) groups.set(synonyms[0],{direct:[],related:synonyms});
  groups.get(synonyms[0]).direct.push(token);
 }
 return [...groups.values()].slice(0,16);
}

function termPosition(text,word,start=0) {
 if(!/^[a-z0-9]+$/.test(word)) return text.indexOf(word,start);
 // Short English terms in Chinese text need ASCII boundaries (AI vs Tailwind).
 let at=text.indexOf(word,start);
 while(at>=0) {
  if(!/[a-z0-9]/.test(text[at-1]||'') && !/[a-z0-9]/.test(text[at+word.length]||'')) return at;
  at=text.indexOf(word,at+1);
 }
 return -1;
}
function containsTerm(text,word) { return termPosition(text,word)>=0; }

function rankedSearch(source,q,mode,preferred) {
 const {rows,dictionary}=searchLibrary(source);
 const eligible=rows.filter(({record:r})=>r.kind!=='planned' &&
    (mode!=='tech' || r.kind==='tech' || r.kind==='tech-detail'));
 const nq=compactName(q);
 const scores=new Map(), highlights=new Map();
 const candidates=eligible.map(row=>{
  const r=row.record;
  const exact=compactName(row.title)===nq || row.labels.some(t=>compactName(t)===nq);
  const titleKey=row.title.split(/[\s·、，/]+/).some(t=>compactName(t)===nq);
  const literal=exact || titleKey || containsTerm(row.names,q) ||
                (!/^[a-z0-9]+$/.test(q) && row.compact.includes(nq)) ||
                containsTerm(row.body,q) || containsTerm(r.context.toLowerCase(),q);
  const priority=preferred.get(r.id)||0;
  let score=priority;
  if(literal) score+=titleKey ? 165 : exact ? 150 : row.names.includes(q) ? 70 : 32;
  // Prefer a glossary card's primary alias to an incidental word in a heading.
  if((exact || titleKey) && r.kind==='tech') {
   score+=12;
   if(compactName(row.labels[0]||'')===nq) score+=12;
  }
  if(row.title===q) score+=30;
  return {row,score,literal,priority,hits:0,rare:false,best:0};
 });
 // Exact names keep their full literal result set, including short acronyms.
 const terms=queryConcepts(q.slice(0,180),dictionary);
 const simple=terms.length<=1 && candidates.some(c=>c.literal);
 if(!simple) for(const {direct,related} of terms) {
  const matches=[];
  const generic=direct.every(t=>genericWords.has(t));
  const termsToTry=[...new Set([...direct,...related])];
  for(const hit of candidates) {
   const {names,body}=hit.row;
   let strength=0,emphasis='';
   for(const word of termsToTry) {
    const inName=containsTerm(names,word);
    const inText=containsTerm(body,word);
    if(!inName && !inText) continue;
    const weight=(inName?3.2:1)*(direct.includes(word)?1:0.76);
    if(weight>strength){strength=weight;emphasis=inText?word:'';}
   }
   if(strength) matches.push({hit,strength,emphasis});
  }
  if(!matches.length) continue;
  // Document frequency counts a concept only once per record. Frequent
  // words carry less weight, even in very long supplementary chapters.
  const idf=Math.log((eligible.length+1)/(matches.length+1));
  const rare=!generic && matches.length<=Math.max(2,eligible.length*0.12);
  for(const {hit,strength,emphasis} of matches) {
   const points=(1+idf)*strength*(generic?0.40:1);
   hit.score+=points;
   if(!generic || strength>=2) hit.hits++;
   // A lone word in body text may be incidental. Require a named concept,
   // or a specific phrase from the domain vocabulary before admitting it.
   if(!generic && strength>=2 && matches.length<eligible.length*.25) hit.rare=true;
   if(rare && strength>=1 && direct.some(t=>synonymLists.has(t) && t.length>=3)) hit.rare=true;
   if(emphasis && points>hit.best){
    highlights.set(hit.row.record,emphasis);
    hit.best=points;
   }
  }
 }
 const found=[];
 for(const {row,score,hits,literal,priority,rare} of candidates) {
  if(!literal && !priority && !rare && (hits<2 || score<6)) continue;
  const r=row.record;
  const penalty=r.id.startsWith('book-extra-')?2:0;
  scores.set(r,score+hits*1.4-penalty);
  found.push(r);
 }
 const names=new Set(found.filter(r=>r.kind==='tech' && compactName(r.title+' '+r.aliases).includes(nq)).map(r=>r.id));
 const parents=new Set(found.filter(r=>r.kind==='tech-detail' && !names.has(r.parent_id)).map(r=>r.parent_id));
 const results=found.filter(r=>r.kind==='tech-detail'?!names.has(r.parent_id):!parents.has(r.id));
 results.sort((a,b)=>scores.get(b)-scores.get(a));
 return {results,highlights};
}

function calendarDate(year, month, day) {

 return [year, month, day].map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');

}

function reviewDate(verified, months) {

 const [year, month, day] = verified.split('-').map(Number);

 const target = new Date(year, month - 1 + months, 1);

 const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();

 return calendarDate(target.getFullYear(), target.getMonth() + 1, Math.min(day, lastDay));

}

function renderReviewList() {

 const panel = document.getElementById('review-due');

 if (!panel) return;

 const now = new Date();

 const today = calendarDate(now.getFullYear(), now.getMonth() + 1, now.getDate());

 const reviews = [...document.querySelectorAll('.tech-card [data-verified][data-months]')].map(source => {

  const card = source.closest('.tech-card');

  return {

   card, source, title: card.dataset.title,

   date: reviewDate(source.dataset.verified, Number(source.dataset.months))

  };

 });

 reviews.sort((a,b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title,'zh-CN'));

 const due = reviews.filter(item => item.date <= today);

 const next = reviews.find(item => item.date > today);

 panel.querySelector('summary').textContent = '建议查证的技术 · '+due.length+' 项';

 const status = panel.querySelector('.review-summary');

 status.textContent = due.length ? '按建议复核日期从早到晚。' : '当前没有到期条目。';

 if (next) status.textContent += ' 下一批建议复核日 '+next.date+'。';

 const list = panel.querySelector('.review-list');

 list.replaceChildren();

 list.hidden = !due.length;

 for (const {card,source,title,date} of due) {

  const item = document.createElement('li');

  const time = document.createElement('time');

  time.dateTime = date;

  time.textContent = date;

  const link = document.createElement('a');

  link.href = '#'+card.id;

  link.textContent = title;

  item.append(time,' · ',link);

  list.append(item);

  const badge = document.createElement('p');

  badge.className = 'review-badge';

  badge.dataset.noindex = 'true';

  badge.textContent = '建议复核 · '+date;

  card.querySelector('header').append(badge);

  const note = document.createElement('span');

  note.textContent = ' · 建议复核（不表示内容必然错误）';

  source.append(note);

 }

}

 const examples = document.createElement('div');

 examples.className = 'search-examples';

 examples.hidden = true;

 status.after(examples);

 function exampleButton(query) {

  const button = document.createElement('button');

  button.type = 'button';

  button.textContent = query;

  button.addEventListener('click', () => {

   input.value = query;

   input.focus();

   search();

  });

  return button;

 }

 function showExamples(mode) {

  const title = document.createElement('p');

  title.textContent = mode === 'tech' ? '可以试试这些技术名' : '可以试试这些问法';

  const queries = mode === 'tech' ? searchExamples.tech : searchExamples.all;

  const visibleCount = 3;

  examples.replaceChildren(title, ...queries.slice(0, visibleCount).map(exampleButton));

  if (queries.length > visibleCount) {

   const more = document.createElement('details');

   more.className = 'search-examples-more';

   const summary = document.createElement('summary');

   summary.textContent = '查看更多问法';

   more.append(summary, ...queries.slice(visibleCount).map(exampleButton));

   examples.append(more);

  }

  examples.hidden = false;

 }

 function search(){

  examples.hidden = true;

  list.replaceChildren();
  list.hidden = true;
  retry.hidden = true;

  const q=input.value.trim().toLocaleLowerCase(),mode=document.getElementById('search-mode')?.value||'all';

  document.getElementById('search-clear').hidden=!q;

  if(!q){status.textContent='可搜技术名，也可用自己的话，例如「没网还能写笔记吗」。';list.hidden=true;return;}

  const nq=compactName(q);if(!nq){status.textContent='请输入技术名称或问题关键词。';list.hidden=true;return;}

  if (requestState === 'idle') loadIndex();
  if (requestState === 'loading') {
   status.textContent = '正在加载全书搜索索引…';
   return;
  }
  retry.hidden = requestState !== 'failed';
  const prefix = retry.hidden ? '' : '全书搜索索引加载失败，当前仅搜索本页。';

  const pair=/next\.?js/i.test(q)&&/django/i.test(q);

  const intents=[
   [/卷七|计算与通信基础/,["foundations-intro"]],
   [/低代码.*自研|现成.*开发|是否自研|不想.*开发/,["web-build-or-buy"]],
   [/react.*vue|vue.*react|原生.*svelte/i,["web-ui-choice"]],
   [/next.*nuxt|nuxt.*astro|astro.*next/i,["web-framework-choice"]],
   [/tcp.*udp|udp.*quic|quic.*tcp/i,["network-transport"]],
   [/网速.*字节|字节.*网速/,["foundation-bits"]],
   [/键盘.*无障碍|无障碍.*键盘/,["design-access"]],
   [/卷六|桌面.*智能硬件/,["device-intro"]],
   [/electron.*tauri|tauri.*electron/i,["desktop-stack-compare"]],
   [/脚本.*扩展|扩展.*脚本/,["automation-route"]],
   [/mcu.*soc|soc.*mcu/i,["equipment-chip-types"]],
   [/裸机.*rtos|rtos.*linux/i,["equipment-runtime-options"]],
   [/arduino.*micropython|micropython.*arduino/i,["book-ref-equipment-ecosystems"]],
   [/蓝牙.*wifi|wifi.*蓝牙/i,["equipment-outside-links"]],
   [/电池.*续航|休眠.*功耗/,["equipment-power-cycle"]],
   [/ota.*断电|断电.*升级/i,["book-ref-equipment-update"]],
   [/原型.*产品|开发板.*量产/,["equipment-prototype"]],
   [/卷五|AI与数据应用/i,["ai-intro"]],
   [/训练.*推理|推理.*训练|对话.*记住/,["ai-training-flow"]],
   [/token.*区别|文本.*token|token.*令牌/i,["ai-token-meaning"]],
   [/rag.*微调|微调.*rag/i,["book-ref-ai-rag-finetune"]],
   [/向量.*全文|全文.*向量/,["book-ref-ai-hybrid-search"]],
   [/需要.*智能体|agent.*工作流/i,["ai-workflow-agent"]],
   [/工具.*权限|模型.*执行/,["ai-tools-execution"]],
   [/设备端.*云端|本地.*接口/,["ai-runtime-responsibility"]],
   [/摘要.*可靠|评估.*结果/,["ai-quality-cases","pattern-ai"]],
   [/卷四|小程序与手机/, ["mobile-intro"]],
   [/taro.*uni|uni.*taro/i,["mobile-mini-compare"]],
   [/swiftui.*uikit|uikit.*swiftui/i,["book-ref-mobile-ios-ui"]],
   [/compose.*views|views.*compose/i,["book-ref-mobile-android-ui"]],
   [/flutter.*react|react.*flutter|kmp.*界面/i,["mobile-cross-compare"]],
   [/windows.*ios|windows.*苹果/i,["book-ref-mobile-ios-delivery"]],
   [/断网.*笔记|离线.*保存|同步失败/,["mobile-offline"]],
   [/同步冲突|两台.*修改|数据覆盖/,["mobile-conflicts"]],
   [/小程序.*发布|小程序.*审核/,["mobile-mini-version"]],
   [/小程序.*旧版本|发布.*旧小程序/,["mobile-mini-update"]],
   [/卷三|后台.*长期运行/,['ops-intro']],
   [/提交.*上线|commit.*deploy/i,['ops-ci-cd']],
   [/docker.*kubernetes|kubernetes.*docker/i,['book-ref-ops-runtime-options','ops-scale']],
   [/备份.*附件|附件.*恢复|RPO|RTO/i,['ops-recovery']],
   [/单体.*微服务|微服务.*单体/,['ops-modules','ops-microservices']],
   [/登录.*权限|身份.*授权/,['ops-identity']],
   [/托管.*自管|自管.*托管/,['book-ref-ops-two-stacks']],
   [/python.*go|go.*python|java.*python|python.*java|c\+\+.*rust|rust.*c\+\+/i,['book-ref-pd-language-compare']],
   [/sql.*mysql|mysql.*sql/i,['pd-sql']],
   [/索引.*缓存|缓存.*索引/,['pd-index','pd-cache']],
   [/导入.*重复|重复.*导入|数据清洗/,['pd-cleaning','pd-batch']],
   [/缺失.*0|未知.*0/,['pd-types','pd-encoding']],
   [/卷二|程序与数据/,['program-intro']],
   [/保存失败|保存没反应|保存不了|按保存/,['work-save','pattern-ui']],
   [/文字丢|输入丢|表单报错/,['pattern-ui']],
   [/数据丢|恢复数据|备份恢复/,['pattern-data']],
   [/重复扣款|重复保存|超时重试/,['pattern-retry']],
   [/收费前|开始收钱/,['stage-charge']],
   [/上线前|检查漏项/,['stage-launch']],
   [/换云|换服务商|迁移成本|费用太高/,['book-ref-stack-costs','stage-exit']],
   [/小程序.*app|app.*小程序|网站.*小程序/,['platform-choice']],
   [/开发硬件|温湿度|设备方案/,['hardware-case']],
   [/ai.*方案|看不懂方案/i,['ai-plan-review']]
  ];

  const preferred = new Set(pair

   ? (mode === 'tech' ? ['tech-nextjs','tech-django'] : ['web-stacks','stack-compare','stack-decision'])

   : [...spokenSections(q), ...intents.filter(([rule])=>rule.test(q)).flatMap(([,ids])=>ids)]);

  // Routes are a prior, never an exclusive filter. Broad hints can lose to
  // a better lexical match; retain the established explicit comparison order.
  const priority = new Map([...preferred].map((id,i)=>[id,(pair?45:22)-Math.min(10,i*2)]));
  const {results:found,highlights}=rankedSearch(records,q,mode,priority);

  status.textContent = prefix + (found.length
   ? '找到 '+found.length+' 处'+(found.length>30?'（先显示30处）':'')+'。'
   : (mode==='tech'?'暂时没有找到档案。可以搜技术名，或切换到「全书」。':'暂时没有找到。可缩短问题或试试下列示例。'));
  if (!found.length) showExamples(mode);

  found.slice(0,30).forEach(r=>{
   const li=document.createElement('li'),a=document.createElement('a'),p=document.createElement('p'),badge=document.createElement('span');
   a.href = r.href; // @online
   a.href = literacyOffline.target(r.href); // @offline
   a.textContent=r.title;
   badge.className='badge';
   badge.style.marginLeft='8px';
   badge.textContent=displayContext(r);
   const text=r.text.toLocaleLowerCase();
   const term=containsTerm(text,q)?q:highlights.get(r);
   const start=term ? Math.max(0,termPosition(text,term)-25) : 0;
   const end=Math.min(r.text.length,start+130);
   if(start) p.append('…');
   let cursor=start;
   if(term) {
    for(let at=termPosition(text,term,start);at>=0 && at+term.length<=end;at=termPosition(text,term,cursor)){
     const mark=document.createElement('mark');
     mark.textContent=r.text.slice(at,at+term.length);
     p.append(r.text.slice(cursor,at),mark);
     cursor=at+term.length;
    }
   }
   p.append(r.text.slice(cursor,end));
   if(end<r.text.length) p.append('…');
   li.append(a,badge,p);
   list.append(li);
  });
  list.hidden=!found.length;

 }

 document.getElementById('search-form').addEventListener('submit',e=>{e.preventDefault();search();});

 let timer;input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(search,180);});

 document.getElementById('search-mode')?.addEventListener('change',search);

 document.getElementById('search-clear').addEventListener('click',()=>{input.value='';search();input.focus();});

 input.addEventListener('keydown',e=>{if(e.key==='Escape'){input.value='';search();}});

 document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a||a.classList.contains('skip-link'))return;let id;try{id=decodeURIComponent(a.hash.slice(1));}catch{return;}if(document.getElementById(id)){e.preventDefault();if(matchMedia('(max-width:1050px)').matches){const nav=a.closest('.nav-disclosure');if(nav)nav.open=false;}go(id);}});

 // Keep the shared outline in sync with the same reader targets used for bookmarks.

 const outline=document.querySelector('.nav-disclosure');

 const wide=matchMedia('(min-width:1051px)');

 const sidebar=document.querySelector('.sidebar');

 const tocLinks=Array.from(outline.querySelectorAll('a[href^="#"]'));

 const tocById=new Map(tocLinks.map(link=>[decodeURIComponent(link.hash.slice(1)),link]));

 const currentLabel=outline.querySelector('.book-nav-current');

 let currentToc=outline.querySelector('[aria-current]');

 let readingBranch=[];

 function markToc(element,explicit=false) {

  let active;

  for(let target=element;target&&!active;target=target.parentElement) active=tocById.get(target.id);

  if(!active || (!explicit && readingBranch.length && currentToc===active)) return;

  if(currentToc!==active) currentToc?.removeAttribute('aria-current');

  active.setAttribute('aria-current','location');

  const nextBranch=[];

  for(let group=active.parentElement;group&&group!==outline;group=group.parentElement) {

   if(group.tagName!=='DETAILS') continue;

   group.open=true;

   group.setAttribute('data-reading-branch','');

   nextBranch.push(group);

  }

  for(const group of readingBranch) if(!nextBranch.includes(group)) group.removeAttribute('data-reading-branch');

  readingBranch=nextBranch;

  const title=active.textContent.trim();

  const panel=active.parentElement.classList.contains('outline-entry')?active.nextElementSibling:null;

  if(panel?.tagName==='DETAILS')panel.open=true;

  currentLabel.textContent='当前位置　'+title;

  currentLabel.hidden=false;

  if(currentToc!==active&&wide.matches) {

   const link=active.getBoundingClientRect(), rail=sidebar.getBoundingClientRect();

   if(link.top<rail.top+15||link.bottom>rail.bottom-20) sidebar.scrollTop+=link.top-rail.top-55;

  }

  currentToc=active;

 }

 function sizeNav() {outline.open=wide.matches;}

 sizeNav();

 wide.addEventListener('change',sizeNav);

 document.addEventListener('keydown',event=>{

  if(event.key==='Escape'&&!wide.matches&&outline.open) {

   outline.open=false;

   outline.querySelector('summary').focus();

  }

 });

 window.addEventListener('hashchange', () => {
  const id = resolveBookmark(fragment(), true);
  if (id === null) return;
  const target = document.getElementById(id);
  if (target) reveal(target);
  else if (!id) cancelPendingReading();
 });

 const storageKey = 'unclebei:literacy:reading:v1'; // @online
 const storageKey = literacyOffline.storageKey; // @offline
 const historyStores = () => ({last: null, volumes: {}});
 const controls = document.getElementById('reading-controls');
 const resume = document.getElementById('resume-reading');
 const clear = document.getElementById('clear-reading');
 const restart = document.getElementById('restart-reading');
 const feedback = document.getElementById('reading-feedback');
 const progress = document.getElementById('book-progress');
 const reading = document.querySelector('[data-reading-volume] .reading');
 const points = Array.from(reading?.querySelectorAll('h2[id], h3[id], details > summary[id]') || []);
 const currentPoints = new Map(points.map(point => [point.id, point.textContent.replace(/\s+/g, ' ').trim()]));
 const volumeLinks = Array.from(document.querySelectorAll('[data-volume-progress]'));
 const knownVolumes = new Map(Array.from(document.querySelectorAll('[data-volume-path]'), element => {
  const {volumePath, volumeName, volumePoints} = element.dataset;
  return [volumePath, {name: volumeName, headings: volumePoints ? new Map(Object.entries(JSON.parse(volumePoints))) : currentPoints}];
 }));
 let storageAvailable = true;
 let intentUntil = 0;
 let pending;
 let readingTimer;
 let lastScroll = window.scrollY;

 function readProgress() {
  if (!storageAvailable) return historyStores();
  let raw;
  try { raw = localStorage.getItem(storageKey); }
  catch {
   storageAvailable = false;
   return historyStores();
  }
  try {
   const saved = JSON.parse(raw);
   return saved?.volumes && typeof saved.volumes === 'object' && !Array.isArray(saved.volumes)
    ? saved : historyStores();
  } catch {
   return historyStores();
  }
 }

 function volumePlace(state, path) {
  const volume = knownVolumes.get(path);
  const place = state.volumes[path];
  if (!volume || !place || !Number.isInteger(place.percent) || place.percent < 0 || place.percent > 100) return null;
  const title = volume.headings.get(place.anchor);
  return title ? {path, anchor: place.anchor, percent: place.percent, volume: volume.name, title} : null;
 }

 function updateControls() {
  const state = readProgress();
  const active = volumePlace(state, reading ? page : state.last);
  const hasHistory = Object.keys(state.volumes).length > 0 || Boolean(saved(routeKey));
  controls.hidden = !reading && !hasHistory;
  clear.hidden = !hasHistory;
  resume.hidden = !active;
  restart.hidden = !reading;
  if (active) resume.textContent = '继续阅读：' + active.volume + ' · ' + active.title;
  for (const label of volumeLinks) {
   const place = volumePlace(state, label.dataset.volumeProgress);
   label.textContent = place ? (place.percent === 100 ? '已读' : '读到 ' + place.percent + '%') : '未读';
  }
  if (progress) progress.value = active?.percent || 0;
 }

 resume.addEventListener('click', () => {
  const state = readProgress();
  const place = volumePlace(state, reading ? page : state.last);
  if (!place) return;
  if (place.path === page) go(place.anchor);
  else location.href = place.path + '#' + encodeURIComponent(place.anchor); // @online
  else location.href = literacyOffline.target(place.path + '#' + encodeURIComponent(place.anchor)); // @offline
 });

 restart.addEventListener('click', () => go('top'));

 function cancelPendingReading() {
  clearTimeout(readingTimer);
  pending = undefined;
  intentUntil = 0;
 }

 clear.addEventListener('click', () => {
  cancelPendingReading();
  try { localStorage.removeItem(storageKey); localStorage.removeItem(routeKey); }
  catch { storageAvailable = false; }
  if(document.body.classList.contains('guided')) leaveRoute();
  if(catalogRoute) showRoute();
  updateControls();
  feedback.textContent = storageAvailable ? '已清除阅读记录。' : '此浏览器无法保存阅读记录。';
  controls.hidden = false;
 });
 window.addEventListener('storage', event => {
  if(event.key===routeKey || event.key===null) {
   if(catalogRoute) showRoute();
   updateControls();
  }
  if (event.key !== storageKey && event.key !== null) return;
  cancelPendingReading();
  updateControls();
 });

 function saveReading() {
  if (!pending || !storageAvailable) return;
  const state = readProgress();
  if (!storageAvailable) return;
  state.last = page;
  state.volumes[page] = pending;
  pending = undefined;
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { storageAvailable = false; }
  updateControls();
 }

 function noteScroll() {
  const y = window.scrollY;
  if (Math.abs(lastScroll - y) < 1) return;
  lastScroll = y;
  const threshold = Math.min(320, innerHeight * .42);
  const point = points.findLast(candidate => candidate.checkVisibility() && candidate.getBoundingClientRect().top <= threshold);
  if (!point) {
   markToc(document.getElementById('top'));
   return;
  }
  markToc(point);
  const label = point.textContent.trim();
  document.getElementById('current-reading').textContent = '正在读　' + label;
  const bounds = reading.getBoundingClientRect();
  if (document.body.classList.contains('guided') || performance.now() > intentUntil || bounds.top > threshold || bounds.bottom < 0) return;
  const distance = bounds.height - Math.max(0, innerHeight - threshold);
  const percent = Math.min(100, Math.max(0, Math.round((threshold - bounds.top) * 100 / Math.max(1, distance))));
  progress.value = percent;
  pending = {anchor: point.id, percent};
  clearTimeout(readingTimer);
  readingTimer = setTimeout(saveReading, 420);
 }

 if (reading) {
  const noteIntent = event => {
   if (!event.isTrusted || event.target.closest?.('.sidebar, input, select, textarea, button, .table-wrap, pre')) return;
   intentUntil = performance.now() + 1500;
  };
  window.addEventListener('wheel', noteIntent, {passive:true});
  window.addEventListener('touchmove', noteIntent, {passive:true});
  window.addEventListener('pointerdown', event => {
   if (event.clientX >= document.documentElement.clientWidth - 16) noteIntent(event);
  }, {passive:true});
  window.addEventListener('keydown', event => {
   if (['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(event.key)) noteIntent(event);
  });
  window.addEventListener('scroll', noteScroll, {passive:true});
  window.addEventListener('pagehide', saveReading);
 }

 // The chapter list comes from the catalog at build time. Bookmark the chapter,
 // not its ordinal, so a corrected list cannot silently change a saved place.
 const route = JSON.parse(document.getElementById('route-steps')?.textContent || '[]');
 const routeKey = storageKey + ':intro';
 const handoff = routeKey + ':next';
 const isFile = location.protocol === 'file:';
 const localHref = href => href; // @online
 const localHref = href => literacyOffline.target(href); // @offline
 const tools = document.createElement('div');
 tools.className = 'reading-tools';
 tools.dataset.noindex = '';
 tools.innerHTML = '<label>字号 <select id="reading-size"><option value="normal">标准</option><option value="medium">偏大</option><option value="large">大</option></select></label><span>按 <kbd>/</kbd> 搜索</span>';
 document.getElementById('search').before(tools);
 const sizes = tools.querySelector('select');
 function saved(key) {
  try { return localStorage.getItem(key); } catch { return null; }
 }
 function remember(key,value) {
  try { localStorage.setItem(key,value); } catch { /* controls still work in memory */ }
 }
 function applySize(size) {
  sizes.value = ['medium','large'].includes(size) ? size : 'normal';
  document.documentElement.dataset.type = sizes.value;
 }
 applySize(saved(storageKey+':size'));
 sizes.addEventListener('change',()=>{
  applySize(sizes.value);
  remember(storageKey+':size', sizes.value);
 });
 window.addEventListener('storage', e=>{
  if(e.key === storageKey+':size') applySize(e.newValue);
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='/' || e.isComposing || e.repeat || e.ctrlKey || e.altKey || e.metaKey ||
     e.target.isContentEditable || e.target.closest?.('input,textarea,select,[role="textbox"]')) return;
  e.preventDefault();
  input.focus();
  input.select();
  input.scrollIntoView({block:'center'});
 });
 const back = document.createElement('button');
 back.className='reader-top';
 back.type='button';
 back.textContent='↑';
 back.title='返回顶部';
 back.setAttribute('aria-label',back.title);
 back.hidden=true;
 document.body.append(back);
 function showTop(){ back.hidden=scrollY<innerHeight; }
 window.addEventListener('scroll',showTop,{passive:true});
 back.onclick=()=>{
  cancelPendingReading();
  window.scrollTo(0,0);
  const h=document.querySelector('main h1');
  if(h){h.tabIndex=-1;h.focus({preventScroll:true});}
 };

 const message=document.createElement('div');
 message.className='copy-status';
 message.setAttribute('role','status');
 document.body.append(message);
 let toastTimer;
 document.querySelectorAll('main h2[id], main h3[id]').forEach(heading=>{
  if (heading.closest('summary, a, button')) return;
  const copy=document.createElement('button');
  copy.type='button';
  copy.className='copy-section';
  copy.dataset.noindex='';
  copy.title='复制本节链接';
  copy.setAttribute('aria-label','复制本节链接 · '+heading.textContent.trim());
  copy.addEventListener('click',async()=>{
   const url='https://unclebei.com'+page+'#'+encodeURIComponent(heading.id);
   try {
    await navigator.clipboard.writeText(url);
    message.textContent='已复制在线章节链接';
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>message.textContent='',2200);
   } catch { window.prompt('请复制在线章节链接',url); }
  });
  heading.append(copy);
 });

 // A handoff is consumed once. A normal link in another tab must never
 // switch into route mode just because a checkpoint exists.
 function acceptRoute() {
  let next;
  try {
   next=sessionStorage.getItem(handoff);
   sessionStorage.removeItem(handoff);
  } catch {}
  const hash=fragment();
  const transfer=hash.startsWith('intro~');
  const id=transfer ? hash.slice(6) : hash;
  const href=page+'#'+id;
  if(route.includes(href) && (transfer || next===href)) {
   history.replaceState({intro:href},'','#'+encodeURIComponent(id));
  }
 }
 function routeLink(i,label,cls='') {
  const a=document.createElement('a');
  const href=route[i];
  a.href=localHref(href);
  a.className=cls;
  a.textContent=label;
  a.dataset.step=String(i+1);
  a.addEventListener('click',event=>{
   if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
   event.preventDefault();
   cancelPendingReading();
   const [path,id]=href.split('#');
   if(path===page) {
    history.pushState({intro:href},'','#'+encodeURIComponent(id));
    showRoute();
    reveal(document.getElementById(id));
    return;
   }
   if(!isFile) {
    try {
     sessionStorage.setItem(handoff,href);
     location.href=a.href;
     return;
    } catch {}
   }
   // Local files need not share storage. Strip this transient marker on arrival.
   location.href=a.href.split('#')[0]+'#intro~'+encodeURIComponent(id);
  });
  return a;
 }
 const catalogRoute=document.getElementById('intro-route');
 let starters, dock, inline;
 if(catalogRoute) {
  starters=document.createElement('div');
  starters.className='route-starters';
  catalogRoute.before(starters);
  catalogRoute.querySelectorAll('ol a').forEach((a,i)=>{
   a.replaceWith(routeLink(i,a.textContent));
  });
 }
 function leaveRoute() {
  history.replaceState(null,'',location.href);
  showRoute();
 }
 function showRoute() {
  if(starters) {
   const last=route.indexOf(saved(routeKey));
   starters.replaceChildren(routeLink(0,last<0?'开始两小时入门路线':'从头开始','route-start'));
   if(saved(routeKey)==='done') starters.prepend('已读完入门路线');
   if(last>=0) starters.prepend(routeLink(last,'继续入门路线 · 第 '+(last+1)+' 篇','route-start'));
  }
  dock?.remove();
  inline?.remove();
  document.body.classList.remove('guided');
  document.querySelector('.guided-chapter')?.classList.remove('guided-chapter');
  const href=page+'#'+fragment();
  const i=route.indexOf(href);
  if(i<0 || history.state?.intro!==href) return;
  remember(routeKey,href);
  updateControls();
  const chapter=document.getElementById(fragment());
  chapter.classList.add('guided-chapter');
  document.body.classList.add('guided');
  dock=document.createElement('nav');
  dock.className='route-dock';
  dock.setAttribute('aria-label','入门路线');
  const step=document.createElement('span');
  step.textContent='入门 '+(i+1)+' / '+route.length;
  dock.append(step);
  if(i>0) dock.append(routeLink(i-1,'上一站'));
  function advance(){
   if(i+1<route.length) return routeLink(i+1,'下一站','route-next');
   const done=document.createElement('a');
   done.href=localHref(home);
   done.textContent='完成路线';
   done.className='route-next';
   done.onclick=()=>{remember(routeKey,'done');leaveRoute();};
   return done;
  }
  const exit=document.createElement('button');
  exit.type='button';
  exit.textContent='退出';
  exit.setAttribute('aria-label','退出入门路线');
  exit.onclick=leaveRoute;
  dock.append(advance(),exit);
  document.body.append(dock);
  inline=document.createElement('nav');
  inline.className='route-end';
  inline.dataset.noindex='';
  inline.append('入门路线 · 第 '+(i+1)+' 篇',advance());
  chapter.append(inline);
 }
 acceptRoute();
 showRoute();
 window.addEventListener('pageshow',showRoute);
 window.addEventListener('popstate',showRoute);
 window.addEventListener('hashchange',showRoute);


 window.addEventListener('pageshow', updateControls);
 updateControls();
 requestAnimationFrame(() => {
  const initial = document.getElementById(fragment() || 'top');
  if (!initial) return;
  if (fragment()) reveal(initial);
  else if (initial.checkVisibility()) markToc(initial);
 });



 renderReviewList();
})();
