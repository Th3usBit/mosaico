// Horário do pregão regular de ações da B3, sempre no calendário e no relógio de Brasília.
//
// Fontes (ofícios circulares da B3):
//   * 10:00 às 16:55 com horário de verão nos EUA (005/2026-PRE) e às 17:55 sem ele (050/2026-VNC). A B3 troca no
//     primeiro pregão depois da mudança em Nova York, então o fuso de lá já diz qual dos dois vale.
//   * Feriados (041/2026-VNC e 057/2026-VNC): os fixos e os que dependem da Páscoa. A regra dá as mesmas datas das
//     listas oficiais de 2026 e 2027 (ver os testes), e não precisa de uma lista nova por ano.
//   * Quarta-feira de Cinzas: abre às 13:00.
// Se a B3 mudar o horário ou fechar num dia fora da regra, é aqui que se ajusta.
import { B3_TIME_ZONE } from './format';

const DAY = 86_400_000;
/** Dias fixos sem pregão, em mês-dia. */
const FIXED = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-24', '12-25']);

export type Session =
  | { open: true; closes: string }
  | { open: false; opens: string; day: string; when: 'today' | 'tomorrow' | 'later' };

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const weekday = (day: string) => new Date(ms(day)).getUTCDay();

/** Domingo de Páscoa (algoritmo gregoriano de Meeus). */
function easter(year: number): number {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Dias até a Páscoa do mesmo ano (negativo: antes dela). */
const fromEaster = (day: string) => Math.round((ms(day) - easter(Number(day.slice(0, 4)))) / DAY);

/** Último dia útil do ano: os bancos só têm expediente interno e não há pregão. */
function lastWeekdayOfYear(day: string): boolean {
  let last = Date.UTC(Number(day.slice(0, 4)), 11, 31);
  while (weekday(iso(last)) % 6 === 0) last -= DAY;
  return day === iso(last);
}

/** Há pregão neste dia (AAAA-MM-DD, em Brasília)? */
export function isTradingDay(day: string): boolean {
  if (weekday(day) % 6 === 0 || FIXED.has(day.slice(5)) || lastWeekdayOfYear(day)) return false;
  return ![-48, -47, -2, 60].includes(fromEaster(day)); // Carnaval (2 dias), Sexta-feira Santa, Corpus Christi
}

const opensAt = (day: string) => (fromEaster(day) === -46 ? '13:00' : '10:00');

function closesAt(day: string): string {
  const newYorkNoon = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/New_York' })
    .format(new Date(`${day}T16:00:00Z`));
  return newYorkNoon === '12' ? '16:55' : '17:55';
}

/** A partir desta hora os preços do dia são finais: o pregão e o after-market acabaram, e já passaram os 15 min de atraso. */
const FINAL_AT = '18:15';

/** Os preços gravados neste instante são de um fechamento, ou seja, foram gravados fora do pregão? */
export function pricesAreFinal(at: Date): boolean {
  const today = at.toLocaleDateString('en-CA', { timeZone: B3_TIME_ZONE });
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: B3_TIME_ZONE });
  return !isTradingDay(today) || time >= FINAL_AT || time < opensAt(today);
}

/** O pregão está aberto agora? Se não, quando abre. */
export function b3Session(now: Date): Session {
  const today = now.toLocaleDateString('en-CA', { timeZone: B3_TIME_ZONE });
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: B3_TIME_ZONE });
  if (isTradingDay(today)) {
    if (time < opensAt(today)) return { open: false, opens: opensAt(today), day: today, when: 'today' };
    if (time < closesAt(today)) return { open: true, closes: closesAt(today) };
  }
  let next = ms(today) + DAY;
  while (!isTradingDay(iso(next))) next += DAY;
  return { open: false, opens: opensAt(iso(next)), day: iso(next), when: next - ms(today) === DAY ? 'tomorrow' : 'later' };
}
