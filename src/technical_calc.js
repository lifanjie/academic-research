/**
 * 技术指标本地派生计算（纯函数，无网络/无 IO）。
 *
 * 从 src/akshare_provider.js 抽取，供 akshare 与 baostock 两个 provider 共用，
 * 保证同一份 K 线输入在两个源上产出逐位一致的指标值。
 *
 * 公式与字段契约见 catalog.js 的 technical 能力 description。
 * 指标为公开公式本地计算，非数据源直接提供，不保证与第三方终端逐位一致；
 * 筹码字段为成交量加权 + 半衰期衰减的近似代理，非真实筹码分布。
 */
const { ProviderError } = require("./provider");

/** technical 能力输出字段顺序（与 catalog.js 契约一致）。 */
const TECHNICAL_FIELDS = [
  "date", "close", "ma5", "ma10", "ma20", "ma60", "ema12", "ema26",
  "macd_dif", "macd_dea", "macd_hist", "kdj_k", "kdj_d", "kdj_j",
  "rsi6", "rsi12", "rsi24", "boll_upper", "boll_mid", "boll_lower",
  "bias6", "bias12", "bias24", "wr6", "wr10",
  "ma30", "ma120", "ma250", "ema50", "rsi2",
  "bbi", "psy", "psy_ma", "cci_14", "obv",
  "sar", "pdi", "mdi", "adx", "adxr", "ar", "br", "vr", "vr_ma",
  "trix", "trix_ma", "dpo", "dpo_ma", "ene", "ene_upper", "ene_lower",
  "dma_ddd", "dma_ama",
  "code",
  "chip_profit_rate", "chip_avg_cost", "chip_concentration_90", "chip_concentration_70",
];

/** 各字段单位，两个 provider 共用，避免漂移。 */
const TECHNICAL_UNITS = {
  close: "元", ma5: "元", ma10: "元", ma20: "元", ma30: "元", ma60: "元", ma120: "元", ma250: "元",
  ema12: "元", ema26: "元", ema50: "元", macd_dif: "元", macd_dea: "元", macd_hist: "元",
  kdj_k: "指数", kdj_d: "指数", kdj_j: "指数",
  rsi2: "%", rsi6: "%", rsi12: "%", rsi24: "%",
  boll_upper: "元", boll_mid: "元", boll_lower: "元",
  bias6: "%", bias12: "%", bias24: "%", wr6: "%", wr10: "%",
  bbi: "元", psy: "%", psy_ma: "%", cci_14: "指数", obv: "手",
  sar: "元", pdi: "%", mdi: "%", adx: "%", adxr: "%", ar: "%", br: "%", vr: "%", vr_ma: "%",
  trix: "%", trix_ma: "%", dpo: "元", dpo_ma: "元", ene: "元", ene_upper: "元", ene_lower: "元",
  dma_ddd: "元", dma_ama: "元",
  chip_profit_rate: "%", chip_avg_cost: "元", chip_concentration_90: "%", chip_concentration_70: "%",
};

/** 公式说明（公开公式，两个 provider 共用）。 */
const TECHNICAL_FORMULA = "MA(5,10,20,30,60,120,250); EMA(12,26,50); MACD(12,26,9); KDJ(9,3,3); RSI(2,6,12,24,Wilder); BOLL(20,2); BIAS(6,12,24); WR(6,10); BBI=(MA3+MA6+MA12+MA24)/4; PSY(12)/PSYMA(6); CCI(14); OBV; SAR(0.02,0.02,0.2); DMI(14,ADX/ADXR Wilder); AR(26)/BR(26); VR(26)/VRMA(6); TRIX(12)/TRIXMA(9); DPO(20,6); ENE(10,11: mid=MA10, upper=mid*1.11, lower=mid*0.89); DMA(DDD=MA10−MA50, AMA=MA(DDD,10))";

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round6(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 1e6) / 1e6;
}

function meanSlice(values, end, period) {
  if (!Number.isInteger(period) || period <= 0 || end < period - 1) return null;
  let sum = 0;
  for (let i = end - period + 1; i <= end; i += 1) sum += values[i];
  return sum / period;
}

