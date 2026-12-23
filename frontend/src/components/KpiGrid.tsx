import { Box, type BoxProps } from "@mui/material";
import { kpiLayout } from "../theme/layoutTokens";

// Use the available panel width, including when a drawer or the sidebar is open.
// A partial row shares the remaining space. Four and seven cards avoid a lone last card.
const balanced = {
  display: "flex",
  flexWrap: "wrap",
  containerType: "inline-size",
  containerName: "metrics",
  "--metric-gap": { xs: "12px", md: "16px", xl: "20px" },
  gap: "var(--metric-gap)",
  "& > *": {
    minWidth: 0,
    flex: "1 0 100%",
    "@container metrics (min-width: 435px)": {
      flexBasis: "calc((100% - var(--metric-gap)) / 2)",
    },
    "@container metrics (min-width: 660px)": {
      flexBasis: "calc((100% - 2 * var(--metric-gap)) / 3)",
      "&:first-of-type:nth-last-of-type(4), &:first-of-type:nth-last-of-type(4) ~ *": {
        flexBasis: "calc((100% - var(--metric-gap)) / 2)",
      },
    },
    "@container metrics (min-width: 885px)": {
      "&:first-of-type:is(:nth-last-of-type(4), :nth-last-of-type(n+7)), &:first-of-type:is(:nth-last-of-type(4), :nth-last-of-type(n+7)) ~ *": {
        flexBasis: "calc((100% - 3 * var(--metric-gap)) / 4)",
      },
    },
    "@container metrics (min-width: 1120px)": {
      "&:first-of-type:nth-last-of-type(5), &:first-of-type:nth-last-of-type(5) ~ *": {
        flexBasis: "calc((100% - 4 * var(--metric-gap)) / 5)",
      },
    },
  },
} as const;

export function KpiGrid({ sx, ...props }: BoxProps) {
  const styles = Array.isArray(sx) ? sx : [sx];
  const explicit = props.className?.includes("techlead-dashboard-kpis") ||
    styles.some(style => style && typeof style === "object" && "gridTemplateColumns" in style);
  return <Box {...props} data-kpi-grid sx={[
    { width: "100%", maxWidth: "100%", minWidth: 0, alignItems: "stretch" },
    explicit ? { display: "grid", gridTemplateColumns: kpiLayout.columns, gap: kpiLayout.gap, "& > *": { minWidth: 0 } } : balanced,
    ...(sx ? styles : []),
  ]} />;
}
