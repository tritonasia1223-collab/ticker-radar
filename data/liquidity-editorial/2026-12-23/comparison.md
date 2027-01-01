# 2026-12-23 관측 비교

전주 고정본과 비교한 변화이며, 현재 원자료가 보여주는 전주 수정치도 분리했다. 은행 자료가 여러 관측주를 건너뛰면 한 주 증가로 부르지 않는다. 4주·13주·6개월·1년·2년의 상세 수준과 경로는 comparison-full.json에 보존했다. 준비 검사를 모든 개별 지표의 최신성 확인으로 간주하지 않는다.

단위: H.4.1 아래 증감은 억 달러. 신용/은행/금리는 원시 계열 단위(은행은 십억 달러, 금리는 % 또는 %p, ETF는 수정가격).

## 총량과 기간 효과

{
  "fed": [
    {
      "weeks": 1,
      "date": "2026-12-16",
      "net": 799.61,
      "delta": {
        "total": 83.84,
        "treast": 71.47,
        "mbs": -23.81,
        "agency": 0,
        "soma": 47.66,
        "discount": 13.32,
        "repo": -0.01,
        "swap": 2.35,
        "reserves": 866.8,
        "rrp": -197.03,
        "tga": -518.74,
        "currency": 62.77,
        "liabResidual": -129.96
      }
    },
    {
      "weeks": 4,
      "date": "2026-11-25",
      "net": 844.3,
      "delta": {
        "total": 260.19,
        "treast": 207.84,
        "mbs": -25.69,
        "agency": 0,
        "soma": 182.15,
        "discount": 13.67,
        "repo": 0,
        "swap": 2.04,
        "reserves": 774.94,
        "rrp": -73.73,
        "tga": -510.38,
        "currency": 207.83,
        "liabResidual": -138.47
      }
    },
    {
      "weeks": 13,
      "date": "2026-09-23",
      "net": 861.21,
      "delta": {
        "total": 103.59,
        "treast": 554.5,
        "mbs": -433.88,
        "agency": 0,
        "soma": 120.62,
        "discount": 40.18,
        "repo": 0,
        "swap": 2.77,
        "reserves": 362.28,
        "rrp": -9.7,
        "tga": -747.92,
        "currency": 505.74,
        "liabResidual": -6.81
      }
    },
    {
      "weeks": 26,
      "date": "2026-06-24",
      "net": 685.11,
      "delta": {
        "total": 224.18,
        "treast": 1256.76,
        "mbs": -945.69,
        "agency": 0,
        "soma": 311.07,
        "discount": 23.59,
        "repo": -0.03,
        "swap": 3.14,
        "reserves": 516.88,
        "rrp": -167.73,
        "tga": -293.2,
        "currency": 596.41,
        "liabResidual": -428.18
      }
    },
    {
      "weeks": 52,
      "date": "2025-12-24",
      "net": 1076.28,
      "delta": {
        "total": 1768.32,
        "treast": 3862.01,
        "mbs": -1835.54,
        "agency": 0,
        "soma": 2026.47,
        "discount": 3.79,
        "repo": -5.02,
        "swap": -1.32,
        "reserves": 256.39,
        "rrp": -17.84,
        "tga": 709.88,
        "currency": 937.09,
        "liabResidual": -117.2
      }
    },
    {
      "weeks": 104,
      "date": "2024-12-25",
      "net": -188.14,
      "delta": {
        "total": -1279,
        "treast": 3048.89,
        "mbs": -3784.58,
        "agency": 0,
        "soma": -735.69,
        "discount": 81.97,
        "repo": 0,
        "swap": -7.72,
        "reserves": -2123.23,
        "rrp": -2465.72,
        "tga": 1374.86,
        "currency": 1649.18,
        "liabResidual": 285.91
      }
    }
  ],
  "roll": [
    {
      "weeks": 4,
      "added": 799.61,
      "removed": -507.46,
      "changeInRollingSum": 1307.07
    },
    {
      "weeks": 13,
      "added": 799.61,
      "removed": 486.25,
      "changeInRollingSum": 313.36
    }
  ],
  "debt": {
    "currentFlow1": {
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
    "currentFlow4": {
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
    "currentFlow13": {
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
    },
    "previousFlow1": {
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
    "previousFlow4": {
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
    "previousFlow13": {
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
    }
  },
  "auctions": {
    "current": {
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
    "previous": {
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
    "latest": "2026-12-23"
  }
}

## 모든 신용·문맥 계열

| 계열 | 구분 | 현재 관측 | 전주 고정 관측 | 차이 | 전주 사후 수정 | 결측 수 | 6개월/1년 차이 |
|---|---|---|---|---|---|---|---|
| sloos_ci_standards/lines/DRTSCILM | same observation | 2026-10-01 1.7 | 2026-10-01 1.7 | 0 | 0 | 0 | -6.4 / -4.8 |
| h8_ci_loans/lines/TOTCI | new observation | 2026-12-23 3066.1512 | 2026-12-09 3039.5345 | 26.6167 | 7.6273 | 0 | 161.3013 / 358.7095 |
| sloos_ci_demand/lines/DRSDCILM | same observation | 2026-10-01 -11.7 | 2026-10-01 -11.7 | 0 | 0 | 0 | -16.5 / -23.2 |
| h8_loans_to_nondepository/lines/LNFACBW027SBOG | new observation | 2026-12-23 2139.0647 | 2026-12-09 2150.846 | -11.7813 | -11.8292 | 0 | 142.2561 / 317.9326 |
| h8_large_vs_small_banks/lines/DPSLCBW027SBOG | new observation | 2026-12-23 12682.7546 | 2026-12-09 12639.9332 | 42.8214 | -20.9318 | 0 | 434.105 / 974.2983 |
| h8_large_vs_small_banks/lines/DPSSCBW027SBOG | new observation | 2026-12-23 5726.0446 | 2026-12-09 5723.7547 | 2.2899 | -12.7036 | 0 | 103.7957 / 254.788 |
| h8_large_vs_small_banks/lines/LLBLCBW027SBOG | new observation | 2026-12-23 8078.2502 | 2026-12-09 8059.72 | 18.5302 | 3.2116 | 0 | 259.4861 / 580.6677 |
| h8_large_vs_small_banks/lines/LLBSCBW027SBOG | new observation | 2026-12-23 4804.7056 | 2026-12-09 4795.9944 | 8.7112 | 4.2215 | 0 | 130.324 / 256.376 |
| hy_oas/lines/BAMLH0A0HYM2 | new observation | 2026-12-23 3.55 | 2026-12-16 3.89 | -0.34 | 0 | 0 | 0.79 / 0.72 |
| hy_oas/comparisonLines/BAMLH0A0HYM2EY | new observation | 2026-12-23 8.39 | 2026-12-16 8.6 | -0.21 | 0 | 0 | 1.45 / 1.85 |
| cp_spread/lines/cp_spread | new observation | 2026-12-22 0.52 | 2026-12-16 0.24 | 0.28 | 0 | 0 | 0.12 / 0.1 |
| cp_spread/comparisonLines/RIFSPPNA2P2D90NB | new observation | 2026-12-22 4.86 | 2026-12-16 4.52 | 0.34 | 0 | 0 | 0.82 / 0.88 |
| cp_spread/comparisonLines/DTB3 | new observation | 2026-12-22 4.34 | 2026-12-16 4.28 | 0.06 | 0 | 0 | 0.7 / 0.78 |
| ccc_oas/lines/BAMLH0A3HYC | new observation | 2026-12-23 13.32 | 2026-12-16 13.7 | -0.38 | 0 | 0 | 3.68 / 4.59 |
| ccc_oas/comparisonLines/BAMLH0A3HYCEY | new observation | 2026-12-23 18.11 | 2026-12-16 18.35 | -0.24 | 0 | 0 | 4.3 / 5.71 |
| bdc_price_to_nav/lines/price:ARCC | new observation | 2026-12-23 0.9337 | 2026-12-16 0.9135 | 0.0202 | 0 | 0 | 0.0225 / -0.0618 |
| bdc_price_to_nav/lines/price:OBDC | new observation | 2026-12-23 0.7339 | 2026-12-16 0.7011 | 0.0328 | 0 | 0 | -0.01 / -0.1089 |
| bdc_price_to_nav/lines/price:FSK | new observation | 2026-12-23 0.5914 | 2026-12-16 0.5591 | 0.0323 | 0 | 0 | 0.0582 / -0.0658 |
| ig_oas/lines/BAMLC0A0CM | new observation | 2026-12-23 0.96 | 2026-12-16 1.03 | -0.07 | 0 | 0 | 0.21 / 0.17 |
| ig_oas/comparisonLines/BAMLC0A0CMEY | new observation | 2026-12-23 5.97 | 2026-12-16 5.91 | 0.06 | 0 | 0 | 0.83 / 1.13 |
| corporate_bond_issuance/lines/sifma:issuance:total | same observation | 2026-11-30 228.878 | 2026-11-30 228.878 | 0 | 0 | 0 | 9.5082 / 40.9942 |
| corporate_bond_issuance/lines/manual:issuance:IG | missing | 없음 결측 | 없음 결측 | 결측 | 결측 | 0 | 결측 / 결측 |
| corporate_bond_issuance/lines/manual:issuance:HY | missing | 없음 결측 | 없음 결측 | 결측 | 결측 | 0 | 결측 / 결측 |
| cp_outstanding/lines/COMPOUT | new observation | 2026-12-23 1452.4816 | 2026-12-16 1479.1214 | -26.6399 | 0 | 0 | 56.0214 / 128.1191 |
| bdc_credit_quality/lines/manual:ARCC:nonaccrual_fv | same observation | 2026-09-30 1.4 | 2026-09-30 1.4 | 0 | 0 | 0 | 0.2 / 0.4 |
| bdc_credit_quality/lines/manual:ARCC:nonaccrual_cost | same observation | 2026-09-30 2.4 | 2026-09-30 2.4 | 0 | 0 | 0 | 0.3 / 0.6 |
| bdc_credit_quality/lines/manual:ARCC:pik | same observation | 2026-09-30 16.3827 | 2026-09-30 16.3827 | 0 | 0 | 0 | 1.1796 / 0.9096 |
| bdc_credit_quality/lines/manual:OBDC:nonaccrual_fv | same observation | 2026-09-30 0.8 | 2026-09-30 0.8 | 0 | 0 | 0 | -0.2 / 결측 |
| bdc_credit_quality/lines/manual:OBDC:nonaccrual_cost | same observation | 2026-09-30 2.9 | 2026-09-30 2.9 | 0 | 0 | 0 | 0.9 / 결측 |
| bdc_credit_quality/lines/manual:OBDC:pik | same observation | 2026-09-30 9.8511 | 2026-09-30 9.8511 | 0 | 0 | 0 | -1.8396 / 0.3192 |
| bdc_credit_quality/lines/manual:FSK:nonaccrual_fv | same observation | 2026-09-30 3.4 | 2026-09-30 3.4 | 0 | 0 | 0 | -0.8 / 0.5 |
| bdc_credit_quality/lines/manual:FSK:nonaccrual_cost | same observation | 2026-09-30 6.4 | 2026-09-30 6.4 | 0 | 0 | 0 | -1.7 / 1.4 |
| bdc_credit_quality/lines/manual:FSK:pik | same observation | 2026-09-30 15.6463 | 2026-09-30 15.6463 | 0 | 0 | 0 | 3.1463 / 1.4371 |
| leveraged_loans/lines/price:BKLN | new observation | 2026-12-23 20.47 | 2026-12-16 20.4201 | 0.0499 | 0 | 0 | 0.8262 / 0.8197 |
| leveraged_loans/lines/price:SRLN | new observation | 2026-12-23 39.91 | 2026-12-16 39.6717 | 0.2383 | 0 | 0 | 1.3893 / 1.5976 |
| cp_credit_spread/lines/cp_credit_spread | new observation | 2026-12-23 0.44 | 2026-12-16 0.33 | 0.11 | 0 | 0 | 0.12 / 0.21 |
| cp_credit_spread/comparisonLines/RIFSPPNA2P2D30NB | new observation | 2026-12-23 4.7 | 2026-12-16 4.54 | 0.16 | 0 | 0 | 0.67 / 0.8 |
| cp_credit_spread/comparisonLines/DCPN30 | new observation | 2026-12-23 4.26 | 2026-12-16 4.21 | 0.05 | 0 | 0 | 0.55 / 0.59 |
| cp_credit_spread/rawRateLines/RIFSPPNA2P2D30NB | new observation | 2026-12-23 4.7 | 2026-12-16 4.54 | 0.16 | 0 | 0 | 0.67 / 0.8 |
| cp_credit_spread/rawRateLines/DCPN30 | new observation | 2026-12-23 4.26 | 2026-12-16 4.21 | 0.05 | 0 | 0 | 0.55 / 0.59 |
| cp_treasury_spread/lines/cp_treasury_spread | new observation | 2026-12-23 0.12 | 2026-12-16 0.1 | 0.02 | 0 | 0 | -0.03 / 0.01 |
| cp_treasury_spread/comparisonLines/DCPN30 | new observation | 2026-12-23 4.26 | 2026-12-16 4.21 | 0.05 | 0 | 0 | 0.55 / 0.59 |
| cp_treasury_spread/comparisonLines/DTB4WK | new observation | 2026-12-23 4.14 | 2026-12-16 4.11 | 0.03 | 0 | 0 | 0.58 / 0.58 |
| cp_treasury_spread/rawRateLines/DCPN30 | new observation | 2026-12-23 4.26 | 2026-12-16 4.21 | 0.05 | 0 | 0 | 0.55 / 0.59 |
| cp_treasury_spread/rawRateLines/DTB4WK | new observation | 2026-12-23 4.14 | 2026-12-16 4.11 | 0.03 | 0 | 0 | 0.58 / 0.58 |
| context/gdp | same observation | 2026-07-01 33067806 | 2026-07-01 33067806 | 0 | 0 | 0 | 1605283 / 1887313 |
| context/unrate | same observation | 2026-11-01 4 | 2026-11-01 4 | 0 | 0 | 0 | -0.3 / -0.5 |
| context/m2RetirementDeposits | same observation | 2026-11-01 477500 | 2026-11-01 477500 | 0 | 0 | 0 | -100 / 3800 |
| context/m2Currency | same observation | 2026-11-01 2415600 | 2026-11-01 2415600 | 0 | 0 | 0 | 47600 / 78800 |
| context/indpro | same observation | 2026-11-01 102.2902 | 2026-11-01 102.2902 | 0 | 0 | 0 | 0.5121 / 1.8491 |
| context/m2Time | same observation | 2026-11-01 1566900 | 2026-11-01 1566900 | 0 | 0 | 0 | 69400 / 61000 |
| context/cpi | same observation | 2026-11-01 336.04 | 2026-11-01 336.04 | 0 | 0 | 0 | 0.917 / 11.918 |
| context/pcepilfe | same observation | 2026-11-01 131.71 | 2026-11-01 131.71 | 0 | 0 | 0 | 1.914 / 4.347 |
| context/hy | new observation | 2026-12-23 3.55 | 2026-12-16 3.89 | -0.34 | 0 | 0 | 0.79 / 0.72 |
| context/m2Liquid | same observation | 2026-11-01 10422700 | 2026-11-01 10422700 | 0 | 0 | 0 | 49800 / -2200 |
| context/m2 | same observation | 2026-11-01 23623400 | 2026-11-01 23623400 | 0 | 0 | 0 | 642700 / 1370200 |
| context/m2Retail | same observation | 2026-11-01 3050900 | 2026-11-01 3050900 | 0 | 0 | 0 | 23900 / 90100 |
| context/m2Retirement | same observation | 2026-11-01 1238200 | 2026-11-01 1238200 | 0 | 0 | 0 | 5400 / 26600 |
| context/m2Demand | same observation | 2026-11-01 7405500 | 2026-11-01 7405500 | 0 | 0 | 0 | 457300 / 1169200 |
| context/iorb | new observation | 2026-12-23 4.15 | 2026-12-16 4.15 | 0 | 0 | 0 | 0.5 / 0.5 |
| context/nfci | new observation | 2026-12-18 -0.445 | 2026-12-11 -0.433 | -0.012 | -0.003 | 0 | 0.058 / 0.069 |
| context/deposits | new observation | 2026-12-23 20024941.7 | 2026-12-09 19999983 | 24958.7 | -77481.2 | 0 | 639750.1 / 1443769.9 |
| context/sofr | new observation | 2026-12-23 4.19 | 2026-12-16 4.18 | 0.01 | 0 | 0 | 0.57 / 0.53 |
| context/dfii10 | new observation | 2026-12-23 2.86 | 2026-12-16 2.81 | 0.05 | 0 | 0 | 0.63 / 0.92 |
| context/dtwexbgs | new observation | 2026-12-23 125.7082 | 2026-12-16 126.1337 | -0.4255 | 0 | 0 | 4.2962 / 6.0025 |

## 같은 관측·결측·표본

SLOOS 10월, BDC 3분기, 회사채 발행 11월은 신규 주간 관측이 아니다. 회사채 IG/HY 발행의 결측을 총발행액으로 대체하지 않는다. CP는 rawRateLines의 개별 결측과 공통 관측일을 확인한다. 입찰 비중은 표본 구성 변화도 포함하며 동일 채권 수요 변화로 단정하지 않는다. 보유 주체 차트는 정적 2분기 자료로 최신 Z.1 공개와 구분한다.
