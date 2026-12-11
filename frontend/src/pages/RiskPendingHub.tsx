import { Box } from "@mui/material";
import { FactCheckOutlined, ScheduleOutlined, WarningAmberOutlined } from "@mui/icons-material";
import { useLocation, useNavigate } from "react-router-dom";
import { canAccessRoutine } from "../utils/routineAccess";
import { HubNavigation, type HubNavigationItem } from "../components/HubNavigation";
import { Attention } from "./Attention";
import { DataQuality } from "./DataQuality";

import { SolutionSlaQueue } from "../components/SolutionSlaQueue";
import { useAuth } from "../context/AuthContext";

type Section = "risk" | "quality" | "sla";

export function RiskPendingHub() {
  const location = useLocation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const section: Section = location.pathname.endsWith("/qualidade")
    ? "quality"
    : new URLSearchParams(location.search).get("fila") === "sla" ? "sla" : "risk";

  return (
    <Box sx={{ minWidth: 0 }}>
      <HubNavigation<Section>
        value={section}
        ariaLabel="Pendências e riscos"
        caption="ACOMPANHAMENTO OPERACIONAL"
        onChange={(value) =>
          navigate(
            value === "quality"
              ? "/pendencias-riscos/qualidade"
              : value === "sla" ? "/pendencias-riscos?fila=sla" : "/pendencias-riscos",
          )
        }
        items={([
          {
            value: "risk",
            label: "Riscos operacionais",
            icon: <WarningAmberOutlined fontSize="small" />,
          },
          { value: "sla", label: "SLA de solução", icon: <ScheduleOutlined fontSize="small" /> },
          {
            value: "quality",
            label: "Qualidade dos dados",
            icon: <FactCheckOutlined fontSize="small" />,
          },
        ] satisfies HubNavigationItem<Section>[]).filter(item => user && canAccessRoutine(user, item.value === "quality" ? "data-quality" : "attention"))}
      />

      {section === "quality" ? <DataQuality /> : section === "sla" ? <SolutionSlaQueue key={user?.id} /> : <Attention />}
    </Box>
  );
}
