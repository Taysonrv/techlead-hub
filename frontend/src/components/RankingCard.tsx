import { Box, Typography } from "@mui/material";
import LeaderboardOutlined from "@mui/icons-material/LeaderboardOutlined";
import { CardBase, CardPeriodHeader } from "./DashboardCards";

type RankingItem = { label: string; total: number };

export function RankingCard({ title, subtitle, data, limit = 6, emptyMessage = "Nenhum dado disponível",
  onItemClick, color = "var(--hub-green)" }: {
  title: string;
  subtitle: string;
  data: RankingItem[];
  limit?: number;
  emptyMessage?: string;
  onItemClick?: (label: string) => void;
  color?: string;
}) {
  const items = data.slice(0, limit);
  const peak = items.reduce((max, item) => Math.max(max, item.total), 1);
  return <CardBase>
    <CardPeriodHeader title={title} subtitle={subtitle} icon={<LeaderboardOutlined />} />
    {!items.length && <Typography variant="body2" color="text.secondary" sx={{ py: 3 }}>{emptyMessage}</Typography>}
    <Box sx={{ "--card-accent": color }}>
      {items.map(({ label, total }, index) => (
        <Box key={label} component={onItemClick ? "button" : "div"} type={onItemClick ? "button" : undefined}
          onClick={onItemClick ? () => onItemClick(label) : undefined}
          aria-label={onItemClick ? `Consultar ${label}: ${total}` : undefined}
          sx={{
            display: "grid", gridTemplateColumns: "30px minmax(0,1fr) minmax(0,1fr) 5ch",
            gap: 1.25, alignItems: "center", width: "100%", px: .5, py: 1.2, textAlign: "left",
            color: "inherit", background: "none", border: 0, borderBottom: "1px solid var(--hub-border)",
            cursor: onItemClick ? "pointer" : "default", font: "inherit",
            "&:hover": { bgcolor: onItemClick ? "action.hover" : undefined },
            "@container (max-width: 540px)": {
              gridTemplateColumns: "28px minmax(0,1fr) auto", rowGap: .65,
              "& .hub-card-track": { gridRow: 2, gridColumn: "2 / -1" },
            },
          }}>
          <Box component="span" aria-hidden="true" sx={{
            borderRadius: "50%", display: "grid", placeItems: "center", height: 28, width: 28,
            fontWeight: 700, fontSize: ".8rem", color,
            background: "color-mix(in srgb, var(--card-accent) 10%, transparent)",
          }}>{index + 1}</Box>
          <Typography component="span" variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{label}</Typography>
          <span className="hub-card-track"><span style={{ width: 100 * total / peak + "%" }} /></span>
          <strong style={{ textAlign: "right" }}>{total.toLocaleString("pt-BR")}</strong>
        </Box>
      ))}
    </Box>
    {items.length > 0 && onItemClick && <div className="hub-card-footer">Selecione uma linha para consultar os tickets.</div>}
  </CardBase>;
}
