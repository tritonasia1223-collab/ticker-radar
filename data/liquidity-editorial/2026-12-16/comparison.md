# 2026-12-16 관측 비교

전주 고정본과 비교한 변화이며, 현재 원자료가 보여주는 전주 수정치도 분리했다. 은행 자료가 여러 관측주를 건너뛰면 한 주 증가로 부르지 않는다. 4주·13주·6개월·1년·2년의 상세 수준과 경로는 comparison-full.json에 보존했다. 준비 검사를 모든 개별 지표의 최신성 확인으로 간주하지 않는다.

단위: H.4.1 아래 증감은 억 달러. 신용/은행/금리는 원시 계열 단위(은행은 십억 달러, 금리는 % 또는 %p, ETF는 수정가격).

## 총량과 기간 효과

{
  "fed": [
    {
      "weeks": 1,
      "date": "2026-12-09",
      "net": -1043.83,
      "delta": {
        "total": 65.72,
        "treast": 43.49,
        "mbs": -1.88,
        "agency": 0,
        "soma": 41.61,
        "discount": 0.62,
        "repo": -0.1,
        "swap": -0.07,
        "reserves": -1234.37,
        "rrp": 95.81,
        "tga": 1013.74,
        "currency": 59.69,
        "liabResidual": 130.85
      }
    },
    {
      "weeks": 4,
      "date": "2026-11-18",
      "net": -462.77,
      "delta": {
        "total": 82.27,
        "treast": 195.03,
        "mbs": -140.63,
        "agency": 0,
        "soma": 54.4,
        "discount": -1.34,
        "repo": 0.01,
        "swap": -0.32,
        "reserves": -823.17,
        "rrp": 224.15,
        "tga": 320.89,
        "currency": 291.01,
        "liabResidual": 69.39
      }
    },
    {
      "weeks": 13,
      "date": "2026-09-16",
      "net": 547.85,
      "delta": {
        "total": 31.31,
        "treast": 521.85,
        "mbs": -441.21,
        "agency": 0,
        "soma": 80.64,
        "discount": 20.42,
        "repo": -2.53,
        "swap": 0.2,
        "reserves": -20.64,
        "rrp": 156.55,
        "tga": -673.09,
        "currency": 436.28,
        "liabResidual": 132.21
      }
    },
    {
      "weeks": 26,
      "date": "2026-06-17",
      "net": 415.25,
      "delta": {
        "total": 132.55,
        "treast": 1193.16,
        "mbs": -953.96,
        "agency": 0,
        "soma": 239.2,
        "discount": 13.49,
        "repo": 0,
        "swap": 0.65,
        "reserves": -168.89,
        "rrp": 38.33,
        "tga": -321.03,
        "currency": 555.49,
        "liabResidual": 28.65
      }
    },
    {
      "weeks": 52,
      "date": "2025-12-17",
      "net": 1226.23,
      "delta": {
        "total": 1928.18,
        "treast": 4024.56,
        "mbs": -1840.74,
        "agency": 0,
        "soma": 2183.82,
        "discount": 0.51,
        "repo": 0,
        "swap": 0.25,
        "reserves": -141.79,
        "rrp": 72.13,
        "tga": 629.82,
        "currency": 978.71,
        "liabResidual": 389.31
      }
    },
    {
      "weeks": 104,
      "date": "2024-12-18",
      "net": -773.26,
      "delta": {
        "total": -1396.53,
        "treast": 2979.11,
        "mbs": -3793.85,
        "agency": 0,
        "soma": -814.74,
        "discount": 68.45,
        "repo": 0,
        "swap": 0.3,
        "reserves": -3179.86,
        "rrp": -1827.51,
        "tga": 1204.24,
        "currency": 1661.58,
        "liabResidual": 745.02
      }
    }
  ],
  "roll": [
    {
      "weeks": 4,
      "added": -1043.83,
      "removed": 216.19,
      "changeInRollingSum": -1260.02
    },
    {
      "weeks": 13,
      "added": -1043.83,
      "removed": -1162.14,
      "changeInRollingSum": 118.31
    }
  ],
  "debt": {
    "currentFlow1": {
      "from": "2026-12-09",
      "start": "2026-12-10",
      "end": "2026-12-16",
      "weeks": 1,
      "baselineDate": "2026-12-09",
      "observedThrough": "2026-12-16",
      "issues": 703066,
      "redemptions": 646573,
      "inflation": 838,
      "billsNet": -12508,
      "net": 57331
    },
    "currentFlow4": {
      "from": "2026-11-18",
      "start": "2026-11-19",
      "end": "2026-12-16",
      "weeks": 4,
      "baselineDate": "2026-11-18",
      "observedThrough": "2026-12-16",
      "issues": 2834695,
      "redemptions": 2628099,
      "inflation": 7453,
      "billsNet": 47778,
      "net": 214049
    },
    "currentFlow13": {
      "from": "2026-09-16",
      "start": "2026-09-17",
      "end": "2026-12-16",
      "weeks": 13,
      "baselineDate": "2026-09-16",
      "observedThrough": "2026-12-16",
      "issues": 9084648,
      "redemptions": 8406704,
      "inflation": 21365,
      "billsNet": 382753,
      "net": 699309
    },
    "previousFlow1": {
      "from": "2026-12-02",
      "start": "2026-12-03",
      "end": "2026-12-09",
      "weeks": 1,
      "baselineDate": "2026-12-02",
      "observedThrough": "2026-12-09",
      "issues": 581848,
      "redemptions": 628098,
      "inflation": 840,
      "billsNet": -26840,
      "net": -45410
    },
    "previousFlow4": {
      "from": "2026-11-11",
      "start": "2026-11-12",
      "end": "2026-12-09",
      "weeks": 4,
      "baselineDate": "2026-11-10",
      "observedThrough": "2026-12-09",
      "issues": 2897515,
      "redemptions": 2664083,
      "inflation": 9982,
      "billsNet": 117459,
      "net": 243414
    },
    "previousFlow13": {
      "from": "2026-09-09",
      "start": "2026-09-10",
      "end": "2026-12-09",
      "weeks": 13,
      "baselineDate": "2026-09-09",
      "observedThrough": "2026-12-09",
      "issues": 9031821,
      "redemptions": 8395337,
      "inflation": 20475,
      "billsNet": 352805,
      "net": 656959
    }
  },
  "auctions": {
    "current": {
      "bills": {
        "soma": 7.460854496174378,
        "dealer": 28.919715529507027,
        "direct": 5.502999948854635,
        "indirect": 54.7342094006266,
        "noncomp": 3.3822206248373763
      },
      "notes": {
        "soma": 6.311841180293623,
        "dealer": 7.749249461917286,
        "direct": 29.15331896757927,
        "indirect": 55.81335213720147,
        "noncomp": 0.9722382530083435
      },
      "bonds": {
        "soma": 0,
        "dealer": 8.117996199301778,
        "direct": 21.056808323403374,
        "indirect": 70.68428281599486,
        "noncomp": 0.1409126612999813
      },
      "tips": {
        "soma": 9.344824980242313,
        "dealer": 5.440897156682718,
        "direct": 22.94289439638692,
        "indirect": 61.904527950928134,
        "noncomp": 0.36685551575991837
      },
      "frn": {
        "soma": 0,
        "dealer": 38.58552495324601,
        "direct": 0.7142838622497,
        "indirect": 60.64823560493196,
        "noncomp": 0.05195557957231867
      }
    },
    "previous": {
      "bills": {
        "soma": 7.092804479209759,
        "dealer": 28.833598169056305,
        "direct": 5.748793078919402,
        "indirect": 55.014434288523404,
        "noncomp": 3.310369984291144
      },
      "notes": {
        "soma": 6.311841180293623,
        "dealer": 7.749249461917286,
        "direct": 29.15331896757927,
        "indirect": 55.81335213720147,
        "noncomp": 0.9722382530083435
      },
      "bonds": {
        "soma": 14.082973714666558,
        "dealer": 10.291855013215303,
        "direct": 19.588413644356784,
        "indirect": 55.57465120074476,
        "noncomp": 0.46210642701659904
      },
      "tips": {
        "soma": 9.344824980242313,
        "dealer": 5.440897156682718,
        "direct": 22.94289439638692,
        "indirect": 61.904527950928134,
        "noncomp": 0.36685551575991837
      },
      "frn": {
        "soma": 0,
        "dealer": 38.58552495324601,
        "direct": 0.7142838622497,
        "indirect": 60.64823560493196,
        "noncomp": 0.05195557957231867
      }
    },
    "latest": "2026-12-16"
  }
}

