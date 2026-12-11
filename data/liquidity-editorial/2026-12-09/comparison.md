# 2026-12-09 전주 비교·장기 맥락

분석일 2026-12-11. 전주 최종 저장본은 사용자 미평가 AI 초안. 배포를 문안 승인으로 간주하지 않음. 고정 입력은 재작성하지 않음.

## 수집 및 입력 보존

- 11시 H41 미수집을 확인해 기존 fed 수집 48694679196을1회 실행. 02:01:11Z 성공 후 API12/9행 확인.
- 초기 prepared의 신용 수집시각은 당일이었으나 FRED의12/9 HY3.65가 누락돼 있었음. 원자료는12/10 17:19Z 발표, 기존수집15:23Z 이후 발표된 자료였음. 단순 날짜 검사 통과를 모든 지표 최신성으로 간주하지 않음.
- 신용수집48695156116을1회 실행해 완료·운영API 새관측 확인. 최초prepared전체는 collection-recovery/prepared-2026-12-09-before-credit-refresh에 보존. 초안없는 revision0만 이동 후 재prepare. 분리 보존한 입력을 덮어쓰지 않음.

## 모든 관측

아래 전주 고정본과 비교일 재조회는 다를 수 있음. 소급수정·새발표·동일관측을 구분.

|지표/계열|이번 관측|비교일 재조회|전주 고정 관측|차이(현재빈티지)|분류|6개월/1년 값|
|---|---|---|---|---|---|---|
|context/m2Liquid |2026-10-01 10456500|10456500|2026-10-01 10456500|0|같은 관측|10278000 / 10928300|
|context/gdp |2026-07-01 33056203|33056203|2026-07-01 33056203|0|같은 관측|31462523 / 31180493|
|context/pcepilfe |2026-10-01 131.312|131.312|2026-10-01 131.312|0|같은 관측|129.395 / 127.165|
|context/m2 |2026-10-01 23532800|23532800|2026-10-01 23532800|0|같은 관측|22728000 / 22223100|
|context/m2RetirementDeposits |2026-10-01 477500|477500|2026-10-01 477500|0|같은 관측|477700 / 469200|
|context/cpi |2026-11-01 336.04|336.04|2026-10-01 337.511|0|새 관측|335.123 / 324.122|
|context/m2Currency |2026-10-01 2400700|2400700|2026-10-01 2400700|0|같은 관측|2363800 / 2331600|
|context/m2Time |2026-10-01 1532500|1532500|2026-10-01 1532500|0|같은 관측|1494700 / 1514500|
|context/indpro |2026-10-01 102.2421|102.2421|2026-10-01 102.2421|0|같은 관측|101.6393 / 100.5732|
|context/m2Retail |2026-10-01 3071600|3071600|2026-10-01 3071600|0|같은 관측|2993800 / 2944000|
|context/m2Retirement |2026-10-01 1238200|1238200|2026-10-01 1238200|0|같은 관측|1229400 / 1200000|
|context/hy |2026-12-09 3.65|3.48|2026-12-02 3.48|0.17|새 관측|2.8 / 2.89|
|context/m2Demand |2026-10-01 7309800|7309800|2026-10-01 7309800|0|같은 관측|6827200 / 5704800|
|context/unrate |2026-11-01 4|4|2026-10-01 4.1|0|새 관측|4.3 / 4.5|
|context/iorb |2026-12-09 3.9|3.9|2026-12-02 3.9|0|새 관측|3.65 / 3.9|
|context/sofr |2026-12-09 3.91|3.99|2026-12-02 3.99|-0.08|새 관측|3.59 / 3.93|
|context/nfci |2026-12-04 -0.422|-0.423|2026-11-27 -0.407|0.001|새 관측|-0.505 / -0.509|
|context/dtwexbgs |2026-12-04 124.5892|124.4114|2026-11-27 123.9881|0.1778|새 관측|120.0831 / 120.6766|
|context/deposits |2026-11-25 19899706.6|19899706.6|2026-11-18 19918549.2|0|새 관측|19323255.8 / 18476299.8|
|context/dfii10 |2026-12-09 2.81|2.91|2026-12-02 2.91|-0.1|새 관측|2.21 / 1.92|
|sloos_ci_standards/DRTSCILM lines|2026-10-01 1.7|1.7|2026-10-01 1.7|0|같은 관측|8.1 / 6.5|
|h8_ci_loans/TOTCI lines|2026-11-25 3018.2649|3018.2649|2026-11-18 3007.4514|0|새 관측|2894.9885 / 2698.0609|
|sloos_ci_demand/DRSDCILM lines|2026-10-01 -11.7|-11.7|2026-10-01 -11.7|0|같은 관측|4.8 / 11.5|
|h8_loans_to_nondepository/LNFACBW027SBOG lines|2026-11-25 2131.6144|2131.6144|2026-11-18 2137.5731|0|새 관측|1992.5695 / 1794.9453|
|h8_large_vs_small_banks/DPSLCBW027SBOG lines|2026-11-25 12567.8919|12567.8919|2026-11-18 12580.8786|0|새 관측|12188.9152 / 11605.7686|
|h8_large_vs_small_banks/DPSSCBW027SBOG lines|2026-11-25 5715.637|5715.637|2026-11-18 5710.4985|0|새 관측|5644.4326 / 5477.2495|
|h8_large_vs_small_banks/LLBLCBW027SBOG lines|2026-11-25 8032.8906|8032.8906|2026-11-18 8024.5165|0|새 관측|7786.8913 / 7449.3736|
|h8_large_vs_small_banks/LLBSCBW027SBOG lines|2026-11-25 4780.2236|4780.2236|2026-11-18 4777.5682|0|새 관측|4663.769 / 4545.8853|
|hy_oas/BAMLH0A0HYM2 lines|2026-12-09 3.65|3.48|2026-12-02 3.48|0.17|새 관측|2.8 / 2.89|
|hy_oas/BAMLH0A0HYM2EY comparisonLines|2026-12-09 8.47|8.4|2026-12-02 8.4|0.07|새 관측|7.07 / 6.68|
|cp_spread/cp_spread lines|2026-12-08 0.37|0.26|2026-12-02 0.26|0.11|새 관측|0.4 / 0.35|
|cp_spread/RIFSPPNA2P2D90NB comparisonLines|2026-12-08 4.63|4.48|2026-12-02 4.48|0.15|새 관측|4.03 / 3.99|
|cp_spread/DTB3 comparisonLines|2026-12-08 4.26|4.22|2026-12-02 4.22|0.04|새 관측|3.63 / 3.64|
|ccc_oas/BAMLH0A3HYC lines|2026-12-09 13.69|13.46|2026-12-02 13.46|0.23|새 관측|9.57 / 8.76|
|ccc_oas/BAMLH0A3HYCEY comparisonLines|2026-12-09 18.43|18.29|2026-12-02 18.29|0.14|새 관측|13.8 / 12.49|
|bdc_price_to_nav/price:ARCC lines|2026-12-09 0.96168|0.98654|2026-12-02 0.98654|-0.02486|새 관측|0.97192 / 1.04948|
|bdc_price_to_nav/price:OBDC lines|2026-12-09 0.72696|0.76047|2026-12-02 0.76047|-0.03352|새 관측|0.77169 / 0.8959|
|bdc_price_to_nav/price:FSK lines|2026-12-09 0.60066|0.62473|2026-12-02 0.62473|-0.02407|새 관측|0.58417 / 0.70578|
|ig_oas/BAMLC0A0CM lines|2026-12-09 0.95|0.94|2026-12-02 0.94|0.01|새 관측|0.75 / 0.79|
|ig_oas/BAMLC0A0CMEY comparisonLines|2026-12-09 5.91|5.99|2026-12-02 5.99|-0.08|새 관측|5.23 / 4.88|
|corporate_bond_issuance/sifma:issuance:total lines|2026-11-30 228.87796|228.87796|2026-11-30 228.87796|0|같은 관측|219.36979 / 187.88372|
|corporate_bond_issuance/manual:issuance:IG lines|— 결측|결측|— 결측|결측|결측|결측 / 결측|
|corporate_bond_issuance/manual:issuance:HY lines|— 결측|결측|— 결측|결측|결측|결측 / 결측|
|cp_outstanding/COMPOUT lines|2026-12-09 1479.72669|1476.45245|2026-12-02 1476.45245|3.27424|새 관측|1412.72048 / 1305.48224|
|bdc_credit_quality/manual:ARCC:nonaccrual_fv lines|2026-09-30 1.4|1.4|2026-09-30 1.4|0|같은 관측|1.2 / 1|
|bdc_credit_quality/manual:ARCC:nonaccrual_cost lines|2026-09-30 2.4|2.4|2026-09-30 2.4|0|같은 관측|2.1 / 1.8|
|bdc_credit_quality/manual:ARCC:pik lines|2026-09-30 16.3827|16.3827|2026-09-30 16.3827|0|같은 관측|15.20315 / 15.47315|
|bdc_credit_quality/manual:OBDC:nonaccrual_fv lines|2026-09-30 0.8|0.8|2026-09-30 0.8|0|같은 관측|1 / 결측|
|bdc_credit_quality/manual:OBDC:nonaccrual_cost lines|2026-09-30 2.9|2.9|2026-09-30 2.9|0|같은 관측|2 / 결측|
|bdc_credit_quality/manual:OBDC:pik lines|2026-09-30 9.85114|9.85114|2026-09-30 9.85114|0|같은 관측|11.69079 / 9.53197|
|bdc_credit_quality/manual:FSK:nonaccrual_fv lines|2026-09-30 3.4|3.4|2026-09-30 3.4|0|같은 관측|4.2 / 2.9|
|bdc_credit_quality/manual:FSK:nonaccrual_cost lines|2026-09-30 6.4|6.4|2026-09-30 6.4|0|같은 관측|8.1 / 5|
|bdc_credit_quality/manual:FSK:pik lines|2026-09-30 15.64626|15.64626|2026-09-30 15.64626|0|같은 관측|12.5 / 14.20912|
|leveraged_loans/price:BKLN lines|2026-12-09 20.51|20.5|2026-12-02 20.5|0.01|새 관측|19.7583 / 19.69689|
|leveraged_loans/price:SRLN lines|2026-12-09 39.94|39.98|2026-12-02 39.98|-0.04|새 관측|38.80043 / 38.49755|
|cp_credit_spread/cp_credit_spread lines|2026-12-08 0.27|0.26|2026-12-02 0.26|0.01|새 관측|0.31 / 0.2|
|cp_credit_spread/RIFSPPNA2P2D30NB comparisonLines|2026-12-08 4.45|4.4|2026-12-02 4.4|0.05|새 관측|3.99 / 4.06|
|cp_credit_spread/DCPN30 comparisonLines|2026-12-08 4.18|4.14|2026-12-02 4.14|0.04|새 관측|3.68 / 3.86|
|cp_credit_spread/RIFSPPNA2P2D30NB rawRateLines|2026-12-09 4.46|4.4|2026-12-02 4.4|0.06|새 관측|3.96 / 4.03|
|cp_credit_spread/DCPN30 rawRateLines|2026-12-08 4.18|4.14|2026-12-02 4.14|0.04|새 관측|3.68 / 3.86|
|cp_treasury_spread/cp_treasury_spread lines|2026-12-08 0.08|0.01|2026-12-02 0.01|0.07|새 관측|0.08 / 0.19|
|cp_treasury_spread/DCPN30 comparisonLines|2026-12-08 4.18|4.14|2026-12-02 4.14|0.04|새 관측|3.68 / 3.86|
|cp_treasury_spread/DTB4WK comparisonLines|2026-12-08 4.1|4.13|2026-12-02 4.13|-0.03|새 관측|3.6 / 3.67|
|cp_treasury_spread/DCPN30 rawRateLines|2026-12-08 4.18|4.14|2026-12-02 4.14|0.04|새 관측|3.68 / 3.86|
|cp_treasury_spread/DTB4WK rawRateLines|2026-12-09 4.1|4.13|2026-12-02 4.13|-0.03|새 관측|3.61 / 3.66|

