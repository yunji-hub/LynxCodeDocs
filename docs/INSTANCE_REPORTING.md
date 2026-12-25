# Instance generated item reporting


## Generated item metadata

The desktop additionally posts `/api/v1/reports/generated` every five minutes using its own project token. Items contain a SHA256 object identifier, name, project/document kind, and first/latest generation timestamps. Source code, document bodies and model responses are excluded. Retries reuse the same per-instance, per-object and per-Beijing-day identity; they never inflate the existing daily counter. Metadata names can be updated without adding to that counter.

The persistent queue retains up to 10,000 item/day records for 90 days, sends batches of 50 and processes at most 1,000 records per reporting interval. Failed batches remain pending with the existing timeout and retry backoff. Missing IPC, offline operation and reporting failures never block the generation workflow. Older daily counts cannot manufacture missing historical item details. The admin's instance detail page shows item metadata for the selected usage date.

## 管理后台错误展示规范

固定八种错误类型：桌面程序、模型请求、模型返回、版本更新、存储、导入导出、文档生成、项目生成。类型、原因、实际诊断分列展示。

为兼容已安装的客户端，上报 message 码及数据库原始记录保持不变，后台展示映射如下：

| message 前缀 | 展示类型 |
| --- | --- |
| runtime / unhandled / render | 桌面程序 |
| model_request | 模型请求 |
| model_response | 模型返回 |
| update | 版本更新 |
| storage | 存储 |
| import / export | 导入导出 |
| generation，project=lynxcodedocs | 文档生成 |
| generation，project=lynxcode | 项目生成 |

项目生成的 command_failed、preview_failed、runtime_failed 原因统一展示为「项目运行错误」，stack 保留已脱敏的实际错误和调用位置。compile_failed、dependency_missing、build_failed 仍分别为代码编译失败、模块 / 依赖缺失、项目构建失败，不改写成运行错误。

后台接入说明提供每一类型对应的原因与含义。原因说明是接入规范，并不代表历史客户端已经能捕获每一种细分原因。未识别的历史类型在展示时归入桌面程序，原因无法确定时显示「具体原因未识别」，不伪造诊断；API 分类码与 CSV 原始字段继续保留，便于追溯。

捕获及上报使用异步队列、每5分钟发送、超时及退避重试；上报链路故障不得影响业务。模型请求 / 返回保持安全分类码，不上传模型原文、提示词或密钥。

## 生成记录的模型与名称

items[].models 为可选模型标识数组，最多20个，每项1–160字符。传生成请求实际使用的模型 ID（例如 kimi-k2.6、qwen3.5-plus），不传 API Key、服务地址或完整配置。服务端按项目、实例、对象及日期合并去重；重试及旧客户端不带 models 不会清空已有值。历史无模型信息时返回空数组，后台显示「—」，不能根据当前设置补造历史模型。

LynxCode 生成时将模型与响应编号绑定；LynxCodeDocs 在实际请求处使用任务独立回调捕获模型。生成中切换设置不改变已发请求的归属，同一对象当天多次生成可积累多个模型。

LynxCode 以本地项目历史中已保存的正式名称为准，自动命名完成、手工重命名、历史读取时将名称变更放入已有上报队列；每5分钟同步到后台。仅更新已存在的生成详情名称，不新建生成记录，不增加生成计数，不改变首次或最近生成时间。启动时最多校对最近100个本地项目名称，服务端保留范围以内且客户端已有详情记录才能修正。

LynxCodeDocs 同样在文档名称保存成功及启动读取历史时同步名称；生成进行中改名也以当前已保存名称为准。名称更新不增加生成数，不改变生成时间或已记录的模型。

## 生成时的模型展示名称

items[].model_labels 为可选的模型 ID 到展示名称映射（最多20项，每个名称1–160字符），例如 `{"deepseek-flash":"DeepSeek-V4.1-Flash"}`。键必须包含在同条 items[].models 中；不接受密钥、地址或控制字符。客户端读取设置中选中模型的实际 label，并在生成请求开始时保存快照；自定义模型没有 label 时以 ID 为名称。只缓存模型目录中的名称，不缓存任何认证配置。

服务端保留稳定模型 ID，并合并 model_labels；旧客户端省略映射不会清空已有名称。后台“使用模型”优先显示该条记录上报的展示名称，悬停可核对 ID；历史没有名称的记录兼容显示原 ID，不根据当前设置猜测历史名称。后续切换模型或更新目录不会主动改写历史记录。

升级运行 `python init_db.py`，幂等新增可空 JSON 列 model_labels；也可一次性执行 sql/006_generated_model_labels.sql。升级后重启服务，再发布新桌面安装包。
