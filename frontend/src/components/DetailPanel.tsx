import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return <Box sx={{ mb: 2.5 }}><Typography sx={{ fontWeight: 850, fontSize: ".9rem", mb: 1.25, display: "flex", alignItems: "center", gap: .75, "&::before": { content: '""', width: 3, height: 16, borderRadius: "2px", bgcolor: "primary.main", boxShadow: "0 0 10px rgba(24,199,122,.25)" } }}>{title}</Typography>{children}</Box>;
}

export function DetailFieldGrid({ fields }: { fields: Array<[string, ReactNode]> }) {
  return <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" }, gap: 2 }}>
    {fields.map(([label, value]) => <Box key={label} sx={{ minWidth: 0, p: 1.15, borderRadius: "8px", border: "1px solid", borderColor: "divider", bgcolor: "action.hover" }}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="body2" sx={{ mt: .25, fontWeight: 700, overflowWrap: "anywhere" }}>{value ?? "Não informado"}</Typography></Box>)}
  </Box>;
}
