import type { ReactNode } from "react";
import { Box, Typography } from "@mui/material";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";

type Props = {
  title?: string;
  titleId?: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  tools?: ReactNode;
  children?: ReactNode;
  accent?: string;
  compact?: boolean;
};

/** Keep info and favorites with the title. Filters wrap as one independent group. */
export function HubCardHeader({ title, titleId, subtitle, icon = <InsightsOutlined />, tools, children, accent, compact }: Props) {
  return <Box className="hub-card-header" data-compact={compact} sx={accent ? { "--heading-color": accent } : undefined}>
    {(title || subtitle || tools) && <div className="hub-card-heading">
      {icon && <span className="hub-card-symbol" aria-hidden="true">{icon}</span>}
      <div className="hub-card-copy">
        {title && <Typography component="h2" variant="h6" id={titleId}>{title}</Typography>}
        {subtitle && <Typography component="div" variant="body2" color="text.secondary">{subtitle}</Typography>}
      </div>
      {tools && <div className="hub-card-tools">{tools}</div>}
    </div>}
    {children}
  </Box>;
}
