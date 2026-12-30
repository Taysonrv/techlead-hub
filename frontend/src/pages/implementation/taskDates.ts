const dayInBrasilia = new Intl.DateTimeFormat("en-CA", {
  timeZone:"America/Sao_Paulo", day:"2-digit", month:"2-digit", year:"numeric",
});
const instantInBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone:"America/Sao_Paulo", dateStyle:"short", timeStyle:"short",
});

export function taskDeadline(value:string|null, active:boolean, now = new Date()) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(+date)) return {time:"Não informado", risk:null};
  const time = instantInBrasilia.format(date);
  if (!active) return {time,risk:null};
  const days = (Date.parse(dayInBrasilia.format(date)) - Date.parse(dayInBrasilia.format(now))) / 86400000;
  const risk = date < now ? "Vencido" : days===0 ? "Vence hoje" : days<=2 ? "Até 2 dias" : "No prazo";
  return {time,risk};
}
