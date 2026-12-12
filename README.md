# 延线速写社·消失点校稿

延线速写社的外景点评把屋檐、窗框和石栏的同向延线标在统一画框。讲师根据交点散布决定哪一笔需要回到原稿上复核。

## 业务模块

1. 速写讲评
2. 延线标记
3. 交点拟合
4. 校稿交接
5. 演算对照

核心数据包括 透视延线、线段权重、校稿快照。

## 浏览器计算

端点和交点使用相同的像素坐标系。按每条延线的置信权重最小化正交距离平方，按阈值标记离群线。近乎平行或有效线条少于两条时停止拟合。结果适合单组直线透视草稿。

预置方案和演示资料由 `src/domain/` 提供。记录、演算快照和交接凭证存入当前站点的浏览器存储。每次演算保存输入名称、参数和结果，已有签发记录可随结果导出 JSON。首次打开时装载样例，刷新时保留浏览器状态。

### 多窗口并发保存

同一台电脑可以开多个录入窗口同时编辑。所有写入都在跨窗口互斥锁（优先 Web Locks API，旧浏览器回退到带租约的 localStorage 锁）内完成「读取最新状态 → 应用本次修改 → 整份原子写回」，因此并发保存不会互相覆盖，每条备注都按原话保留。其他窗口写入后，本窗口通过 `storage` 事件立即同步，投影页无需刷新即可看到最新分组。

「上台」分组全场至多一条记录：保存时若该分组已被其他图片占用，本次的字段与备注照常落盘，已有记录保留原分组、新增记录落入「候场」，并给出提示。投影员可在「延线标记」页顶部看到本节课上台的图片并一键定位。窗口中断后重新打开，会从浏览器存储恢复出与其他窗口一致的分组和备注。

## 使用方式

```sh
docker compose up -d --build --wait
```

访问 http://localhost:18886。可在命令前添加 `FRONTEND_PORT=其他端口`。容器运行生产版静态页面，NGINX 对前端路由做回落。结束使用后执行 `docker compose down`。

本地开发使用 Node.js 22.23.4。执行 `npm ci` 和 `npm run dev`，生产构建执行 `npm run build`。并发保存的测试执行 `npm test`（通过 `tests/ts-loader.mjs` 在 Node 下加载 TypeScript 源码，用独立模块求值域模拟多个录入窗口）。

| 演示身份 | 录入记录 | 运行演算 | 签发 | 导出签发凭证 |
|---|---|---|---|---|
| 录入员 | 是 | 是 | 否 | 是 |
| 复核员 | 否 | 是 | 是 | 是 |
| 访客 | 否 | 否 | 否 | 否 |

这些身份用于离线演示流程和页面权限。同一浏览器站点上的人可通过页面切换身份，生产部署需要另行引入身份验证才能强制实施访问控制。

## 业务演练

1. 按统一画框录入同一个空间方向的线段坐标。
2. 剔除其他透视方向的线。
3. 运行课堂容差并查看延线图。
4. 切换印刷校稿并检查偏离较大的线条。
5. 由讲师复核并签发校稿单。

## 技术栈

Vue 3.5.47, Vue Router 5.6.1, Pinia 4.1.0, Element Plus 2.14.9, Vite 8.4.1, TypeScript 6.0.3, Node.js 22.23.4, Web Storage, NGINX, Docker Compose

## 目录结构

```text
src/                         浏览器端应用
  main.ts                    挂载 Vue、Pinia、路由和 Element Plus 组件
  Shell.vue                  全局导航与演示身份切换
  router.ts                  五个业务页面的路由与默认跳转
  store.ts                   Pinia 工作区状态与更新订阅
  library.ts                 Element Plus 按钮与状态标签封装
  library-components.d.ts    全局组件的模板类型声明
  domain/                    本项目的业务数据和计算
    records.ts               「延线标记」的录入字段与初始样例
    controls.ts              「交点拟合」的参数与对比方案
    analysis.ts              由多条空间平行投影线拟合消失点并用正交残差定位离群线
  pages/                     路由页面
    Overview.vue             「速写讲评」的示例图与当前进度
    Records.vue              「延线标记」的维护、检索和分组筛选
    Workbench.vue            「交点拟合」的参数调整、选样与复核结果
    Handoff.vue              「校稿交接」的历史、签发与凭证下载
    Compare.vue              「演算对照」对照两次演算的参数、输入、指标和发现
  components/                跨页面的界面组件
    FieldInput.vue           按字段类型显示数值、文本或选项输入
    MetricsStrip.vue         显示关键指标及读数口径
    PlotPanel.vue            把计算结果绘制成条形图或几何图
    RecordEditor.vue         编辑记录与确认删除
    RecordTable.vue          显示业务明细并进入编辑
    ResultPanel.vue          组织计算结论、指标、图表与逐项发现
    ScenarioPicker.vue       切换业务预设
    SectionHead.vue          统一页面标题与操作区
  core/                      共享数据模型与本地工作流
    types.ts                 录入记录、计算结果、快照和身份类型
    workspace.ts             项目信息、路由路径、角色权限与数字显示
    state.ts                 锁内原子读改写、上台单占规则与跨窗口同步
    storage.ts               站点隔离存储、跨窗口锁、读写保护与测试适配器
    validation.ts            字段范围、选项和输入转换规则
    records.ts               记录查找、分组与选样
    exports.ts               创建和下载交接 JSON
tests/                       多窗口并发、单占约束与恢复的 Node 测试
  concurrency.test.mjs       并发保存场景测试
  ts-loader.mjs              测试用 TypeScript ESM 加载钩子
  styles/                    界面样式
    base.css                 配色、字体、表单元素与通用样式
    layout.css               导航、页面栅格和响应式布局
    results.css              指标、分析图和复核结果的样式
brief.json                   场景信息、页面标题、主题色与演示流程
index.html                   Vite 应用入口文档
package.json                 运行脚本与锁定的直接依赖
package-lock.json            npm ci 使用的完整依赖锁
vite.config.ts               Vue 插件及生产构建配置
tsconfig.json                TypeScript 和 Vue 模板类型检查配置
Dockerfile                   Node.js 构建与 NGINX 静态发布
compose.yaml                 前端服务、监听端口与健康检查
nginx.conf                   静态资源缓存、健康检查和前端路由回落
.env.example                 前端端口 FRONTEND_PORT 的配置样例
.dockerignore                排除依赖、日志和本地构建目录
.gitignore                   排除本地开发产物与环境文件
```
