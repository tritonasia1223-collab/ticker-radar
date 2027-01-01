# 2026-12-30 관측 비교

전주 고정본과 비교한 변화이며, 현재 원자료가 보여주는 전주 수정치도 분리했다. 은행 자료가 여러 관측주를 건너뛰면 한 주 증가로 부르지 않는다. 4주·13주·6개월·1년·2년의 상세 수준과 경로는 comparison-full.json에 보존했다. 준비 검사를 모든 개별 지표의 최신성 확인으로 간주하지 않는다.

단위: H.4.1 아래 증감은 억 달러. 신용/은행/금리는 원시 계열 단위(은행은 십억 달러, 금리는 % 또는 %p, ETF는 수정가격).

## 총량과 기간 효과

{
  "fed": [
    {
      "weeks": 1,
      "date": "2026-12-23",
      "net": -523.35,
      "delta": {
        "total": -74.26,
        "treast": 1.49,
        "mbs": -99.61,
        "agency": 0,
        "soma": -98.12,
        "discount": 28,
        "repo": -0.01,
        "swap": -0.02,
        "reserves": -517.84,
        "rrp": -77.55,
        "tga": 526.64,
        "currency": 66.29,
        "liabResidual": -71.8
      }
    },
    {
      "weeks": 4,
      "date": "2026-12-02",
      "net": 544.79,
      "delta": {
        "total": 128.64,
        "treast": 170.61,
        "mbs": -125.3,
        "agency": 0,
        "soma": 45.31,
        "discount": 39.28,
        "repo": -26.04,
        "swap": 2.29,
        "reserves": 431.36,
        "rrp": -221.39,
        "tga": -194.76,
        "currency": 209.05,
        "liabResidual": -95.62
      }
    },
    {
      "weeks": 13,
      "date": "2026-09-30",
      "net": 1163.46,
      "delta": {
        "total": 76.06,
        "treast": 497.7,
        "mbs": -410.29,
        "agency": 0,
        "soma": 87.41,
        "discount": 43.15,
        "repo": -12,
        "swap": 1.4,
        "reserves": 726.78,
        "rrp": -498.83,
        "tga": -588.57,
        "currency": 568.31,
        "liabResidual": -131.63
      }
    },
    {
      "weeks": 26,
      "date": "2026-07-01",
      "net": -653.19,
      "delta": {
        "total": 260.73,
        "treast": 1216.96,
        "mbs": -913.38,
        "agency": 0,
        "soma": 303.58,
        "discount": 52.75,
        "repo": -0.01,
        "swap": 0.97,
        "reserves": -1226.5,
        "rrp": -264.38,
        "tga": 1178.3,
        "currency": 644.11,
        "liabResidual": -70.8
      }
    },
    {
      "weeks": 52,
      "date": "2025-12-31",
      "net": 2078.81,
      "delta": {
        "total": 1100.19,
        "treast": 3861.3,
        "mbs": -1819.64,
        "agency": 0,
        "soma": 2041.66,
        "discount": 33.89,
        "repo": -746,
        "swap": -1.34,
        "reserves": 1009.28,
        "rrp": -1501.98,
        "tga": 523.36,
        "currency": 933.44,
        "liabResidual": 136.09
      }
    },
    {
      "weeks": 104,
      "date": "2025-01-01",
      "net": 2712.44,
      "delta": {
        "total": -1018.54,
        "treast": 3228.25,
        "mbs": -3762.02,
        "agency": 0,
        "soma": -533.77,
        "discount": 98.26,
        "repo": 0,
        "swap": -7.73,
        "reserves": 620.06,
        "rrp": -5763.95,
        "tga": 2032.97,
        "currency": 1652.77,
        "liabResidual": 439.61
      }
    }
  ],
  "roll": [
    {
      "weeks": 4,
      "added": -523.35,
      "removed": -223.84,
      "changeInRollingSum": -299.51
    },
    {
      "weeks": 13,
      "added": -523.35,
      "removed": -825.6,
      "changeInRollingSum": 302.25
    }
  ],
  "debt": {
    "currentFlow1": {
      "from": "2026-12-23",
      "start": "2026-12-24",
      "end": "2026-12-30",
      "weeks": 1,
      "baselineDate": "2026-12-23",
      "observedThrough": "2026-12-30",
      "issues": 669493,
      "redemptions": 646324,
      "inflation": 838,
      "billsNet": -17830,
      "net": 24007
    },
    "currentFlow4": {
      "from": "2026-12-02",
      "start": "2026-12-03",
      "end": "2026-12-30",
      "weeks": 4,
      "baselineDate": "2026-12-02",
      "observedThrough": "2026-12-30",
      "issues": 2534478,
      "redemptions": 2543066,
      "inflation": 3353,
      "billsNet": -79781,
      "net": -5235
    },
    "currentFlow13": {
      "from": "2026-09-30",
      "start": "2026-10-01",
      "end": "2026-12-30",
      "weeks": 13,
      "baselineDate": "2026-09-30",
      "observedThrough": "2026-12-30",
      "issues": 8994892,
      "redemptions": 8354735,
      "inflation": 23143,
      "billsNet": 415636,
      "net": 663300
    },
    "previousFlow1": {
      "from": "2026-12-16",
      "start": "2026-12-17",
      "end": "2026-12-23",
      "weeks": 1,
      "baselineDate": "2026-12-16",
      "observedThrough": "2026-12-23",
      "issues": 580071,
      "redemptions": 622071,
      "inflation": 837,
      "billsNet": -22603,
      "net": -41163
    },
    "previousFlow4": {
      "from": "2026-11-25",
      "start": "2026-11-26",
      "end": "2026-12-23",
      "weeks": 4,
      "baselineDate": "2026-11-25",
      "observedThrough": "2026-12-23",
      "issues": 2780476,
      "redemptions": 2681152,
      "inflation": 5345,
      "billsNet": -40351,
      "net": 104669
    },
    "previousFlow13": {
      "from": "2026-09-23",
      "start": "2026-09-24",
      "end": "2026-12-23",
      "weeks": 13,
      "baselineDate": "2026-09-23",
      "observedThrough": "2026-12-23",
      "issues": 9115826,
      "redemptions": 8449523,
      "inflation": 22252,
      "billsNet": 401123,
      "net": 688555
    }
  },
  "auctions": {
    "current": {
      "bills": {
        "soma": 7.943567340651887,
        "dealer": 28.594091842021133,
        "direct": 5.577104868391912,
        "indirect": 54.350516722136355,
        "noncomp": 3.534719226798709
      },
      "notes": {
        "soma": 6.048839338688068,
        "dealer": 8.874642398340832,
        "direct": 26.710441546758155,
        "indirect": 57.68855814828825,
        "noncomp": 0.6775185679246909
      },
      "bonds": {
        "soma": 0,
        "dealer": 7.418140966675495,
        "direct": 25.121172493878177,
        "indirect": 67.16649844201241,
        "noncomp": 0.29418809743390334
      },
      "tips": {
        "soma": 8.96753360122576,
        "dealer": 4.22921365479499,
        "direct": 20.819619633930564,
        "indirect": 65.40747842026664,
        "noncomp": 0.5761546897820388
      },
      "frn": {
        "soma": 0,
        "dealer": 36.03867637289903,
        "direct": 0.7142828392972861,
        "indirect": 63.16014935182743,
        "noncomp": 0.0868914359762559
      }
    },
    "previous": {
      "bills": {
        "soma": 7.742513669522977,
        "dealer": 28.855003798079423,
        "direct": 5.822070765483807,
        "indirect": 54.30910209338125,
        "noncomp": 3.271309673532527
      },
      "notes": {
        "soma": 0,
        "dealer": 6.27345719781234,
        "direct": 21.98607376955603,
        "indirect": 70.88888427468993,
        "noncomp": 0.851584757941687
      },
      "bonds": {
        "soma": 0,
        "dealer": 7.418140966675495,
        "direct": 25.121172493878177,
        "indirect": 67.16649844201241,
        "noncomp": 0.29418809743390334
      },
      "tips": {
        "soma": 8.96753360122576,
        "dealer": 4.22921365479499,
        "direct": 20.819619633930564,
        "indirect": 65.40747842026664,
        "noncomp": 0.5761546897820388
      },
      "frn": {
        "soma": 0,
        "dealer": 36.03867637289903,
        "direct": 0.7142828392972861,
        "indirect": 63.16014935182743,
        "noncomp": 0.0868914359762559
      }
    },
    "latest": "2026-12-30"
  }
}