## 모든 신용·문맥 계열

| 계열 | 구분 | 현재 관측 | 전주 고정 관측 | 차이 | 전주 사후 수정 | 결측 수 | 6개월/1년 차이 |
|---|---|---|---|---|---|---|---|
| sloos_ci_standards/lines/DRTSCILM | same observation | 2026-10-01 1.7 | 2026-10-01 1.7 | 0 | 0 | 0 | -6.4 / -4.8 |
| h8_ci_loans/lines/TOTCI | new observation | 2026-12-09 3039.5345 | 2026-11-25 3018.2649 | 21.2696 | 21.2696 | 0 | 139.7934 / 332.9564 |
| sloos_ci_demand/lines/DRSDCILM | same observation | 2026-10-01 -11.7 | 2026-10-01 -11.7 | 0 | 0 | 0 | -16.5 / -23.2 |
| h8_loans_to_nondepository/lines/LNFACBW027SBOG | new observation | 2026-12-09 2150.846 | 2026-11-25 2131.6144 | 19.2316 | 19.2316 | 0 | 143.1639 / 349.4859 |
| h8_large_vs_small_banks/lines/DPSLCBW027SBOG | new observation | 2026-12-09 12639.9332 | 2026-11-25 12567.8919 | 72.0413 | 72.0413 | 0 | 426.2448 / 965.7696 |
| h8_large_vs_small_banks/lines/DPSSCBW027SBOG | new observation | 2026-12-09 5723.7547 | 2026-11-25 5715.637 | 8.1177 | 8.1177 | 0 | 103.4159 / 259.7882 |
| h8_large_vs_small_banks/lines/LLBLCBW027SBOG | new observation | 2026-12-09 8059.72 | 2026-11-25 8032.8906 | 26.8294 | 26.8294 | 0 | 236.5567 / 591.4797 |
| h8_large_vs_small_banks/lines/LLBSCBW027SBOG | new observation | 2026-12-09 4795.9944 | 2026-11-25 4780.2236 | 15.7708 | 15.7708 | 0 | 132.858 / 258.8373 |
| hy_oas/lines/BAMLH0A0HYM2 | new observation | 2026-12-16 3.89 | 2026-12-09 3.65 | 0.24 | 0 | 0 | 1.26 / 0.91 |
| hy_oas/comparisonLines/BAMLH0A0HYM2EY | new observation | 2026-12-16 8.6 | 2026-12-09 8.47 | 0.13 | 0 | 0 | 1.7 / 1.93 |
| cp_spread/lines/cp_spread | new observation | 2026-12-16 0.24 | 2026-12-08 0.37 | -0.13 | 0 | 0 | -0.16 / -0.12 |
| cp_spread/comparisonLines/RIFSPPNA2P2D90NB | new observation | 2026-12-16 4.52 | 2026-12-08 4.63 | -0.11 | 0 | 0 | 0.48 / 0.6 |
| cp_spread/comparisonLines/DTB3 | new observation | 2026-12-16 4.28 | 2026-12-08 4.26 | 0.02 | 0 | 0 | 0.64 / 0.72 |
| ccc_oas/lines/BAMLH0A3HYC | new observation | 2026-12-16 13.7 | 2026-12-09 13.69 | 0.01 | 0 | 0 | 4.31 / 4.83 |
| ccc_oas/comparisonLines/BAMLH0A3HYCEY | new observation | 2026-12-16 18.35 | 2026-12-09 18.43 | -0.08 | 0 | 0 | 4.7 / 5.86 |
| bdc_price_to_nav/lines/price:ARCC | new observation | 2026-12-16 0.9135 | 2026-12-09 0.9617 | -0.0482 | 0 | 0 | -0.0104 / -0.093 |
| bdc_price_to_nav/lines/price:OBDC | new observation | 2026-12-16 0.7011 | 2026-12-09 0.727 | -0.0258 | 0 | 0 | -0.0498 / -0.1706 |
| bdc_price_to_nav/lines/price:FSK | new observation | 2026-12-16 0.5591 | 2026-12-09 0.6007 | -0.0416 | 0 | 0 | 0.0163 / -0.1312 |
| ig_oas/lines/BAMLC0A0CM | new observation | 2026-12-16 1.03 | 2026-12-09 0.95 | 0.08 | 0 | 0 | 0.29 / 0.22 |
| ig_oas/comparisonLines/BAMLC0A0CMEY | new observation | 2026-12-16 5.91 | 2026-12-09 5.91 | 0 | 0 | 0 | 0.7 / 1.08 |
| corporate_bond_issuance/lines/sifma:issuance:total | same observation | 2026-11-30 228.878 | 2026-11-30 228.878 | 0 | 0 | 0 | 9.5082 / 40.9942 |
| corporate_bond_issuance/lines/manual:issuance:IG | missing | 없음 결측 | 없음 결측 | 결측 | 결측 | 0 | 결측 / 결측 |
| corporate_bond_issuance/lines/manual:issuance:HY | missing | 없음 결측 | 없음 결측 | 결측 | 결측 | 0 | 결측 / 결측 |
| cp_outstanding/lines/COMPOUT | new observation | 2026-12-16 1479.1214 | 2026-12-09 1479.7267 | -0.6052 | 0 | 0 | 78.5007 / 165.7627 |
| bdc_credit_quality/lines/manual:ARCC:nonaccrual_fv | same observation | 2026-09-30 1.4 | 2026-09-30 1.4 | 0 | 0 | 0 | 0.2 / 0.4 |
| bdc_credit_quality/lines/manual:ARCC:nonaccrual_cost | same observation | 2026-09-30 2.4 | 2026-09-30 2.4 | 0 | 0 | 0 | 0.3 / 0.6 |
| bdc_credit_quality/lines/manual:ARCC:pik | same observation | 2026-09-30 16.3827 | 2026-09-30 16.3827 | 0 | 0 | 0 | 1.1796 / 0.9096 |
| bdc_credit_quality/lines/manual:OBDC:nonaccrual_fv | same observation | 2026-09-30 0.8 | 2026-09-30 0.8 | 0 | 0 | 0 | -0.2 / 결측 |
| bdc_credit_quality/lines/manual:OBDC:nonaccrual_cost | same observation | 2026-09-30 2.9 | 2026-09-30 2.9 | 0 | 0 | 0 | 0.9 / 결측 |
| bdc_credit_quality/lines/manual:OBDC:pik | same observation | 2026-09-30 9.8511 | 2026-09-30 9.8511 | 0 | 0 | 0 | -1.8396 / 0.3192 |
| bdc_credit_quality/lines/manual:FSK:nonaccrual_fv | same observation | 2026-09-30 3.4 | 2026-09-30 3.4 | 0 | 0 | 0 | -0.8 / 0.5 |
| bdc_credit_quality/lines/manual:FSK:nonaccrual_cost | same observation | 2026-09-30 6.4 | 2026-09-30 6.4 | 0 | 0 | 0 | -1.7 / 1.4 |
| bdc_credit_quality/lines/manual:FSK:pik | same observation | 2026-09-30 15.6463 | 2026-09-30 15.6463 | 0 | 0 | 0 | 3.1463 / 1.4371 |
| leveraged_loans/lines/price:BKLN | new observation | 2026-12-16 20.4201 | 2026-12-09 20.51 | -0.0899 | -0.1197 | 0 | 0.729 / 0.8102 |
| leveraged_loans/lines/price:SRLN | new observation | 2026-12-16 39.6717 | 2026-12-09 39.94 | -0.2683 | -0.2484 | 0 | 1.0072 / 1.4229 |
| cp_credit_spread/lines/cp_credit_spread | new observation | 2026-12-16 0.33 | 2026-12-08 0.27 | 0.06 | 0 | 0 | 0.01 / 0.08 |
| cp_credit_spread/comparisonLines/RIFSPPNA2P2D30NB | new observation | 2026-12-16 4.54 | 2026-12-08 4.45 | 0.09 | 0 | 0 | 0.52 / 0.65 |
| cp_credit_spread/comparisonLines/DCPN30 | new observation | 2026-12-16 4.21 | 2026-12-08 4.18 | 0.03 | 0 | 0 | 0.51 / 0.57 |
| cp_credit_spread/rawRateLines/RIFSPPNA2P2D30NB | new observation | 2026-12-16 4.54 | 2026-12-09 4.46 | 0.08 | 0 | 0 | 0.52 / 0.65 |
| cp_credit_spread/rawRateLines/DCPN30 | new observation | 2026-12-16 4.21 | 2026-12-08 4.18 | 0.03 | 0 | 2 | 0.51 / 0.57 |
| cp_treasury_spread/lines/cp_treasury_spread | new observation | 2026-12-16 0.1 | 2026-12-08 0.08 | 0.02 | 0 | 0 | -0.01 / 0.07 |
| cp_treasury_spread/comparisonLines/DCPN30 | new observation | 2026-12-16 4.21 | 2026-12-08 4.18 | 0.03 | 0 | 0 | 0.51 / 0.57 |
| cp_treasury_spread/comparisonLines/DTB4WK | new observation | 2026-12-16 4.11 | 2026-12-08 4.1 | 0.01 | 0 | 0 | 0.52 / 0.5 |
| cp_treasury_spread/rawRateLines/DCPN30 | new observation | 2026-12-16 4.21 | 2026-12-08 4.18 | 0.03 | 0 | 2 | 0.51 / 0.57 |
| cp_treasury_spread/rawRateLines/DTB4WK | new observation | 2026-12-16 4.11 | 2026-12-09 4.1 | 0.01 | 0 | 0 | 0.52 / 0.5 |
| context/gdp | same observation | 2026-07-01 33067806 | 2026-07-01 33056203 | 11603 | 11603 | 0 | 1605283 / 1887313 |
| context/m2Time | new observation | 2026-11-01 1566900 | 2026-10-01 1532500 | 34400 | 34400 | 0 | 69400 / 61000 |
| context/m2Currency | new observation | 2026-11-01 2415600 | 2026-10-01 2400700 | 14900 | 14900 | 0 | 47600 / 78800 |
| context/m2Demand | new observation | 2026-11-01 7405500 | 2026-10-01 7309800 | 95700 | 95700 | 0 | 457300 / 1169200 |
| context/pcepilfe | new observation | 2026-11-01 131.71 | 2026-10-01 131.312 | 0.398 | 0.398 | 0 | 1.914 / 4.347 |
| context/m2 | new observation | 2026-11-01 23623400 | 2026-10-01 23532800 | 90600 | 90600 | 0 | 642700 / 1370200 |
| context/m2Liquid | new observation | 2026-11-01 10422700 | 2026-10-01 10456500 | -33800 | -33800 | 0 | 49800 / -2200 |
| context/m2Retail | new observation | 2026-11-01 3050900 | 2026-10-01 3071600 | -20700 | -20700 | 0 | 23900 / 90100 |
| context/hy | new observation | 2026-12-16 3.89 | 2026-12-09 3.65 | 0.24 | 0 | 0 | 1.26 / 0.91 |
| context/cpi | same observation | 2026-11-01 336.04 | 2026-11-01 336.04 | 0 | 0 | 0 | 0.917 / 11.918 |
| context/m2RetirementDeposits | new observation | 2026-11-01 477500 | 2026-10-01 477500 | 0 | 0 | 0 | -100 / 3800 |
| context/unrate | same observation | 2026-11-01 4 | 2026-11-01 4 | 0 | 0 | 0 | -0.3 / -0.5 |
| context/m2Retirement | new observation | 2026-11-01 1238200 | 2026-10-01 1238200 | 0 | 0 | 0 | 5400 / 26600 |
| context/indpro | new observation | 2026-11-01 102.2902 | 2026-10-01 102.2421 | 0.0481 | 0.0481 | 0 | 0.5121 / 1.8491 |
| context/deposits | new observation | 2026-12-09 19999983 | 2026-11-25 19899706.6 | 100276.4 | 100276.4 | 0 | 656373.1 / 1474038 |
| context/iorb | new observation | 2026-12-16 4.15 | 2026-12-09 3.9 | 0.25 | 0 | 0 | 0.5 / 0.5 |
| context/nfci | new observation | 2026-12-11 -0.433 | 2026-12-04 -0.422 | -0.011 | -0.007 | 0 | 0.071 / 0.079 |
| context/sofr | new observation | 2026-12-16 4.18 | 2026-12-09 3.91 | 0.27 | 0 | 0 | 0.55 / 0.49 |
| context/dtwexbgs | new observation | 2026-12-16 126.1337 | 2026-12-04 124.5892 | 1.5445 | -0.0315 | 0 | 6.7466 / 6.2435 |
| context/dfii10 | new observation | 2026-12-16 2.81 | 2026-12-09 2.81 | 0 | 0 | 0 | 0.58 / 0.89 |

## 같은 관측·결측·표본

SLOOS 10월, BDC 3분기, 회사채 발행 11월은 신규 주간 관측이 아니다. 회사채 IG/HY 발행의 결측을 총발행액으로 대체하지 않는다. CP는 rawRateLines의 개별 결측과 공통 관측일을 확인한다. 입찰 비중은 표본 구성 변화도 포함하며 동일 채권 수요 변화로 단정하지 않는다. 보유 주체 차트는 정적 2분기 자료로 최신 Z.1 공개와 구분한다.
