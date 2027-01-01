() => {
  const get = (id) => dash.data(id).data;
  const d = new Map(get("detalhes").map((r) => [r.ticket, r]));
  const tickets = new Map(get("tickets").map((t) => [t.ticket, { ...d.get(t.ticket), ...t }]));
  for (const [id, t] of d) if (!tickets.has(id)) tickets.set(id, t);
  const work = new Set(
    get("apontamentos")
      .filter((a) => a.dia_util)
      .map((a) => a.responsavel + a.data),
  );
  return JSON.stringify({
    position: "2026-12-31T08:56",
    warnings: [],
    holidays: [],
    tickets: [...tickets.values()],
    csat: get("csat"),
    permanencia: get("permanencia"),
    apont_ticket: get("apont_ticket").map((a) => ({ ...a, util: work.has(a.pessoa + a.data) })),
  });
};