## H41 기간·수준·롤링 효과

단위: 증감 억 달러。26/52/104주는 월말·월초 단일 주간이 거시방향으로 확대 해석되는 것을 막기 위해 선택. 순유동성은1년전보다 높지만 반년전보다소폭낮고 2년전과거의동일. 준비금은1년전보다높고 반년·2년전보다낮음.11월중순회복→월말감소→12월초반등의 경로를 함께 확인.

```json
{
  "fed": [
    {
      "weeks": 1,
      "from": "2026-12-02",
      "net": 1312.36,
      "levels": {
        "current": 5590205,
        "previous": 5458969
      },
      "delta": {
        "total": 53.34,
        "treast": 54.16,
        "mbs": 0,
        "agency": 0,
        "soma": 54.16,
        "discount": -2.66,
        "repo": -25.92,
        "swap": 0.03,
        "reserves": 1316.77,
        "rrp": -42.62,
        "tga": -1216.4,
        "currency": 20.3,
        "liabResidual": -24.71
      }
    },
    {
      "weeks": 4,
      "from": "2026-11-11",
      "net": 797.25,
      "levels": {
        "current": 5590205,
        "previous": 5510480
      },
      "delta": {
        "total": -157.6,
        "treast": 156.79,
        "mbs": -139.32,
        "agency": 0,
        "soma": 17.47,
        "discount": -4.09,
        "repo": 0.07,
        "swap": -0.5,
        "reserves": 729.33,
        "rrp": -63.76,
        "tga": -891.09,
        "currency": 247.57,
        "liabResidual": -179.65
      }
    },
    {
      "weeks": 13,
      "from": "2026-09-09",
      "net": 429.54,
      "levels": {
        "current": 5590205,
        "previous": 5547251
      },
      "delta": {
        "total": 24.88,
        "treast": 499.49,
        "mbs": -439.95,
        "agency": 0,
        "soma": 59.54,
        "discount": 30.21,
        "repo": 0.06,
        "swap": 0.2,
        "reserves": 64.02,
        "rrp": -197.86,
        "tga": -206.8,
        "currency": 342.78,
        "liabResidual": 22.74
      }
    },
    {
      "weeks": 26,
      "from": "2026-06-10",
      "net": -168.1,
      "levels": {
        "current": 5590205,
        "previous": 5607015
      },
      "delta": {
        "total": 177.1,
        "treast": 1223.67,
        "mbs": -951.96,
        "agency": 0,
        "soma": 271.71,
        "discount": 22.53,
        "repo": 0.07,
        "swap": 0.93,
        "reserves": -685.44,
        "rrp": 125.79,
        "tga": 219.41,
        "currency": 530.27,
        "liabResidual": -12.93
      }
    },
    {
      "weeks": 52,
      "from": "2025-12-10",
      "net": 1882.88,
      "levels": {
        "current": 5590205,
        "previous": 5401917
      },
      "delta": {
        "total": 2038.04,
        "treast": 4133.11,
        "mbs": -1840.75,
        "agency": 0,
        "soma": 2292.36,
        "discount": 5.2,
        "repo": 0.1,
        "swap": 0.97,
        "reserves": 691.43,
        "rrp": -16.82,
        "tga": 171.98,
        "currency": 943.18,
        "liabResidual": 248.27
      }
    },
    {
      "weeks": 104,
      "from": "2024-12-11",
      "net": 3.58,
      "levels": {
        "current": 5590205,
        "previous": 5589847
      },
      "delta": {
        "total": -1543.78,
        "treast": 2866.21,
        "mbs": -3793.92,
        "agency": 0,
        "soma": -927.71,
        "discount": 62.52,
        "repo": 0.05,
        "swap": 0.24,
        "reserves": -2308.96,
        "rrp": -2664.07,
        "tga": 1116.71,
        "currency": 1607.86,
        "liabResidual": 704.68
      }
    }
  ],
  "roll": [
    {
      "weeks": 4,
      "removedWeek": {
        "from": "2026-11-04",
        "to": "2026-11-11",
        "net": 330.86,
        "tgaEffect": 241.14
      },
      "addedWeek": {
        "from": "2026-12-02",
        "to": "2026-12-09",
        "net": 1312.36,
        "tgaEffect": 1216.4
      }
    },
    {
      "weeks": 13,
      "removedWeek": {
        "from": "2026-09-02",
        "to": "2026-09-09",
        "net": 1121.53,
        "tgaEffect": 1006.59
      },
      "addedWeek": {
        "from": "2026-12-02",
        "to": "2026-12-09",
        "net": 1312.36,
        "tgaEffect": 1216.4
      }
    }
  ]
}
```

