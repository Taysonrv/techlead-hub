import { Box, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description: string;
  meta?: ReactNode;
  action?: ReactNode;
  appearance?: "neutral";
};

export function PageHeader({
  eyebrow,
  title,
  description,
  meta,
  action,
  appearance,
}: PageHeaderProps) {
  const neutral = appearance === "neutral";
  const accent = neutral ? "var(--hub-info)" : "var(--hub-action-text)";

  return (
    <Stack
      direction={{ xs: "column", lg: "row" }}
      sx={{
        justifyContent: "space-between",
        alignItems: { xs: "stretch", lg: "center" },
        gap: { xs: 1.2, sm: 1.4, lg: 2 },
        minWidth: 0,
        mb: neutral ? 0 : { xs: 1.75, md: 2.25 },
        position: "relative",
        overflow: "hidden",
        p: { xs: 1.75, sm: 2.25, md: 2.5 },
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        borderRadius: "var(--hub-radius-lg)",
        isolation: "isolate",
        border: "1px solid",
        borderColor: "divider",
        backgroundColor: "var(--hub-surface)",
        boxShadow: neutral ? "none" : "var(--hub-shadow-card)",
        "&::before": {
          content: '""',
          position: "absolute",
          inset: "0 auto 0 0",
          width: 3,
          backgroundColor: neutral ? "var(--hub-info)" : "var(--hub-accent)",
        },

      }}
    >
      <Box sx={{ position: "relative", zIndex: 1, minWidth: 0, flex: 1 }}>
        {eyebrow && (
          <Typography
            variant="caption"
            sx={{
              display: "block",
              fontWeight: 800,
              letterSpacing: ".085em",
              textTransform: "uppercase",
              color: accent,
            }}
          >
            {eyebrow}
          </Typography>
        )}

        <Typography
          component="h1"
          sx={{
            mt: eyebrow ? .65 : 0,
            fontWeight: 820,
            letterSpacing: "-.028em",
            fontSize: {
              xs: "clamp(1.4rem, 5.5vw, 1.75rem)",
              sm: "2rem",
              md: "2.2rem",
              xl: "2.35rem",
            },
            lineHeight: 1.12,
            overflowWrap: "anywhere",
          }}
        >
          {title}
        </Typography>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            mt: 0.75,
            maxWidth: 880,
            overflowWrap: "anywhere",
            lineHeight: 1.48,
          }}
        >
          {description}
        </Typography>

        {meta ? (
          <Box
            sx={{
              mt: 0.55,
              color: "text.secondary",
              fontSize: ".74rem",
              lineHeight: 1.4,
            }}
          >
            {meta}
          </Box>
        ) : null}
      </Box>

      {action ? (
        <Box
          sx={{
            position: "relative",
            zIndex: 1,
            flexShrink: 0,
            alignSelf: { xs: "stretch", lg: "center" },
            minWidth: 0,
            maxWidth: { xs: "100%", lg: "48%" },
            p: 0,
            borderRadius: 0,
            border: 0,
            bgcolor: "transparent",
            background: "transparent",
            boxShadow: "none",
            backdropFilter: "none",
            "& > *": { maxWidth: "100%", minWidth: 0 },
            "& .MuiButton-root": { width: { xs: "100%", sm: "auto" } },
          }}
        >
          {action}
        </Box>
      ) : null}
    </Stack>
  );
}
