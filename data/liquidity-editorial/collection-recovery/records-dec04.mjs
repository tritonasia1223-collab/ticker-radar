import fs from 'node:fs';
const root=new URL('../',import.meta.url),load=p=>JSON.parse(fs.readFileSync(new URL(p,root),'utf8')),save=(p,s)=>fs.writeFileSync(new URL(p,root),s);
const fmt=x=>Number.isFinite(x)?Number(x.toFixed(5)):'—';
for(const w of ['2026-11-25','2026-12-02']){
 const a=load(w+'/comparison.json'),d=load(w+'/draft-working.json'),p=load(w+'/inputs.json');
 const rows=[...a.context.map(x=>({...x,id:'context'})),...a.credit.flatMap(x=>x.lines.map(l=>({...l,id:x.id})))];
 let md=`# ${w} 전주 비교와 장기 맥락\n\n작성·조회 2026-12-04. 입력은 prepare 이후 변경하지 않음. 전주 AI 문안의 배포를 인간 승인으로 간주하지 않음.\n\n관측 기준일과 실제 발표일은 다름. 늦게 보충한 11/25편에는 현재 확보한 과거 관측·수정값이 포함됨. 당시에 전부 알 수 있었던 자료라고 주장하지 않음. H8은11/27 발표의11/18장부이며,12/2편도12/4 한국 오전 현재 같은 발표를 사용.\n\n## 모든 계열\n\n현재 API의 과거 주차 재조회가 소급 관측을 포함할 수 있어, 비교일 현재 값과 전주 고정본을 모두 기록. 아래 차이는 같은 최신 빈티지의 비교일 값 기준. 신규 발표/같은 관측 판정은 고정본과 대조.\n\n| 항목/계열 | 현재 관측일·값 | 비교일 값 | 전주 고정본 | 차이 | 분류 | 6개월/1년 전 |\n|---|---|---|---|---|---|---|\n`;
 for(const x of rows){let kind=!x.current?'결측':x.current.date!==x.previousFrozen?.date?'새 관측':x.current.value!==x.previousFrozen?.value?'같은 관측 수정':'동일 관측';md+=`| ${x.id}/${x.key}${x.group?' '+x.group:''} | ${x.current?.date??'—'} ${fmt(x.current?.value)} | ${fmt(x.previous?.value)} | ${x.previousFrozen?.date??'—'} ${fmt(x.previousFrozen?.value)} | ${fmt(x.delta)} | ${kind} | ${fmt(x.long[1]?.previous?.value)} / ${fmt(x.long[2]?.previous?.value)} |\n`;}
 md+='\n## H41 기간 비교(증감: 억 달러)\n\n|주|시작|순유동성|연준자산|TGA|전체역레포|준비금|현금|잔여부채|\n|---|---|---|---|---|---|---|---|---|\n';
 for(const x of a.fed)md+=`|${x.weeks}|${x.from}|${x.net}|${x.delta.total}|${x.delta.tga}|${x.delta.rrp}|${x.delta.reserves}|${x.delta.currency}|${x.delta.liabResidual}|\n`;
 md+='\n6개월·1년·2년은 월초·월말 및 단일 큰 주간의 기저효과를 분리하기 위해 선택. 현재 순유동성은1년전보다 높지만6개월·2년전보다 낮고, 준비금도1년전보다소폭높으나6개월·2년전보다낮음. 일방적 장기 증가/감소 단정 대신11월초 회복→말 감소 경로를 서술.\n\n';
 for(const x of a.roll)md+=`- ${x.weeks}주 창: 빠진 주간 ${x.removedWeek.from}~${x.removedWeek.to} 순유동성 ${x.removedWeek.net}; 들어온 주간 ${x.addedWeek.from}~${x.addedWeek.to} ${x.addedWeek.net}.\n`;
 md+='\n## 국채·입찰·현금\n\n'+JSON.stringify({debt:a.debt,dts:a.dts,auctions:a.auctions},null,2)+'\n';
 md+='\nDTS 총입금−총출금으로 TGA 검산. 국채 순현금조달은 Public Debt Cash Issues−Redemptions. 잔액 기반 국채 순증가에는 물가연동 원금 등 범위·시점 차이가 있어 동일시하지 않음.\n입찰 v2 복구: 경쟁 낙찰 비율은 dealer+direct+indirect 분모. 11/18의 동결 유효0건을 수요0으로 비교하지 않음. 과거재조회는 복구된 최신빈티지로비교. 장기채 같은 표본 재사용은 신규수요 신호 아님.\n\n## 관측·수정·결측 추가 확인\n\n';
 md+='- H8:11/4 과거수정과11/11·18 신규자료 구분. 최신 장부 내11/11→18 실제변화는 기업대출−10.8229bn,비은행+.8892bn,대형예금+120.9658bn,소형예금+2.7793bn,대형대출−1.1131bn,소형대출+7.8958bn. 전주동결과의차이를 한주의변화로쓰지않음.\n- BKLN 과거 수정가격이 배당조정으로 바뀜. 같은 현재 빈티지에서11/18→25약+.05%, 동결20.5→20.39를 하락으로쓰지않음. ETF 개별자산 기여는미확인.\n- SIFMA10월총발행139.83131→142.53131bn은수정이며신규월아님.11월228.87796bn은12/2공개. IG/HY빈계열을0으로해석하지않음.\n- GDP·산업생산·NFCI 과거수정은새기간실적과구분. BDC Q3 NAV/부실/PIK,보유주체Q2,SLOOS10월같은관측.\n';
 const cp=p.data.credit.indicators.find(i=>i.id==='cp_credit_spread');
 const raw=cp.rawRateLines;const dates=[...new Set(raw.flatMap(l=>l.points.filter(x=>x.date>p.previousAsOf&&x.date<=w).map(x=>x.date)))].sort();
 md+='- CP30일물 동시 관측: '+dates.map(date=>date+':'+raw.map(l=>l.key+'='+String(l.points.find(x=>x.date===date)?.value??'결측')).join(',')).join('; ')+'。11/26휴일과영업일누락구분. points 배열에서 빠진 날짜도 결측으로 기록.\n';
 md+='\n## 블록 결정\n\n'+d.blocks.map(b=>`- ${b.id}: ${b.decision} — ${b.reason}`).join('\n')+'\n';
 save(w+'/comparison.md',md);
 let research=`# ${w} 외부 조사\n\n조사일 2026-12-04. 내부동행을 원인으로 확정하지 않고 공개일/사건일을 분리. 후행 통계로 보충한 사실은 당시 관측 가능성을 주장하지 않음.\n\n## 질문\n\n1. TGA방향전환은 발행/재정현금수지 중 어디서 나왔나?\n2. SOFR 압력·레포 차입은 월말결제·중개여력과 연결되는가?\n3. CCC와HY변동을 전체신용경색으로읽어도 되는가?\n4. H8·CP 관측부재와 월별발행 수치는 어떤 의미인가?\n5. 입찰표가 비어 있던 것은 원자료 미발표인가 기존API연결 문제인가?\n\n## 확인 결과\n\n- 입찰은 자료 자체가 없었던 것이 아니라 기존 auctions_query 최신행/낙찰필드가 멈춘 문제. 공식 treasury_securities_auctions_v2와TreasuryDirect를대조해복구. 코드70524bb,36집중검사·738전체검사·타입·빌드통과,운영prepare성공.\n- Nov25 DTS 국채순현금602.32억−다른순지출289.79억=TGA312.53억증가. Dec2 국채1165.36억−954.35억=TGA211.01억증가(H41211.02억,반올림1백만차이).11/30 TGA+661.61억,12/1−896.55억. 일주일기말이중간의큰흐름을가림.\n- 11/30 월말 결제·대차대조표 제약은 Reuters외부보도로확인. NYFed/FRED 일별레포와H41 재확인. 다만11/25본문에11/30사건을앞당겨쓰지않음. 추가RMP0과기존원금재투자는구분.\n- PIMCO11/23은11/18까지Bloomberg자료로취약HY의실적/차환부담을설명. ICE지수변동의단독원인이나기여율로전용하지않음. 베이지북도11/16까지조사로비용압력과대출수요부진확인.\n- H8미국금요일발표이므로12/4한국오전은같은11/18관측정상. CP는거래통계추정으로공백을0/자금난으로단정불가. SIFMA12/2갱신확인,총발행으로등급별수요해석불가.\n\n## 출처\n\n`;
 for(const s of d.sources)research+=`- [${s.title}](${s.url}) — 공개 ${s.publishedAt??'날짜 미확인/정기통계'}, 사건 ${s.eventDate??'방법/장기배경'}, 열람 ${s.accessedAt??'전주기록'}. ${s.claim} ${s.reusedFrom??''}\n`;
 research+='\n## 미확인 가설\n\n'+d.blocks.filter(b=>b.researchUnresolved).map(b=>`- ${b.id}: ${b.researchUnresolved}`).join('\n')+'\n금리·신용가격의이번주모든변화를설명하는단일외부사건은확정하지못함. 출처없는추가인과를본문에넣지않음.\n';
 save(w+'/research.md',research);
}
