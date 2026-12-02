import {
  addDays,
  initialWeek,
  mondayOf,
  parseWeekParam,
  weekDays,
  weekInPeriod,
  weekLabel,
} from './week';

describe('week', () => {
  it('addDays vira o mês e o ano', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });

  it('mondayOf: segunda é ela mesma; domingo volta para a segunda anterior', () => {
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
    expect(mondayOf('2026-12-09')).toBe('2026-12-07');
    expect(mondayOf('2026-12-12')).toBe('2026-12-07');
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(mondayOf('2026-12-01')).toBe('2026-11-30');
  });

  it('weekDays: Seg–Sáb com rótulos curtos e longos', () => {
    const days = weekDays('2026-11-30');
    expect(days.map((d) => d.iso)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
    expect(days[0].short).toBe('Seg 30/11');
    expect(days[5].long).toBe('Sábado 05/12');
  });

  it('weekLabel', () => {
    expect(weekLabel('2026-12-07')).toBe('07/12 – 12/12');
  });

  it('weekInPeriod: toca o período por qualquer dia de Seg–Sáb', () => {
    expect(weekInPeriod('2026-08-03', '2026-08-05', '2026-12-12')).toBe(true);
    expect(weekInPeriod('2026-12-07', '2026-08-03', '2026-12-07')).toBe(true);
    expect(weekInPeriod('2026-12-14', '2026-08-03', '2026-12-12')).toBe(false);
    expect(weekInPeriod('2026-07-27', '2026-08-02', '2026-12-12')).toBe(false);
  });

  it('initialWeek: semana de hoje presa ao período', () => {
    expect(initialWeek('2026-12-02', '2026-08-03', '2026-12-12')).toBe('2026-11-30');
    expect(initialWeek('2027-01-10', '2026-08-03', '2026-12-12')).toBe('2026-12-07');
    expect(initialWeek('2026-06-01', '2026-08-05', '2026-12-12')).toBe('2026-08-03');
  });

  it('initialWeek: período que começa num domingo vai para a semana seguinte', () => {
    expect(initialWeek('2026-06-01', '2026-08-02', '2026-12-12')).toBe('2026-08-03');
  });

  it('parseWeekParam: só segunda-feira válida e dentro do período', () => {
    expect(parseWeekParam('2026-12-07', '2026-08-03', '2026-12-12')).toBe('2026-12-07');
    expect(parseWeekParam('2026-12-08', '2026-08-03', '2026-12-12')).toBeNull();
    expect(parseWeekParam('2026-02-31', '2026-08-03', '2026-12-12')).toBeNull();
    expect(parseWeekParam('2026-12-14', '2026-08-03', '2026-12-12')).toBeNull();
    expect(parseWeekParam(null, '2026-08-03', '2026-12-12')).toBeNull();
  });
});