## 국채·입찰·현금

```json
{
  "debt": {
    "currentFlow1": {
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
    "currentFlow4": {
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
    "currentFlow13": {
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
    },
    "previousFlow1": {
      "from": "2026-11-25",
      "start": "2026-11-26",
      "end": "2026-12-02",
      "weeks": 1,
      "baselineDate": "2026-11-25",
      "observedThrough": "2026-12-02",
      "issues": 915491,
      "redemptions": 784410,
      "inflation": 2830,
      "billsNet": 21600,
      "net": 133911
    },
    "previousFlow4": {
      "from": "2026-11-04",
      "start": "2026-11-05",
      "end": "2026-12-02",
      "weeks": 4,
      "baselineDate": "2026-11-04",
      "observedThrough": "2026-12-02",
      "issues": 2931550,
      "redemptions": 2619675,
      "inflation": 11667,
      "billsNet": 186492,
      "net": 323542
    },
    "previousFlow13": {
      "from": "2026-09-02",
      "start": "2026-09-03",
      "end": "2026-12-02",
      "weeks": 13,
      "baselineDate": "2026-09-02",
      "observedThrough": "2026-12-02",
      "issues": 9038291,
      "redemptions": 8391359,
      "inflation": 19586,
      "billsNet": 356343,
      "net": 666518
    }
  },
  "auctions": {
    "count": 36,
    "skipped": 0,
    "lastIncludedAuction": "2026-12-09",
    "matrix": {
      "bills": {
        "soma": 181086.24359999996,
        "dealer": 736149.9950000001,
        "direct": 146772.31650000002,
        "indirect": 1404572.3772999998,
        "noncomp": 84516.98720000003
      },
      "notes": {
        "soma": 18863.8325,
        "dealer": 23159.731,
        "direct": 87128.8282,
        "indirect": 166806.1182,
        "noncomp": 2905.6719
      },
      "bonds": {
        "soma": 6720.4625,
        "dealer": 4911.3225,
        "direct": 9347.684799999999,
        "indirect": 26520.4897,
        "noncomp": 220.51940000000002
      },
      "tips": {
        "soma": 1958.5399,
        "dealer": 1140.3332,
        "direct": 4808.4982,
        "indirect": 12974.292,
        "noncomp": 76.8876
      },
      "frn": {
        "soma": 0,
        "dealer": 10803.975,
        "direct": 200,
        "indirect": 16981.55,
        "noncomp": 14.5476
      }
    },
    "previous": {
      "bills": {
        "soma": 167957.44009999998,
        "dealer": 749396.0800000001,
        "direct": 142940.337,
        "indirect": 1360552.4311999998,
        "noncomp": 84123.7452
      },
      "notes": {
        "soma": 39148.4957,
        "dealer": 26624.4635,
        "direct": 98125.36399999999,
        "indirect": 155621.0688,
        "noncomp": 2629.4105999999997
      },
      "bonds": {
        "soma": 6720.4625,
        "dealer": 4911.3225,
        "direct": 9347.684799999999,
        "indirect": 26520.4897,
        "noncomp": 220.51940000000002
      },
      "tips": {
        "soma": 1958.5399,
        "dealer": 1140.3332,
        "direct": 4808.4982,
        "indirect": 12974.292,
        "noncomp": 76.8876
      },
      "frn": {
        "soma": 0,
        "dealer": 10803.975,
        "direct": 200,
        "indirect": 16981.55,
        "noncomp": 14.5476
      }
    }
  }
}
```

