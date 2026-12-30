// A linha é interpolada entre duas medições, mas o detalhe usa o intervalo mais próximo.
export function nearestSeries(values: (number | null)[][], position: number, clickY: number, y: (v: number) => number) {
  const left = Math.floor(position);
  const right = Math.ceil(position);
  let nearest: number | undefined;
  let distance = Infinity;
  values.forEach((line, index) => {
    const a = line[left], b = line[right];
    if (a == null || b == null) return;
    const delta = Math.abs(y(a) + (y(b) - y(a)) * (position - left) - clickY);
    if (delta < distance) {
      nearest = index;
      distance = delta;
    }
  });
  return nearest;
}
