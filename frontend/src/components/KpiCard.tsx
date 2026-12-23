import {
  Box,
  Card,
  CardContent,
  IconButton,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { darken, getContrastRatio, lighten } from "@mui/material/styles";
import { ArrowOutwardRounded, InfoOutlined, StarBorderRounded, StarRounded } from "@mui/icons-material";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { readFavorites, toggleFavorite } from "../utils/favorites";
import { kpiLayout } from "../theme/layoutTokens";
import { aliareColors } from "../theme/theme";

type KpiCardProps = {
  title: string;
  value: ReactNode;
  subtitle?: string;
  info?: string;
  infoContent?: ReactNode;
  footer?: ReactNode;
  icon?: ReactNode;
  progress?: number;
  metadata?: {
    source?: string;
    periodRule?: string;
    denominator?: string;
    updatedAt?: string;
  };
  accent?: string;
  active?: boolean;
  density?: "default" | "compact";
  appearance?: "neutral";
  onClick?: () => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
};

export function KpiCard({
  title,
  value,
  subtitle,
  info,
  metadata,
  infoContent,
  footer,
  icon,
  progress,
  accent = aliareColors.green,
  active = false,
  density = "default",
  appearance,
  onClick,
  favorite,
  onToggleFavorite,
}: KpiCardProps) {
  const { user } = useAuth();
  const location = useLocation();
  const favoriteId = "card:" + location.pathname + ":" + title;
  const targetId = "favorite-card-" + encodeURIComponent(title);
  const [autoFavorite, setAutoFavorite] = useState(false);
  useEffect(() => {
    const refresh = () => setAutoFavorite(user?.id != null && readFavorites(user.id).some((item) => item.id === favoriteId));
    refresh();
    window.addEventListener("techlead-favorites-changed", refresh);
    return () => window.removeEventListener("techlead-favorites-changed", refresh);
  }, [user?.id, favoriteId]);
  const selectedFavorite = onToggleFavorite ? favorite : autoFavorite;
  const handleFavorite = onToggleFavorite ?? (() => {
    if (user?.id == null) return;
    toggleFavorite(user.id, { id: favoriteId, label: title, path: location.pathname + "#" + targetId, kind: "card" });
  });
  const explanation = info || (!metadata ? subtitle : undefined);
  const theme = useTheme();
  const compact = density === "compact";
  const padding = compact ? 1.5 : kpiLayout.padding;
  // Keep the metric's semantic hue, adapting low-contrast colors to the surface.
  const tone = theme.palette.mode === "dark" ? lighten : darken;
  const ink = /^#[0-9a-f]{6}$/i.test(accent)
    ? [accent, tone(accent, .24), tone(accent, .44), tone(accent, .64)]
        .find(color => getContrastRatio(color, theme.palette.background.paper) >= 4.5) ?? theme.palette.text.primary
    : accent;

  return (
    <Card
      elevation={0}
      data-kpi-card
      id={onToggleFavorite ? undefined : targetId}
      data-active={active}
      data-interactive={Boolean(onClick)}
      sx={{
        "--card-accent": ink, width: "100%", minWidth: 0, height: "auto",
        minHeight: compact ? 104 : kpiLayout.height,
        display: "flex", flexDirection: "column", containerType: "inline-size",
        borderColor: active ? ink : "var(--hub-border)",
        boxShadow: appearance === "neutral" ? "none" : "var(--hub-shadow-card)",
        ...(active && { backgroundColor: "color-mix(in srgb, var(--card-accent) 9%, var(--hub-surface))" }),
        ...(onClick && { "&:hover": { borderColor: ink } }),
      }}
    >
      <CardContent sx={{
        display: "flex", flexDirection: "column", flex: 1, p: padding, "&:last-child": { pb: padding },
      }}>
        {onClick && <button type="button" className="hub-kpi-open" aria-pressed={active}
          aria-label={`${title}. ${typeof value === "number" || typeof value === "string" ? value : ""} ${subtitle ?? ""}`}
          onClick={onClick} />}
        <Stack direction="row" sx={{ alignItems: "center", gap: .9, minWidth: 0 }}>
          {icon && <span className="hub-card-symbol" aria-hidden="true">{icon}</span>}
          <Typography
            title={title}
            variant="body2"
            sx={{
              fontWeight: 750,
              fontSize: kpiLayout.titleSize,
              whiteSpace: "normal",
              overflowWrap: "anywhere",
              letterSpacing: "-.004em",
              lineHeight: 1.3,
              minWidth: 0,
              flex: 1,
            }}
          >
            {title}
          </Typography>

          <Stack className="hub-kpi-tools" direction="row" sx={{ alignItems: "center", flexShrink: 0 }}>
          {infoContent ? <Box onClick={event => event.stopPropagation()}>{infoContent}</Box> : explanation || metadata ? (
            <Tooltip
              title={
                <Stack spacing={0.45}>
                  {explanation ? <Typography variant="caption">{explanation}</Typography> : null}
                  {metadata?.source ? (
                    <Typography variant="caption">
                      <b>Fonte:</b> {metadata.source}
                    </Typography>
                  ) : null}
                  {metadata?.periodRule ? (
                    <Typography variant="caption">
                      <b>Período:</b> {metadata.periodRule}
                    </Typography>
                  ) : null}
                  {metadata?.denominator ? (
                    <Typography variant="caption">
                      <b>Denominador:</b> {metadata.denominator}
                    </Typography>
                  ) : null}
                  {metadata?.updatedAt ? (
                    <Typography variant="caption">
                      <b>Atualização:</b> {metadata.updatedAt}
                    </Typography>
                  ) : null}
                </Stack>
              }
            >
              <IconButton
                size="small"
                aria-label={"Informações sobre " + title}
                onClick={(event) => event.stopPropagation()}
                sx={{
                  p: 0.25,
                  mt: -0.25,
                  mr: -0.25,
                  color: "text.secondary",
                  flexShrink: 0,
                }}
              >
                <InfoOutlined sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          ) : null}
          {user?.id != null && (
            <Tooltip title={selectedFavorite ? "Remover dos favoritos" : "Favoritar card"}>
              <IconButton size="small" aria-label={selectedFavorite ? "Remover dos favoritos" : "Favoritar card"}
                onClick={event => { event.stopPropagation(); handleFavorite(); }}
                sx={{ color: selectedFavorite ? "warning.main" : "text.secondary" }}>
                {selectedFavorite ? <StarRounded /> : <StarBorderRounded />}
              </IconButton>
            </Tooltip>
          )}
          </Stack>
        </Stack>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, my: compact ? .55 : .9 }}>
        <Typography
          title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
          sx={{
            flex: 1, minWidth: 0, overflowWrap: "anywhere",
            fontWeight: 760, color: ink,
            letterSpacing: "-.03em",
            fontSize: density === "compact"
              ? { xs: "1.35rem", md: "1.48rem", xl: "1.58rem" }
              : kpiLayout.valueSize,
            lineHeight: 1.15,
            fontVariantNumeric: "tabular-nums",
            fontFeatureSettings: "\"tnum\"",
          }}
        >
          {value}
        </Typography>
        {onClick && <ArrowOutwardRounded aria-hidden="true" sx={{ fontSize: 18, color: "text.secondary" }} />}
        </Box>
        {progress !== undefined && <LinearProgress
          variant="determinate"
          value={Number.isFinite(progress) ? Math.max(0, Math.min(100, progress)) : 0}
          aria-label={"Percentual de " + title}
          sx={{ mb: 1, height: 7, borderRadius: 8, bgcolor: "var(--hub-card-track)", "& .MuiLinearProgress-bar": { bgcolor: accent } }}
        />}
        <Box sx={{ mt: "auto" }}>
          {subtitle ? (
            <Typography
              title={subtitle}
              variant="caption"
              color="text.secondary"
              sx={{
                display: "block", fontSize: ".83rem", overflowWrap: "anywhere",
                minHeight: 16,
                lineHeight: 1.35,
              }}
            >
              {subtitle}
            </Typography>
          ) : null}
          {footer && <Box className="hub-kpi-footer">{footer}</Box>}
        </Box>
      </CardContent>
    </Card>
  );
}
