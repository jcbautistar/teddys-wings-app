/** 1234 -> "$1,234". Sin Intl para que se vea igual en iOS, Android y web. */
export function formatMXN(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const whole = Math.round(Math.abs(amount)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${whole}`;
}
