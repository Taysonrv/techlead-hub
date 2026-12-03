import { Box, Stack, Typography, useTheme } from "@mui/material";
import type { ReactNode } from "react";
import { aliareColors } from "../theme/theme";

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
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const neutral = appearance === "neutral";
  const accent = neutral ? (dark ? "#94baff" : "#385cae") : aliareColors.green;

  return (
    <Stack
      direction={{ xs: "column", lg: "row" }}
      sx={{
        justifyContent: "space-between",
        alignItems: { xs: "stretch", lg: "center" },
        gap: { xs: 1.2, sm: 1.4, lg: 2 },
        minWidth: 0,
        mb: neutral ? 0 : { xs: 2, md: 2.75 },
        position: "relative",
        overflow: "hidden",
        p: { xs: 1.75, sm: 2.4, md: 3 },
        minHeight: { xs: 0, md: neutral ? 122 : 142 },
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        borderRadius: "var(--hub-radius-lg)",
        isolation: "isolate",
        border: "1px solid",
        borderColor: neutral ? "divider" : dark
          ? "rgba(76,190,230,.18)"
          : "rgba(15,118,110,.12)",
        backgroundColor: dark ? "#0C1E33" : "#F5F8FC",
        boxShadow: neutral ? "none" : "var(--hub-shadow-card)",
        "&::before": {
          content: '""',
          position: "absolute",
          inset: "0 auto 0 0",
          width: neutral ? 3 : 5,
          background: neutral ? accent :
            "linear-gradient(180deg, #18C77A 0%, #22D3EE 62%, transparent 100%)",
          opacity: dark ? 0.95 : 0.78,
        },

      }}
    >
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
          borderRadius: "inherit",
          pointerEvents: "none",
          background: neutral ? (dark ? "linear-gradient(110deg, #192539, #111b2b)" : "linear-gradient(110deg, #f0f5fd, #ffffff 78%)") : dark
            ? "radial-gradient(circle at 0% 35%, rgba(24,199,122,.14) 0%, rgba(24,199,122,.055) 24%, transparent 50%), linear-gradient(100deg, rgba(8,35,53,.99) 0%, rgba(10,31,52,.99) 48%, #0C1E33 100%)"
            : "radial-gradient(circle at 0% 35%, rgba(24,199,122,.09) 0%, rgba(24,199,122,.035) 26%, transparent 52%), linear-gradient(100deg, #F7FCFA 0%, #F8FBFC 50%, #F5F8FC 100%)",
        }}
      />
      <Box sx={{ position: "relative", zIndex: 1, minWidth: 0, flex: 1 }}>
        {eyebrow && <Stack direction="row" spacing={0.9} sx={{ alignItems: "center" }}>
          <Box
            sx={{
              width: 28,
              height: 3,
              borderRadius: "2px",
              bgcolor: accent,
              boxShadow: dark && !neutral ? "0 0 12px rgba(24,199,122,.30)" : "none",
            }}
          />
          <Typography
            variant="caption"
            sx={{
              fontWeight: 800,
              letterSpacing: ".085em",
              textTransform: "uppercase",
              color: neutral ? accent : dark ? "#5BE7AD" : aliareColors.greenDark,
            }}
          >
            {eyebrow}
          </Typography>
        </Stack>}

        <Typography
          component="h1"
          sx={{
            mt: eyebrow ? .65 : 0,
            fontWeight: 820,
            letterSpacing: "-.028em",
            fontSize: {
              xs: "clamp(1.4rem, 5.5vw, 1.75rem)",
              sm: "2rem",
              md: "2.3rem",
              xl: "2.5rem",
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