DTS external-dts.json: 총입금673281−총출금794920=−121639백만 달러. 국채현금발행587667−현금상환638465=−50798. 기타순현금−70841. 합계와H41 −121640의 차이는1백만 반올림. SSA급여출금60125,메디케이드16919백만 등은 총지출 항목이며 그 합을 순유출의 독립적 기여로 오인하지 않음.

- 국채 잔액 순증감−45410백만과DTS순현금−50798백만은 범위·시점·물가연동원금 등이 달라 같지 않음. 발행잔액만으로 TGA 원인 추정하지 않음.
- 4주 중기채 간접55.505→60.198%,딜러9.496→8.358%. 장기채65.034/12.044% 동일표본. 12/8중기입찰이 들어오며 표본교체; 동일채권 수요 강화로 단정하지 않음.
- 12/9FOMC25bp인상,IORB4.15는12/10효력. 12/9까지SOFR−IORB+1bp에 새IORB를 적용하지 않음.
- H8새11/25는12/4공개. 비교일 재조회12/2에도11/25가들어가지만 전주고정본은11/18이므로 새반영. 최신빈티지11/18→25 기업대출+10.145bn,비은행−2.144bn. 수정전고정본과차이를 한주의변화로쓰지않음.
- CP AA30일물12/4·12/9 n.a.는 공식자료에서도확인됨. 공통일12/3·7·8의 금리차18·23·27bp. 최신공통일12/8,12/9 A2/P2 4.46만있음.30일기준유지.
- CP잔액12/9 1479.727bn,전주대비+3.274bn으로 관측공백을 시장 전체 자금이탈과 연결하지 않음.
- 회사채총발행11월동일,등급별수치결측. BDC장부Q3동일. 소급NAV출처메타를 시장당시공시로오인하지 않음.
- 보유통계2분기화면은12/9기준. Z1Q3는12/10공개된 사실을 별도 기록. 기준일 이후 발표를 이번주새관측으로 섞지않음.
- NFCI전주동결−.407은현재빈티지−.423으로수정. 이번−.422의차이를+.015로쓰지않음. ETF분배금조정가격은동일빈티지끼리비교.

