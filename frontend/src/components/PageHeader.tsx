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
        gap: 1.25, flexWrap: "wrap",
        minWidth: 0,
        mb: neutral ? 0 : 1.5,
        position: "relative",
        overflow: "hidden",
        p: { xs: 1.5, md: 1.75 },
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
      <Box sx={{ position: "relative", zIndex: 1, minWidth: 0, flex: { xs: "auto", lg: "1 1 330px" } }}>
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
              sm: "1.75rem",
              md: "1.9rem",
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
            flexShrink: 1,
            alignSelf: { xs: "stretch", lg: "center" },
            minWidth: 0,
            maxWidth: "100%",
            p: 0,
            borderRadius: 0,
            border: 0,
            bgcolor: "transparent",
            background: "transparent",
            boxShadow: "none",
            backdropFilter: "none",
            "& > *": { maxWidth: "100%", minWidth: 0 },
            "& > .MuiStack-root": { flexWrap: "wrap", rowGap: 1, alignItems: { sm: "center" }, "& > *": { minWidth: 0, maxWidth: "100%" } },
            "& .MuiButton-root": { minHeight: 38, whiteSpace: "normal", overflowWrap: "break-word", width: { xs: "100%", sm: "auto" } },
          }}
        >
          {action}
        </Box>
      ) : null}
    </Stack>
  );
}
