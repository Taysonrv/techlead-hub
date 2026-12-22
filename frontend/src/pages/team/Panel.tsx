import type { ReactNode } from "react";
import { Box, Stack } from "@mui/material";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { FavoriteAction } from "../../components/FavoriteAction";
import { SectionInfo } from "../../components/SectionInfo";
import { palette } from "./shared";

export function Panel({ id, title, subtitle, info, children, accent = palette[0] }: {
  id: string; title: string; subtitle: string; info: string; children: ReactNode; accent?: string;
}) {
  return <Box id={id} sx={{ minWidth: 0, scrollMarginTop: 92, "& > .MuiCard-root": { height: "100%" } }}>
    <ExecutiveSection title={title} subtitle={subtitle} accent={accent} appearance="neutral" compact
      action={<Stack direction="row" sx={{ alignItems: "center" }}>
        <SectionInfo title={info} /><FavoriteAction title={title} targetId={id} />
      </Stack>}>
      {children}
    </ExecutiveSection>
  </Box>;
}
