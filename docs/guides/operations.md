# 数据库与日常运维操作指南

本指南集中维护数据库迁移、备份恢复、清理回填、后台任务与边缘缓存验收。应用下载、构建、进程切换与运行配置归[部署指南](deployment.md)。只执行本次已经授权且目标明确的操作，读取和预览也要保护私有数据；命令存在不等于获准在生产执行。

## 开始一次维护

先确认目标主机、应用提交、数据库、发布标签和维护范围，选出本次依赖的迁移，审阅影响并在一次性设施演练。真实维护前保留当前运行产物、配置恢复资料及验证过的备份。私有盘点、计划、回执、日志与备份放在仓库及全部工作区之外的受限持久目录，目录权限 0700、文件 0600。

需要公告时，在后台小喇叭发布覆盖窗口的重要官方消息。恢复后按实际结果提前结束或移除：提前结束保留公开历史，移除退出公开展示。公告不代替停止旧进程和写入。

迁移按只读预检、审核、同步、只读复检执行；没有独立复检文件时，以同组预检重跑检查完成状态。同名对象不兼容、非法数据或冲突时停止，不能通过删对象或自动合并数据凑成可执行状态。大数据修复先预览并保存输出。

## 停写、备份与执行文件

以下适用于数据库在 Docker 容器、应用由 PM2 管理的场景。逐条执行并检查结果，尖括号全部替换为本次核对的值；认证使用既有受限凭据机制，不把密码写进命令历史。

```bash
export OTOAME_PG_CONTAINER='<数据库容器>'
export OTOAME_PG_USER='<数据库用户>'
export OTOAME_PG_DATABASE='<目标数据库>'
export OTOAME_BACKUP_FILE='<仓库外且尚不存在的绝对备份文件>'
docker inspect --format '{{.State.Status}}' "$OTOAME_PG_CONTAINER"
git status --short
git rev-parse HEAD
```

预检可在允许的只读阶段执行。需要排空旧写入时，停止全部旧应用实例，检查确已停止，同时停止其他相关写入进程，再建立宿主机备份：

```bash
pm2 stop kun-touchgal-next
pm2 status
umask 077
test ! -e "$OTOAME_BACKUP_FILE"
docker exec "$OTOAME_PG_CONTAINER" pg_dump -U "$OTOAME_PG_USER" -d "$OTOAME_PG_DATABASE" --format=custom --compress=6 --no-owner --no-privileges > "$OTOAME_BACKUP_FILE"
test -s "$OTOAME_BACKUP_FILE"
docker exec -i "$OTOAME_PG_CONTAINER" pg_restore --list < "$OTOAME_BACKUP_FILE" > /dev/null
```

确认父目录受限、备份非空且目录验证成功后继续；目录验证不等于已经演练完整恢复。不能只把备份留在数据库容器内。

每一份审核文件分别执行，将变量替换为下文实际文件路径。重定向需要容器标准输入参数：

```bash
export OTOAME_SQL_FILE='<审核的 migration 文件路径>'
docker exec -i "$OTOAME_PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$OTOAME_PG_USER" -d "$OTOAME_PG_DATABASE" < "$OTOAME_SQL_FILE"
```

工具直接在主机时，使用不含 Prisma 专用 `schema` 查询参数的 PostgreSQL 连接地址；应用配置中的数据库地址带有这一参数，psql 会拒绝，不能直接传入。下面的 `OTOAME_PSQL_URL` 由操作者在受控环境中提供：

```bash
psql -X -v ON_ERROR_STOP=1 -d "$OTOAME_PSQL_URL" -f "$OTOAME_SQL_FILE"
```

不要给并发建索引文件外包单事务。任何一步失败先停止后续执行并保持必要停写，保留输出与备份，按本页失败处理核对中断状态。

## 生产结构检查

审核迁移执行后运行：

```bash
pnpm prisma:deploy-safe
```

整条命令不是只读：先运行可能写结构或数据的资源链接兼容迁移，再只读比较结构，最后生成客户端。它不直接同步生产结构，也不应用差异建议。已有持久库不能改用开发初始化或接受数据库重置。

