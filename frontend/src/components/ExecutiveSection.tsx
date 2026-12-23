import { HubCardHeader } from "./HubCardHeader";
import {
  Box,
  Card,
  CardContent,
} from "@mui/material";
import type { ReactNode } from "react";
import { analyticalPanelSx } from "../theme/layoutTokens";

type ExecutiveSectionProps = {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  accent?: string;
  compact?: boolean;
  appearance?: "neutral";
};

export function ExecutiveSection({
  title,
  subtitle,
  icon,
  action,
  children,
  accent = "var(--hub-cyan)",
  compact = false,
  appearance,
}: ExecutiveSectionProps) {
  const padding = compact ? { xs: 1.5, md: 1.85 } : "var(--hub-card-pad)";
  return (
    <Card elevation={0} sx={{
      ...analyticalPanelSx, "--card-accent": accent,
      ...(appearance === "neutral" && { boxShadow: "none" }),
    }}>
      <CardContent sx={{ containerType: "inline-size", p: padding, "&:last-child": { pb: padding } }}>
        {(title || subtitle || action) && (
          <HubCardHeader title={title} subtitle={subtitle} icon={icon} compact={compact}>
            {action && <Box className="hub-card-actions">{action}</Box>}
          </HubCardHeader>
        )}
        {children}
      </CardContent>
    </Card>
  );
}
