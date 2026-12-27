# 《计算机技术通识》

北叔 / Uncle BEI 著 · v9.9.2

这本书写给想借助 AI 做出产品、又希望自己看懂技术方案的人。跟着图书馆发布通知、接收报名、管理数据、上线服务和回答读者问题，逐步判断各项技术能做什么、该怎么选。

**[在线阅读](https://unclebei.com/zh/jisuanji/) · [两小时入门路线](https://unclebei.com/zh/jisuanji/#intro-route) · [查技术档案](https://unclebei.com/zh/jisuanji/technology-reference/) · [离线版下载](https://github.com/BBS6215/computer-literacy/releases/latest)**

## 怎样读

- **第一次接触计算机技术**　从总目录的“开始两小时入门路线”进入 28 篇选读。按上一站、下一站翻页，退出后可以从总目录继续。入门进度和普通顺读分别记录。
- **想系统学习**　七卷依次介绍 Web 应用、程序与数据、后台与上线、移动应用、AI 应用、桌面与设备、计算基础与产品工程。主线按卷阅读，专题案例可以跳读。
- **遇到实际问题**　按 `/` 聚焦搜索框，试试“怎么把网站放到网上”“怎样让 AI 读懂我的文档”。支持查阅 223 张技术档案。节标题旁的链接按钮复制叔站正式地址。
- **希望断网阅读**　在 Release 的 Assets 下载文件名以 `-offline.zip` 结尾的阅读包，完整解压后打开 `计算机技术通识.html`。请保留同目录中的其他文件。外部出处和 GitHub 入口需要联网。

## 勘误和建议

[提交勘误或建议](https://github.com/BBS6215/computer-literacy/issues/new/choose)时，请注明卷名、章节链接、版本和使用环境。反馈方式和后续补丁流程见[贡献说明](CONTRIBUTING.md)。

## 版权与贡献

作者有权许可的原创书稿、图表和教学示例采用 [CC BY 4.0](LICENSE-CONTENT.md)，自有软件采用 [MIT](LICENSE-CODE)，随书字体采用 [SIL OFL 1.1](assets/OFL-NotoSerifSC.txt)。在各自许可范围内，允许独立商用。混合文件、推荐署名、第三方材料和品牌例外见 [版权与官方版本识别](COPYRIGHT.md)。

欢迎提交普通勘误和改进建议。[贡献协议](CLA.md) 目前为未生效的中文草案，暂不合并实质性外部贡献。

## 本地构建和预览

需要 Python 3.11+，构建依赖固定为 lxml 6.1.2。生成可追溯的发布包还需要 Git。

```powershell
python -m pip install -r requirements.txt
python -B scripts/book_cli.py build
python -B scripts/book_cli.py check
python -B tests/check_license.py
```

上述许可检查仅用当前仓库和已构建成品，核对两端每页的版权区、署名、完整 MIT、随书字体许可链接以及调查出处和 ODbL 声明。若使用了自定义构建目录，将目录作为 `tests/check_license.py` 的第一个参数。

双击打开 dist/offline/计算机技术通识.html。分享时将离线目录中的 HTML、JS、CSS、字体与字体许可一起保留。正文和全书搜索可在断网下使用。资料出处的外链需要网络。续读依赖浏览器允许本地文件使用储存空间，按同一解压目录保存。迁移目录、切换浏览器、清除站点储存或切换设备后，应从书签或章节目录重新定位。

在本地预览网页时，运行下列命令，然后访问 [本地通识目录](http://127.0.0.1:8835/zh/jisuanji/)。

```powershell
python -m http.server 8835 --bind 127.0.0.1 --directory dist/web
```

叔站首页、英文入口、favicon 和分享图由叔站提供。完整导航和响应头在站点副本中验收。

## 改正文与审阅贡献

- 在 content/ 下以卷名寻找对应 HTML。正文、图表、链接、脚注和练习在这里修改。以 id 定位章节和书签，不随意重命名。catalog.html 是总目录，technology-reference.html 是技术档案，reading-companion.html 是补充阅读。
- content/outline.html 是唯一的全书侧栏树，使用出版路径。构建为每页展开当前分支、生成本页链接，并为离线版映射到文件名。短标签按目录表达单独维护。
- content/search.json 保存收录锚点、顺序、显示标题、别名与类型。只改既有正文无需同步复制搜索文字。为新段落增加或调整记录时，用原页面键和稳定 id 指向该段。content/bookmarks.json 记录旧锚点到出版路径的映射。
- content/editions.json 管理版本、固定离线文件名、正式路径及每页标题。变更内容版本时同步校核正文中的版本说明与对外文案。reader/ 下集中保存公共阅读器、样式和离线适配。
- 入门顺序仅维护在 catalog.html 的 #intro-route 有序列表。构建校核 28 个章节并嵌入两端。浏览器按标签页进入路线，使用独立键保存最近一站。没有持久存储时仍能翻页。网页脚本与合并后的样式按内容命名，离线文件使用固定名。
- 正文片段里部分行用三个制表符开头，供源文件折行。构建会拼接紧跟在这三个制表符后的标签，以保留发布 HTML 的原有文字间距。普通文本的换行仍遵循 HTML 的空白规则。
- 审阅贡献时在独立 checkout 运行 build 和 check，然后打开离线及网页预览。在目录、搜索结果和相关来源链接中核对修改的章节。站点联调可用 preview-package，得到明确标记为未提交的本地包。

## 浏览器回归

浏览器回归需要 Node.js、Chrome 或 Edge 和 playwright-core。可将测试依赖安装到独立目录，通过 NODE_PATH 指向其中的 node_modules。以本机 Pages 副本验收网页版，也可对任意解压后的离线书目录运行。可选的第二个参数保存复核 JSON。

```powershell
npm install --prefix <测试依赖目录> --no-save playwright-core@1.66.0
$env:NODE_PATH = "<测试依赖目录>/node_modules"
python -B tests/check_web_reader.py
node tests/check_reader.cjs http://127.0.0.1:8812
node tests/check_reader.cjs "<离线解压目录>"
node tests/check_experience.cjs dist/web
node tests/check_experience.cjs dist/offline
```

默认使用隔离的 Chrome 会话。复测 Edge 时可将 BOOK_TEST_CHANNEL 设为 msedge。离线测试将浏览器环境设为断网。

check_web_reader.py 在本机回环地址临时启动网页服务，测试结束后自动关闭。已有 Pages 预览时可直接向 check_reader.cjs 提供地址。两端的书签检查均校核 RAG 的 12 个目标章节，排除 Storage 中的连续字母。

## 维护搜索质量

- 首次查询才读取本地索引，按档案、术语、标题和别名提取词汇。较长的专业词优先识别，剩余内容再按中文分词处理。相近表达合并计分，按全书或技术档案范围计算词的稀缺度。标题、别名和原词比普通正文及近义词优先。即使命中既有意图规则，其他候选也可参与排序。
- 给新章节加自然的概念别名，保持正文 ID 和检索锚点稳定。多篇共用的同义表达在 reader/reader.js 的 conceptGroups 中维护。避免按整句测试题新增专用路由。
- check_experience.cjs 在网页和离线两端按前 3 项中的章节锚点评分。原 50 题全部通过，其余各组至少 80%，有对应内容的题不得无结果。另有 8 道书外负例，不应推荐无关内容。现有题均已使用，只能衡量回归。独立验收应在调优前固定新题和预期章节，记录首次结果。
- 搜索测试也接受本地 Pages 地址。测试额外核验专业词、只查技术、错误意图纠正及移动阅读体验。

## 历史成品比对（维护者使用）

公开仓库从 v9.9.2 开始。下列历史比对仅供持有 v9.9.1 源码和归档成品的维护者使用。当前版本的日常许可检查只传本次构建目录。

- 第一轮正式网页基线使用 `tests/check_baseline.py`，保留 `tests/web-v9.9.1.sha256.json` 的 15 个历史哈希。
- 第二轮阅读器修正使用 `tests/check_reader_fix.py`。此脚本相对第一轮只允许网页 `reader.js` 发生变化，适用于第二轮的构建成品。
- 第三轮许可候选可选对照第二轮审定包。审定包目录包含第二轮两份 ZIP 及各自的外置清单。提供这个目录时，许可检查会额外验证成品相对第二轮只有许可页脚和 MIT 文件头的差异。

```powershell
python -B tests/check_license.py "<本次构建目录>" "<第二轮审定包目录>"
```

## 生成指定提交的发布文件

```powershell
python -B scripts/book_cli.py release --commit <完整40位提交号> --output <交付目录>
python -B scripts/book_cli.py verify-package <ZIP> <同名.manifest.json>
```

release 从所选 Git 提交导出源码并运行该提交的构建工具。离线 ZIP 解压后可直接阅读，网页 ZIP 只提供 zh/jisuanji/ 的内容和包根的 manifest.json。两个版本的外置清单记录来源提交、内容版本、路径、大小和 SHA-256。站点应核对清单并导入经选定的网页 ZIP。清单留在站点发布目录之外。正文和资源的来源与权利状态见 [署名和权利说明](docs/credits.md)。
