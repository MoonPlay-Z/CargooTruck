// Vista previa; el backend calcula los montos definitivos.
export const ADVANCE_RATE = 0.35;
export function moneyBreakdown(gross: number, commissionRate = 0.1) {
  const round = (n: number) => Math.round(n * 100) / 100;
  const commission = round(gross * commissionRate);
  const net = round(gross - commission);
  const advance = round(net * ADVANCE_RATE);
  return { gross: round(gross), commission, net, advance, balance: round(net - advance) };
}
