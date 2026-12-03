import { isAxiosError } from "axios";
import { api } from "../services/api";

export async function downloadReport(endpoint: string, params: Record<string, string | undefined>, fallback: string) {
  const response = await api.get<Blob>(endpoint, { params, timeout: 120_000, responseType: "blob" });
  const file = response.data;
  const signature = file instanceof Blob ? await file.slice(0, 5).text() : "";
  const valid = fallback.endsWith(".pdf") ? signature.startsWith("%PDF-") : signature.startsWith("PK\u0003\u0004");
  if (!valid) throw new Error("O servidor não devolveu um arquivo válido. Gere a análise novamente e repita o download.");

  const disposition = String(response.headers["content-disposition"] ?? "");
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(file);
  anchor.href = url;
  anchor.download = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function reportErrorMessage(error: unknown, fallback = "Não foi possível gerar o relatório. Tente novamente.") {
  if (isAxiosError(error)) {
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return "O relatório excedeu o tempo de processamento. Tente novamente com um período menor.";
    }
    const data: unknown = error.response?.data;
    if (data instanceof Blob) {
      try {
        const parsed = JSON.parse(await data.text()) as { message?: unknown };
        if (typeof parsed.message === "string") return parsed.message;
      } catch {
        return fallback;
      }
    }
    if (data && typeof data === "object" && "message" in data && typeof data.message === "string") return data.message;
    if (!error.response) return "Não foi possível conectar ao servidor dos relatórios.";
    return fallback;
  }
  return error instanceof Error ? error.message : fallback;
}