## 모든 신용·문맥 계열

| 계열 | 구분 | 현재 관측 | 전주 고정 관측 | 차이 | 전주 사후 수정 | 결측 수 | 6개월/1년 차이 |
|---|---|---|---|---|---|---|---|
| sloos_ci_standards/lines/DRTSCILM | same observation | 2026-10-01 1.7 | 2026-10-01 1.7 | 0 | 0 | 0 | -6.4 / -4.8 |
| h8_ci_loans/lines/TOTCI | same observation | 2026-12-23 3066.1512 | 2026-12-23 3066.1512 | 0 | 0 | 0 | 161.3013 / 358.7095 |
| sloos_ci_demand/lines/DRSDCILM | same observation | 2026-10-01 -11.7 | 2026-10-01 -11.7 | 0 | 0 | 0 | -16.5 / -23.2 |
| h8_loans_to_nondepository/lines/LNFACBW027SBOG | same observation | 2026-12-23 2139.0647 | 2026-12-23 2139.0647 | 0 | 0 | 0 | 142.2561 / 317.9326 |
| h8_large_vs_small_banks/lines/DPSLCBW027SBOG | same observation | 2026-12-23 12682.7546 | 2026-12-23 12682.7546 | 0 | 0 | 0 | 434.105 / 974.2983 |
| h8_large_vs_small_banks/lines/DPSSCBW027SBOG | same observation | 2026-12-23 5726.0446 | 2026-12-23 5726.0446 | 0 | 0 | 0 | 103.7957 / 254.788 |
| h8_large_vs_small_banks/lines/LLBLCBW027SBOG | same observation | 2026-12-23 8078.2502 | 2026-12-23 8078.2502 | 0 | 0 | 0 | 259.4861 / 580.6677 |
| h8_large_vs_small_banks/lines/LLBSCBW027SBOG | same observation | 2026-12-23 4804.7056 | 2026-12-23 4804.7056 | 0 | 0 | 0 | 130.324 / 256.376 |
| hy_oas/lines/BAMLH0A0HYM2 | new observation | 2026-12-30 3.56 | 2026-12-23 3.55 | 0.01 | 0 | 0 | 0.82 / 0.72 |
| hy_oas/comparisonLines/BAMLH0A0HYM2EY | new observation | 2026-12-30 8.4 | 2026-12-23 8.39 | 0.01 | 0 | 0 | 1.4 / 1.92 |
| cp_spread/lines/cp_spread | new observation | 2026-12-30 0.73 | 2026-12-22 0.52 | 0.21 | 0 | 0 | 0.28 / 0.28 |
| cp_spread/comparisonLines/RIFSPPNA2P2D90NB | new observation | 2026-12-30 5.05 | 2026-12-22 4.86 | 0.19 | 0 | 0 | 0.89 / 1.05 |
| cp_spread/comparisonLines/DTB3 | new observation | 2026-12-30 4.32 | 2026-12-22 4.34 | -0.02 | 0 | 0 | 0.61 / 0.77 |
| ccc_oas/lines/BAMLH0A3HYC | new observation | 2026-12-30 13.44 | 2026-12-23 13.32 | 0.12 | 0 | 0 | 3.76 / 4.71 |
| ccc_oas/comparisonLines/BAMLH0A3HYCEY | new observation | 2026-12-30 18.17 | 2026-12-23 18.11 | 0.06 | 0 | 0 | 4.27 / 5.87 |
| bdc_price_to_nav/lines/price:ARCC | new observation | 2026-12-30 0.9301 | 2026-12-23 0.9337 | -0.0036 | 0 | 0 | -0.0343 / -0.0839 |
| bdc_price_to_nav/lines/price:OBDC | new observation | 2026-12-30 0.7304 | 2026-12-23 0.7339 | -0.0035 | 0 | 0 | -0.0269 / -0.1265 |
| bdc_price_to_nav/lines/price:FSK | new observation | 2026-12-30 0.5859 | 2026-12-23 0.5914 | -0.0055 | 0 | 0 | 0.0045 / -0.0853 |
| ig_oas/lines/BAMLC0A0CM | new observation | 2026-12-30 0.96 | 2026-12-23 0.96 | 0 | 0 | 0 | 0.2 / 0.17 |
| ig_oas/comparisonLines/BAMLC0A0CMEY | new observation | 2026-12-30 5.99 | 2026-12-23 5.97 | 0.02 | 0 | 0 | 0.77 / 1.2 |
| corporate_bond_issuance/lines/sifma:issuance:total | same observation | 2026-11-30 228.878 | 2026-11-30 228.878 | 0 | 0 | 0 | 9.5082 / 40.9942 |
| corporate_bond_issuance/lines/manual:issuance:IG | missing | 없음 결측 | 없음 결측 | 결측 | 결측 | 0 | 결측 / 결측 |
| corporate_bond_issuance/lines/manual:issuance:HY | missing | 없음 결측 | 없음 결측 | 결측 | 결측 | 0 | 결측 / 결측 |
| cp_outstanding/lines/COMPOUT | new observation | 2026-12-30 1458.2153 | 2026-12-23 1452.4816 | 5.7337 | 0 | 0 | 97.5029 / 126.785 |
| bdc_credit_quality/lines/manual:ARCC:nonaccrual_fv | same observation | 2026-09-30 1.4 | 2026-09-30 1.4 | 0 | 0 | 0 | 0.2 / 0.4 |
| bdc_credit_quality/lines/manual:ARCC:nonaccrual_cost | same observation | 2026-09-30 2.4 | 2026-09-30 2.4 | 0 | 0 | 0 | 0.3 / 0.6 |
| bdc_credit_quality/lines/manual:ARCC:pik | same observation | 2026-09-30 16.3827 | 2026-09-30 16.3827 | 0 | 0 | 0 | 1.1796 / 0.9096 |
| bdc_credit_quality/lines/manual:OBDC:nonaccrual_fv | same observation | 2026-09-30 0.8 | 2026-09-30 0.8 | 0 | 0 | 0 | -0.2 / 결측 |
| bdc_credit_quality/lines/manual:OBDC:nonaccrual_cost | same observation | 2026-09-30 2.9 | 2026-09-30 2.9 | 0 | 0 | 0 | 0.9 / 결측 |
| bdc_credit_quality/lines/manual:OBDC:pik | same observation | 2026-09-30 9.8511 | 2026-09-30 9.8511 | 0 | 0 | 0 | -1.8396 / 0.3192 |
| bdc_credit_quality/lines/manual:FSK:nonaccrual_fv | same observation | 2026-09-30 3.4 | 2026-09-30 3.4 | 0 | 0 | 0 | -0.8 / 0.5 |
| bdc_credit_quality/lines/manual:FSK:nonaccrual_cost | same observation | 2026-09-30 6.4 | 2026-09-30 6.4 | 0 | 0 | 0 | -1.7 / 1.4 |
| bdc_credit_quality/lines/manual:FSK:pik | same observation | 2026-09-30 15.6463 | 2026-09-30 15.6463 | 0 | 0 | 0 | 3.1463 / 1.4371 |
| leveraged_loans/lines/price:BKLN | new observation | 2026-12-30 20.46 | 2026-12-23 20.47 | -0.01 | 0 | 0 | 0.7776 / 0.7722 |
| leveraged_loans/lines/price:SRLN | new observation | 2026-12-30 39.84 | 2026-12-23 39.91 | -0.07 | 0 | 0 | 1.2321 / 1.4439 |
| cp_credit_spread/lines/cp_credit_spread | new observation | 2026-12-29 0.35 | 2026-12-23 0.44 | -0.09 | 0 | 0 | 0.06 / 0.14 |
| cp_credit_spread/comparisonLines/RIFSPPNA2P2D30NB | new observation | 2026-12-29 4.66 | 2026-12-23 4.7 | -0.04 | 0 | 0 | 0.71 / 0.81 |
| cp_credit_spread/comparisonLines/DCPN30 | new observation | 2026-12-29 4.31 | 2026-12-23 4.26 | 0.05 | 0 | 0 | 0.65 / 0.67 |
| cp_credit_spread/rawRateLines/RIFSPPNA2P2D30NB | new observation | 2026-12-30 4.65 | 2026-12-23 4.7 | -0.05 | 0 | 0 | 0.66 / 0.79 |
| cp_credit_spread/rawRateLines/DCPN30 | new observation | 2026-12-29 4.31 | 2026-12-23 4.26 | 0.05 | 0 | 2 | 0.65 / 0.67 |
| cp_treasury_spread/lines/cp_treasury_spread | new observation | 2026-12-29 0.18 | 2026-12-23 0.12 | 0.06 | 0 | 0 | 0.13 / 0.1 |
| cp_treasury_spread/comparisonLines/DCPN30 | new observation | 2026-12-29 4.31 | 2026-12-23 4.26 | 0.05 | 0 | 0 | 0.65 / 0.67 |
| cp_treasury_spread/comparisonLines/DTB4WK | new observation | 2026-12-29 4.13 | 2026-12-23 4.14 | -0.01 | 0 | 0 | 0.52 / 0.57 |
| cp_treasury_spread/rawRateLines/DCPN30 | new observation | 2026-12-29 4.31 | 2026-12-23 4.26 | 0.05 | 0 | 2 | 0.65 / 0.67 |
| cp_treasury_spread/rawRateLines/DTB4WK | new observation | 2026-12-30 4.11 | 2026-12-23 4.14 | -0.03 | 0 | 0 | 0.54 / 0.61 |
| context/gdp | same observation | 2026-07-01 33067806 | 2026-07-01 33067806 | 0 | 0 | 0 | 1605283 / 1887313 |
| context/unrate | same observation | 2026-11-01 4 | 2026-11-01 4 | 0 | 0 | 0 | -0.3 / -0.5 |
| context/m2RetirementDeposits | same observation | 2026-11-01 477500 | 2026-11-01 477500 | 0 | 0 | 0 | -100 / 3800 |
| context/m2Currency | same observation | 2026-11-01 2415600 | 2026-11-01 2415600 | 0 | 0 | 0 | 47600 / 78800 |
| context/indpro | same observation | 2026-11-01 102.2902 | 2026-11-01 102.2902 | 0 | 0 | 0 | 0.5121 / 1.8491 |
| context/m2Time | same observation | 2026-11-01 1566900 | 2026-11-01 1566900 | 0 | 0 | 0 | 69400 / 61000 |
| context/cpi | same observation | 2026-11-01 336.04 | 2026-11-01 336.04 | 0 | 0 | 0 | 0.917 / 11.918 |
| context/pcepilfe | same observation | 2026-11-01 131.71 | 2026-11-01 131.71 | 0 | 0 | 0 | 1.914 / 4.347 |
| context/hy | new observation | 2026-12-30 3.56 | 2026-12-23 3.55 | 0.01 | 0 | 0 | 0.82 / 0.72 |
| context/m2Liquid | same observation | 2026-11-01 10422700 | 2026-11-01 10422700 | 0 | 0 | 0 | 49800 / -2200 |
| context/m2 | same observation | 2026-11-01 23623400 | 2026-11-01 23623400 | 0 | 0 | 0 | 642700 / 1370200 |
| context/m2Retail | same observation | 2026-11-01 3050900 | 2026-11-01 3050900 | 0 | 0 | 0 | 23900 / 90100 |
| context/m2Retirement | same observation | 2026-11-01 1238200 | 2026-11-01 1238200 | 0 | 0 | 0 | 5400 / 26600 |
| context/m2Demand | same observation | 2026-11-01 7405500 | 2026-11-01 7405500 | 0 | 0 | 0 | 457300 / 1169200 |
| context/iorb | new observation | 2026-12-30 4.15 | 2026-12-23 4.15 | 0 | 0 | 0 | 0.5 / 0.5 |
| context/nfci | new observation | 2026-12-25 -0.458 | 2026-12-18 -0.445 | -0.013 | 0 | 0 | 0.049 / 0.065 |
| context/deposits | same observation | 2026-12-23 20024941.7 | 2026-12-23 20024941.7 | 0 | 0 | 0 | 639750.1 / 1443769.9 |
| context/sofr | new observation | 2026-12-30 4.2 | 2026-12-23 4.19 | 0.01 | 0 | 0 | 0.54 / 0.49 |
| context/dfii10 | new observation | 2026-12-30 2.9 | 2026-12-23 2.86 | 0.04 | 0 | 0 | 0.65 / 1 |
| context/dtwexbgs | new observation | 2026-12-24 125.3748 | 2026-12-23 125.7082 | -0.3334 | 0 | 0 | 4.3189 / 5.9376 |

## 같은 관측·결측·표본

SLOOS 10월, BDC 3분기, 회사채 발행 11월은 신규 주간 관측이 아니다. 회사채 IG/HY 발행의 결측을 총발행액으로 대체하지 않는다. CP는 rawRateLines의 개별 결측과 공통 관측일을 확인한다. 입찰 비중은 표본 구성 변화도 포함하며 동일 채권 수요 변화로 단정하지 않는다. 보유 주체 차트는 정적 2분기 자료로 최신 Z.1 공개와 구분한다.