## 블록 결정

- overview: write — TGA 방출로 순유동성·지준 급증. 정책인상과 총량을 분리
- amount: omit — 10월 M2 동일 관측. 총량과 준비금 설명 반복 생략
- source: write — 주간 TGA와 롤링·6개월·2년 경로를 분리
- destination: write — 지준 3조 회복과 반년 미회복을 함께 표시
- issuance: write — 순상환·현금조달·기타지출을 DTS로 분리
- auctions: write — 중기채 구성 변화와 장기채 동일 표본을 구분
- ownership: carry — 12/9 기준 화면의 2분기 보유 통계 유지. 12/10 Z1 새공개를 미발표로 오기하지 않음
- rateContext: write — 새 FOMC 결정과 다음날 IORB 시행을 명확히 구분
- spread: write — 월말 압박 완화는 지준·일별레포와 교차확인
- nfci: omit — 새 관측 −.422. 전주 과거수정 −.423 대비 .001상승으로 별도 설명가치 작음
- facilities: write — 레포 수요일·주평균과 일별거래를 구분
- h8_ci_loans: write — 새11/25 장부. frozen과 최신11/18수정 차이를 주간변화로 오인하지 않음
- h8_loans_to_nondepository: write — 주간소폭감소와 장기확대 구분
- sloos_ci_standards: omit — 같은10월 설문. H8 해설에서 필요한 부분만 연결
- sloos_ci_demand: omit — 같은10월 설문. 새수요 개선을 만들어내지 않음
- h8_large_vs_small_banks: write — 예금 소폭 엇갈림과 연간 대형우위
- corporate_bond_issuance: carry — 동일11월 월간발행. 새12월 통계처럼 서술하지 않음
- bond-dashboard: write — HY/CCC OAS 재확대. FOMC 단일원인단정 없이 장기 차환부담
- leveraged_loans: write — 작은주간변화. 수정가격 장기경로 확인
- cp-dashboard: write — 30일물 공통일과 실제 결측을 구분
- bdc_price_to_nav: write — 세회사 동반 하락. 같은Q3NAV와 평가손실 구분
- bdc_credit_quality: carry — 같은3분기 공시. 주가하락을 새로운 장부악화로 쓰지 않음
