import { isAxiosError } from "axios";
import { api } from "../services/api";

export async function downloadReport(endpoint: string, params: Record<string, string | undefined>, fallback: string) {
  const response = await api.get<Blob>(endpoint, { params, timeout: 120_000, responseType: "blob" });
  const disposition = String(response.headers["content-disposition"] ?? "");
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(response.data);
  anchor.href = url;
  anchor.download = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export async function reportErrorMessage(error: unknown) {
  if (isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (data instanceof Blob) {
      try {
        const parsed = JSON.parse(await data.text()) as { message?: unknown };
        if (typeof parsed.message === "string") return parsed.message;
      } catch {
        // Usa a mensagem padrão para respostas que não são JSON.
      }
    }
    if (data && typeof data === "object" && "message" in data && typeof data.message === "string") return data.message;
  }
  return "Não foi possível gerar o relatório. Tente novamente.";
}
