import { useId, useLayoutEffect, useRef, useState } from "react";
import { Checkbox, Menu, MenuItem, type PopoverActions } from "@mui/material";
import { ExpandMoreRounded, FilterAltOffRounded } from "@mui/icons-material";
import { meetingPeriods, periods, type Filters, type Period, type Range } from "./model";
import { dimensions, clearDimensions, type Options } from "./filterOptions";

function Multiple({
  name,
  options,
  selected,
  change,
}: {
  name: string;
  options: string[];
  selected: string[];
  change: (items: string[]) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const id = useId();
  const action = useRef<PopoverActions>(null);
  const [bounds, setBounds] = useState({ above: false, height: 320 });
  useLayoutEffect(() => {
    if (!anchor) return;
    function position() {
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 24;
      const above = rect.top - 24;
      const flip = below < 220 && above > below;
      setBounds({ above: flip, height: Math.max(44, Math.min(336, flip ? above : below)) });
      action.current?.updatePosition();
    }
    const ro = new ResizeObserver(position);
    ro.observe(anchor);
    if (anchor.parentElement) ro.observe(anchor.parentElement);
    position();
    window.addEventListener("resize", position);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [anchor, selected]);
  const label =
    selected.length === 1
      ? selected[0]
      : selected.length
        ? selected.length + " selecionados"
        : name === "Equipe"
          ? "Todas"
          : "Todos";
  return (
    <>
      <button
        className="si-multi"
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-haspopup="menu"
        aria-controls={anchor ? id : undefined}
        aria-expanded={!!anchor}
      >
        {name}
        <b data-hint={selected.join(", ")}>{label}</b>
        <ExpandMoreRounded fontSize="inherit" />
      </button>
      <Menu
        action={action}
        variant="menu"
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: bounds.above ? "top" : "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: bounds.above ? "bottom" : "top", horizontal: "left" }}
        slotProps={{
          list: { id, "aria-label": name, dense: true },
          paper: {
            className: "si-options",
            sx: {
              maxHeight: bounds.height,
              minWidth: Math.min(anchor?.offsetWidth ?? 0, window.innerWidth - 32),
              width: "max-content",
              maxWidth: "min(420px, calc(100vw - 32px))",
              transformOrigin: "top",
              translate: bounds.above ? "0 -5px" : "0 5px",
              border: "1px solid var(--hub-border)",
              backgroundImage: "none",
              bgcolor: "var(--hub-surface)",
              "& .MuiMenuItem-root": {
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                fontSize: 13,
                minHeight: 36,
                px: 1,
                py: 0.25,
              },
              "& .MuiCheckbox-root": { p: 0.75, mr: 0.5 },
              "& .MuiMenuItem-root:is(:hover,.Mui-focusVisible)": {
                backgroundColor: "var(--hub-surface-raised)",
              },
              "& .MuiMenuItem-root.Mui-selected, & .MuiMenuItem-root.Mui-selected:hover": {
                backgroundColor: "color-mix(in srgb,var(--hub-green) 13%,var(--hub-surface))",
              },
            },
          },
        }}
      >
        {["", ...new Set([...options, ...selected])].map((v) => {
          const checked = v ? selected.includes(v) : !selected.length;
          return (
            <MenuItem
              key={v}
              selected={checked}
              aria-label={v || "Todas as opções"}
              onClick={() => change(!v ? [] : checked ? selected.filter((x) => x !== v) : [...selected, v])}
            >
              <Checkbox
                size="small"
                checked={checked}
                tabIndex={-1}
                disableRipple
                sx={{ pointerEvents: "none" }}
              />
              {v || "Todas as opções"}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
export type FilterProps = {
  filters: Filters;
  options: Options;
  current: Range;
  today: string;
  patch: (f: Partial<Filters>) => void;
};
export function FilterFields({ filters, options, current, today, patch }: FilterProps) {
  return (
    <>
      <label>
        Período
        <select value={filters.period} onChange={(e) => patch({ period: e.target.value as Period })}>
          {Object.entries({ ...periods, ...meetingPeriods }).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {(filters.period === "dia"
        ? (["dia"] as const)
        : filters.period === "custom"
          ? (["de", "ate"] as const)
          : []
      ).map((k) => (
        <label key={k}>
          {k === "dia" ? "Data" : k === "de" ? "De" : "Até"}
          <input
            type="date"
            min="2025-01-01"
            max={today}
            value={filters[k] || (k === "ate" ? current.to : current.from)}
            onChange={(e) => patch({ [k]: e.target.value })}
          />
        </label>
      ))}
      {dimensions.map((k, i) => (
        <Multiple
          key={k}
          name={["Cliente", "Equipe", "Responsável"][i]}
          options={options[k]}
          selected={filters[k]}
          change={(v) => patch({ [k]: v })}
        />
      ))}
      <button className="si-clear" onClick={() => patch(clearDimensions())}>
        <FilterAltOffRounded fontSize="inherit" /> Limpar filtros
      </button>
    </>
  );
}
