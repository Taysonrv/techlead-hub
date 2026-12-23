import type { CSSProperties } from "react";
import { ArrowOutwardRounded, CheckCircleRounded, RadioButtonUncheckedRounded } from "@mui/icons-material";

type Metric = {
  label: string;
  color: string;
  value: number;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
};

/** Toggle buttons control chart series. Action buttons open the underlying records. */
export function CardMetrics({ items, label }: { items: Metric[]; label: string }) {
  return <div className="hub-card-metrics" role="group" aria-label={label}>
    {items.map(item => <button type="button" key={item.label} disabled={item.disabled}
      aria-pressed={item.active} onClick={item.onClick}
      title={item.active == null ? "Consultar " + item.label : (item.active ? "Ocultar " : "Exibir ") + item.label.toLowerCase()}
      style={{ "--metric-color": item.color } as CSSProperties}>
      {item.active == null ? <ArrowOutwardRounded /> : item.active ? <CheckCircleRounded /> : <RadioButtonUncheckedRounded />}
      <span>{item.label}</span>
      <strong>{item.value.toLocaleString("pt-BR")}</strong>
    </button>)}
  </div>;
}
