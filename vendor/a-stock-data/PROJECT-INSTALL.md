# a-stock-data 项目内安装记录

本目录是上游 [`simonlin1212/a-stock-data`](https://github.com/simonlin1212/a-stock-data) 的固定版本副本（V3.11.2），由项目于 2026-12-21 安装到 `vendor/a-stock-data`，用于后续合规评估与受控接入。

| 项 | 值 |
|---|---|
| 上游 commit | `e48df42f8ca9fdd1096016f12d1e2db3e1caf2c1` |
| 上游版本 | V3.11.2（2026-12-18） |
| 源码归档 | `https://codeload.github.com/simonlin1212/a-stock-data/zip/e48df42f8ca9fdd1096016f12d1e2db3e1caf2c1` |
| 归档 SHA-256 | `210AAA2D18AA159419D10BD223724A06844978450B48664C04415AF825114319` |
| `SKILL.md` SHA-256 | `8AE05F3ED50740E0796FD65D3B70DB1C0DACC02A038162E5F8E3CD660A9B1FA6` |
| 代码许可 | Apache-2.0（原文见本目录 `LICENSE`，副本见 `licenses/a-stock-data/LICENSE.md`） |
| 隔离环境 | 本目录 `.venv/`，CPython 3.12.15，依赖锁定于 `requirements-lock.txt` |

## 安装方式

采用上游 README FAQ 明确支持的「不装成自动触发 skill，放入项目目录按需读取」模式：

- **没有**把 `SKILL.md` 放进 `.dsh/skills/`，因此不会被 DeepSeek Harness 自动发现或加载；
- 需要审计或评估时再读取本目录文件；
- `.venv/` 为机器本地环境，已被 venv 自带的 `.gitignore` 排除；其他文件为源码副本。

## 验证

在本目录执行：

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

2026-12-21 实测：`Ran 300 tests in 22.042s`，`OK (skipped=8)`，即 **292 通过、8 条联网测试跳过、0 失败**。测试仅运行离线用例，未设置 `ASTOCK_LIVE_*` 环境变量、未访问真实数据端点。

依赖说明：上游 README 仅写 `pip install ... pandas ...`；当前 PyPI 最新 `pandas 3.1.2` 会在上游 `test_unknown_flag_is_not_guessed` 中把缺失标志转为 `nan` 而非 `None`，导致 1 条失败。本项目锁定 `pandas==2.3.3`（Python 3.12）后全绿；未修改上游源码或测试。

## 合规边界

- 本目录的安装仅覆盖**代码**；上游 37 个底层数据源的条款未随代码获得授权。
- **未**在 `config/data_sources.json` 登记新 Provider，**未**修改 `config/source_policy.json`，**未**调用真实数据接口，**未**写入 `data/` 归档。
- 在与 `licenses/a-stock-data/TERMS.md` 所列解锁条件相符、并完成 Provider/测试/用户确认前，不得把本工具的网络取数函数接到本项目聚合、归档、API 或 MCP。
- 不得将本目录当作 open-licensed 数据源的 `authorizationRef`。
- 2026-12-21 用户决定：仅保留离线参考，不接入数据源；本目录不注册为 Provider，也不加入自动加载的 skill 列表。

仅为学术研究数据整理，不构成投资建议。
