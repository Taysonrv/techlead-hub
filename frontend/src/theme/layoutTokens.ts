/** Standard visual foundation for analytical side panels across the Hub.
 * Keeps each screen's own data, filters, actions and permission checks intact.
 */
export const detailDrawerPaperSx = {
  width: { xs: "100%", sm: "min(92vw, 640px)", lg: "min(52vw, 720px)" },
  maxWidth: "100vw",
  maxHeight: "100dvh",
  boxSizing: "border-box",
  p: 0,
  overflow: "hidden",
  bgcolor: "background.paper",
  color: "text.primary",
  backgroundImage: "none",
  boxShadow: "-18px 0 48px rgba(0,0,0,.14)",
  borderLeft: "1px solid",
  borderColor: "divider",
  "& > .MuiBox-root": {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  "& .MuiCard-root": {
    minWidth: 0,
  },
  "& .MuiTypography-root": {
    overflowWrap: "anywhere",
  },
  "& .MuiTableContainer-root": {
    maxWidth: "100%",
  },
  "& .MuiButton-root": {
    textTransform: "none",
    whiteSpace: "normal",
  },
} as const;

/** Base shared by MUI cards, analytical panels, and standalone Paper cards. */
export const cardSurface = {
  minWidth: 0,
  border: "1px solid var(--hub-border)",
  borderRadius: "var(--hub-radius-lg)",
  boxShadow: "var(--hub-shadow-card)",
  backgroundColor: "var(--hub-surface)",
  backgroundImage: "radial-gradient(ellipse at 98% 0%, color-mix(in srgb, var(--card-accent, var(--hub-cyan)) 6%, transparent), transparent 55%)",
  color: "var(--hub-text)",
  fontVariantNumeric: "tabular-nums",
  transition: "border-color var(--hub-motion-fast) ease, box-shadow var(--hub-motion-fast) ease",
  "@media print": { backgroundImage: "none", boxShadow: "none" },
} as const;

export const analyticalPanelSx = {
  ...cardSurface,
  position: "relative",
  minWidth: 0,
  width: "100%",
  height: "100%",
  overflow: "hidden",
} as const;

// Mesmas medidas dos indicadores do Resumo Executivo (Dashboard).
export const kpiLayout = {
  height: { xs: 132, md: 148 },
  padding: { xs: 1.6, md: 2 },
  titleSize: ".9rem",
  valueSize: { xs: "1.75rem", md: "1.95rem", xl: "2.1rem" },
  columns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" },
  gap: { xs: 1.5, md: 2, xl: 2.5 },
} as const;