function emaSeries(values, period) {
  const out = [];
  let prev = null;
  const k = 2 / (period + 1);
  for (let i = 0; i < values.length; i += 1) {
    if (prev === null) prev = values[i];
    else prev = values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function computeTechnicalRows(historyRows) {
  const data = [];
  for (const row of historyRows || []) {
    if (!row) continue;
    const date = String(row.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const close = num(row.close);
    const high = num(row.high);
    const low = num(row.low);
    const open = num(row.open);
    const volume = num(row.volume);
    if (close === null || high === null || low === null) continue;
    data.push({ date, close, high, low, open, volume });
  }
  if (data.length === 0) throw new ProviderError("NO_DATA", "技术指标底层 K 线为空");
  data.sort((a, b) => a.date.localeCompare(b.date));
  const closes = data.map((r) => r.close);
  const ma = {};
  for (const p of [5, 10, 20, 30, 50, 60, 120, 250]) ma[p] = data.map((_, i) => meanSlice(closes, i, p));
  const ma6 = data.map((_, i) => meanSlice(closes, i, 6));
  const ma12 = data.map((_, i) => meanSlice(closes, i, 12));
  const ma24 = data.map((_, i) => meanSlice(closes, i, 24));
  const ma3 = data.map((_, i) => meanSlice(closes, i, 3));
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const ema50 = emaSeries(closes, 50);
  const dif = data.map((_, i) => ema12[i] - ema26[i]);
  const dea = emaSeries(dif, 9);
  const macdHist = data.map((_, i) => (dif[i] - dea[i]) * 2);
  const kdjK = new Array(data.length).fill(null);
  const kdjD = new Array(data.length).fill(null);
  const kdjJ = new Array(data.length).fill(null);
  let prevK = 50;
  let prevD = 50;
  for (let i = 8; i < data.length; i += 1) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - 8; j <= i; j += 1) {
      if (data[j].high > hh) hh = data[j].high;
      if (data[j].low < ll) ll = data[j].low;
    }
    const rsv = hh === ll ? 50 : ((data[i].close - ll) / (hh - ll)) * 100;
    const k = (2 * prevK + rsv) / 3;
    const d = (2 * prevD + k) / 3;
    prevK = k;
    prevD = d;
    kdjK[i] = k;
    kdjD[i] = d;
    kdjJ[i] = 3 * k - 2 * d;
  }
  const rsi = {};
  for (const p of [2, 6, 12, 24]) {
    const out = new Array(data.length).fill(null);
    if (data.length > p) {
      let avgGain = 0;
      let avgLoss = 0;
      for (let j = 1; j <= p; j += 1) {
        const diff = closes[j] - closes[j - 1];
        avgGain += Math.max(diff, 0);
        avgLoss += Math.max(-diff, 0);
      }
      avgGain /= p;
      avgLoss /= p;
      out[p] = avgGain + avgLoss === 0 ? 50 : (100 * avgGain) / (avgGain + avgLoss);
      for (let i = p + 1; i < data.length; i += 1) {
        const diff = closes[i] - closes[i - 1];
        avgGain = (avgGain * (p - 1) + Math.max(diff, 0)) / p;
        avgLoss = (avgLoss * (p - 1) + Math.max(-diff, 0)) / p;
        out[i] = avgGain + avgLoss === 0 ? 50 : (100 * avgGain) / (avgGain + avgLoss);
      }
    }
    rsi[p] = out;
  }
  const bollUpper = new Array(data.length).fill(null);
  const bollMid = new Array(data.length).fill(null);
  const bollLower = new Array(data.length).fill(null);
  for (let i = 19; i < data.length; i += 1) {
    let sum = 0;
    for (let j = i - 19; j <= i; j += 1) sum += closes[j];
    const mid = sum / 20;
    let square = 0;
    for (let j = i - 19; j <= i; j += 1) {
      const d = closes[j] - mid;
      square += d * d;
    }
    const std = Math.sqrt(square / 20);
    bollMid[i] = mid;
    bollUpper[i] = mid + 2 * std;
    bollLower[i] = mid - 2 * std;
  }
  const biasOf = (maValues) => data.map((_, i) => (
    maValues[i] === null || maValues[i] === 0 ? null : ((closes[i] - maValues[i]) / maValues[i]) * 100
  ));
  const bias6 = biasOf(ma6);
  const bias12 = biasOf(ma12);
  const bias24 = biasOf(ma24);
  const wrSeries = (period) => {
    const out = new Array(data.length).fill(null);
    for (let i = period - 1; i < data.length; i += 1) {
      let hh = -Infinity;
      let ll = Infinity;
      for (let j = i - period + 1; j <= i; j += 1) {
        if (data[j].high > hh) hh = data[j].high;
        if (data[j].low < ll) ll = data[j].low;
      }
      out[i] = hh === ll ? 50 : ((hh - data[i].close) / (hh - ll)) * 100;
    }
    return out;
  };
  const wr6 = wrSeries(6);
  const wr10 = wrSeries(10);
  const bbi = data.map((_, i) => (
    ma3[i] === null || ma6[i] === null || ma12[i] === null || ma24[i] === null
      ? null : (ma3[i] + ma6[i] + ma12[i] + ma24[i]) / 4
  ));
  const psy = new Array(data.length).fill(null);
  for (let i = 11; i < data.length; i += 1) {
    let ups = 0;
    for (let j = i - 11; j <= i; j += 1) if (closes[j] > closes[j - 1]) ups += 1;
    psy[i] = (ups / 12) * 100;
  }
  const psyMa = data.map((_, i) => (
    i < 16 ? null : meanSlice(psy, i, 6)
  ));
  const cci14 = new Array(data.length).fill(null);
  for (let i = 13; i < data.length; i += 1) {
    let sum = 0;
    for (let j = i - 13; j <= i; j += 1) sum += (data[j].high + data[j].low + data[j].close) / 3;
    const mean = sum / 14;
    let dev = 0;
    for (let j = i - 13; j <= i; j += 1) dev += Math.abs((data[j].high + data[j].low + data[j].close) / 3 - mean);
    const md = dev / 14;
    cci14[i] = md === 0 ? null : (((data[i].high + data[i].low + data[i].close) / 3) - mean) / (0.015 * md);
  }
  const obv = new Array(data.length).fill(null);
  if (data.length > 0) {
    obv[0] = 0;
    for (let i = 1; i < data.length; i += 1) {
      const vol = data[i].volume === null ? 0 : data[i].volume;
      const step = data[i].close > data[i - 1].close ? vol : (data[i].close < data[i - 1].close ? -vol : 0);
      obv[i] = obv[i - 1] + step;
    }
  }
  const sar = new Array(data.length).fill(null);
  if (data.length > 1) {
    let up = data[1].close >= data[0].close;
    let af = 0.02;
    let ep = up ? Math.max(data[0].high, data[1].high) : Math.min(data[0].low, data[1].low);
    let s = up ? Math.min(data[0].low, data[1].low) : Math.max(data[0].high, data[1].high);
    sar[1] = s;
    for (let i = 2; i < data.length; i += 1) {
      s += af * (ep - s);
      if (up) {
        if (data[i].low < s) { up = false; s = ep; ep = data[i].low; af = 0.02; }
        else if (data[i].high > ep) { ep = data[i].high; af = Math.min(0.2, af + 0.02); }
      } else if (data[i].high > s) { up = true; s = ep; ep = data[i].high; af = 0.02; }
      else if (data[i].low < ep) { ep = data[i].low; af = Math.min(0.2, af + 0.02); }
      sar[i] = s;
    }
  }
  const dmiN = 14;
  const tr = new Array(data.length).fill(null);
  const pdm = new Array(data.length).fill(0);
  const mdm = new Array(data.length).fill(0);
  for (let i = 1; i < data.length; i += 1) {
    const pc = data[i - 1].close;
    tr[i] = Math.max(data[i].high - data[i].low, Math.abs(data[i].high - pc), Math.abs(data[i].low - pc));
    const upMove = data[i].high - data[i - 1].high;
    const downMove = data[i - 1].low - data[i].low;
    pdm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    mdm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }
  const pdiArr = new Array(data.length).fill(null);
  const mdiArr = new Array(data.length).fill(null);
  const dxArr = new Array(data.length).fill(null);
  const adxArr = new Array(data.length).fill(null);
  const adxrArr = new Array(data.length).fill(null);
  if (data.length > dmiN) {
    let sTr = 0; let sP = 0; let sM = 0;
    for (let j = 1; j <= dmiN; j += 1) { sTr += tr[j]; sP += pdm[j]; sM += mdm[j]; }
    for (let i = dmiN; i < data.length; i += 1) {
      if (i > dmiN) {
        sTr = sTr - sTr / dmiN + tr[i];
        sP = sP - sP / dmiN + pdm[i];
        sM = sM - sM / dmiN + mdm[i];
      }
      pdiArr[i] = sTr === 0 ? null : (100 * sP) / sTr;
      mdiArr[i] = sTr === 0 ? null : (100 * sM) / sTr;
      dxArr[i] = pdiArr[i] === null || pdiArr[i] + mdiArr[i] === 0 ? null : (100 * Math.abs(pdiArr[i] - mdiArr[i])) / (pdiArr[i] + mdiArr[i]);
    }
    const firstAdx = dmiN * 2 - 1;
    if (data.length > firstAdx) {
      let sum = 0; let count = 0;
      for (let j = dmiN; j <= firstAdx; j += 1) { if (dxArr[j] !== null) { sum += dxArr[j]; count += 1; } }
      adxArr[firstAdx] = count > 0 ? sum / count : null;
      for (let i = firstAdx + 1; i < data.length; i += 1) {
        adxArr[i] = adxArr[i - 1] === null || dxArr[i] === null ? adxArr[i - 1] : (adxArr[i - 1] * (dmiN - 1) + dxArr[i]) / dmiN;
        if (i - dmiN >= firstAdx && adxArr[i] !== null && adxArr[i - dmiN] !== null) adxrArr[i] = (adxArr[i] + adxArr[i - dmiN]) / 2;
      }
    }
  }
  const ar = new Array(data.length).fill(null);
  const br = new Array(data.length).fill(null);
  for (let i = 26; i < data.length; i += 1) {
    let arNum = 0; let arDen = 0; let brNum = 0; let brDen = 0;
    for (let j = i - 25; j <= i; j += 1) {
      if (data[j].open === null) { arNum = null; break; }
      arNum += data[j].high - data[j].open;
      arDen += data[j].open - data[j].low;
      brNum += Math.max(0, data[j].high - data[j - 1].close);
      brDen += Math.max(0, data[j - 1].close - data[j].low);
    }
    ar[i] = arNum === null || arDen === 0 ? null : (arNum / arDen) * 100;
    br[i] = brDen === 0 ? null : (brNum / brDen) * 100;
  }
  const vrArr = new Array(data.length).fill(null);
  for (let i = 26; i < data.length; i += 1) {
    let upVol = 0; let downVol = 0; let flatVol = 0;
    for (let j = i - 25; j <= i; j += 1) {
      const vol = data[j].volume === null ? 0 : data[j].volume;
      if (data[j].close > data[j - 1].close) upVol += vol;
      else if (data[j].close < data[j - 1].close) downVol += vol;
      else flatVol += vol;
    }
    const den = downVol + flatVol / 2;
    vrArr[i] = den === 0 ? null : ((upVol + flatVol / 2) / den) * 100;
  }
  const vrMa = data.map((_, i) => {
    if (i < 31) return null;
    let sum = 0;
    for (let j = i - 5; j <= i; j += 1) { if (vrArr[j] === null) return null; sum += vrArr[j]; }
    return sum / 6;
  });
  const ema12a = emaSeries(closes, 12);
  const ema12b = emaSeries(ema12a, 12);
  const ema12c = emaSeries(ema12b, 12);
  const trix = data.map((_, i) => (
    i > 0 && ema12c[i - 1] !== 0 ? ((ema12c[i] - ema12c[i - 1]) / ema12c[i - 1]) * 100 : null
  ));
  const trixMa = data.map((_, i) => {
    if (i < 9) return null;
    let sum = 0;
    for (let j = i - 8; j <= i; j += 1) { if (trix[j] === null) return null; sum += trix[j]; }
    return sum / 9;
  });
  const dpo = data.map((_, i) => {
    if (i < 30) return null;
    const m = ma[20][i - 11];
    return m === null ? null : closes[i] - m;
  });
  const dpoMa = data.map((_, i) => {
    if (i < 35) return null;
    let sum = 0;
    for (let j = i - 5; j <= i; j += 1) { if (dpo[j] === null) return null; sum += dpo[j]; }
    return sum / 6;
  });
  const eneMid = ma[10];
  const eneUpper = eneMid.map((v) => (v === null ? null : v * 1.11));
  const eneLower = eneMid.map((v) => (v === null ? null : v * 0.89));
  const dmaDdd = data.map((_, i) => (
    ma[10][i] === null || ma[50][i] === null ? null : ma[10][i] - ma[50][i]
  ));
  const dmaAma = data.map((_, i) => {
    if (i < 9) return null;
    let sum = 0;
    for (let j = i - 9; j <= i; j += 1) { if (dmaDdd[j] === null) return null; sum += dmaDdd[j]; }
    return sum / 10;
  });
  const chipProxy = data.map((row, i) => {
    const points = [];
    let total = 0;
    let costSum = 0;
    for (let j = 0; j <= i; j += 1) {
      const v = data[j].volume;
      if (v === null || v <= 0) continue;
      const p = (data[j].high + data[j].low + data[j].close) / 3;
      const w = v * Math.pow(0.5, (i - j) / 60);
      points.push([p, w]);
      total += w;
      costSum += p * w;
    }
    if (total <= 0) return { profit: null, avg: null, c90: null, c70: null };
    const avg = costSum / total;
    let profitW = 0;
    for (const [p, w] of points) if (p <= row.close) profitW += w;
    points.sort((a, b) => a[0] - b[0]);
    const percentile = (q) => {
      let acc = 0;
      for (const [p, w] of points) { acc += w; if (acc >= q * total) return p; }
      return points[points.length - 1][0];
    };
    const p95 = percentile(0.95);
    const p5 = percentile(0.05);
    const p85 = percentile(0.85);
    const p15 = percentile(0.15);
    return {
      profit: round6((profitW / total) * 100),
      avg: round6(avg),
      c90: round6(((p95 - p5) / avg) * 100),
      c70: round6(((p85 - p15) / avg) * 100),
    };
  });
  return data.map((r, i) => ({
    date: r.date,
    close: round6(r.close),
    ma5: round6(ma[5][i]),
    ma10: round6(ma[10][i]),
    ma20: round6(ma[20][i]),
    ma30: round6(ma[30][i]),
    ma60: round6(ma[60][i]),
    ma120: round6(ma[120][i]),
    ma250: round6(ma[250][i]),
    ema12: round6(ema12[i]),
    ema26: round6(ema26[i]),
    ema50: round6(ema50[i]),
    macd_dif: round6(dif[i]),
    macd_dea: round6(dea[i]),
    macd_hist: round6(macdHist[i]),
    kdj_k: round6(kdjK[i]),
    kdj_d: round6(kdjD[i]),
    kdj_j: round6(kdjJ[i]),
    rsi6: round6(rsi[6][i]),
    rsi2: round6(rsi[2][i]),
    rsi12: round6(rsi[12][i]),
    rsi24: round6(rsi[24][i]),
    boll_upper: round6(bollUpper[i]),
    boll_mid: round6(bollMid[i]),
    boll_lower: round6(bollLower[i]),
    bias6: round6(bias6[i]),
    bias12: round6(bias12[i]),
    bias24: round6(bias24[i]),
    wr6: round6(wr6[i]),
    wr10: round6(wr10[i]),
    bbi: round6(bbi[i]),
    psy: round6(psy[i]),
    psy_ma: round6(psyMa[i]),
    cci_14: round6(cci14[i]),
    obv: round6(obv[i]),
    sar: round6(sar[i]),
    pdi: round6(pdiArr[i]),
    mdi: round6(mdiArr[i]),
    adx: round6(adxArr[i]),
    adxr: round6(adxrArr[i]),
    ar: round6(ar[i]),
    br: round6(br[i]),
    vr: round6(vrArr[i]),
    vr_ma: round6(vrMa[i]),
    trix: round6(trix[i]),
    trix_ma: round6(trixMa[i]),
    dpo: round6(dpo[i]),
    dpo_ma: round6(dpoMa[i]),
    ene: round6(eneMid[i]),
    ene_upper: round6(eneUpper[i]),
    ene_lower: round6(eneLower[i]),
    dma_ddd: round6(dmaDdd[i]),
    dma_ama: round6(dmaAma[i]),
    chip_profit_rate: chipProxy[i].profit,
    chip_avg_cost: chipProxy[i].avg,
    chip_concentration_90: chipProxy[i].c90,
    chip_concentration_70: chipProxy[i].c70,
  }));
}

module.exports = { computeTechnicalRows, TECHNICAL_FIELDS, TECHNICAL_UNITS, TECHNICAL_FORMULA };
