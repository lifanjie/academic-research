-- 示例：原始不复权日线上的简单 N 日动量（仅供研究，不构成投资建议）。
WITH ranked AS (
  SELECT
    code, trade_date, close,
    LAG(close, 4) OVER (PARTITION BY code, adjust, source ORDER BY trade_date) AS close_4d_ago
  FROM bars_daily_raw
  WHERE adjust = 'none'
)
SELECT
  code, trade_date, close, close_4d_ago,
  ROUND((close / close_4d_ago - 1) * 100, 4) AS return_4d_pct
FROM ranked
WHERE close_4d_ago IS NOT NULL
ORDER BY code, trade_date;
