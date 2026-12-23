import { portfolioFromUrl, portfolioPath } from "../utils/portfolio";
import { Box } from "@mui/material";
import { ConfirmationNumberOutlined, ViewKanbanOutlined } from "@mui/icons-material";
import { useLocation, useNavigate } from "react-router-dom";
import { HubNavigation } from "../components/HubNavigation";
import { Tickets } from "./Tickets";
import { MyOperation } from "./MyOperation";

type Section = "tickets" | "mine";

export function OperationsHub() {
  const location = useLocation();
  const portfolio = portfolioFromUrl(new URLSearchParams(location.search).get("carteira"));
  const navigate = useNavigate();
  const section: Section = location.pathname.endsWith("/minha-operacao")
    ? "mine"
    : "tickets";

  return (
    <Box sx={{ minWidth: 0 }}>
      <HubNavigation<Section>
        value={section}
        ariaLabel="Operação"
        caption="OPERAÇÃO"
        onChange={(value) =>
          navigate(
            portfolioPath(value === "mine"
              ? "/operacao/minha-operacao"
              : "/operacao/tickets", portfolio),
          )
        }
        items={[
          {
            value: "tickets",
            label: "Tickets",
            icon: <ConfirmationNumberOutlined fontSize="small" />,
          },
          {
            value: "mine",
            label: "Minha Operação",
            icon: <ViewKanbanOutlined fontSize="small" />,
          },
        ]}
      />

      {section === "mine" ? <MyOperation key={portfolio} portfolio={portfolio} /> : <Tickets />}
    </Box>
  );
}
