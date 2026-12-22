import { createTheme } from "@mui/material/styles";
import type { PaletteMode } from "@mui/material";

/* =========================================================
   TOKENS VISUAIS - TECHLEAD HUB / ALIARE
========================================================= */

export const aliareColors = {
  black:
    "#0A0A0A",

  graphite:
    "#171717",

  graphiteSoft:
    "#242424",

  green:
    "#18C77A",

  greenDark:
    "#10945B",

  greenLight:
    "#DDF8EC",

  background:
    "#F5F6F7",

  paper:
    "#FFFFFF",

  border:
    "#E3E6E8",

  text:
    "#171717",

  textSecondary:
    "#667085",

  success:
    "#17A673",

  warning:
    "#F59E0B",

  error:
    "#E53935",

  info:
    "#2F6FED",

  purple:
    "#7C3AED",

  cyan:
    "#0891B2",

  surfaceBlue:
    "#EFF6FF",

  surfaceGreen:
    "#ECFDF5",

  surfaceAmber:
    "#FFFBEB",

  surfaceRed:
    "#FEF2F2",
} as const;

/* =========================================================
   THEME
========================================================= */

export function createAppTheme(mode: PaletteMode = "light") {
  const dark = mode === "dark";
  const background = dark ? "#0B1420" : aliareColors.background;
  const paper = dark ? "#131E2C" : aliareColors.paper;
  const border = dark ? "#304055" : aliareColors.border;
  const text = dark ? "#EDF3FA" : aliareColors.text;
  const textSecondary = dark ? "#B4C3D4" : aliareColors.textSecondary;

  return createTheme({
    palette: {
      mode,
      primary: { main: aliareColors.green, dark: aliareColors.greenDark, light: aliareColors.greenLight, contrastText: "#08150F" },
      secondary: { main: dark ? "#8FA8C2" : aliareColors.graphite },
      success: { main: aliareColors.success },
      warning: { main: aliareColors.warning },
      error: { main: aliareColors.error },
      info: { main: dark ? "#4C8DFF" : aliareColors.info },
      background: { default: background, paper },
      text: { primary: text, secondary: textSecondary },
      divider: border,
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: ["Inter", "Segoe UI", "Roboto", "Arial", "sans-serif"].join(","),
      h1: { fontWeight: 800 }, h2: { fontWeight: 800 },
      h3: { fontWeight: 800, fontSize: "2.1rem", lineHeight: 1.12, letterSpacing: "-0.025em" },
      h4: { fontWeight: 800, letterSpacing: "-0.02em" },
      h5: { fontWeight: 780, letterSpacing: "-0.018em" },
      h6: { fontWeight: 750, letterSpacing: "-0.012em" },
      subtitle1: { fontWeight: 700, letterSpacing: "-0.008em" },
      body1: { lineHeight: 1.55 },
      body2: { lineHeight: 1.5 },
      caption: { lineHeight: 1.4 },
      button: { fontWeight: 700, textTransform: "none", letterSpacing: ".002em" },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          html: { backgroundColor: background },
          body: {
            margin: 0,
            backgroundColor: background,
            color: text,
          },
          "*": { boxSizing: "border-box" },
          "*:focus-visible": { outline: `2px solid ${aliareColors.green}`, outlineOffset: 2 },
          ".recharts-wrapper *:focus-visible, .recharts-surface *:focus-visible": { outline: "none" },
          "button, a, [role='button']": { WebkitTapHighlightColor: "transparent" },
          ".recharts-responsive-container": { minWidth: 0 },
          ".recharts-default-legend": { display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "4px 12px", padding: "8px 0 0" },
          "@media (prefers-reduced-motion: reduce)": { "*, *::before, *::after": { animationDuration: "0.01ms !important", transitionDuration: "0.01ms !important" } },
          "::selection": { backgroundColor: dark ? "rgba(24,199,122,.32)" : aliareColors.greenLight, color: dark ? "#FFFFFF" : aliareColors.black },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            position: "relative",
            border: `1px solid ${border}`,
            boxShadow: dark ? "0 6px 20px rgba(0,0,0,.12)" : "0 3px 14px rgba(16,24,40,.045)",
            borderRadius: "var(--hub-radius-lg)",
            overflow: "hidden",
            backdropFilter: undefined,
            background: paper,
            backgroundColor: paper,
            transition: "border-color .18s ease, box-shadow .18s ease, transform .18s ease, background-color .18s ease",
            "&[role='button']:hover, &:has(.MuiCardActionArea-root):hover": {
              borderColor: dark ? "rgba(70,194,163,.30)" : "rgba(24,199,122,.22)",
              boxShadow: dark ? "0 18px 46px rgba(0,0,0,.22), inset 0 1px rgba(255,255,255,.035)" : "0 14px 34px rgba(15,23,42,.075)",
            },
            "&[role='button']:focus-visible": {
              outline: "2px solid " + aliareColors.green,
              outlineOffset: 2,
            },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
            transition: "border-color .16s ease, box-shadow .16s ease, background-color .16s ease",
            ...(dark && {
              borderColor: "rgba(92,154,211,.20)",
              boxShadow: "0 14px 38px rgba(0,0,0,.16)",
            }),
          },
        },
      },
      MuiCardHeader: {
        styleOverrides: {
          root: {
            padding: "18px 20px 12px",
            borderBottom: `1px solid ${border}`,
            backgroundColor: "var(--hub-surface-raised)",
          },
          title: { fontWeight: 800, letterSpacing: "-.01em" },
          subheader: { color: textSecondary },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: {
            position: "relative",
            "&:last-child": { paddingBottom: 20 },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            transition: "background-color .16s ease, border-color .16s ease, color .16s ease, transform .16s ease",
            ...(dark && {
              color: "#AFC2D8",
              "&:hover": { backgroundColor: "rgba(24,199,122,.09)", color: "#5BE7AD" },
            }),
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: paper,
            backgroundImage: "none",
            borderColor: border,
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true, size: "small" },
        styleOverrides: {
          root: {
            borderRadius: 10,
            minHeight: 38,
            fontSize: ".88rem",
            textTransform: "none",
            fontWeight: 700,
            letterSpacing: ".005em",
            transition: "transform .16s ease, box-shadow .16s ease, background-color .16s ease, border-color .16s ease",
            "&:hover": { transform: "translateY(-1px)" },
            "&:focus-visible": { outline: "none", boxShadow: dark ? "0 0 0 3px rgba(24,199,122,.14)" : "0 0 0 3px rgba(24,199,122,.12)" },
            "&.MuiButton-containedPrimary:not(.Mui-disabled)": {
              backgroundColor: aliareColors.green,
              color: "#08150F",
              "&:hover": { backgroundColor: "#16B873" },
            },
            "&.MuiButton-textPrimary:not(.Mui-disabled), &.MuiButton-outlinedPrimary:not(.Mui-disabled)": {
              color: "var(--hub-action-text)",
            },
            "&.MuiButton-outlinedPrimary:not(.Mui-disabled)": {
              borderColor: "color-mix(in srgb, var(--hub-action-text) 45%, transparent)",
            },
          },
          outlined: { borderColor: dark ? "rgba(130,173,216,.28)" : undefined },
        },
      },
      MuiTextField: {
        defaultProps: {
          size: "small",
          slotProps: { inputLabel: { shrink: true } },
        },
      },
      MuiInputLabel: {
        defaultProps: {
          shrink: true,
        },
        styleOverrides: {
          root: {
            color: textSecondary,
            pointerEvents: "none",
            zIndex: 2,
            "&.Mui-focused": { color: aliareColors.green },
            "&.Mui-disabled": { color: dark ? "#60758C" : "#98A2B3" },
          },
        },
      },
      MuiFormControl: {
        styleOverrides: {
          root: {
            minWidth: 0,
          },
        },
      },
      MuiAutocomplete: {
        styleOverrides: {
          root: {
            minWidth: 0,
            "& .MuiOutlinedInput-root.MuiInputBase-sizeSmall": { minHeight: 38 },
            "& .MuiAutocomplete-input": { minWidth: 0 },
          },
          tagSizeSmall: { height: 24, maxWidth: 180 },
          paper: {
            border: `1px solid ${border}`,
            borderRadius: 10,
            backgroundColor: paper,
            ...(dark && { boxShadow: "0 18px 44px rgba(0,0,0,.34)" }),
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            transition: "border-color .16s ease, box-shadow .16s ease, background-color .16s ease",
            borderRadius: 8,
            "&.MuiInputBase-sizeSmall": { minHeight: 40 },
            backgroundColor: dark ? "rgba(5,25,34,.62)" : undefined,
            "& .MuiOutlinedInput-notchedOutline": { borderColor: dark ? "rgba(131,175,220,.30)" : undefined },
            "& .MuiOutlinedInput-notchedOutline legend": {
              fontSize: "0.75em",
            },
            "& .MuiOutlinedInput-notchedOutline legend > span": {
              paddingLeft: 5,
              paddingRight: 5,
            },
            "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: dark ? "rgba(47,208,255,.50)" : undefined },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: aliareColors.green },
            "&.Mui-focused": dark ? { boxShadow: "0 0 0 3px rgba(24,199,122,.08)", backgroundColor: "rgba(7,20,35,.72)" } : undefined,
          },
        },
      },
      MuiSelect: {
        styleOverrides: {
          select: {
            backgroundColor: dark ? "rgba(7,20,35,.34)" : undefined,
          },
        },
      },
      MuiChip: {
        defaultProps: { size: "small" },
        styleOverrides: {
          root: {
            borderRadius: "var(--hub-radius-sm)",
            minHeight: 25,
            fontWeight: 700,
            fontSize: ".78rem",
            ...(dark && {
              borderColor: "rgba(124,172,218,.24)",
              boxShadow: "inset 0 1px rgba(255,255,255,.025)",
            }),
          },
        },
      },
      MuiTableContainer: {
        styleOverrides: {
          root: {
            scrollbarWidth: "thin",
            scrollbarColor: dark ? "#4E6075 #131E2C" : undefined,
            "&::-webkit-scrollbar": { height: 9, width: 9 },
            "&::-webkit-scrollbar-track": { background: dark ? "#131E2C" : "#EEF1F3" },
            "&::-webkit-scrollbar-thumb": { background: dark ? "#4E6075" : "#C7CDD3", borderRadius: 99 },
            borderRadius: "var(--hub-radius-md)",
            border: `1px solid ${border}`,
            maxWidth: "100%",
            minWidth: 0,
            overflowX: "auto",
            overscrollBehaviorX: "contain",
            "@media screen": { "&:has(tbody > tr:nth-child(13))": { maxHeight: "68vh" } },
            "@media print": { maxHeight: "none !important", overflow: "visible !important" },
            backgroundColor: paper,
            "& .MuiTableBody-root .MuiTableRow-root:last-child .MuiTableCell-root": { borderBottom: 0 },
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottomColor: border,
            fontVariantNumeric: "tabular-nums",
            padding: "11px 16px",
            fontSize: ".85rem",
            lineHeight: 1.4,
            verticalAlign: "middle",
            "@media (max-width: 599.95px)": { padding: "9px 12px" },
          },
          head: {
            position: "sticky",
            top: 0,
            zIndex: 2,
            backgroundColor: "var(--hub-surface-raised)",
            color: "var(--hub-text-secondary)",
            fontWeight: 800,
            fontSize: ".76rem",
            letterSpacing: ".025em",
            textTransform: "uppercase",
            whiteSpace: "nowrap",
          },
          body: {
            maxWidth: 420,
            overflowWrap: "break-word",
            wordBreak: "normal",
            "&:first-of-type:not(.MuiTableCell-paddingCheckbox)": { minWidth: "7ch" },
          },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: {
            transition: "background-color var(--hub-motion-fast) ease",
            "&:nth-of-type(even)": { backgroundColor: dark ? "rgba(112,160,207,.035)" : "rgba(15,23,42,.018)" },
            "&.MuiTableRow-hover:hover": { backgroundColor: dark ? "rgba(121,180,255,.09)" : "rgba(37,99,235,.05)" },
          },
        },
      },
      MuiFormHelperText: {
        styleOverrides: { root: dark ? { color: "#849CB6" } : {} },
      },
      MuiInputBase: {
        styleOverrides: {
          input: dark ? { "&::placeholder": { color: "#7F98B3", opacity: 1 } } : {},
        },
      },
      MuiCircularProgress: {
        styleOverrides: { root: { color: aliareColors.green } },
      },
      MuiDialogTitle: {
        styleOverrides: { root: { fontWeight: 850, letterSpacing: "-.012em" } },
      },
      MuiDialogContent: {
        styleOverrides: { root: { scrollbarGutter: "stable", minWidth: 0, overflowWrap: "anywhere" } },
      },
      MuiAlert: {
        styleOverrides: {
          message: { minWidth: 0, overflowWrap: "anywhere" },
          action: { minWidth: 0, flexWrap: "wrap", maxWidth: "100%" },
          root: {
            "@media (max-width: 599px)": {
              flexWrap: "wrap",
              "& .MuiAlert-message": { flex: "1 1 65%" },
              "& .MuiAlert-action": { marginRight: 0, paddingLeft: 0 },
            },
            borderRadius: 10,
            border: `1px solid ${border}`,
            alignItems: "center",
            ...(dark && { backdropFilter: "blur(12px)", boxShadow: "inset 0 1px rgba(255,255,255,.025)" }),
          },
        },
      },
      MuiDivider: {
        styleOverrides: {
          root: { borderColor: border, opacity: dark ? .9 : .8 },
        },
      },
      MuiFormControlLabel: {
        styleOverrides: {
          label: { fontSize: ".86rem", lineHeight: 1.45, color: textSecondary },
        },
      },
      MuiTablePagination: {
        defaultProps: {
          labelRowsPerPage: "Registros por página",
          labelDisplayedRows: ({ from, to, count }) => count === 0 ? "Nenhum registro" : `${from}–${to} de ${count < 0 ? "mais de " + to : count}`,
          getItemAriaLabel: (type) => ({
            first: "Primeira página", last: "Última página", next: "Próxima página", previous: "Página anterior",
          })[type],
        },
        styleOverrides: {
          root: {
            minHeight: 42,
            borderTop: `1px solid ${border}`,
            "& .MuiTablePagination-toolbar": { minHeight: 42, paddingLeft: 12, paddingRight: 8 },
            "& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows": { fontSize: ".78rem", color: textSecondary },
            backgroundColor: "var(--hub-surface-raised)",
            "@media (max-width: 599.95px)": {
              "& .MuiTablePagination-toolbar": { flexWrap: "wrap", gap: 4, paddingBlock: 4 },
              "& .MuiTablePagination-spacer": { display: "none" },
              "& .MuiTablePagination-selectRoot": { margin: 0 },
              "& .MuiTablePagination-actions": { marginLeft: "auto" },
            },
          },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            ...(dark && { background: "linear-gradient(145deg,#0C3340,#081F2C)", border: `1px solid ${border}` }),
          },
        },
      },
      // Ícones devem permanecer nítidos e discretos; sombras globais borravam
      // ações pequenas e criavam peso visual diferente entre os temas.
      MuiSvgIcon: { styleOverrides: { root: { flexShrink: 0, transition: "color .14s ease, opacity .14s ease" } } },
      MuiTooltip: { defaultProps: { arrow: true, enterDelay: 350 }, styleOverrides: { tooltip: { backgroundColor: dark ? "#162D43" : aliareColors.graphite, fontSize: ".76rem", lineHeight: 1.45, padding: "7px 10px", borderRadius: 8, border: dark ? "1px solid rgba(116,166,216,.20)" : undefined, boxShadow: dark ? "0 10px 28px rgba(0,0,0,.32)" : "0 8px 22px rgba(15,23,42,.14)" } } },
      MuiTabs: {
        styleOverrides: {
          root: {
            minHeight: 42,
            ...(dark && {
              border: "1px solid rgba(116,166,216,.16)",
              backgroundColor: "rgba(7,20,35,.44)",
              borderRadius: 10,
              padding: 3,
            }),
          },
          indicator: { backgroundColor: aliareColors.green, height: 3, borderRadius: 99 },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 36,
            borderRadius: 7,
            fontWeight: 750,
            "&.Mui-selected": {
              color: dark ? "#42E6C1" : aliareColors.greenDark,
              ...(dark && { backgroundColor: "rgba(24,199,122,.075)" }),
            },
          },
        },
      },
      MuiAccordion: {
        styleOverrides: {
          root: {
            border: `1px solid ${border}`,
            borderRadius: "10px !important",
            overflow: "hidden",
            ...(dark && { background: "linear-gradient(145deg,rgba(14,35,56,.94),rgba(9,25,43,.96))" }),
            "&::before": { display: "none" },
          },
        },
      },
      MuiPaginationItem: {
        styleOverrides: {
          root: {
            borderRadius: 7,
            ...(dark && {
              borderColor: "rgba(124,172,218,.22)",
              "&.Mui-selected": { backgroundColor: "rgba(24,199,122,.16)", color: "#5BE7AD" },
            }),
          },
        },
      },
      MuiSkeleton: {
        styleOverrides: {
          root: dark ? { backgroundColor: "rgba(124,172,218,.10)", "&::after": { background: "linear-gradient(90deg, transparent, rgba(124,172,218,.10), transparent)" } } : {},
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: { borderRadius: 99, ...(dark && { backgroundColor: "rgba(124,172,218,.12)" }) },
          bar: { borderRadius: 99 },
        },
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: {
            padding: 3,
            borderRadius: 9,
            border: `1px solid ${border}`,
            backgroundColor: dark ? "rgba(7,20,35,.46)" : "rgba(248,250,252,.9)",
          },
          grouped: { border: 0, borderRadius: "7px !important", margin: 1 },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            minHeight: 34,
            fontWeight: 750,
            textTransform: "none",
            color: textSecondary,
            "&.Mui-selected": {
              color: dark ? "#54E7B0" : aliareColors.greenDark,
              backgroundColor: dark ? "rgba(24,199,122,.13)" : "rgba(24,199,122,.09)",
              boxShadow: dark ? "inset 0 0 0 1px rgba(24,199,122,.18), 0 0 18px rgba(24,199,122,.06)" : "inset 0 0 0 1px rgba(24,199,122,.12)",
            },
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: 7,
            margin: "2px 5px",
            minHeight: 38,
            "&.Mui-selected": { backgroundColor: dark ? "rgba(24,199,122,.12)" : "rgba(24,199,122,.08)" },
            "&:hover": { backgroundColor: dark ? "rgba(76,141,255,.09)" : "rgba(15,23,42,.04)" },
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            border: `1px solid ${border}`,
            borderRadius: 14,
            background: paper,
            color: text,
            maxWidth: "calc(100vw - 24px)",
            maxHeight: "calc(100dvh - 24px)",
            boxShadow: dark ? "0 22px 64px rgba(0,0,0,.34)" : "0 20px 56px rgba(16,24,40,.16)",
          },
        },
      },
      MuiMenu: { styleOverrides: { paper: { backgroundColor: paper } } },
      MuiPopover: { styleOverrides: { paper: { backgroundColor: paper } } },
    },
  });
}

export const theme = createAppTheme("light");
