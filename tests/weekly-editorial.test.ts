import { expect, it } from 'vitest';
import { weeklyEditorial, weeklyEditorialNote } from '../shared/weekly-editorial';
import { overviewEditorial, amountEditorial } from '../shared/liquidity-editorial';
import { fundingReadingByChart } from '../shared/funding-editorial';
import { chartEditorial } from '../shared/credit/chart-editorial';
import { treasuryEditorialByChart } from '../shared/treasury-comparison';

it('새 주차의 각 진입점에서 해당 그래프 해설을 연결한다', () => {
  expect(overviewEditorial('2026-10-21')[0].text).toContain('TGA');
  expect(weeklyEditorial('source','2026-10-21')[0].text).toContain('RMP');
  expect(fundingReadingByChart('2026-10-21',4,-2,true).facilities[0].text).toContain('92억');
  expect(chartEditorial('bond-dashboard','2026-10-21',4)[0].text).toContain('21bp');
  expect(treasuryEditorialByChart('2026-10-21',4,{end:'2026-10-21',weeks:4} as any,{} as any,{} as any,[]).issuance[0].text).toContain('538억');
});
it('과거 주차와 없는 주차를 섞지 않고 생략한 블록을 비워둔다', () => {
  expect(overviewEditorial('2026-10-14')[0].text).toContain('150억');
  expect(weeklyEditorial('overview','2027-02-17')).toEqual([]);
  expect(chartEditorial('sloos_ci_standards','2026-10-21',4)).toEqual([]);
  expect(amountEditorial('2026-10-21',4)[0].text).toContain('M2');
  expect(weeklyEditorial('source','2026-10-21',13)).toEqual([]);
  expect(weeklyEditorialNote('ownership','2026-10-21')).toContain('새 분기 관측이 없어');
  expect(weeklyEditorialNote('h8_ci_loans','2026-10-21')).toContain('10월 7일');
});
it('11월 11일 관측의 주차·휴일·유지 주석을 구분한다', () => {
  expect(overviewEditorial('2026-11-11')[0].text).toContain('2주 연속');
  expect(amountEditorial('2026-11-11',4)).toEqual([]);
  expect(fundingReadingByChart('2026-11-11',4,-1,true).spread[0].text).toContain('−1bp');
  expect(chartEditorial('bond-dashboard','2026-11-11',4)[0].text).toContain('33bp');
  expect(weeklyEditorialNote('spread','2026-11-11')).toContain('11월 10일');
  expect(weeklyEditorialNote('sloos_ci_demand','2026-11-11')).toContain('새 관측이 없어');
  expect(weeklyEditorialNote('auctions','2026-11-11')).toContain('불완전');
  expect(overviewEditorial('2026-11-04')[0].text).toContain('794억');
});
it('10월 28일 새 관측과 자료 지연 안내를 해당 주차에만 연결한다', () => {
  expect(overviewEditorial('2026-10-28')[0].text).toContain('TGA');
  expect(fundingReadingByChart('2026-10-28',4,4,true).spread[0].text).toContain('+4bp');
  expect(chartEditorial('bdc_credit_quality','2026-10-28',4)[0].text).toContain('새 장부');
  expect(weeklyEditorialNote('auctions','2026-10-28')).toContain('갱신 지연');
  expect(weeklyEditorialNote('ownership','2026-10-28')).toContain('새 분기 관측');
  expect(chartEditorial('corporate_bond_issuance','2026-10-28',4)).toEqual([]);
});
it('11월 4일 새 설문·월간·분기 공시와 시차 주석을 연결하고 과거 주차를 보존한다', () => {
  expect(overviewEditorial('2026-11-04')[0].text).toContain('794억');
  expect(amountEditorial('2026-11-04',4)).toEqual([]);
  expect(chartEditorial('sloos_ci_demand','2026-11-04',4)[0].text).toContain('−11.7');
  expect(chartEditorial('sloos_ci_demand','2026-10-28',4)).toEqual([]);
  expect(chartEditorial('corporate_bond_issuance','2026-11-04',4)[0].text).toContain('1,400억');
  expect(weeklyEditorialNote('bdc_price_to_nav','2026-11-04')).toContain('11월 5일 공시');
  expect(weeklyEditorialNote('auctions','2026-11-04')).toContain('공식 결과는 발표');
  expect(weeklyEditorialNote('ownership','2026-11-04')).toContain('새 분기 관측이 없어');
});

it('11월18일 새 해설과 자료 없음·유지 안내를 해당 주차에 연결한다', () => {
  expect(overviewEditorial('2026-11-18')[0].text).toContain('국채 이자 약 874억');
  expect(weeklyEditorial('source','2026-11-18')[0].text).toContain('10월 중순');
  expect(fundingReadingByChart('2026-11-18',4,0,true).spread[0].text).toContain('+3bp');
  expect(chartEditorial('bond-dashboard','2026-11-18',4)[0].text).toContain('HY는 17bp');
  expect(chartEditorial('cp-dashboard','2026-11-18',4)[0].text).toContain('5영업일');
  expect(weeklyEditorialNote('h8_ci_loans','2026-11-18')).toContain('11월 4일');
  expect(weeklyEditorialNote('sloos_ci_demand','2026-11-18')).toContain('새 관측이 없어');
  expect(weeklyEditorialNote('auctions','2026-11-18')).toContain('표시할 수 없습니다');
  expect(chartEditorial('corporate_bond_issuance','2026-11-18',4)).toEqual([]);
  expect(chartEditorial('bdc_price_to_nav','2026-11-11',4)[0].text).toContain('일부 회복');
  expect(treasuryEditorialByChart('2026-11-18',4,{end:'2026-11-18',weeks:4} as any,{counted:0} as any,{counted:2} as any,[]).auctions[0].text).toContain('유효 입찰 자료');
});


it('12월 미완료 세 주차가 서로 다른 현금 흐름과 관측 유지 안내를 연결한다', () => {
  expect(overviewEditorial('2026-12-16')[0].text).toContain('1,044억');
  expect(overviewEditorial('2026-12-23')[0].text).toContain('800억');
  expect(overviewEditorial('2026-12-30')[0].text).toContain('523억');
  expect(weeklyEditorial('amount','2026-12-16')).toEqual([]);
  expect(weeklyEditorial('overview','2026-12-30',13)).toEqual([]);
  expect(weeklyEditorialNote('h8_ci_loans','2026-12-30')).toContain('새 관측이 없어');
  expect(weeklyEditorialNote('h8_ci_loans','2026-12-23')).toBeUndefined();
  expect(weeklyEditorialNote('corporate_bond_issuance','2026-12-16')).toContain('새 관측이 없어');
  expect(weeklyEditorialNote('sloos_ci_demand','2026-12-30')).toBeUndefined();
  expect(chartEditorial('cp-dashboard','2026-12-30',4)[0].text).toContain('12월 29일');
  expect(fundingReadingByChart('2026-12-30',4,5,true).facilities[1].text).toContain('주간 평균이 모두 0');
});
