# IMF DataMapper

项目新增 `imf` Provider，使用 IMF DataMapper 公开 HTTPS API，不需要 API Key。默认读取 NGDP_RPCH 指标和 CHN、USA、JPN 三个经济体，限制单次返回 1000 行以内，避免批量下载。

数据归一化为 `macro` 行，指标名包含 `imf:<indicator>:<country>`，并附 `attribution=International Monetary Fund (IMF)`。项目只用于学术/个人研究、本地缓存和带署名的结果。

许可边界记录在 [`licenses/imf/LICENSE.md`](../licenses/imf/LICENSE.md)。
