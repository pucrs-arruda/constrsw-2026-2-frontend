import { parseIsoDate, toIsoDate } from '../ux-occupancy/br-date';

/** Seg–Sáb: domingo não tem aula (RN-01). */
export const WEEK_DAYS = 6;

const SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export interface WeekDay {
  /** `YYYY-MM-DD`. */
  iso: string;
  /** "Seg 07/12". */
  short: string;
  /** "Segunda 07/12" (rótulo acessível). */
  long: string;
}

function ddmm(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

/** Soma dias a uma data `YYYY-MM-DD` (data civil, sem hora). */
export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  if (!date) {
    return iso;
  }
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** Segunda-feira da semana da data (domingo conta como fim da semana anterior). */
export function mondayOf(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) {
    return iso;
  }
  const offset = (date.getDay() + 6) % 7;
  return addDays(iso, -offset);
}

/** Rótulos de um dia `YYYY-MM-DD` ("Ter 08/12" / "Terça 08/12"). */
export function dayOf(iso: string): WeekDay {
  const date = parseIsoDate(iso);
  if (!date) {
    return { iso, short: iso, long: iso };
  }
  return {
    iso,
    short: `${SHORT[date.getDay()]} ${ddmm(date)}`,
    long: `${LONG[date.getDay()]} ${ddmm(date)}`,
  };
}

/** Seg–Sáb da semana que começa em `monday`. */
export function weekDays(monday: string): WeekDay[] {
  return Array.from({ length: WEEK_DAYS }, (_, i) => dayOf(addDays(monday, i)));
}

/** "07/12 – 12/12". */
export function weekLabel(monday: string): string {
  const start = parseIsoDate(monday);
  const end = parseIsoDate(addDays(monday, WEEK_DAYS - 1));
  return start && end ? `${ddmm(start)} – ${ddmm(end)}` : '';
}

/** A semana (Seg–Sáb) toca o período `[start, end]` da turma? */
export function weekInPeriod(monday: string, start: string, end: string): boolean {
  return addDays(monday, WEEK_DAYS - 1) >= start && monday <= end;
}

/** Semana inicial: a de hoje, presa ao período da turma. */
export function initialWeek(today: string, start: string, end: string): string {
  const clamped = today < start ? start : today > end ? end : today;
  const monday = mondayOf(clamped);
  if (weekInPeriod(monday, start, end)) {
    return monday;
  }
  // Período que começa num domingo: a semana de Seg–Sáb anterior fica fora; vai para a seguinte.
  return clamped <= start ? addDays(monday, 7) : addDays(monday, -7);
}

/** `semana=` da URL: precisa ser uma segunda-feira válida dentro do período; senão `null`. */
export function parseWeekParam(raw: string | null, start: string, end: string): string | null {
  const date = parseIsoDate(raw);
  if (!raw || !date || date.getDay() !== 1) {
    return null;
  }
  return weekInPeriod(raw, start, end) ? raw : null;
}
