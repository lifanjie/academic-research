# L2 与龙虎榜增强研究包

机器定义在 `config/quant_enhanced_features.json`，实现位于 `src/quant_enhanced.js`。输入行必须是 `open-licensed` 且有 `authorization_ref`。合成样例和无许可记录会阻断派生。

当前派生特征包括 L2 净额、买卖比、龙虎榜净买和席位集中度。输入源字段可能存在差异，派生前必须核对字段单位，金额统一为 CNY，比例使用百分比或 ratio 的明确定义。

以下能力保持阻塞，不用空值或样例冒充真实覆盖：`bigOrderQueue`、`bigOrderSplit`、`marketMood`、`newHigh`、`limitReason`、`tailChase`、`northboundSector`。

```powershell
node tools/quant_enhanced.js --self-test --json
```

这些特征仅供研究，不代表 Level-2 官方授权，也不构成投资建议。