检查只接受空差异，或经过 PostgreSQL 实际定义核验的 Prisma 7.8 发行日期索引精确识别差异，目标为 `public.patch_released_idx`。不能扩大例外，也不要执行其建议的删除与重建 SQL；它会反复显示，重建可能阻塞生产写入。其他差异通过审核迁移解决，再按[固定发布流程](deployment.md#发布已经审核的版本)切换。

## 按能力选择迁移

只运行目标环境尚缺且已经审核的依赖，不把整表当作无条件批处理。每行链接按顺序执行。

| 能力 | 文件与完成条件 |
| --- | --- |
| 通用兼容结构 | [预检](../../migration/production-schema-preflight-2026-05-03.sql)、[同步](../../migration/production-schema-sync-2026-05-03.sql)，完成后重跑预检。 |
| 私聊列表隐藏 | [预检](../../migration/production-conversation-hidden-preflight-2026-07-01.sql)、[同步](../../migration/production-conversation-hidden-sync-2026-07-01.sql)，复检列定义，不删除历史。 |
| Steam 软重复 | [预检](../../migration/production-steam-id-soft-duplicate-preflight-2026-07-09.sql)、[同步及内置复检](../../migration/production-steam-id-soft-duplicate-sync-2026-07-09.sql)，在显式事务外执行，确认旧唯一限制解除、普通索引有效；失败索引由加固同步识别恢复。 |
| Bangumi 软重复 | [预检](../../migration/production-bangumi-id-soft-duplicate-preflight-2026-12-08.sql)、[同步及内置复检](../../migration/production-bangumi-id-soft-duplicate-sync-2026-12-08.sql)，在显式事务外执行；先建立并验证普通查询索引，再解除单列唯一限制，保留 Release ID、DLsite 和会社身份约束。 |
| 资源访问缺基础表 | [预检](../../migration/production-resource-access-bootstrap-preflight-2026-07-12.sql)、[同步](../../migration/production-resource-access-bootstrap-sync-2026-07-12.sql)，复检后走下节授权迁移；不加入自动部署。 |
| 私聊贴纸基础与管理 | 依次运行[基础预检](../../migration/production-private-chat-stickers-preflight-2026-08-14.sql)、[基础同步](../../migration/production-private-chat-stickers-sync-2026-08-14.sql)、[管理预检](../../migration/production-sticker-admin-preflight-2026-08-14.sql)、[管理同步](../../migration/production-sticker-admin-sync-2026-08-14.sql)。旧安装追加[结构对齐](../../migration/production-stickers-prisma-alignment-2026-08-15.sql)，复检重复内容、封面与外键；不处理发行日期索引。 |
| 萌萌点账目 | [预检](../../migration/production-moemoepoint-ledger-preflight-2026-08-17.sql)、[同步](../../migration/production-moemoepoint-ledger-sync-2026-08-17.sql)，重跑预检确认结构与幂等初始账目；旧版不记账，不能有写流量时单独回退应用。 |
| 一次性点赞奖励 | [预检](../../migration/production-patch-like-reward-preflight-2026-11-25.sql)、[同步](../../migration/production-patch-like-reward-sync-2026-11-25.sql)，使用同一预检文件复检。执行顺序与恢复边界见[点赞奖励迁移](#点赞奖励迁移)。 |
| 投稿和素材清理 | 依次运行[发行版本唯一预检](../../migration/production-vndb-relation-id-unique-preflight-2026-08-24.sql)、[同步](../../migration/production-vndb-relation-id-unique-sync-2026-08-24.sql)、[投稿预检](../../migration/production-patch-submission-preflight-2026-08-24.sql)、[同步](../../migration/production-patch-submission-sync-2026-08-24.sql)、[清理预检](../../migration/production-patch-submission-orphan-cleanup-preflight-2026-08-25.sql)、[同步](../../migration/production-patch-submission-orphan-cleanup-sync-2026-08-25.sql)。完成后重跑三份预检，见下文。 |
| 会社身份基础 | [预检](../../migration/production-company-identity-bootstrap-preflight-2026-08-30.sql)、[同步](../../migration/production-company-identity-bootstrap-sync-2026-08-30.sql)、[复检](../../migration/production-company-identity-bootstrap-postflight-2026-08-30.sql)，先于依赖新结构的代码。 |
| 标签与会社计数 | [预检](../../migration/production-tag-company-count-preflight-2026-08-30.sql)、[同步](../../migration/production-tag-company-count-sync-2026-08-30.sql)、[复检](../../migration/production-tag-company-count-postflight-2026-08-30.sql)，按下文避免双重计数。 |
| 会社最终约束 | [预检](../../migration/production-company-identity-constraint-preflight-2026-08-30.sql)、[同步](../../migration/production-company-identity-constraint-sync-2026-08-30.sql)、[复检](../../migration/production-company-identity-constraint-postflight-2026-08-30.sql)，持续停写并完成冻结清理。 |
| 小喇叭 | [预检](../../migration/production-shoutbox-preflight-2026-09-11.sql)、[同步](../../migration/production-shoutbox-sync-2026-09-11.sql)、[复检](../../migration/production-shoutbox-postflight-2026-09-11.sql)，检查扣费、三人隐藏、官方例外、退款一次及生效边界后开放。 |
| 问题处理基础 | [预检](../../migration/production-case-preflight-2026-09-13.sql)、[同步](../../migration/production-case-sync-2026-09-13.sql)、[复检](../../migration/production-case-postflight-2026-09-13.sql)，再装下一行扩展。 |
| 求助区 | [预检](../../migration/production-help-preflight-2026-10-29.sql)、[同步](../../migration/production-help-sync-2026-10-29.sql)、[复检](../../migration/production-help-postflight-2026-10-29.sql)，只新建六张求助表，依赖问题处理基础；先于求助区代码运行。 |
| 通知中心与订阅 | [预检](../../migration/production-notifications-preflight-2026-11-18.sql)、[同步](../../migration/production-notifications-sync-2026-11-18.sql)、[复检](../../migration/production-notifications-postflight-2026-11-18.sql)，前置账号偏好结构；执行顺序和恢复边界见[通知迁移](#通知中心与订阅结构)。 |
| 问题附图与提醒 | [预检](../../migration/production-case-feedback-preflight-2026-09-26.sql)、[同步](../../migration/production-case-feedback-sync-2026-09-26.sql)、[复检](../../migration/production-case-feedback-postflight-2026-09-26.sql)，扩展后不重跑只认基础列数的检查，旧反馈与举报不回填。 |
| 控制台查询索引 | [预检](../../migration/production-dashboard-indexes-preflight-2026-10-31.sql)、[同步](../../migration/production-dashboard-indexes-sync-2026-10-31.sql)，在显式事务外执行；只建索引，不改数据，不需要停写。同步可重复运行：已存在且有效的跳过，中断留下的无效索引删掉重建，同名但定义不同时停止。完成后重跑预检，四项都应为 `already_ok`。 |
| 每日登录记录 | [预检](../../migration/production-user-daily-active-preflight-2026-10-31.sql)、[同步](../../migration/production-user-daily-active-sync-2026-10-31.sql)，只新增空表 `user_daily_active`，不改已有数据。同步在单个事务内执行，外键会短暂锁住用户表，等不到锁 5 秒后停止，重跑即可；已有同名表但列不一致时停止。完成后重跑预检，状态应为 `present` 且主键、外键与预期一致。先迁移再发布对应版本：旧版本不写这张表，新版本在表缺失时只记录错误、不影响登录，缺表期间已访问的用户当天不会补记。 |
| 站方备份与资源合并 | [预检](../../migration/production-official-mirror-preflight-2026-11-04.sql)、[同步](../../migration/production-official-mirror-sync-2026-11-04.sql)、[复检](../../migration/production-official-mirror-postflight-2026-11-04.sql)，同步必须带人工判定的时间分组参数；[限定校正](../../migration/production-official-mirror-attached-at-correct-2026-11-04.sql)仅在回填判定错误时按记录清单使用。执行前提见下节。 |

### 点赞奖励迁移

先使用受控运维脚本准备当前 shell 并取得已审核的源码，再执行预检。

```bash
set +x
source '<服务器受控运维环境脚本>'
git pull --ff-only
psql_run migration/production-patch-like-reward-preflight-2026-11-25.sql
```

预检应退出 0，并显示 `patch-like-reward preflight OK`。`installed` 表示发奖记录表是否已安装，`pending` 是尚待登记的有效点赞数。预检通过后停止全部旧应用和相关写入者，确认停写并完成备份，再在同一 shell 执行同步和复检。

```bash
psql_run migration/production-patch-like-reward-sync-2026-11-25.sql
psql_run migration/production-patch-like-reward-preflight-2026-11-25.sql -v require_complete=true
```

同步以 `COMMIT` 结束，新增记录数以 PostgreSQL 的 `INSERT` 结果为准。迁移把当前有效的赞登记为已发奖，并保留已有余额和明细。已经按旧规则撤销的点赞以切换时的余额为准。同步可重复执行，锁等待超过 5 秒或语句执行超过 120 秒时整笔回滚。复检须退出 0 并显示 `installed=true, pending=0`，随后用 `pnpm deploy:pull` 发布。失败时保持停写，排除原因后从预检重来。

发布后核对所有实例已就绪，并使用受控账号验证首次点赞加 1 点，撤赞和重新点赞只改变赞数。切换到新规则后，恢复版本必须兼容一次性发奖和撤赞计数。若缺少兼容版本，保持相关功能停写并前向修复。

### 账号偏好结构

本组迁移增加账号级 NSFW 选择、整体偏好版本和设置项版本表，保留已有屏蔽标签和邮件选择。发布前在一次性设施验证首次安装、存量数据、重复执行、中断、锁超时及并发保存。生产操作使用目标环境已有的受控运维入口，先在同一 shell 关闭命令跟踪并加载环境脚本，再更新本批源码。

```bash
set +x
source '<服务器受控运维环境脚本>'
git pull --ff-only
psql_run migration/production-account-preferences-preflight-2026-11-17.sql
```

环境脚本应提供支持文件及参数透传的 `psql_run`。预检返回 `account-preferences preflight OK` 表示现存对象与允许的缺失结构兼容，`installed` 为假表示版本表尚未安装。非法值、同名对象不兼容或非零退出时停止后续操作。

预检通过后，按本页停写规则停止全部旧应用和相关写入者，确认停止后完成备份。确认备份成功，再在同一 shell 依次执行。

```bash
psql_run migration/production-account-preferences-sync-2026-11-17.sql
psql_run migration/production-account-preferences-postflight-2026-11-17.sql
```

同步在一个事务内执行，锁等待最多 5 秒、语句最多 120 秒，约束复检通过后提交。复检应返回 `account-preferences postflight OK` 且退出码为零。输出的用户数、已明确选择内容显示的账号数和项版本记录数描述目标数据，数量随目标环境变化。首次、已有结构或重复执行保留既有值和版本，中断或锁超时整体回滚。失败时保持必要停写，排除阻塞后从预检重新执行。

全部检查通过后通过默认发布入口启动本批应用，保留工具内置检查。

```bash
pnpm deploy:pull
```

上线检查包括偏好保存与重新登录恢复、同项冲突、不同项并行、首页 SFW、个性化列表屏蔽标签过滤，以及游客首访和同身份恢复的页面稳定性。发布失败时停止失败候选并保留记录，按[人工选版恢复](deployment.md#离线回退应用)核对目标兼容性。账号偏好已经发生写入后，恢复版本须维护相同的值、版本及编辑会话语义。版本表和已有版本记录继续保留，数据恢复按本页[恢复要求](#失败与数据库恢复)另行处理。

### 通知中心与订阅结构

本组增量文件依赖已经复检通过的[账号偏好结构](#账号偏好结构)和既有通知表。开发环境 setup 或 Prisma 初始化不能代替迁移。先在一次性 PostgreSQL 演练空通知库、含历史通知的非空库、重复执行、中断与锁超时回滚，并核对通知、聚合、订阅保存和账号删除的真实竞争。

检查兼容 PostgreSQL 16 和 18 的约束目录。PostgreSQL 18 记录的列级非空约束须对应目标列、已经验证且实际强制执行，未验证的非空约束和其他未知约束会阻止迁移。版本选择与验收入口见[通知中心隔离验收](testing.md#通知中心隔离验收)。

在同一 shell 关闭命令追踪并加载目标服务器的受控环境脚本，再更新本批源码，执行只读预检。

```bash
set +x
source '<服务器受控运维环境脚本>'
git pull --ff-only
psql_run migration/production-notifications-preflight-2026-11-18.sql
```

预检返回 `notifications preflight OK`，安装状态为 `not-installed`、`partial` 或 `complete`。数量统计预期结构对象，首次为 0、完整为 24。部分安装须核实中断来源及每个现存定义，同名定义冲突、前置缺失、非法数据或非零退出均停止。

随后关闭全部相关旧写入，包括应用实例、后台生成通知以及旧详情读取可能触发的已读写入。确认备份完成并可供恢复，再在同一 shell 逐条执行：

```bash
psql_run migration/production-notifications-sync-2026-11-18.sql
psql_run migration/production-notifications-postflight-2026-11-18.sql
```

同步正常提交后返回 `notifications sync OK`，复检返回 `notifications postflight OK`；两者都必须退出 0、状态 `complete`、对象数 24，才继续发布。三个 SQL 均可独立通过标准输入执行，不依赖包含文件。同步单事务，锁等待 5 秒、语句超时 60 秒；中断或超时整体回滚。保持停写、排除阻塞后从预检重来，不删对象或强推结构。重复同步保留已有选择、版本及序号。已安装五类、六类或尚无关注发布事件的七类通知数据库也需执行本组预检、同步和复检，扩展分类、发布事件和订阅约束后再发布支持关注动态的版本。历史通知按事件或原类型归类，后续新增的回复、提及和关注推进各自分类的内容序号。

历史通知的编号、正文、链接和状态保持，事件未细分、初始内容版本与聚合次数均为 1，不补发通知；新订阅和内容序号表初始为空，序号在实际新写入时推进，清理不重置。恢复不得删除这些结构、清零版本或启动忽略订阅及按范围全部已读的旧版。

全部检查通过后，通过默认发布入口启动本批应用。

```bash
pnpm deploy:pull
```

核对三个实例和本机 HTTP，再用受控账号验证订阅、七类和阅读状态、具体版本确认、数量不变的新动态提示、三页前后翻阅及历史详情链接，同时检查私聊未读、首页 SFW 和列表首屏复用。发布失败时停止失败候选并保留记录，按[人工选版恢复](deployment.md#离线回退应用)核对目标兼容性。候选已经生成或确认通知后，恢复目标须维护相同的订阅和阅读规则。缺少兼容目标时保持必要停写并前向修复，数据恢复另按本页[恢复要求](#失败与数据库恢复)处理。

### 站方备份与资源合并结构

适用于需要加入交接时间、链接加入时间、辅助点击数、备份忽略与重备水位、合并记录及交接文件清理待办的持久库。这组同步要求资源、链接基础表已经存在；完整模块还依赖[资源访问授权](#资源访问授权)、问题处理基础及[链接健康与维护结构](#链接健康与维护结构)。执行前在一次性数据库完整演练预检、带参数同步、复检和中断恢复，先按本页开头停写并验证备份；生产操作由获授权者在服务器执行。仓库存在这组文件不证明目标环境已安装；执行前须核对目标环境的迁移与复检记录，只运行尚缺且审核通过的步骤。

1. 在只读阶段运行[官方镜像预检](../../migration/production-official-mirror-preflight-2026-11-04.sql)，核对现有结构与待建对象。预检列出每个不同链接创建时刻的数量；超过 50 条只是一组待人工判定的候选，不能据此认定为历史链接拆分迁移。
2. 对照实际迁移来源审核全部时间组，包括不超过 50 条的小组。把确属统一盖章的时刻填入 `stamp_confirmed`，其余超过 50 条的候选填入 `stamp_rejected`；同一时刻不得同时出现在两组，两组无值时写 `none`。已经审核过小组时，将 `small_stamp_review` 填为 `acknowledged`。格式为 `YYYY-MM-DD HH24:MI:SS.MS` 的不含时区时间，多个值用英文逗号分隔。
3. 使用本文统一执行方式运行[同步](../../migration/production-official-mirror-sync-2026-11-04.sql)，同时传入这三个 `psql -v` 参数；参数省略或判定不完整会拒绝执行，不能用无参数命令代替：

   ```bash
   export OTOAME_STAMP_CONFIRMED='<人工确认的迁移时刻，或 none>'
   export OTOAME_STAMP_REJECTED='<人工排除的大组时刻，或 none>'
   export OTOAME_SQL_FILE='migration/production-official-mirror-sync-2026-11-04.sql'
   docker exec -i "$OTOAME_PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$OTOAME_PG_USER" -d "$OTOAME_PG_DATABASE" -v stamp_confirmed="$OTOAME_STAMP_CONFIRMED" -v stamp_rejected="$OTOAME_STAMP_REJECTED" -v small_stamp_review=acknowledged < "$OTOAME_SQL_FILE"
   ```

   这些值只能来自本次只读盘点与来源审核，不能把历史样本数量或某个固定时刻直接复制为生产判定。敏感执行输出保存在受限目录，不将私有清单写进仓库。
4. 同步在单事务内建立结构，只回填当时仍为空的链接加入时间，保存回填清单，再设默认值与非空。确认组取所在卡片创建时间，其余取链接和卡片创建时间的较晚者；已有值不会被同步覆盖。锁等待上限 5 秒、语句上限 120 秒，失败整笔回滚。相同判定可以重跑；判定改变会被拒绝，不能通过清空全部时间或覆盖上线后新增事实来强行重跑。
5. 执行[只读复检](../../migration/production-official-mirror-postflight-2026-11-04.sql)，确认非空、默认值、新表、索引、外键及无部分唯一索引，记录实际确认的回填数量与各业务表数量；历史数量不是验收常数。再按[生产结构检查](#生产结构检查)确认目标结构，之后才发布依赖这些结构的版本。
6. 若同步提交后才发现判定错误，保持停写，先核对回填清单。只有当前值仍是该次同步写入值的行，才可用[限定校正](../../migration/production-official-mirror-attached-at-correct-2026-11-04.sql)。校正仍使用 `stamp_confirmed`、`stamp_rejected`、`small_stamp_review` 三个参数名，但前两个参数必须填写按第 2 步重新人工审核后的正确判定，不得沿用已确认错误的原值；第三个参数仍为 `acknowledged`。执行校正文件，不要用同步文件重跑来改变判定；校正跳过后来发生变化的行，不清空时间，也不处理清单之外的链接。最小执行方式：

   ```bash
   export OTOAME_STAMP_CONFIRMED='<重新审核后确认的迁移时刻，或 none>'
   export OTOAME_STAMP_REJECTED='<重新审核后排除的大组时刻，或 none>'
   export OTOAME_SQL_FILE='migration/production-official-mirror-attached-at-correct-2026-11-04.sql'
   docker exec -i "$OTOAME_PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$OTOAME_PG_USER" -d "$OTOAME_PG_DATABASE" -v stamp_confirmed="$OTOAME_STAMP_CONFIRMED" -v stamp_rejected="$OTOAME_STAMP_REJECTED" -v small_stamp_review=acknowledged < "$OTOAME_SQL_FILE"
   ```

   记录实际校正行数和因后续变化而跳过的行数，再执行只读复检。

尚未发生交接或合并时，新增结构可以随兼容旧应用保留。首次交接或合并后，旧应用不理解维护交接与旧资源编号映射，不能直接回退；保持停写并前向修复。确需恢复数据时另制定备份恢复方案，核对窗口内新增写入和对象存储。已经清理的对象不由数据库备份恢复，没有独立对象备份就不能承诺完整回退。

交接产生的站内对象清理待办不由迁移自动执行。需要重放时使用下文「交接对象清理重放」，并核对目标库与文件引用；资源合并删除被并卡片本身不清理对象存储。

### 资源访问授权

先在维护窗口前完成 Steam 软重复与复检。排空旧获取写入并备份，缺基础表先补齐。运行[授权预检](../../migration/production-resource-access-grant-preflight-2026-07-10.sql)，从实际输出取得停写后的最大记录号与含时区切换时刻；空表最大号为 0，不能用示例或停写前旧快照。

固定这两个实际值用于本次全部执行：

```bash
export OTOAME_ACCESS_MAX_ID='<实际非负最大记录号>'
export OTOAME_ACCESS_CUTOVER_AT='<实际含时区切换时刻>'
docker exec -i "$OTOAME_PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$OTOAME_PG_USER" -d "$OTOAME_PG_DATABASE" -v legacy_max_id="$OTOAME_ACCESS_MAX_ID" -v legacy_cutover_at="$OTOAME_ACCESS_CUTOVER_AT" < migration/production-resource-access-grant-sync-2026-07-10.sql
```

同步完成后，将上述命令的输入文件换成[授权预检](../../migration/production-resource-access-grant-preflight-2026-07-10.sql)，带相同参数复检，确认分类、授权与索引完整。同步可以按相同的值安全重跑，复检不符时按检查输出处理，不改用其他参数。同步在显式事务外执行；中断按现有检查核对，不猜测已完成。

通过结构检查后只启动审核固定版本。旧有效授权最多可能延续 72 小时，新授权固定 24 小时。旧版重新写过旧格式后，下次必须重新排空并建立新快照，不能沿用旧参数。

### 投稿上线

Bangumi 软重复版本上线前，在同一受控 shell 关闭命令跟踪、加载 `'<服务器受控运维环境脚本>'` 并取得已审核源码，再执行上表 Bangumi 预检。正常结束显示 `bangumi_id soft-duplicate preflight OK`，数量为当前条目数、已填写编号数及不同编号数，重复分组是允许共用的现状，不能将历史样本数量作为生产预期。预检通过后停止全部相关旧写入并确认备份完成，再执行同步与预检复查，随后按默认 `pnpm deploy:pull` 发布并核对抓取、提交、审核和编辑。

同步正常结束显示 `bangumi_id soft-duplicate sync OK`，表示普通索引有效且 Bangumi 唯一限制已解除；重复执行保留条目内容，定义相同但中断留下的无效普通索引会重建。同名对象不兼容、未知约束或外键依赖、锁等待超过 5 秒及任何非零退出时停止后续发布，核对实际中断状态后再重跑。产生重复编号后，不能直接重建旧唯一限制或恢复不兼容的旧写入版本；保留备份并按恢复边界前向修复。

发行版本预检出现任何大小写重复组时停止人工裁决，不自动合并。唯一同步使用并发索引，不外包事务。投稿预检分别处理主表和画廊缺失，首次缺表可跳过对应行检查；已有不兼容类型、状态或约束须先解决。

完成后重跑三份预检，确认结构存在、非法行数为零、自动更新时间列没有数据库默认值、清理表具备。旧默认值由当前可重跑同步修正，不能忽略检查。先完成清理结构和缓存权限，再启动依赖代码，受权走草稿、上传、提交和审核短流程；没有真实写入授权时在隔离环境验证。

### 会社身份与计数

先装身份基础，部署与之兼容、解析关闭且能同步身份的版本；不能用最终数据模型检查强行跳过中间依赖。回填先预览再应用，完成后变更数应为零：

```bash
pnpm maintenance:companies:identity:dry
pnpm maintenance:companies:identity:apply
pnpm maintenance:companies:identity:dry
```

历史别名保留为历史证据，不冒充可信来源，不猜外部编号。名称过长时人工核对，不截断继续；不同公司共享别名可保留，不因此自动合并。

计数迁移前先部署不手工增减计数的兼容应用，再安装六类触发器、回填并复检实际定义与计数；重复同步应无回填变化。通过后才部署完全移除旧绝对修复的后续版本，避免双重计数。最终应用和维护脚本都只能由数据库维护关系计数。

最终约束需连续停写创建、重写、投稿批准及会社关系修改，重新盘点和审核冻结清理，按下节预览、执行、清缓存，再安装约束与复检。共享别名告警不必清零，主名和外部身份冲突须处理。以候选实际结构检查发布兼容版本，先保持 `KUN_COMPANY_IDENTITY_RESOLVER_ENABLED=false`，再启用同一服务端开关并重启受控实例。

恢复写入前核对创建、重写、投稿预览与批准三条链路，预览与正式关系一致、有效来源未丢、无唯一冲突。失败先关闭开关并验证兼容路径；兼容也失败则持续停写，按恢复节处理。源码存在不证明生产已经启用。

### 链接健康与维护结构

依次运行[健康预检](../../migration/production-link-health-preflight-2026-10-09.sql)、[同步](../../migration/production-link-health-sync-2026-10-09.sql)、[复检](../../migration/production-link-health-postflight-2026-10-09.sql)，再运行[屏蔽原因预检](../../migration/production-link-health-blocked-preflight-2026-10-17.sql)、[同步](../../migration/production-link-health-blocked-sync-2026-10-17.sql)、[复检](../../migration/production-link-health-blocked-postflight-2026-10-17.sql)。已有基础只补增量，增量后用认识新约束的检查，不重跑旧定义检查。

屏蔽原因同步只替换经过核对的约束，不修改业务记录，锁等待 5 秒、语句上限 60 秒，失败整体回滚。历史获取记录不猜地址版本，也不据此取得当前版本报告资格。回退应用可以保留兼容扩展约束；必须收窄时先停写并确认没有新增原因记录，不能删观察强行回退。

随后运行[维护预检](../../migration/production-link-maintenance-preflight-2026-10-19.sql)、[同步](../../migration/production-link-maintenance-sync-2026-10-19.sql)、[复检](../../migration/production-link-maintenance-postflight-2026-10-19.sql)。先停旧写入并备份，同步单事务、相同超时边界；只接续当前地址、合法最新依据、仍归发布者未结、曾有有效报告且尚无首次回应的普通疑似事项。不改健康时钟、不补发通知，重跑保护真实维护记录。检查后切同版本实例，禁止旧版混跑绕过反馈冻结。

## 冻结会社清理与合并

前提是身份、计数结构和受限审计目录具备，备份已经验证。顺序为盘点、人工裁决、冻结计划、预览、执行和缓存确认。下列路径与摘要须替换为本次真实文件：

```bash
pnpm maintenance:companies:inventory --out=<审计目录>/inventory.json
pnpm maintenance:companies:plan --manual-only --inventory=<审计目录>/inventory.json --decisions=<审计目录>/decisions.json --out=<审计目录>/plan.json
pnpm maintenance:companies:dirty:dry --plan=<审计目录>/plan.json
pnpm maintenance:companies:dirty:apply --plan=<审计目录>/plan.json --confirm-sha256=<审核计划摘要>
pnpm maintenance:companies:dirty:cache --plan=<审计目录>/plan.json
```

人工裁决仅引用本次盘点对象，明确合并、删除、所有者、内容保留与理由。零作品关系不是删除许可，没有明确裁决的对象保留。手工模式不访问 VNDB 或 NextMoe、不提自动合并；两次数据库快照变化拒绝产计划。需外部证据且获授权时，省略手工参数才在规划阶段读取 VNDB 和可选 NextMoe。只有规划可以联网取证，预览和执行不重规划、不访问资料或缓存。

执行要求精确摘要，核对完整前置状态、工具版本、来源与计数，漂移在零写入下拒绝；整体提交或回滚，提交后保存回执。缓存失败只在数据库仍匹配完整后置状态时重试缓存，不重跑数据库动作。合并没有自动拆分，恢复依赖备份和审计物。旧工具盘点与计划不能混用当前版本，关系快照必须包含当前要求的完整来源信息。

后台合并建议检测与驳回不改会社。确认至少选两家，只合并所选，最小编号为保留对象，未选不删并记录排除关系。源公司删除后旧链接可能失效。按实际成员识别跳过与重开，不按相近名称认同一组。

建议表缺失时先运行[建议预检](../../migration/production-company-merge-suggestion-preflight-2026-09-17.sql)和[同步](../../migration/production-company-merge-suggestion-sync-2026-09-17.sql)，再依次执行[子集预检](../../migration/production-company-merge-subset-preflight-2026-09-22.sql)、[同步一](../../migration/production-company-merge-subset-sync-a-2026-09-22.sql)、[同步二](../../migration/production-company-merge-subset-sync-b-2026-09-22.sql)、[第二预检](../../migration/production-company-merge-subset-preflight-2-2026-09-22.sql)、[同步三](../../migration/production-company-merge-subset-sync-c-2026-09-22.sql)、[复检](../../migration/production-company-merge-subset-postflight-2026-09-22.sql)，依赖代码不能提前运行。含旧运营结构的持久库同样不能直接推结构；生产转储只恢复到独立演练库，不对转储保留库操作。

## 日常预览、清理和回填

先核对目标、范围与授权。涉及写入时有备份或明确文件恢复限制，先读预览输出，确认候选与预计变化，再用同样范围执行；预览失败停止。

| 任务 | 预览与执行 | 完成与失败处理 |
| --- | --- | --- |
| 资源派生分类 | `pnpm maintenance:resource-attributes:dry`；确认后 `pnpm maintenance:resource-attributes:apply` | 只按已发布资源重算并刷新缓存，待审与封禁不参与。 |
| 资源类型重分类 | `pnpm migration:resource-type:dry`；确认后 `pnpm migration:resource-type:apply` | 同步游戏派生分类；资源计数触发器由 `pnpm migration:patch-counters` 在审核窗口安装与回填。若有资源会被改为空类型，执行会被阻断；先审核预览中的这些资源，不要直接添加放行参数。 |
| 标签别名重复 | `pnpm maintenance:tags:auto-alias:dry`；确认后 `pnpm maintenance:tags:auto-alias:apply` | 迁移关系、别名及屏蔽偏好，数据库维护计数；多主歧义保留并人工裁决。 |
| 人工标签合并 | `pnpm maintenance:tags:export --out=<审计目录>/tags.json` 后使用 `pnpm maintenance:tags:merge:dry -- --plan=<审核计划>`；确认后 `pnpm maintenance:tags:merge:apply -- --plan=<同一计划>` | 核对真实盘点，空本地库不能证明生产影响；脏标签清理另有 `pnpm maintenance:dirty-tags:dry` 和对应 `apply`，先审核候选。 |
| 截图缩略图 | `pnpm maintenance:gallery-thumbnails:dry`；确认后 `pnpm maintenance:gallery-thumbnails:apply -- --limit=50 --batch=20 --concurrency=1 --delay=1000` | 预览不下载原图、不写存储或数据库，执行只补真实缩略图，不改原图；失败看跳过与错误，再缩范围复查。 |
| 未发送私聊图片 | `pnpm maintenance:conversation-images:dry`；确认后 `pnpm maintenance:conversation-images:apply -- --limit=100 --batch=50 --concurrency=1 --delay=1000` | 默认仅删超过 2 小时、路径符合且不被未删除消息或回复引用的对象；预览默认最多 200，执行前重查引用。失败保留错误，不能把候选当已删。 |
| 投稿素材积压 | `pnpm maintenance:submission-assets:dry`；确认后 `pnpm maintenance:submission-assets:apply` | 预览不写待办、不删文件、不清边缘。执行依次处理终态投稿积压、持久待办和新无主文件，默认宽限 24 小时、不限数量。调整时参数与值用空格分隔，例如 `pnpm maintenance:submission-assets:apply -- --limit 50 --grace-hours 48`；写成等号形式或非正整数会被忽略，执行变为默认宽限且不限数量。 |
| 内置贴纸 | `pnpm stickers:sync -- --manifest=<本地清单>`；确认后同命令加 `--apply` | 校验后上传与更新目录，不删历史贴纸，但会按清单重新启用其中的贴纸；格式与步骤见[贴纸维护](../reference/stickers.md#导入和同步操作)。 |
| 交接对象清理重放 | `pnpm replay:resource-file-cleanup -- --confirm-database=<库名>` | 只重放已经写入的资源对象清理待办。连接串只来自 `KUN_DATABASE_URL`，命令行不接受连接串；`--confirm-database` 必须与库名完全一致。可选 `--limit` 与 `--ids`。失败保留在待办里，不能把命令输出当成已经删除；实际重放与删除结果须按目标环境的命令回执、未完成待办和对象存储记录核实。 |

截图可用 `--patch-id`、`--start-id`、`--limit`、`--max-original-mb` 缩范围，不确定编码成本时加 `--skip-animated-avif`。私聊图片可用 `--conversation-id` 和更长 `--older-than-hours` 缩范围。保持生产低并发，视频工具安装和验证见部署指南。

截图摘要区分总图、已有缩略图、缺图、扫描、合格、更新、跳过和失败。扫描为零且无缺图只表示当前范围无需补图，不表示没有图库。私聊摘要区分扫描、合格、已删、引用中、过新、路径不符和失败，预览不产生删除。

### 投稿素材清理的范围

同一维护命令先处理投稿记录上的清理积压，再处理单独保存的文件清理记录，最后发现新的无主文件。新发现的对象先写入持久待办，再尝试删除。前两类记录的保护范围不同：

| 记录 | 当前检查与完成判定 |
| --- | --- |
| 已驳回、违规处理或删除的投稿仍记录的清理积压 | 检查投稿属于可清理状态，按其中的文件记录删除，只从当前配置生成公开地址。文件删除及这些地址的缓存清理确认后，清空投稿上的文件记录；不逐文件复查其他活动投稿或正式条目是否仍在使用，也不保存已经退出配置的旧公开地址。 |
| 单独保存的文件清理记录 | 执行时重新读取活动投稿与正式内容引用，仍被使用则取消该待办；保留已记录的历史公开地址，并在删除前保存新增地址。文件删除与已记录地址的缓存清理都确认后才结清。 |

迁移图床或资源公开域名、从备份恢复或人工修复数据后，执行投稿积压清理前，操作者须核对待删文件是否仍被活动投稿或正式条目使用，并核对曾使用过的公开域名及其缓存清理情况。引用关系不清时先停止本次清理，仅凭投稿已经结束不能代替文件核对。旧域名缓存尚未确认清除时，即使命令报告完成，也不能认定素材已下架。

积压未清应核对未完成、记账失败与缓存日志，不能手工删记录清空。事项未提交图片与贴纸清理失败没有可套用的通用持久重试任务，不把私聊或投稿清理误用于其他目录。

## 定时任务怎样观察

应用注册每日重置、临时上传清理、浏览量入库、投稿素材巡检、问题超时、链接健康和每日登录清理七类任务。临时上传每小时清理超过一天的残留，浏览量每两分钟入库。投稿素材每天上海时间凌晨 4 点只巡检，使用本进程防重入和 8 小时多实例锁，不删除或建立清理待办。每日登录记录每月 1 日和 15 日上海时间凌晨 4 点 30 分删除 90 天以前的行，每批 5000 行，使用多实例锁；两次清理之间表内最多约 105 天，仍覆盖总览最长的 60 天窗口。

问题超时每小时第 17 分钟处理相关发布者问题的转交、结案与到期前提醒，站方问题和链接健康不混入。健康每小时第 27 分钟处理普通疑似 7 天、核实后普通争议 30 天到期，持久机器冲突与损坏依据跳过。按编号推进，每批 200、最多 10 轮，跳过也推进；游标保存失败只在本进程回退，不承诺跨实例进度。任务锁获取失败跳过整轮，不能套普通技术限频故障放行规则。

按上海日历运行的任务显式使用 `Asia/Shanghai`；临时上传清理与浏览量入库未指定任务时区，按进程本地时钟的整点与偶数分钟运行。服务器不要求使用上海系统时区。调度依赖由[依赖清单](../../package.json)和锁文件固定为 `node-cron 4.3.0`，包含跨时区夏令时计算及补漏循环不前进时退出的修复；不得用改变整台服务器时区代替调度器修复。

修改任务注册或实现后重启应用。常驻任务复用维护引擎但不能关闭共享数据库连接。检查日志与未完成计数，页面正常不能证明任务已经执行。

### 定时告警刷屏与 CPU 满载

少量 `missed execution` 可能是实际负载或事件循环阻塞；若日志持续高速重复同一个执行时刻，应优先检查调度器是否不再推进时间。`node-cron 4.2.1` 在跨时区夏令时边界可能触发这一故障，普通重启可能立即复现；任务锁和业务防重入不能阻止调度器自身的同步死循环。

已核对目标应用且获准应急重启时，可先临时停用全部后台任务，恢复 HTTP 服务：

```bash
KUN_ENABLE_CRON=false pm2 restart kun-touchgal-next --update-env
pm2 status
pm2 logs kun-touchgal-next --lines 0
```

同时检查 CPU 已回落和本机 HTTP 能响应；已有历史日志不代表新进程仍在刷屏。停用期间每日重置、清理、浏览量入库、巡检和超时处理均暂停，不把网站恢复访问视作后台恢复，也不清空 Redis 或手工重放任务。

永久修复须按[发布流程](deployment.md#发布已经审核的版本)构建并切换包含修复依赖的审核产物；只更新源码目录的依赖或重启旧 standalone 产物不会替换其中的调度器。检查持久运行配置没有保留停用值，切换完成后，在保持既有应用运行目录的前提下恢复注册：

```bash
KUN_ENABLE_CRON=true pm2 restart kun-touchgal-next --update-env
```

确认三个实例在线、CPU 与 HTTP 正常且新日志不再重复同一执行时刻，再在后续计划时点核对任务实际执行。不能仅凭启动时的 `Ready` 判定恢复；暂停期间的遗漏需按各任务的实际结果另行审核。

## 失败与数据库恢复

停写后任一步失败，保持必要写入停止，记录发生在同步前、中还是应用切换中，保留备份和输出并重新核对实际状态。可重入只适用于文件已支持的中断点，不等于任意失败自动恢复。

应用部署失败后保持停机，不自动启动旧版；备份、SQL 与数据库恢复由操作者负责。应用恢复须明确选版并核实兼容，只处理运行版本，见[部署恢复](deployment.md#离线回退应用)。旧版必须兼容账务、维护冻结、事项和新约束。新事项不能转写旧队列或删表；暂停新事项创建时，依赖关注记录的小喇叭自动隐藏也需由管理员人工处理。

会社解析失败先关闭开关、验证兼容上一版。只有上一版也不能兼容最终结构，才在持续停写下执行[约束回退](../../migration/production-company-identity-constraint-rollback-2026-08-30.sql)及[回退复检](../../migration/production-company-identity-constraint-rollback-postflight-2026-08-30.sql)，恢复基础可空形态但保留业务数据。计数回退需停关系写入，执行[计数回退](../../migration/production-tag-company-count-rollback-2026-08-30.sql)，部署匹配手工计数版本、检查计数后再开放。[合并建议专用回退](../../migration/production-company-merge-subset-rollback-2026-09-22.sql)也需审阅演练，不与会社数据合并恢复混用。

真正数据恢复是独立的破坏性操作，基于本次已验证备份、恢复目标与审计物制定审核方案，先在隔离库验证。不能用结构强推、重置、清表或未经审核的覆盖恢复对齐。本仓库没有自动撤销任意生产变更的通用任务。

## Cloudflare 共享缓存配置与验收

前提是目标版本已实现公开写入失效、实时统计禁止缓存及私有响应隔离，反代不额外覆盖源站缓存头。先核对区域和令牌权限，SaaS 使用承载自定义主机名的提供方区域，不能从访问域名猜。网站与图床分区时按[运行配置](deployment.md#运行配置)分别填写；显式网站区域缺令牌不会退回默认区域。

按下列顺序建立三条规则，不全站缓存。规则叠加时，同一设置冲突以后命中为准，见[官方顺序说明](https://developers.cloudflare.com/cache/how-to/cache-rules/order/)。下面把 `<网站主机>` 替换为精确主机，不带协议。

第一条只缓存匿名公开 HTML：

```text
http.host eq "<网站主机>"
and (http.request.method eq "GET" or http.request.method eq "PURGE")
and (
  http.request.uri.path eq "/"
  or http.request.uri.path eq "/otomegame"
  or http.request.uri.path eq "/tag"
  or starts_with(http.request.uri.path, "/tag/")
  or http.request.uri.path eq "/company"
  or starts_with(http.request.uri.path, "/company/")
)
and not http.cookie contains "kun-galgame-patch-moe-token"
and not http.cookie contains "kun-patch-setting-store|state|data|kunNsfwEnable"
and not http.cookie contains "kun-patch-setting-store|state|data|kunBlockedTagIds"
and not has_key(http.request.headers, "rsc")
and not has_key(http.request.headers, "next-router-prefetch")
and not has_key(http.request.headers, "next-router-state-tree")
and not has_key(http.request.headers, "next-router-segment-prefetch")
```

游戏详情 HTML、个人页面和框架数据请求不进入该范围。第二条只缓存匿名标签与会社列表 API：

```text
http.host eq "<网站主机>"
and (http.request.method eq "GET" or http.request.method eq "PURGE")
and (
  http.request.uri.path eq "/api/tag/otomegame"
  or http.request.uri.path eq "/api/company/otomegame"
)
and not http.cookie contains "kun-galgame-patch-moe-token"
and not http.cookie contains "kun-patch-setting-store|state|data|kunNsfwEnable"
and not http.cookie contains "kun-patch-setting-store|state|data|kunBlockedTagIds"
```

两条动作均允许缓存，边缘寿命选择使用源站缓存控制头、缺头则绕过，浏览器寿命尊重源站，保留默认缓存键和完整查询参数，不按设备拆分，缓存欺骗盔甲保持本方案的关闭设置。查询排序仅在套餐支持并有需要时使用，不能忽略查询字符串。设置含义见[官方规则设置](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/)。

第三条放在最后，绕过个性化、框架数据和非白名单业务请求：

```text
http.host eq "<网站主机>"
and (
  (http.request.method ne "GET" and http.request.method ne "PURGE")
  or http.cookie contains "kun-galgame-patch-moe-token"
  or http.cookie contains "kun-patch-setting-store|state|data|kunNsfwEnable"
  or http.cookie contains "kun-patch-setting-store|state|data|kunBlockedTagIds"
  or has_key(http.request.headers, "rsc")
  or has_key(http.request.headers, "next-router-prefetch")
  or has_key(http.request.headers, "next-router-state-tree")
  or has_key(http.request.headers, "next-router-segment-prefetch")
  or (
    starts_with(http.request.uri.path, "/api/")
    and http.request.uri.path ne "/api/tag/otomegame"
    and http.request.uri.path ne "/api/company/otomegame"
  )
)
```

第三条动作设为绕过。缓存与方法绕过同时考虑获取和清理方法，因为[单 URL 清理会评估规则](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/#cache-rules-that-match-on-request-properties)；应用调用清理 API 仍为认证请求。不要强制覆盖私有或禁止保存的源站响应，也不要叠加未纳入失效链的反代 HTML 缓存。

验收用 GET 连续请求，同一出口、节点与原寿命内比较内容和响应头，不用 HEAD。设为本次受控公开页面或白名单 API 的完整地址：

```bash
export OTOAME_CACHE_URL='<本次受控公开地址>'
curl -fsS -D - -o /dev/null "$OTOAME_CACHE_URL"
curl -fsS -D - -o /dev/null "$OTOAME_CACHE_URL"
```

观察 `cf-cache-status`、`age`、`cache-control`、`vary` 和 API 的 `x-kun-cache`。可缓存的匿名响应应能从未命中到命中；登录、成人偏好、屏蔽标签、框架数据、实时统计和写入请求不应命中共享缓存。使用受控账号和浏览器分别验这些情况，不能以伪造登录值证明真实个性化边界。验证不同查询返回正确各自结果，不只比较年龄。平台接受规则不证明所有响应都可缓存。

分别验证页面和图片完整地址清理，以及 API 前缀多组查询。清理前确认命中，在原缓存寿命内触发已授权业务失效，观察新内容、未命中或过期，随后重新命中且年龄重算，避免把自然过期当成功。[前缀清理](https://developers.cloudflare.com/cache/how-to/purge-cache/purge_by_prefix/)用主机与路径，不带协议、查询和片段，覆盖对应查询变体。

任一区域未确认成功，都保留素材或会社清理凭据，不能只凭 HTTP 成功结清。失败核对区域、令牌权限、提供方区域、公开地址、自定义键、规则顺序与清理方法；日志不输出令牌、区域标识、完整资源地址或分享凭据。图片仍旧时核对源对象与浏览器缓存，边缘成功不等于浏览器立即更新。

## 性能与索引评估

先确定测试边缘命中、源站未命中还是个性化请求，绑定源码、数据量、实例、工具和范围。对独立测试环境逐级增加负载，观察延迟分位、错误率、CPU、内存、数据库连接和缓存命中。客户端握手或带宽先饱和时换测量环境，不能据此推断源站上限。生产压力测试需单独授权，本页不保留历史吞吐量作为当前承诺。

索引调整先核对数据库与源码定义，再取得真实查询的执行计划、扫描量和成本，检查统计与长期使用。未使用不等于可删除，索引可能承担去重约束。变更用审核迁移并在验证环境演练，不粘贴临时建索引或全库重建。用途见[索引说明](../reference/database-indexes.md)。

## 源码入口

- [维护命令](../../package.json)、[生产检查](../../scripts/checkPrismaProductionSchema.ts)与[迁移文件](../../migration/)
- [冻结会社计划](../../scripts/companyCleanupPlan.ts)、[执行与回执](../../scripts/cleanupDirtyCompanies.ts)及[缓存重试](../../scripts/companyCleanupCache.ts)
- [缩略图回填](../../scripts/galleryThumbnailBackfill.ts)、[私聊孤儿清理](../../scripts/cleanupConversationImages.ts)与[投稿素材维护](../../scripts/cleanupSubmissionAssets.ts)
- [任务注册](../../server/cron.ts)、[任务锁](../../server/tasks/withTaskLock.ts)与[健康任务](../../server/tasks/linkHealthTask.ts)
- [公开响应缓存头](../../app/api/utils/cacheHeaders.ts)、[内容缓存失效](../../app/api/patch/cache.ts)与[分区域清理](../../app/api/utils/purgeCloudflareCache.ts)
