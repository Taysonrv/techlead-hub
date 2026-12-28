import { useId, type ReactNode } from "react";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import { Box, Drawer, IconButton, Stack, Typography } from "@mui/material";
import type { DrawerProps } from "@mui/material";
import { detailDrawerPaperSx } from "../theme/layoutTokens";

type DetailDrawerProps = Pick<DrawerProps, "ModalProps"> & {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  subtitle?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  compact?: boolean;
};

const horizontalPadding = { xs: 1.75, sm: 2.5 };

export function DetailDrawer({ open, onClose, eyebrow, title, subtitle, children, actions, footer, compact, ModalProps }: DetailDrawerProps) {
  const titleId = useId();
  return <DetailDrawerFrame {...{ open, onClose, compact, ModalProps, titleId }}>
    <DetailDrawerContent {...{ titleId, onClose, eyebrow, title, subtitle, actions, footer }}>{children}</DetailDrawerContent>
  </DetailDrawerFrame>;
}

export function DetailDrawerFrame({ open, onClose, compact, ModalProps, titleId, children }:
  Pick<DetailDrawerProps,"open"|"onClose"|"compact"|"ModalProps"|"children"> & {titleId:string}) {
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      ModalProps={ModalProps}
      slotProps={{
        paper: {
          "aria-labelledby": titleId,
          sx: {
            ...detailDrawerPaperSx,
            ...(compact ? { width: { xs: "100%", sm: "min(92vw, 480px)" } } : {}),
          },
        },
      }}
    >
      {children}
    </Drawer>
  );
}

export function DetailDrawerContent({ titleId, onClose, eyebrow, title, subtitle, children, actions, footer }:
  Omit<DetailDrawerProps,"open"|"compact"|"ModalProps"> & {titleId:string}) {
  return <>
      <Box component="header" sx={{
        flexShrink: 0, px: horizontalPadding, py: 1.75, borderBottom: "1px solid", borderColor: "divider",
        bgcolor: "var(--hub-surface-raised)", maxHeight: "45dvh", overflowY: "auto",
      }}>
        <Stack direction="row" useFlexGap spacing={1.25} sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
          <Box sx={{ minWidth: 0 }}>
            {eyebrow && <Typography variant="overline" color="text.secondary" sx={{ display: "block", lineHeight: 1.3, mb: .4 }}>
              {eyebrow}
            </Typography>}
            <Typography component="h2" variant="h6" id={titleId} tabIndex={-1} sx={{ fontWeight: 850, lineHeight: 1.25 }}>{title}</Typography>
            {subtitle && <Typography component="div" variant="body2" color="text.secondary" sx={{ mt: .45 }}>{subtitle}</Typography>}
          </Box>
          <IconButton aria-label="Fechar detalhes" onClick={onClose} size="small"
            sx={{ flexShrink: 0, width: 36, height: 36, border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}>
            <CloseOutlined fontSize="small" />
          </IconButton>
        </Stack>
        {actions && <Stack direction="row" useFlexGap spacing={.75} sx={{ alignItems: "center", flexWrap: "wrap", mt: 1.25, "& > *": { maxWidth: "100%" } }}>
          {actions}
        </Stack>}
      </Box>
      <Box role="region" aria-label="Conteúdo do painel" tabIndex={0} sx={{
        flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain",
        scrollbarGutter: "stable", px: horizontalPadding, py: 1.75,
        "&:focus-visible": { outline: "2px solid", outlineColor: "info.main", outlineOffset: -2 },
      }}>
        {children}
      </Box>
      {footer && <Box component="footer" sx={{ flexShrink: 0, px: horizontalPadding, py: 1, borderTop: "1px solid", borderColor: "divider" }}>
        {footer}
      </Box>}
  </>;
}
