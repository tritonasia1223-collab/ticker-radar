# 2026-12-02 외부 조사

조사일 2026-12-04. 내부동행을 원인으로 확정하지 않고 공개일/사건일을 분리. 후행 통계로 보충한 사실은 당시 관측 가능성을 주장하지 않음.

## 질문

1. TGA방향전환은 발행/재정현금수지 중 어디서 나왔나?
2. SOFR 압력·레포 차입은 월말결제·중개여력과 연결되는가?
3. CCC와HY변동을 전체신용경색으로읽어도 되는가?
4. H8·CP 관측부재와 월별발행 수치는 어떤 의미인가?
5. 입찰표가 비어 있던 것은 원자료 미발표인가 기존API연결 문제인가?

## 확인 결과

- 입찰은 자료 자체가 없었던 것이 아니라 기존 auctions_query 최신행/낙찰필드가 멈춘 문제. 공식 treasury_securities_auctions_v2와TreasuryDirect를대조해복구. 코드70524bb,36집중검사·738전체검사·타입·빌드통과,운영prepare성공.
- Nov25 DTS 국채순현금602.32억−다른순지출289.79억=TGA312.53억증가. Dec2 국채1165.36억−954.35억=TGA211.01억증가(H41211.02억,반올림1백만차이).11/30 TGA+661.61억,12/1−896.55억. 일주일기말이중간의큰흐름을가림.
- 11/30 월말 결제·대차대조표 제약은 Reuters외부보도로확인. NYFed/FRED 일별레포와H41 재확인. 다만11/25본문에11/30사건을앞당겨쓰지않음. 추가RMP0과기존원금재투자는구분.
- PIMCO11/23은11/18까지Bloomberg자료로취약HY의실적/차환부담을설명. ICE지수변동의단독원인이나기여율로전용하지않음. 베이지북도11/16까지조사로비용압력과대출수요부진확인.
- H8미국금요일발표이므로12/4한국오전은같은11/18관측정상. CP는거래통계추정으로공백을0/자금난으로단정불가. SIFMA12/2갱신확인,총발행으로등급별수요해석불가.

## 출처

