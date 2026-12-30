import { ResultPanel } from "../../components/ResultCharts";
import type { ComponentProps } from "react";
import { AccessTimeOutlined, AssignmentTurnedInOutlined, CategoryOutlined, CompareArrowsRounded,
  DonutLargeRounded, GroupsOutlined, BusinessOutlined, SentimentSatisfiedAltOutlined,
  SupportAgentOutlined, TimelineRounded, ReportProblemOutlined } from "@mui/icons-material";

const icons = new Map([
  ["trend", TimelineRounded], ["actions", ReportProblemOutlined], ["response-sla", AccessTimeOutlined],
  ["solution-sla", AssignmentTurnedInOutlined], ["csat-detail", SentimentSatisfiedAltOutlined],
  ["owners", GroupsOutlined], ["comparison", CompareArrowsRounded], ["status", DonutLargeRounded],
  ["by-type", CategoryOutlined], ["by-client", BusinessOutlined], ["by-service", SupportAgentOutlined],
]);

export function Panel(props: Omit<ComponentProps<typeof ResultPanel>, "icon">) {
  const Icon = icons.get(props.id.replace("team-results-", ""));
  return <ResultPanel {...props} icon={Icon && <Icon />} />;
}
