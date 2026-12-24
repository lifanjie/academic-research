const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider");

test("DSH enrichment joins exact symbols and keeps independent flow definitions", async () => {
  const raw = {
    a_share_spot: [{代码: "600519", 名称:"甲"}, {代码:"000001", 名称:"乙"}],
    a_share_spot_tx: [{code:"000001", zljlr:-1.25, turnover:50, hsl:0}, {code:"600519", zljlr:2, turnover:10, pe_ttm:20}],
    fund_flow_batch: [{code6:"600519", main_net:0, main_pct:null, super_large_net:-2}]
  };
  const p = new AKShareProvider({ bridge: async ({action}) => ({ok:true, rows:raw[action]}) });
  const {data} = await p.fetch("aShareSpot", {enrich:"dsh"});
  const a = data.rows.find(r=>r.code==="sh600519"), b = data.rows.find(r=>r.code==="sz000001");
  assert.deepEqual([a.pe_ttm,a.main_net,a.main_pct,a.super_large_net,a.flow_source],[20,0,null,-2,"eastmoney"]);
  assert.deepEqual([b.turnover_rate,b.main_net,b.main_pct,b.super_large_net,b.flow_source],[0,-12500,-2.5,null,"tencent"]);
  assert.deepEqual(data.supplements.fund_flow_batch,{count:1,rows:1});
});

test("future daily rows reject invalid contracts, deduplicate, exclude future days and retain zero volume", async () => {
  const p = new AKShareProvider({now:()=>Date.UTC(2026,11,23), bridge:async ({action})=>{
    assert.equal(action,"futures_daily");
    return {ok:true,rows:[{date:"2026-12-24",close:100},{date:"2026-12-23",close:82},{date:"2026-12-23",close:83,volume:0}]};
  }});
  for (const code of ["CL", "hf_CL,nf_AU0", "nf_../"]) await assert.rejects(p.fetch("futuresKline",{code}),{code:"INVALID_PARAM"});
  const {data} = await p.fetch("futuresKline",{code:"hf_CL"});
  assert.equal(data.rows.length,1);
  assert.deepEqual([data.rows[0].close,data.rows[0].volume],[83,0]);
});

test("lhb ranges are bounded and truncation is explicit", async () => {
  const p = new AKShareProvider({bridge:async ({params})=>{
    assert.deepEqual(params,{start_date:"20261201",end_date:"20261223"});
    return {ok:true,rows:["600519","000001"].map(代码=>({代码,上榜日:"2026-12-21"}))};
  }});
  const range={start_date:"2026-12-01",end_date:"2026-12-23"};
  const {data}=await p.fetch("lhb",{...range,limit:1});
  assert.equal(data.truncated,true);
  await assert.rejects(p.fetch("lhb",{...range,end_date:"2027-04-01"}),{code:"INVALID_PARAM"});
});

test("US indices support daily unadjusted bars only, with price units in points", async () => {
  const p = new AKShareProvider({bridge: async ({params})=>{
    assert.equal(params.count,9999);
    return {ok:true,rows:[{date:"2026-12-22",close:12}]};
  }});
  for (const symbol of [".DJI",".INX",".IXIC",".NDX"]) {
    const {data} = await p.fetch("usKline",{symbol,count:9999});
    assert.equal(data.units.price,"点");
    assert.equal(data.rows[0].symbol,symbol);
  }
  for (const args of [{symbol:".FOO"},{symbol:".DJI",adjust:"qfq"},{symbol:".INX",period:"monthly"}])
    await assert.rejects(p.fetch("usKline",args),{code:"INVALID_PARAM"});
});

test("mixed futures preserve settlement, trading date and partial market results", async () => {
  const calls = [];
  const p = new AKShareProvider({bridge:async ({action,params})=>{
    calls.push([action,params.symbols]);
    if(action==="futures_zh_treasury") return {ok:false,error:{code:"NO_DATA"}};
    return {ok:true,rows:[{code:action==="futures_zh_listing"?"nf_RB0":"hf_CL",
      price:3010,prev_settle:3000,exchange:"shfe",volume:0,hold:22,time:"21:03:04",date:"2026-12-24"}]};
  }});
  const {data}=await p.fetch("futuresSpot",{codes:"hf_CL,nf_RB0,nf_T0,nf_TL0,nf_RB0,hf_YM"});
  assert.deepEqual(calls,[["futures_zh_listing",["RB0"]],["futures_zh_treasury",["T0","TL0"]],["futures_foreign_sina",["CL","YM"]]]);
  assert.deepEqual(data.rows.map(r=>r.code),["hf_CL","nf_RB0"]);
  assert.deepEqual(data.missing,["nf_T0","nf_TL0","hf_YM"]);
  assert.equal(data.failures[0].code,"NO_DATA");
  assert.deepEqual([data.rows[1].date,data.rows[1].chg,data.rows[1].hold,data.rows[1].volume],["2026-12-24",10,22,0]);
  assert.deepEqual(Object.keys(data.rows[1]).sort(),data.fields.slice().sort());
});