- [DTS 일일 현금 수지](https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/) — 공개 날짜 미확인/정기통계, 사건 2026-11-19~2026-12-02, 열람 2026-12-04. 공개 원자료 11/19~12/2를 별도 저장. 현금 국채 조달과 기타 수입·지출을 분리해 TGA 증감 검산. 일별 반올림으로 H41과 백만 달러 단위 차이가 있음.
- [NYFed 국채 매입 계획](https://www.newyorkfed.org/markets/domestic-market-operations/monetary-policy-implementation/treasury-securities/treasury-securities-operational-details) — 공개 2026-11-13, 사건 2026-11-16~2026-12-11, 열람 2026-12-04. 11/16~12/11 재투자140억 달러, 추가 RMP0. 기존 증권 원금 재투자와 신규 공급을 구분.
- [재무부 입찰 자료 v2](https://fiscaldata.treasury.gov/datasets/treasury-securities-auctions-data/treasury-securities-auctions-data) — 공개 날짜 미확인/정기통계, 사건 2026-10~12, 열람 2026-12-04. 경쟁입찰 종료일·발행일 기준과 낙찰 배분 금액 확인. 이전 API의 최신 행/필드 누락을 v2로 복구. 비교 가능한 구간 금액 대조. 통계 복구를 수요 증가로 해석하지 않음.
- [11월27일 H.8](https://www.federalreserve.gov/releases/h8/current/) — 공개 2026-11-27, 사건 2026-11-18, 열람 2026-12-04. 최신 장부 관측11/18. 11/4 과거치 수정과 11/11·18 새 관측을 구분. 12/4 한국 오전에는 다음 금요일 미국 오후 발표 전.
- [11월 베이지북](https://www.federalreserve.gov/monetarypolicy/beigebook202611-summary.htm) — 공개 2026-11-25, 사건 2026-11-16 이전, 열람 2026-12-04. 11/16까지 조사에서 대출 수요 부진, 비용 상승과 가격 전가 제약을 확인. 지수 주간 움직임의 기여율 증거는 아님.
- [PIMCO 신용 등급별 차별화 분석](https://www.pimco.com/ch/en/insights/the-credit-market-lens-making-sense-of-diverging-signals-in-investment-grade-and-high-yield-credit) — 공개 2026-11-23, 사건 2026-11-18 이전, 열람 2026-12-04. 11/18까지 Bloomberg 자료로 HY 취약 업종·재차입 위험, IG의 AI 투자 관련 발행 부담을 구분. ICE 지수와 동일 지수 아님.
- [연준 CP 통계 작성 방법](https://www.federalreserve.gov/releases/cp/about.htm) — 공개 날짜 미확인/정기통계, 사건 방법/장기배경, 열람 2026-12-04. CP 금리는 거래자료의 만기별 추정값. 관측 누락을 거래0 또는 자금 경색 확정으로 읽지 않음.
- [SIFMA 월별 발행 통계](https://www.sifma.org/research/statistics/us-fixed-income-securities-statistics) — 공개 2026-12-02, 사건 2026-11, 열람 2026-12-04. 12/2 갱신. 공개 엑셀로 수집한 전체 회사채 총발행, 등급별 결측을 전체로 대체하지 않음.
- [NYFed 일별 레포 거래액(FRED)](https://fred.stlouisfed.org/series/RPTTLD) — 공개 날짜 미확인/정기통계, 사건 2026-11-27~2026-12-02, 열람 2026-12-04. 11/27 231.50억,11/30 416.68억,12/1 340.10억,12/2 26.04억. 일별 거래액의 합과 수요일 잔액을 혼동하지 않음.
- [Reuters 월말 자금시장 보도](https://www.investing.com/news/economy-news/us-banks-tap-fed-repo-facility-for-65-billion-as-monthend-funding-pressure-weighs-5057074) — 공개 2026-11-30, 사건 2026-11-27~30, 열람 2026-12-04. 11/30 국채 결제·월말 중개기관 대차대조표 조정이 자금 수요 배경. 다음날 완화 예상은 전망이므로 실제12/1·2와 구분.
- [재무부 11월 차환 계획](https://home.treasury.gov/news/press-releases/sb0678) — 공개 2026-11-04, 사건 2026-11~2027-01, 열람 2026-12-04. 정례 발행 계획 및 12월 세입에 따른 단기채 조정 계획. 주간 순증가를 장기 발행정책 전환으로 단정하지 않음.
- [12월3일 H.4.1](https://www.federalreserve.gov/releases/h41/Current/) — 공개 2026-12-03, 사건 2026-12-02, 열람 2026-12-04. 수요일 잔액과 주평균을 구분. 순유동성·준비금·통화·잔여부채 회계 검산.
- [10월 FOMC 의사록](https://www.federalreserve.gov/monetarypolicy/fomcminutes20261028.htm) — 공개 2026-11-18, 사건 2026-10-27~28, 열람 2026-11-20. 11/18 공개. 10월 회의 참가자 대다수 추가인상 필요성을 예상. 당시 자금시장과 충분한 준비금 평가를 이번 주 관측으로 오인하지 않음. 전주 출처. 이번 실행에서 별도 재열람을 주장하지 않음.
- [10월 SLOOS](https://www.federalreserve.gov/data/sloos/sloos-202610.htm) — 공개 2026-11-02, 사건 2026-07~09; 응답 마감 10/05, 열람 2026-11-13. 기업 대출 수요 약화, 투자 감소와 자금 조달처 이동을 응답 이유로 제시. 비은행 대출 수요·심사는 다른 방향. 전주 출처. 이번 실행에서 별도 재열람을 주장하지 않음.
- [OBDC 3분기 실적](https://www.blueowlcapitalcorporation.com/investors/news-events/press-releases/detail/96/blue-owl-capital-corporation-announces-september-30-2026) — 공개 2026-11-04, 사건 2026-09-30, 열람 2026-11-13. NAV14.32, 부실원가2.9%, PIK와 총투자수익 분기 실적. 전주 출처. 이번 실행에서 별도 재열람을 주장하지 않음.
- [FSK 3분기 실적](https://fskkrcapitalcorp.gcs-web.com/static-files/55182db1-2f95-4947-a184-dfe6e163bf73) — 공개 2026-11-05, 사건 2026-09-30, 열람 2026-11-13. 11/5 공개: 부실 원가6.4%, NAV18.28, PIK46/294. 11/4 주가 반응 원인으로 사용하지 않음. 전주 출처. 이번 실행에서 별도 재열람을 주장하지 않음.
- [ARCC 3분기 10-Q](https://www.sec.gov/Archives/edgar/data/1287750/000162828026067383/arcc-20260930.htm) — 공개 2026-10-27, 사건 2026-09-30, 열람 2026-11-13. 분기 PIK 이자·배당125백만/투자수익763백만=16.38%. 부실 대출 비율과 다른 분모. 전주 출처. 이번 실행에서 별도 재열람을 주장하지 않음.

## 미확인 가설

- spread: 월말결제와중개제약은외부확인. 각요인기여율·기관별부담은미확인.
- corporate_bond_issuance: 등급별발행내역부재로증가분의IG/HY기여도는미확인.
- bond-dashboard: 기간내가격반전은확인했으나ICE발행사별기여와특정뉴스인과는미확인.외부자료는구조적배경.
- leveraged_loans: ETF보유자산별가격기여미확인.구성·운용차이를원인확정하지않고비교필요사항으로제시.
- cp-dashboard: 거래별표본·발행사구성없어단기상승원인의정량기여미확인.공백을거래0으로보지않음.
- bdc_price_to_nav: 개별주가원인확정못함.동일분모와분화된가격만판단.
금리·신용가격의이번주모든변화를설명하는단일외부사건은확정하지못함. 출처없는추가인과를본문에넣지않음.
