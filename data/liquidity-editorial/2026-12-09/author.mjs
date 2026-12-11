import fs from 'node:fs';
const dir=new URL('./',import.meta.url),read=p=>JSON.parse(fs.readFileSync(new URL(p,dir),'utf8'));
const d=read('draft-template.json'),prior=read('../2026-12-02/revision-001.json');
const refs=[
 ['h41','https://www.federalreserve.gov/releases/h41/20261210/','12월10일 H.4.1','2026-12-10','2026-12-09','수요일 잔액과 주평균을 구분. TGA·준비금·레포 잔액을 공식 표와 대조.'],
 ['dts','https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/','재무부 일일 현금수지','2026-12-10','2026-12-03~2026-12-09','총입금 673281−총출금794920=−121639백만 달러. 현금 국채조달−50798, 나머지현금수지−70841. H41과1백만 차이.'],
 ['fomc','https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm','12월 FOMC 성명','2026-12-09','2026-12-09','목표범위25bp 인상해4~4.25%. 물가와 경제활동 판단.'],
 ['implementation','https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a1.htm','12월 FOMC 실행지침','2026-12-09','2026-12-10','IORB4.15%, SRF4.25%는12/10효력. 12/9스프레드에 새IORB를 소급 적용하지 않음.'],
 ['rmp','https://www.newyorkfed.org/markets/domestic-market-operations/monetary-policy-implementation/treasury-securities/treasury-securities-operational-details','NYFed 국채매입 일정','2026-11-13','2026-11-16~2026-12-11','이 기간 재투자140억 달러, 추가 준비금관리매입0. 재투자와 순유동성 급증을 구분.'],
 ['repo','https://fred.stlouisfed.org/series/RPTTLD','NYFed 일별 레포 거래','2026-12-10','2026-12-04~2026-12-09','12/4 .001,12/7 .008,12/8 .106,12/9 .009십억 달러. H41전체레포는외국공식계정 포함 .012십억.'],
 ['cp','https://www.federalreserve.gov/releases/cp/rates.htm','연준 CP 일일금리','2026-12-10','2026-12-03~2026-12-09','AA30일물12/4·12/9 n.a.는 추정에 충분한 거래자료 부재. 공통일12/3·7·8. 90일물 사용하지 않음.'],
 ['ice','https://fred.stlouisfed.org/series/BAMLH0A0HYM2','ICE/FRED 회사채 위험프리미엄','2026-12-10','2026-12-09','공식12/9 HY3.65가 기존캐시에서 누락됨을 발견해 신용수집 1회 복구. HY·CCC 재확대 확인. 개별사건 기여율 미확인.'],
 ['h8','https://www.federalreserve.gov/releases/h8/20261204/','12월4일 H.8','2026-12-04','2026-11-25','새11/25 장부와 과거11/18수정치를 구분. 다음 발표는12/11미국오후.'],
 ['z1','https://www.federalreserve.gov/releases/z1/','금융계정 분기자료','2026-12-10','2026-09-30','12/10새공개는12/9기준일 이후. 화면2분기와 실제미발표를 혼동하지 않음.'],
 ['auctions','https://fiscaldata.treasury.gov/datasets/treasury-securities-auctions-data/treasury-securities-auctions-data','재무부 입찰 통계',null,'2026-11-12~2026-12-09','36건의 경쟁입찰 금액분모 검산. 장기채 표본은 전주와 같고 중기채 표본 교체.'],
];
d.sources=refs.map(([id,url,title,publishedAt,eventDate,claim])=>({id,url,title,claim,accessedAt:'2026-12-11',...(publishedAt?{publishedAt}:{}),eventDate}));
function write(id,reason,paragraphs,sourceIds=[],materialChange=false,extra={}){Object.assign(d.blocks.find(b=>b.id===id),{decision:'write',reason,paragraphs,sourceIds,materialChange,...extra});}
function omit(id,reason){Object.assign(d.blocks.find(b=>b.id===id),{decision:'omit',reason,paragraphs:[]});}
function carry(id,reason,note){const p=prior.blocks.find(b=>b.id===id);Object.assign(d.blocks.find(b=>b.id===id),{...p,decision:'carry',reason,unchangedNote:true,note:note??'새 관측이 없어 지난주 해석을 유지합니다.',materialChange:false});}
write('overview','TGA 방출로 순유동성·지준 급증. 정책인상과 총량을 분리',[
 '이번 주 순유동성은 약 1,312억 달러 늘며 앞선 2주 감소분을 되돌렸습니다. 대부분은 TGA에서 약 1,216억 달러가 빠져나온 영향입니다. 재무부가 국채를 순상환하고 지출을 이어가면서, 정부 계정에 있던 현금이 민간으로 돌아왔습니다.',
 '자금시장도 월말 압박에서 벗어났지만, 연준은 12월 9일 기준금리를 다시 올렸습니다. 회사채 위험 프리미엄도 재차 벌어졌습니다. 이번 현금 공급을 통화정책 완화나 취약 기업의 차환 여건 개선으로 한꺼번에 읽기는 어렵습니다.'
],['h41','dts','fomc','ice'],true);
omit('amount','10월 M2 동일 관측. 총량과 준비금 설명 반복 생략');
write('source','주간 TGA와 롤링·6개월·2년 경로를 분리',[
 '최근 4주 순유동성은 다시 증가로 돌아섰습니다. 지난주와 달리 이번에는 약 1,312억 달러의 실제 주간 증가가 들어왔고, 그보다 작은 11월 중순의 증가분이 비교에서 빠졌습니다. 단순히 비교 기간만 바뀐 결과는 아닙니다.',
 '다만 넉 달 가까이 계속 돈이 풀렸다는 뜻도 아닙니다. 한 분기 증가는 약 430억 달러에 그치고, 반년 전보다도 아직 소폭 적습니다. 가을 이후 TGA에 현금이 쌓였다가 월초 지출·상환으로 풀리는 등락이 큰 흐름입니다. 이번 증가는 연준의 추가 RMP 재개로 생긴 것이 아닙니다.'
],['h41','dts','rmp'],true);
write('destination','지준 3조 회복과 반년 미회복을 함께 표시',[
 '준비금은 약 1,317억 달러 늘어 3조 달러를 다시 웃돌았습니다. 순유동성 증가가 준비금 회복으로도 거의 그대로 이어져, 월말의 현금 부족 부담이 줄어든 모습입니다.',
 '그러나 반년 전보다 약 685억 달러, 2년 전보다 약 2,309억 달러 적습니다. 이번 회복으로 최근의 감소분을 되돌린 것과, 더 긴 기간의 준비금 여유가 충분히 회복된 것은 구분할 필요가 있습니다.'
],['h41'],true);
write('issuance','순상환·현금조달·기타지출을 DTS로 분리',[
 '이번 주 국채는 약 454억 달러 순감소했습니다. 단기채와 중장기채 등이 모두 순상환으로 바뀌었습니다. 지난주의 대규모 월말 순발행과는 반대 방향입니다.',
 '재무부 현금수지로 보면 국채 발행보다 상환에 나간 돈이 약 508억 달러 많았고, 그 밖의 입출금에서도 약 708억 달러가 순유출됐습니다. 둘이 합쳐 TGA 감소를 설명합니다. 최근 4주에는 여전히 국채 잔액이 늘어 있어, 한 주의 상환을 발행정책 전체의 전환으로 보지는 않습니다.'
],['dts','h41'],true);
write('auctions','중기채 구성 변화와 장기채 동일 표본을 구분',[
 '최근 4주 중기채 입찰에서는 간접입찰 비중이 약 55.5%에서 60.2%로 높아지고, 딜러 몫은 약 9.5%에서 8.4%로 낮아졌습니다. 딜러가 물량을 더 많이 떠안는 방향은 아닙니다.',
 '다만 이번 주 새 입찰이 들어오면서 구성도 바뀌었습니다. 같은 채권의 수요가 그만큼 강해졌다는 뜻은 아닙니다. 장기채 비율은 전주와 같은데, 이쪽은 새 장기채 입찰 없이 같은 표본을 비교한 결과입니다.'
],['auctions']);
carry('ownership','12/9 기준 화면의 2분기 보유 통계 유지. 12/10 Z1 새공개를 미발표로 오기하지 않음','12월 9일 기준으로는 같은 2분기 보유 통계를 사용합니다. 3분기 금융계정은 기준일 다음 날인 12월 10일 공개됐습니다.');
write('rateContext','새 FOMC 결정과 다음날 IORB 시행을 명확히 구분',[
 '연준은 12월 9일 기준금리를 25bp 올려 목표범위를 4.00~4.25%로 정했습니다. 9월 인상 뒤 다시 조달금리의 기준을 높인 것입니다. 물가가 여전히 높고 경제활동도 강하다는 판단을 내놨습니다.',
 '새 IORB 4.15%는 12월 10일부터 적용됩니다. 따라서 아래 12월 9일까지의 SOFR-IORB 비교는 기존 IORB 3.90%를 기준으로 읽어야 합니다. 발표일과 실제 적용일을 섞으면 스프레드가 갑자기 달라진 것처럼 보일 수 있습니다.'
],['fomc','implementation'],true);
write('spread','월말 압박 완화는 지준·일별레포와 교차확인',[
 'SOFR-IORB는 지난주 +9bp에서 이번 주 +1bp로 좁아졌습니다. 12월 3일 +3bp를 거쳐 이후에는 +1bp를 유지해, 월말에 급해졌던 단기 현금 조달이 상당 부분 진정됐습니다.',
 '같은 기간 TGA가 줄고 준비금이 늘었으며, 연준 레포 이용도 거의 사라졌습니다. 총량과 실제 조달 신호가 함께 나아진 것입니다. 다만 이 자료는 12월 10일 금리 인상 적용 전까지의 모습이므로, 새 기준금리 아래의 결과까지 보여주지는 않습니다.'
],['h41','dts','repo','implementation'],true,{researchUnresolved:'TGA 방출과 월말 중개제약 해소의 개별 기여율은 분리 불가. 동행과 시점을 근거로 부담 완화까지만 해석.'});
omit('nfci','새 관측 −.422. 전주 과거수정 −.423 대비 .001상승으로 별도 설명가치 작음');
write('facilities','레포 수요일·주평균과 일별거래를 구분',[
 '연준 레포 이용은 이번 주 다시 사실상 비었습니다. 12월 9일 전체 잔액은 약 1,200만 달러로, 월말 수백억 달러가 몰렸던 때와 차이가 큽니다. 일별 거래에서도 같은 축소가 확인됩니다.',
 '할인창구 이용액도 약 91억 달러에서 89억 달러로 줄었습니다. 준비금 회복과 창구 차입 감소가 함께 나타났습니다. 그렇다고 창구 수요 자체가 사라진 것은 아니며, 이번 잔액은 준비금의 약 0.29%입니다.'
],['h41','repo'],true);
write('h8_ci_loans','새11/25 장부. frozen과 최신11/18수정 차이를 주간변화로 오인하지 않음',[
 '새로 반영된 11월 25일 은행 장부에서 기업대출은 다시 늘었습니다. 잔액은 약 3.02조 달러로 1년 전보다 약 12% 많습니다. 한 주의 등락을 넘어 은행 기업대출 잔액이 커지는 흐름은 이어집니다.',
 '다만 대출 잔액 증가와 기업의 신규 투자 수요는 같은 뜻이 아닙니다. 10월 대출 설문에서 기업대출 수요가 약했다는 판단을 뒤집는 자료는 아직 없으므로, 기존 차입의 누적과 새 수요를 나누어 봅니다.'
],['h8']);
write('h8_loans_to_nondepository','주간소폭감소와 장기확대 구분',[
 '비은행 금융회사 대출은 새 장부에서 소폭 줄었습니다. 다만 1년 전보다 약 19% 많은 수준으로, 기업 직접대출보다 빠르게 확대된 구조가 바뀐 것은 아닙니다. 은행과 비은행 사이의 자금 연결이 커졌다는 판단은 유지됩니다.'
],['h8']);
omit('sloos_ci_standards','같은10월 설문. H8 해설에서 필요한 부분만 연결');
omit('sloos_ci_demand','같은10월 설문. 새수요 개선을 만들어내지 않음');
write('h8_large_vs_small_banks','예금 소폭 엇갈림과 연간 대형우위',[
 '대형은행 예금은 소폭 줄고 소형은행 예금은 소폭 늘었습니다. 소형은행에서 예금이 한꺼번에 빠져나가는 모습은 여전히 아닙니다. 반년과 1년으로 넓히면 예금·대출 모두 대형은행의 증가 속도가 더 빠르다는 구도도 유지됩니다.'
],['h8']);
carry('corporate_bond_issuance','동일11월 월간발행. 새12월 통계처럼 서술하지 않음');
write('bond-dashboard','HY/CCC OAS 재확대. FOMC 단일원인단정 없이 장기 차환부담',[
 '지난주 줄었던 회사채 위험 프리미엄이 이번 주에는 다시 벌어졌습니다. HY의 OAS는 17bp, CCC는 23bp 높아졌습니다. IG 금리는 8bp 내렸지만 CCC 금리는 14bp 올라, 등급별 조달 여건의 차이가 다시 드러났습니다.',
 'CCC의 시장금리는 약 18.4%로, 반년 전보다 약 4.7%p 높습니다. 기존 부채의 이자가 당장 전부 바뀌지는 않지만, 만기가 돌아와 다시 빌려야 하는 기업에는 높은 비용이 남습니다. 연준의 추가 인상도 이 차환 부담을 덜어주는 방향은 아닙니다.'
],['ice','fomc'],true,{researchUnresolved:'12/9 FOMC와 등급별 지수 변동의 일별·기업별 기여율은 미확인. OAS와 국채 요인 변화가 동시에 존재하므로 인상만으로 이번주 상승을 설명하지 않음.'});
write('leveraged_loans','작은주간변화. 수정가격 장기경로 확인',[
 '레버리지론 ETF는 이번 주에도 큰 움직임이 없습니다. BKLN은 소폭 오르고 SRLN은 조금 내려, 회사채 위험 프리미엄 확대가 같은 크기의 대출 가격 하락으로 이어지지는 않았습니다.',
 '최근 석 달에는 두 ETF 모두 수정가격 기준으로 소폭 상승했지만, BKLN의 회복 폭이 더 큽니다. 취약 회사채의 차환 부담과 대출시장 전체 가격을 같은 움직임으로 묶기보다, 차주 구성과 금리 구조의 차이를 함께 보는 편이 낫습니다.'
],[],false,{researchUnresolved:'두 ETF 개별 보유자산·분배금의 주간 기여율 미확인. 동일 빈티지 수정가격 경로까지만 해석.'});
write('cp-dashboard','30일물 공통일과 실제 결측을 구분',[
 '30일물 CP의 등급 간 금리차는 12월 8일 27bp로, 지난주 26bp와 거의 같습니다. CCC 회사채의 위험 프리미엄이 다시 벌어진 것과 비교하면, 상대적으로 신용도가 높은 단기 발행시장에는 같은 강도의 악화가 보이지 않습니다.',
 '이번 주 5영업일 중 AA 30일물은 12월 4일과 9일에 관측이 없습니다. 두 등급을 같은 날짜로 비교할 수 있는 날은 3일입니다. 연준은 해당 금리를 계산할 만큼 거래자료가 충분하지 않았다고 설명하므로, 공백을 전일값으로 채우거나 곧바로 시장 경색으로 단정하지 않습니다.'
],['cp']);
write('bdc_price_to_nav','세회사 동반 하락. 같은Q3NAV와 평가손실 구분',[
 '이번 주에는 BDC 세 회사가 모두 내려갔습니다. P/NAV는 ARCC 약 0.96배, OBDC 0.73배, FSK 0.60배로, 지난주의 일부 반등이 이어지지 못했습니다.',
 '세 회사 모두 같은 3분기 NAV를 사용하므로 이번 하락은 주가 쪽 변화입니다. 유동성 총량이 늘어도 비상장 차주의 회수 가능성에 대한 시장 평가까지 함께 좋아지는 것은 아닙니다. 장부가 실제로 더 나빠졌는지는 다음 분기 공시로 따로 확인해야 합니다.'
],['ice'],true,{researchUnresolved:'회사별 뉴스·수급이 주간 주가하락에 기여한 비율은 미확인. 공통 차환비용 배경과 관측된 할인 확대를 구분.'});
carry('bdc_credit_quality','같은3분기 공시. 주가하락을 새로운 장부악화로 쓰지 않음');
for(const id of new Set(d.blocks.flatMap(b=>b.sourceIds??[]))){if(!d.sources.some(s=>s.id===id)){const s=prior.sources.find(s=>s.id===id);if(!s)throw Error('Unknown source '+id);d.sources.push({...s,reusedFrom:'2026-12-02 동일 관측 해설의 조사 기록'});}}
fs.writeFileSync(new URL('draft-working.json',dir),JSON.stringify(d,null,2)+'\n');
console.log('Authored',d.blocks.length,'blocks');