test("全市场大宗交易保留逐笔记录、校验窗口、折溢率转百分数", async () => {
  const row = {交易日期:"2026-12-23",证券代码:"000560",折溢率:-0.05,成交价:19,成交额:190000};
  const p = new AKShareProvider({bridge:async ({params})=>{
    assert.equal(params.scope,"market");
    return {ok:true,rows:[row,row]};
  }});
  const q = {scope:"market",start_date:"2026-12-17",end_date:"2026-12-23"};
  const {data} = await p.fetch("blockTrade",q);
  assert.equal(data.truncated,false);
  assert.equal(data.count,2);
  assert.equal(data.rows[0].premium_discount,-5);
  await assert.rejects(p.fetch("blockTrade",{...q,start_date:"2026-12-16"}),{code:"INVALID_PARAM"});
});

test("全市场解禁保留同日同股多批次，转换流通占比并拒绝超长区间",async()=>{
  const row = {股票代码:"301383",解禁时间:"2027-04-22",实际解禁数量:25000,实际解禁市值:602000,占解禁前流通市值比例:0.001};
  const p = new AKShareProvider({bridge:async({params})=>{
    assert.deepEqual(params,{scope:"market",start_date:"20261123",end_date:"20270422"});
    return {ok:true,rows:[row,{...row,实际解禁数量:10000}]};
  }});
  const q = {scope:"market",start_date:"2026-11-23",end_date:"2027-04-22"};
  const {data} = await p.fetch("restrictedRelease",q);
  assert.equal(data.truncated,false);
  assert.equal(data.count,2);
  assert.equal(data.rows[0].actual_release_market_value,602000);
  assert.equal(data.rows[0].float_market_cap_ratio,0.1);
  await assert.rejects(p.fetch("restrictedRelease",{...q,start_date:"2026-09-01"}),{code:"INVALID_PARAM"});
});

test("回填接口按倒序提供 260 根不复权行情和最多 110 天日资金流",async()=>{
  const dates=Array.from({length:270},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
  const bridge=async({action,params})=>{
    if(action==="fund_flow_individual") return {ok:true,rows:dates.map(date=>({日期:date,"主力净流入-净额":0}))};
    assert.equal(params.adjust,"");
    return {ok:true,rows:dates.map(date=>({date,volume:500,amount:12000}))};
  };
  for(const Provider of [AKShareProvider, require("../src/akshare_provider").AKShareSinaProvider]){
    const {data}=await new Provider({bridge}).fetch("quote",{code:"sh600519",limit:300});
    assert.equal(data.adj,"none");
    assert.equal(data.rows.length,260);
    assert.equal(data.rows[0].date,dates.at(-1));
    assert.equal(data.rows[0].volume,5);
    assert.equal(data.rows[0].amount,12000);
  }
  const {data}=await new AKShareProvider({bridge}).fetch("fundFlow",{code:"sh600519",limit:120});
  assert.equal(data.rows.length,110);
  assert.equal(data.rows[0].main_net,0);
});

test("机构调研对象按事件去重聚合，缺失机构名称保留空值并可限制条数",async()=>{
  const raw=[
    {代码:"000088",名称:"盐田港",调研机构:"财信证券",机构类型:"证券公司",接待方式:"线下交流会",接待地点:"海港大厦18楼会议室",调研日期:"2026-12-23",公告日期:"2026-12-24"},
    {代码:"000088",名称:"盐田港",调研机构:"财信证券",机构类型:"证券公司",接待方式:"线下交流会",接待地点:"海港大厦18楼会议室",调研日期:"2026-12-23",公告日期:"2026-12-24"},
    {代码:"000088",名称:"盐田港",调研机构:"天辰元信",机构类型:null,接待方式:"线下交流会",接待地点:"海港大厦18楼会议室",调研日期:"2026-12-23",公告日期:"2026-12-24"},
    {代码:"000813",名称:"德展健康",调研机构:null,机构类型:null,接待方式:"特定对象调研",接待地点:"北京",调研日期:"2026-12-16",公告日期:"2026-12-17"},
  ];
  const calls=[];
  const p=new AKShareProvider({bridge:async ({action,params})=>{
    calls.push([action,params.date]);
    return {ok:true,rows:raw};
  }});
  const one=(await p.fetch("institutionalResearchObjects",{date:"2026-12-15",limit:1})).data;
  assert.deepEqual(calls[0],["institutional_research_detail","20261215"]);
  assert.equal(one.raw_count,4);
  assert.equal(one.count,1);
  assert.deepEqual(Object.keys(one.rows[0]).sort(),one.fields.slice().sort());
  assert.deepEqual(
    [one.rows[0].code,one.rows[0].reception_object,one.rows[0].institution_count,one.rows[0].institution_types,one.rows[0].research_date,one.rows[0].announcement_date],
    ["sz000088","财信证券、天辰元信",2,"证券公司","2026-12-23","2026-12-24"]
  );
  const all=(await p.fetch("institutionalResearchObjects",{date:"20261215"})).data;
  assert.deepEqual(all.rows.map(r=>r.code),["sz000088","sz000813"]);
  assert.deepEqual([all.rows[1].reception_object,all.rows[1].institution_count,all.rows[1].institution_types],[null,0,null]);
  await assert.rejects(p.fetch("institutionalResearchObjects",{date:"2026/12/15"}),{code:"INVALID_PARAM"});
});
