import { describe, expect, it } from 'vitest';
import { b3Session, isTradingDay, pricesAreFinal } from '../../../frontend/src/lib/b3Hours';

const at = (brasilia: string) => b3Session(new Date(`${brasilia}:00-03:00`));

/** Dias de semana sem pregão no ano, pela regra. */
function closedWeekdays(year: number): string[] {
  const out: string[] = [];
  for (let d = Date.UTC(year, 0, 1); d < Date.UTC(year + 1, 0, 1); d += 86_400_000) {
    const day = new Date(d).toISOString().slice(0, 10);
    if (new Date(d).getUTCDay() % 6 !== 0 && !isTradingDay(day)) out.push(day.slice(5));
  }
  return out;
}

describe('b3Hours', () => {
  it('matches the official B3 calendars of 2026 and 2027', () => {
    expect(closedWeekdays(2026)).toEqual(['01-01', '02-16', '02-17', '04-03', '04-21', '05-01', '06-04', '09-07',
      '10-12', '11-02', '11-20', '12-24', '12-25', '12-31']);
    expect(closedWeekdays(2027)).toEqual(['01-01', '02-08', '02-09', '03-26', '04-21', '05-27', '09-07', '10-12',
      '11-02', '11-15', '12-24', '12-31']);
  });

  it('opens at 10:00 and closes at 17:55, to the minute', () => {
    expect(at('2026-12-16T09:59')).toEqual({ open: false, opens: '10:00', day: '2026-12-16', when: 'today' });
    expect(at('2026-12-16T10:00')).toEqual({ open: true, closes: '17:55' });
    expect(at('2026-12-16T17:54')).toEqual({ open: true, closes: '17:55' });
    expect(at('2026-12-16T17:55')).toEqual({ open: false, opens: '10:00', day: '2026-12-17', when: 'tomorrow' });
  });

  it('follows the US daylight saving time on the dates B3 changed', () => {
    expect(at('2026-03-06T12:00')).toEqual({ open: true, closes: '17:55' });
    expect(at('2026-03-09T12:00')).toEqual({ open: true, closes: '16:55' });
    expect(at('2026-10-30T12:00')).toEqual({ open: true, closes: '16:55' });
    expect(at('2026-11-03T12:00')).toEqual({ open: true, closes: '17:55' });
    expect(at('2027-03-15T12:00')).toEqual({ open: true, closes: '16:55' });
  });

  it('skips weekends and holidays to the next session', () => {
    expect(at('2026-12-18T20:00')).toMatchObject({ day: '2026-12-21', when: 'later' });
    expect(at('2026-12-20T20:00')).toMatchObject({ day: '2026-12-21', when: 'tomorrow' });
    expect(at('2026-12-23T20:00')).toMatchObject({ day: '2026-12-28', when: 'later' });
    expect(at('2026-12-30T20:00')).toMatchObject({ day: '2027-01-04', when: 'later' });
  });

  it('knows when the saved prices are final', () => {
    const final = (brasilia: string) => pricesAreFinal(new Date(`${brasilia}:00-03:00`));
    expect(final('2026-12-16T10:07')).toBe(false);
    expect(final('2026-12-16T18:07')).toBe(false); // ainda pode faltar o fim do leilão, por causa do atraso
    expect(final('2026-12-16T18:22')).toBe(true);
    expect(final('2026-12-17T07:17')).toBe(true); // carga da manhã
    expect(final('2026-12-20T12:00')).toBe(true); // domingo
  });

  it('opens at 13:00 on Ash Wednesday', () => {
    expect(at('2027-02-08T12:00')).toEqual({ open: false, opens: '13:00', day: '2027-02-10', when: 'later' });
    expect(at('2027-02-10T12:59')).toMatchObject({ open: false, opens: '13:00', when: 'today' });
    expect(at('2027-02-10T13:00')).toEqual({ open: true, closes: '17:55' });
  });
});
