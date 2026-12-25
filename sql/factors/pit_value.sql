-- 示例：点时（PIT）价值/质量截面。公告日期为空的财务记录不会进入本查询。
WITH fundamentals AS (
  SELECT
    code, report_period, announcement_date, metric, value,
    ROW_NUMBER() OVER (
      PARTITION BY code, metric
      ORDER BY announcement_date DESC, report_period DESC
    ) AS rn
  FROM fundamentals_pit
  WHERE announcement_date IS NOT NULL
    AND announcement_date <= DATE '2026-12-25'
    AND metric IN ('roe', 'net_margin')
),
valuation AS (
  SELECT
    code, trade_date, indicator, value,
    ROW_NUMBER() OVER (PARTITION BY code, indicator ORDER BY trade_date DESC) AS rn
  FROM valuation_daily
  WHERE trade_date <= DATE '2026-12-25'
    AND indicator IN ('市盈率(TTM)', '市净率')
)
SELECT
  f.code, f.metric AS fundamental_metric, f.report_period, f.announcement_date, f.value AS fundamental_value,
  v.indicator AS valuation_indicator, v.trade_date, v.value AS valuation_value
FROM fundamentals f
LEFT JOIN valuation v ON v.code = f.code AND v.rn = 1
WHERE f.rn = 1
ORDER BY f.code, f.metric, v.indicator;
