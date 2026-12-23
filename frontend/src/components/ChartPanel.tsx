import { HubCardHeader } from "./HubCardHeader";
import type { ReactNode } from "react";
import {
  Box,
  Card,
  CardContent,
} from "@mui/material";
import { analyticalPanelSx } from "../theme/layoutTokens";

type ChartPanelProps = {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  minHeight?: number;
  footer?: ReactNode;
};

export function ChartPanel({
  title,
  subtitle,
  action,
  children,
  minHeight = 280,
  footer,
}: ChartPanelProps) {
  return (
    <Card
      variant="outlined"
      sx={{
        ...analyticalPanelSx,
      }}
    >
      <CardContent
        sx={{
          height: "100%", containerType: "inline-size",
          p: { xs: 2, md: 2.5 },
          display: "flex",
          flexDirection: "column",
          "&:last-child": { pb: { xs: 2, md: 2.5 } },
        }}
      >
        <HubCardHeader title={title} subtitle={subtitle}>
          {action && <Box className="hub-card-actions">{action}</Box>}
        </HubCardHeader>
        <Box
          className="techlead-chart-area"
          sx={{
            position: "relative",
            flex: "1 1 auto",
            minHeight: { xs: Math.min(minHeight, 220), sm: minHeight },
            minWidth: 0,
            width: "100%",
            borderRadius: "var(--hub-radius-md)",
            "& > .recharts-responsive-container": {
              minHeight,
            },
          }}
        >
          {children}
        </Box>

        {footer ? (
          <Box
            sx={{
              mt: 1,
              pt: 1,
              borderTop: "1px solid",
              borderColor: "divider",
              color: "text.secondary",
            }}
          >
            {footer}
          </Box>
        ) : null}
      </CardContent>
    </Card>
  );
}
