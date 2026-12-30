import { KpiGrid } from "../components/KpiGrid";
import { KpiCard as ExecutiveKpiCard } from "../components/KpiCard";
import {
  AddRounded,
  CampaignOutlined,
  EditOutlined,
  PushPinOutlined,
  SearchRounded,
  VisibilityOutlined,
} from "@mui/icons-material";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Pagination,
  Stack,
  Switch,
  TextField,
  Typography,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { SectionInfo } from "../components/SectionInfo";
import { api, getApiErrorMessage } from "../services/api";
import { aliareColors } from "../theme/theme";

type Problem = {
  deliveryScope?: string | null;
  sourceTaskId: number | null;
  reviewedAt: string | null;
  isRead: boolean;
  id: number;
  title: string;
  symptom: string;
  solution: string;
  cause: string | null;
  workaround: string | null;
  technicalSolution: string | null;
  comment: string | null;
  azureWorkItemType: string | null;
  azureUrl: string | null;
  service: string | null;
  client: string | null;
  movideskTicket: string | null;
  azureWorkItem: string | null;
  version: string | null;
  status: string;
  severity: string;
  tags: string | null;
  pinned: boolean;
  updatedAt: string;
  updatedByName: string | null;
  readCount: number;
};
type Source = {
  kind: "ticket" | "workItem";
  id: number;
  label: string;
  subject: string;
  client: string;
  service: string;
  version: string;
  criticality?: string;
  movidesk?: number | null;
  cause?: string;
  workaround?: string;
  technicalSolution?: string;
  workItemType?: string;
  url?: string;
};
type TechnicalDna = {
  service: string;
  periodDays: number;
  totalTickets: number;
  recent30: number;
  previous30: number;
  trendPct: number;
  clients: Array<{ name: string; total: number }>;
  causes: Array<{ name: string; total: number }>;
  categories: Array<{ name: string; total: number }>;
  versions: Array<{ name: string; total: number }>;
  analysts: Array<{ name: string; total: number }>;
  development: {
    linkedTickets: number;
    workItems: number;
    solutions: Array<{
      id: number;
      title: string;
      type: string;
      state: string;
      workaround?: string | null;
      technicalSolution?: string | null;
      version?: string | null;
    }>;
  };
  knownProblems: Array<{ id: number; title: string; status: string; severity: string }>;
  confidence: { score: number; basis: string[] };
  sampleTickets: Array<{ movideskId: number; subject: string; client?: string | null; owner?: string | null }>;
};
type Candidate = {
  service: string;
  category: string;
  cause: string;
  version: string;
  cases: number;
  clients: number;
  tickets: number[];
  tasks: number[];
  sampleSubjects: string[];
  covered: boolean;
  priority: "high" | "medium" | "review";
  score: number;
  recent30: number;
  previous30: number;
  trendPct: number;
  topTerms: string[];
  linkedTaskCount: number;
};
type Form = {
  title: string;
  symptom: string;
  solution: string;
  cause: string;
  workaround: string;
  technicalSolution: string;
  comment: string;
  azureWorkItemType: string;
  azureUrl: string;
  service: string;
  client: string;
  movideskTicket: string;
  azureWorkItem: string;
  version: string;
  status: string;
  severity: string;
  tags: string;
  pinned: boolean;
};
const empty: Form = {
  title: "",
  symptom: "",
  solution: "",
  cause: "",
  workaround: "",
  technicalSolution: "",
  comment: "",
  azureWorkItemType: "",
  azureUrl: "",
  service: "",
  client: "",
  movideskTicket: "",
  azureWorkItem: "",
  version: "",
  status: "ATIVO",
  severity: "MEDIA",
  tags: "",
  pinned: false,
};
const statusLabel: Record<string, string> = {
  ATIVO: "Ativo",
  INVESTIGANDO: "Em investigação",
  CORRECAO_ANDAMENTO: "Correção em andamento",
  RESOLVIDO: "Resolvido",
};
const plain = (value?: string) =>
  value
    ? value
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
const severityColor: Record<string, "default" | "info" | "warning" | "error"> = {
  BAIXA: "default",
  MEDIA: "info",
  ALTA: "warning",
  CRITICA: "error",
};

export function KnownProblems() {
  const location = useLocation();
  return <ProblemBoard key={location.key} />;
}
function ProblemBoard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState({ pages: 1, total: 0, active: 0, critical: 0, pending: 0 });
  const [origin, setOrigin] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const target = Number(searchParams.get("problem")) || null;
  const theme = useTheme(),
    [candidates, setCandidates] = useState<Candidate[]>([]),
    [sourceQuery, setSourceQuery] = useState(""),
    [sources, setSources] = useState<Source[]>([]),
    [sourceLoading, setSourceLoading] = useState(false),
    [items, setItems] = useState<Problem[]>([]),
    [unread, setUnread] = useState(0),
    [q, setQ] = useState(searchParams.get("q") ?? ""),
    [status, setStatus] = useState(""),
    [severity, setSeverity] = useState(""),
    [view, setView] = useState<"all" | "active" | "critical" | "pinned" | "pending" | "reviewed">("all"),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<number | null>(null),
    [form, setForm] = useState<Form>(empty),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [dna, setDna] = useState<TechnicalDna | null>(null),
    [dnaLoading, setDnaLoading] = useState(false),
    [focusedProblem, setFocusedProblem] = useState<number | null>(target);
  const loadRequest = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    try {
      const { data } = await api.get<typeof summary & { items: Problem[]; unread: number; page: number }>(
        "/known-problems",
        {
          signal: controller.signal,
          params: {
            q: q || undefined,
            status: status || undefined,
            severity: severity || undefined,
            view,
            page,
            problem: focusedProblem ?? undefined,
          },
        },
      );
      if (controller.signal.aborted) return;
      setItems(data.items);
      setUnread(data.unread);
      setSummary(data);
      setPage(data.page);
      setLoaded(true);
      setError("");
    } catch (e: unknown) {
      if (!controller.signal.aborted) setError(getApiErrorMessage(e, "Não foi possível atualizar o quadro."));
    }
  }, [q, status, severity, view, page, focusedProblem]);
  function resetPage() {
    setPage(1);
    setExpanded(null);
    setFocusedProblem(null);
  }
  useEffect(() => {
    if (sourceQuery.trim().length < 2) {
      setSources([]);
      return;
    }
    const t = window.setTimeout(async () => {
      try {
        setSourceLoading(true);
        const r = await api.get<any>("/known-problems/sources", { params: { q: sourceQuery } });
        const tickets: Source[] = r.data.tickets.map((x: any) => ({
          kind: "ticket",
          id: x.movideskId,
          label: `Ticket #${x.movideskId} · ${x.subject}`,
          subject: x.subject,
          client: x.client ?? "",
          service: [x.serviceFirstLevel, x.serviceSecondLevel, x.serviceThirdLevel].filter(Boolean).join(" › "),
          version: x.deliveredVersion ?? x.registeredVersion ?? "",
          movidesk: x.movideskId,
          cause: x.causeDetail ?? x.cause ?? "",
          workItemType: x.taskType ?? "",
          url: x.taskUrl ?? "",
        }));
        const workItems: Source[] = r.data.workItems.map((x: any) => ({
          kind: "workItem",
          id: x.id,
          label: `${x.workItemType} #${x.id} · ${x.title}`,
          subject: x.title,
          client: x.client ?? "",
          service: [x.module, x.process].filter(Boolean).join(" › "),
          version: x.deliveredVersion ?? x.registeredVersion ?? "",
          criticality: x.criticality ?? "",
          movidesk: x.movideskTicket,
          cause: x.reason ?? "",
          workaround: x.workaround ?? "",
          technicalSolution: x.technicalSolution ?? "",
          workItemType: x.workItemType ?? "",
          url: x.remoteUrl ?? "",
        }));
        setSources([...tickets, ...workItems]);
      } catch {
        setSources([]);
      } finally {
        setSourceLoading(false);
      }
    }, 280);
    return () => window.clearTimeout(t);
  }, [sourceQuery]);
  function applySource(x: Source | null) {
    if (!x) return;
    const severity = x.criticality
      ?.toLocaleUpperCase("pt-BR")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    setForm((v) => ({
      ...v,
      title: x.subject,
      client: x.client || v.client,
      service: x.service || v.service,
      version: x.version || v.version,
      movideskTicket: x.movidesk ? String(x.movidesk) : v.movideskTicket,
      azureWorkItem: x.kind === "workItem" ? String(x.id) : v.azureWorkItem,
      cause: plain(x.cause) || v.cause,
      workaround: plain(x.workaround) || v.workaround,
      technicalSolution: plain(x.technicalSolution) || v.technicalSolution,
      solution: plain(x.technicalSolution) || plain(x.workaround) || v.solution,
      azureWorkItemType: x.workItemType || v.azureWorkItemType,
      azureUrl: x.url || v.azureUrl,
      severity: ["BAIXA", "MEDIA", "ALTA", "CRITICA"].includes(severity ?? "") ? severity! : v.severity,
    }));
  }
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 250);
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
      loadRequest.current?.abort();
    };
  }, [load]);
  useEffect(() => {
    if (!loaded || !focusedProblem) return;
    setExpanded(focusedProblem);
    const timer = window.setTimeout(
      () =>
        document
          .getElementById("known-problem-" + focusedProblem)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      120,
    );
    return () => window.clearTimeout(timer);
  }, [loaded, focusedProblem]);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get<{ items: Candidate[] }>("/known-problems/candidates", { signal: controller.signal })
      .then((r) => setCandidates(r.data.items.filter((item) => !item.covered)))
      .catch(() => {
        if (!controller.signal.aborted) setCandidates([]);
      });
    return () => controller.abort();
  }, []);
  async function loadDna(service: string) {
    try {
      setDnaLoading(true);
      const r = await api.get<TechnicalDna>("/known-problems/technical-dna", { params: { service } });
      setDna(r.data);
    } catch (e: unknown) {
      setError(getApiErrorMessage(e, "Não foi possível consolidar o DNA Técnico."));
    } finally {
      setDnaLoading(false);
    }
  }
  function edit(item?: Problem) {
    setOrigin(item?.sourceTaskId ?? null);
    setSourceQuery("");
    setSources([]);
    if (item) {
      setEditing(item.id);
      setForm({
        title: item.title,
        symptom: item.symptom,
        solution: item.solution,
        cause: item.cause ?? "",
        workaround: item.workaround ?? "",
        technicalSolution: item.technicalSolution ?? "",
        comment: item.comment ?? "",
        azureWorkItemType: item.azureWorkItemType ?? "",
        azureUrl: item.azureUrl ?? "",
        service: item.service ?? "",
        client: item.client ?? "",
        movideskTicket: item.movideskTicket ?? "",
        azureWorkItem: item.azureWorkItem ?? "",
        version: item.version ?? "",
        status: item.status,
        severity: item.severity,
        tags: item.tags ?? "",
        pinned: item.pinned,
      });
    } else {
      setEditing(null);
      setForm(empty);
    }
    setOpen(true);
  }
  async function syncReference(kind: "ticket" | "workItem", value: string) {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) return;
    try {
      const r = await api.get<any>("/known-problems/sources", { params: { q: String(id) } });
      const raw =
        kind === "ticket"
          ? r.data.tickets.find((x: any) => x.movideskId === id)
          : r.data.workItems.find((x: any) => x.id === id);
      if (!raw) return;
      const source: Source =
        kind === "ticket"
          ? {
              kind,
              id: raw.movideskId,
              label: "",
              subject: raw.subject,
              client: raw.client ?? "",
              service: [raw.serviceFirstLevel, raw.serviceSecondLevel, raw.serviceThirdLevel]
                .filter(Boolean)
                .join(" › "),
              version: raw.deliveredVersion ?? raw.registeredVersion ?? "",
              movidesk: raw.movideskId,
              cause: raw.causeDetail ?? raw.cause ?? "",
              workItemType: raw.taskType ?? "",
              url: raw.taskUrl ?? "",
            }
          : {
              kind,
              id: raw.id,
              label: "",
              subject: raw.title,
              client: raw.client ?? "",
              service: [raw.module, raw.process].filter(Boolean).join(" › "),
              version: raw.deliveredVersion ?? raw.registeredVersion ?? "",
              criticality: raw.criticality ?? "",
              movidesk: raw.movideskTicket,
              cause: raw.reason ?? "",
              workaround: raw.workaround ?? "",
              technicalSolution: raw.technicalSolution ?? "",
              workItemType: raw.workItemType ?? "",
              url: raw.remoteUrl ?? "",
            };
      applySource(source);
    } catch {}
  }
  function openAzure(item: Problem) {
    const type = (item.azureWorkItemType ?? "").toLocaleLowerCase("pt-BR");
    const route = type.includes("evolu") ? "/evolucoes" : type.includes("apoio") ? "/apoios" : "/correcoes";
    navigate(route + "?task=" + item.azureWorkItem);
  }
  async function save() {
    try {
      setSaving(true);
      setError("");
      if (editing) await api.put(`/known-problems/${editing}`, form);
      else await api.post("/known-problems", form);
      setOpen(false);
      setSourceQuery("");
      setSources([]);
      await load();
    } catch (e: unknown) {
      setError(getApiErrorMessage(e, "Não foi possível salvar."));
    } finally {
      setSaving(false);
    }
  }
  async function read(id: number) {
    try {
      await api.post("/known-problems/" + id + "/read");
      await load();
    } catch (e) {
      setError(getApiErrorMessage(e, "Não foi possível confirmar a leitura."));
    }
  }
  const { active, critical, pending } = summary;
  const visibleItems = items;
  return (
    <Box sx={{ pb: 4 }}>
      <PageHeader
        eyebrow="Inteligência colaborativa"
        title="Problemas Conhecidos"
        description="Consulte sintomas, paliativos e soluções vinculados às tarefas do Azure e aos tickets do Movidesk."
        meta={`${summary.total} registros · Atualização do quadro a cada 30 s`}
        action={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => edit()}>
            Nova publicação
          </Button>
        }
      />
      {error && (
        <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <KpiGrid sx={{ mb: 2 }}>
        {[
          [
            "Radar ativo",
            active,
            "Casos disponíveis para atuação",
            aliareColors.green,
            "Publicações que ainda não estão resolvidas.",
          ],
          [
            "Críticos",
            critical,
            "Prioridade máxima do time",
            aliareColors.error,
            "Problemas com criticidade CRÍTICA e ainda ativos.",
          ],
          [
            "A revisar",
            pending,
            "Importados do Azure",
            aliareColors.warning,
            "Tarefas sincronizadas que aguardam revisão da equipe.",
          ],
          [
            "Não lidos",
            unread,
            "Publicações da equipe",
            aliareColors.info,
            "Somente publicações manuais e revisadas entram nesta contagem.",
          ],
        ].map(([label, value, sub, color, info]) => (
          <ExecutiveKpiCard
            key={String(label)}
            title={String(label)}
            value={value}
            subtitle={String(sub)}
            accent={String(color)}
            info={String(info)}
          />
        ))}
      </KpiGrid>
      {candidates.length > 0 && (
        <Box component="details" sx={{ mb: 2 }}>
          <Box component="summary" sx={{ cursor: "pointer", fontWeight: 700, fontSize: 14, mb: 1 }}>
            Recorrências de tickets sem publicação · {candidates.length}
          </Box>
          <Card
            variant="outlined"
            sx={{
              mb: 2,
              borderColor: "rgba(245,158,11,.28)",
              background:
                theme.palette.mode === "dark"
                  ? "linear-gradient(135deg,rgba(55,36,12,.24),rgba(14,28,50,.94))"
                  : "linear-gradient(135deg,#fffaf0,#fff)",
            }}
          >
            <CardContent>
              <Stack
                direction={{ xs: "column", md: "row" }}
                sx={{ justifyContent: "space-between", gap: 1, mb: 1.2 }}
              >
                <Box>
                  <Typography sx={{ fontWeight: 900 }}>Candidatos detectados automaticamente</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Correlação automática por rotina, categoria, causa, clientes, tendência e vínculo com
                    desenvolvimento. A publicação continua exigindo revisão humana.
                  </Typography>
                </Box>
                <Chip color="warning" label={`${candidates.length} para revisar`} />
              </Stack>
              <Box
                sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2,minmax(0,1fr))" }, gap: 1 }}
              >
                {candidates.slice(0, 6).map((x, i) => (
                  <Box
                    key={i}
                    sx={{
                      p: 1.2,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 2,
                      bgcolor: "background.paper",
                    }}
                  >
                    <Stack
                      direction="row"
                      spacing={0.6}
                      useFlexGap
                      sx={{ alignItems: "center", flexWrap: "wrap" }}
                    >
                      <Chip
                        size="small"
                        color={x.priority === "high" ? "error" : "warning"}
                        label={x.priority === "high" ? "Alta recorrência" : "Revisar"}
                      />
                      <Typography sx={{ fontWeight: 850, flex: 1 }}>{x.service}</Typography>
                      <Chip size="small" variant="outlined" label={`${x.cases} casos`} />
                      <Chip size="small" variant="outlined" label={`${x.clients} clientes`} />
                    </Stack>
                    <Stack direction="row" spacing={0.6} useFlexGap sx={{ mt: 0.6, flexWrap: "wrap" }}>
                      <Chip size="small" variant="outlined" label={`Score ${x.score}/100`} />
                      <Chip size="small" variant="outlined" label={`${x.recent30} em 30d`} />
                      {x.trendPct !== 0 && (
                        <Chip
                          size="small"
                          color={x.trendPct > 0 ? "warning" : "success"}
                          variant="outlined"
                          label={`${x.trendPct > 0 ? "+" : ""}${x.trendPct}% vs. 30d anteriores`}
                        />
                      )}{" "}
                      {x.linkedTaskCount > 0 && (
                        <Chip size="small" variant="outlined" label={`${x.linkedTaskCount} vínculo(s) Azure`} />
                      )}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {x.category} · {x.cause} · {x.version}
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.7 }}>
                      {x.sampleSubjects[0] ?? "Sem assunto de referência"}
                    </Typography>
                    {x.topTerms.length > 0 && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.45 }}>
                        Sinais recorrentes: {x.topTerms.join(" · ")}
                      </Typography>
                    )}
                    <Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 1, flexWrap: "wrap" }}>
                      <Button
                        size="small"
                        onClick={() =>
                          navigate(`/investigacao?q=${encodeURIComponent(x.service + " " + x.category)}`)
                        }
                      >
                        Investigar
                      </Button>
                      <Button size="small" onClick={() => void loadDna(x.service)} disabled={dnaLoading}>
                        DNA Técnico
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => {
                          setOrigin(null);
                          setSourceQuery(String(x.tickets[0] ?? ""));
                          setEditing(null);
                          setForm({
                            ...empty,
                            title: x.sampleSubjects[0] ?? x.service,
                            service: x.service,
                            version: x.version,
                            movideskTicket: String(x.tickets[0] ?? ""),
                            azureWorkItem: String(x.tasks[0] ?? ""),
                          });
                          setOpen(true);
                        }}
                      >
                        Revisar publicação
                      </Button>
                    </Stack>
                  </Box>
                ))}
              </Box>
            </CardContent>
          </Card>
        </Box>
      )}
      {dna && (
        <Card variant="outlined" sx={{ mb: 2, borderColor: "rgba(24,199,122,.25)" }}>
          <CardContent>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={1}
              sx={{ justifyContent: "space-between", alignItems: { md: "center" }, mb: 1.2 }}
            >
              <Box>
                <Typography sx={{ fontWeight: 900 }}>DNA Técnico · {dna.service}</Typography>
                <Typography variant="body2" color="text.secondary">
                  Histórico consolidado dos últimos {dna.periodDays} dias: causas, clientes, experiência,
                  desenvolvimento e conhecimento existente.
                </Typography>
              </Box>
              <Stack direction="row" spacing={0.6}>
                <Chip
                  color={
                    dna.confidence.score >= 75 ? "success" : dna.confidence.score >= 50 ? "warning" : "default"
                  }
                  label={`Confiança ${dna.confidence.score}%`}
                />
                <Button size="small" onClick={() => setDna(null)}>
                  Fechar
                </Button>
              </Stack>
            </Stack>
            <KpiGrid sx={{ mb: 1.4 }}>
              {[
                ["Tickets", dna.totalTickets],
                ["Últimos 30d", dna.recent30],
                ["Vínculos Azure", dna.development.linkedTickets],
                ["Problemas conhecidos", dna.knownProblems.length],
              ].map(([label, value]) => (
                <ExecutiveKpiCard key={String(label)} title={String(label)} value={value} />
              ))}
            </KpiGrid>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(3,1fr)" }, gap: 1.2 }}>
              {[
                ["Causas predominantes", dna.causes],
                ["Clientes afetados", dna.clients],
                ["Experiência por analista", dna.analysts],
              ].map(([title, rows]) => (
                <Box
                  key={String(title)}
                  sx={{ p: 1.2, border: "1px solid", borderColor: "divider", borderRadius: 2 }}
                >
                  <Typography sx={{ fontWeight: 850, mb: 0.7 }}>{String(title)}</Typography>
                  {(rows as Array<{ name: string; total: number }>).slice(0, 5).map((row, index) => (
                    <Stack
                      key={`${row.name}-${index}`}
                      direction="row"
                      sx={{ justifyContent: "space-between", gap: 1, py: 0.35 }}
                    >
                      <Typography variant="body2" noWrap>
                        {row.name}
                      </Typography>
                      <Chip size="small" variant="outlined" label={row.total} />
                    </Stack>
                  ))}
                </Box>
              ))}
            </Box>
            {dna.development.solutions.length > 0 && (
              <Alert severity="info" sx={{ mt: 1.2 }}>
                <Typography sx={{ fontWeight: 850 }}>Conhecimento de desenvolvimento disponível</Typography>
                <Typography variant="body2">
                  {dna.development.solutions.length} Correção/Evolução/APOIO possui paliativo ou solução técnica
                  registrada para este contexto.
                </Typography>
              </Alert>
            )}
            <Stack direction="row" spacing={1} sx={{ mt: 1.2 }}>
              <Button
                size="small"
                variant="outlined"
                onClick={() => navigate(`/investigacao?q=${encodeURIComponent(dna.service)}`)}
              >
                Abrir investigação completa
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}
      <Card
        id="problem-filters"
        variant="outlined"
        sx={{
          mb: 2,
          scrollMarginTop: 90,
          borderColor: (t) => (t.palette.mode === "dark" ? "rgba(66,230,193,.16)" : "rgba(15,118,110,.12)"),
        }}
      >
        <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
          <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
            <Box>
              <Typography sx={{ fontWeight: 900 }}>Explorar conhecimento operacional</Typography>
              <Typography variant="caption" color="text.secondary">
                Pesquise, filtre e escolha o recorte do quadro.
              </Typography>
            </Box>
            <SectionInfo title="Use a pesquisa para localizar sintomas, soluções, tickets ou tarefas. Os seletores abaixo alteram apenas a visualização do quadro e podem ser combinados." />
          </Stack>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "repeat(2,minmax(0,1fr))", xl: "repeat(3,minmax(0,1fr))" },
              gap: 1,
              alignItems: "center",
            }}
          >
            <TextField
              fullWidth
              size="small"
              value={q}
              onChange={(e) => {
                resetPage();
                setQ(e.target.value);
              }}
              placeholder="Pesquisar erro, sintoma, rotina, ticket, APOIO ou solução..."
              slotProps={{
                htmlInput: { "aria-label": "Pesquisar problemas conhecidos" },
                input: { startAdornment: <SearchRounded sx={{ mr: 1, color: "text.secondary" }} /> },
              }}
            />
            <TextField
              select
              size="small"
              label="Visão"
              value={view}
              onChange={(e) => {
                resetPage();
                setView(e.target.value as typeof view);
              }}
            >
              <MenuItem value="all">Todos os registros</MenuItem>
              <MenuItem value="active">Somente ativos</MenuItem>
              <MenuItem value="critical">Críticos ativos</MenuItem>
              <MenuItem value="pinned">Fixados</MenuItem>
              <MenuItem value="pending">Azure · A revisar</MenuItem>
              <MenuItem value="reviewed">Publicações da equipe</MenuItem>
            </TextField>
            <TextField
              select
              size="small"
              label="Status"
              slotProps={{
                inputLabel: { shrink: true },
                select: {
                  notched: true,
                  displayEmpty: true,
                  renderValue: (v) => (v ? statusLabel[String(v)] : "Todos"),
                },
              }}
              value={status}
              onChange={(e) => {
                resetPage();
                setStatus(e.target.value);
              }}
            >
              <MenuItem value="">Todos</MenuItem>
              {Object.entries(statusLabel).map(([v, l]) => (
                <MenuItem key={v} value={v}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Criticidade"
              slotProps={{
                inputLabel: { shrink: true },
                select: { notched: true, displayEmpty: true, renderValue: (v) => (v ? String(v) : "Todas") },
              }}
              value={severity}
              onChange={(e) => {
                resetPage();
                setSeverity(e.target.value);
              }}
            >
              <MenuItem value="">Todas</MenuItem>
              {["BAIXA", "MEDIA", "ALTA", "CRITICA"].map((v) => (
                <MenuItem key={v} value={v}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="contained"
              startIcon={<SearchRounded />}
              onClick={() => navigate(`/investigacao?q=${encodeURIComponent(q)}`)}
              disabled={q.trim().length < 2}
              sx={{ whiteSpace: "nowrap", minWidth: 118, height: 40 }}
            >
              Investigar
            </Button>
          </Box>
        </CardContent>
      </Card>
      {loaded && focusedProblem && !items.some((i) => i.id === focusedProblem) && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Este registro está arquivado ou indisponível na sua carteira.
        </Alert>
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "repeat(2,minmax(0,1fr))" },
          gap: 1.5,
          alignItems: "start",
        }}
      >
        {visibleItems.map((item) => {
          const pendingReview = !!item.sourceTaskId && !item.reviewedAt;
          const full = expanded === item.id;
          const solution = item.solution || item.technicalSolution;
          return (
            <Card
              id={"known-problem-" + item.id}
              key={item.id}
              variant="outlined"
              sx={{
                scrollMarginTop: 96,
                overflowWrap: "anywhere",
                borderRadius: "var(--hub-radius-lg)",
                borderColor: focusedProblem === item.id ? "primary.main" : "divider",
                "&:hover": { borderColor: "primary.main" },
              }}
            >
              <CardContent sx={{ p: 2.25, "&:last-child": { pb: 2.25 } }}>
                <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
                  <CampaignOutlined sx={{ color: pendingReview ? "info.main" : "primary.main" }} />
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 750, flex: 1 }}>
                    #{item.id} ·{" "}
                    {item.sourceTaskId
                      ? pendingReview
                        ? "Azure · A revisar"
                        : "Azure · Revisado"
                      : "Publicação da equipe"}
                  </Typography>
                  {item.pinned && <PushPinOutlined color="warning" fontSize="small" />}
                  <IconButton
                    size="small"
                    aria-label={"Editar problema conhecido " + item.title}
                    onClick={() => edit(item)}
                  >
                    <EditOutlined fontSize="small" />
                  </IconButton>
                </Stack>
                <Typography component="h3" variant="subtitle1" sx={{ mt: 0.5, fontWeight: 800, lineHeight: 1.35 }}>
                  {item.title}
                </Typography>
                <Stack direction="row" sx={{ gap: 0.65, mt: 1.25, flexWrap: "wrap" }}>
                  <Chip
                    size="small"
                    label={
                      pendingReview && item.status === "RESOLVIDO"
                        ? "Tarefa concluída"
                        : (statusLabel[item.status] ?? item.status)
                    }
                    color={item.status === "RESOLVIDO" ? "success" : "default"}
                  />
                  <Chip
                    size="small"
                    label={item.severity}
                    variant="outlined"
                    color={severityColor[item.severity]}
                  />
                  {item.deliveryScope && <Chip size="small" color="info" variant="outlined" label={"Previsão · " + item.deliveryScope} />}
                  {item.version && <Chip size="small" variant="outlined" label={"Versão " + item.version} />}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  {[item.client, item.service].filter(Boolean).join(" · ")}
                </Typography>
                {[
                  ["Como identificar", item.symptom],
                  ["Causa", item.cause],
                  ["Paliativo", item.workaround],
                  [pendingReview ? "Solução informada no Azure" : "Solução", solution || "Ainda não registrada."],
                  ["Solução técnica", item.technicalSolution !== solution ? item.technicalSolution : null],
                  ["Comentário interno", item.comment],
                  ["Tags", item.tags],
                ].map(
                  ([name, value]) =>
                    value &&
                    (full ||
                      name === "Como identificar" ||
                      name === "Paliativo" ||
                      name?.startsWith("Solução")) && (
                      <Box
                        key={name}
                        sx={{ mt: 1.25, px: 1.5, py: 1.1, bgcolor: "action.hover", borderRadius: "10px" }}
                      >
                        <Typography
                          variant="caption"
                          sx={{ fontWeight: 800, color: name === "Paliativo" ? "warning.main" : "text.secondary" }}
                        >
                          {name}
                        </Typography>
                        <Typography
                          variant="body2"
                          sx={{
                            whiteSpace: "pre-wrap",
                            mt: 0.25,
                            ...(!full && {
                              display: "-webkit-box",
                              WebkitLineClamp: 3,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }),
                          }}
                        >
                          {value}
                        </Typography>
                      </Box>
                    ),
                )}
                <Stack direction="row" sx={{ gap: 0.75, my: 1.5, flexWrap: "wrap" }}>
                  {item.movideskTicket && (
                    <Chip
                      clickable
                      size="small"
                      variant="outlined"
                      label={"Ticket #" + item.movideskTicket}
                      onClick={() => navigate("/tickets?movidesk=" + item.movideskTicket)}
                    />
                  )}
                  {item.azureWorkItem && (
                    <Chip
                      clickable
                      size="small"
                      variant="outlined"
                      label={(item.azureWorkItemType || "Azure") + " #" + item.azureWorkItem}
                      onClick={() => openAzure(item)}
                    />
                  )}
                </Stack>
                <Stack
                  direction="row"
                  sx={{
                    gap: 0.5,
                    borderTop: 1,
                    borderColor: "divider",
                    pt: 1,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ mr: "auto" }}>
                    {item.updatedByName ?? (pendingReview ? "Azure" : "Equipe")} ·{" "}
                    {new Date(item.updatedAt).toLocaleDateString("pt-BR")} · {item.readCount} leituras
                  </Typography>
                  <Button size="small" aria-expanded={full} onClick={() => setExpanded(full ? null : item.id)}>
                    {full ? "Recolher" : "Ver detalhes"}
                  </Button>
                  {pendingReview ? (
                    <Button size="small" variant="outlined" onClick={() => edit(item)}>
                      Revisar
                    </Button>
                  ) : (
                    <Button
                      size="small"
                      disabled={item.isRead}
                      startIcon={<VisibilityOutlined />}
                      onClick={() => void read(item.id)}
                    >
                      {item.isRead ? "Lido" : "Marcar como lido"}
                    </Button>
                  )}
                </Stack>
              </CardContent>
            </Card>
          );
        })}
      </Box>
      {summary.pages > 1 && (
        <Pagination
          sx={{ mt: 2, display: "flex", justifyContent: "center" }}
          count={summary.pages}
          page={page}
          onChange={(_, n) => {
            resetPage();
            setPage(n);
            document.getElementById("problem-filters")?.scrollIntoView({ block: "start" });
          }}
        />
      )}
      {loaded && !visibleItems.length && (
        <Card variant="outlined" sx={{ mt: 2, borderStyle: "dashed" }}>
          <CardContent sx={{ py: 4, textAlign: "center" }}>
            <SearchRounded sx={{ fontSize: 34, color: "text.disabled" }} />
            <Typography sx={{ fontWeight: 850, mt: 1 }}>Nenhum problema conhecido neste recorte</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Ajuste a pesquisa, a visão, o status ou a criticidade para ampliar o radar operacional.
            </Typography>
            <Button
              sx={{ mt: 1.5 }}
              onClick={() => {
                resetPage();
                setQ("");
                setView("all");
                setStatus("");
                setSeverity("");
              }}
            >
              Limpar filtros
            </Button>
          </CardContent>
        </Card>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editing ? "Editar problema conhecido" : "Nova publicação operacional"}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2,1fr)" }, gap: 1.5, pt: 1 }}>
            {origin && (
              <Alert severity="info" sx={{ gridColumn: { md: "1 / -1" } }}>
                Ao publicar, o conteúdo revisado ficará protegido de alterações automáticas da tarefa #{origin}.
              </Alert>
            )}
            {error && (
              <Alert severity="error" sx={{ gridColumn: { md: "1 / -1" } }}>
                {error}
              </Alert>
            )}
            {!origin && (
              <Autocomplete
                options={sources}
                loading={sourceLoading}
                filterOptions={(x) => x}
                getOptionLabel={(x) => x.label}
                onInputChange={(_, v) => setSourceQuery(v)}
                onChange={(_, v) => applySource(v)}
                sx={{ gridColumn: { md: "1 / -1" } }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Buscar atendimento, Correção, Evolução ou APOIO"
                    placeholder="Ex.: COAP fixação saldo, receituário AgriQ ou 810063..."
                    helperText="Busca contextual: combine palavras de título, cliente, serviço, módulo, processo, descrição ou número. Não precisa digitar o texto exato."
                  />
                )}
              />
            )}
            <TextField
              label="Título do problema"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              sx={{ gridColumn: { md: "1 / -1" } }}
            />
            <TextField
              label="Serviço / rotina"
              value={form.service}
              onChange={(e) => setForm({ ...form, service: e.target.value })}
            />
            <TextField
              label="Cliente (opcional)"
              value={form.client}
              onChange={(e) => setForm({ ...form, client: e.target.value })}
            />
            <TextField
              multiline
              minRows={3}
              label="Sintoma / como identificar"
              value={form.symptom}
              onChange={(e) => setForm({ ...form, symptom: e.target.value })}
              sx={{ gridColumn: { md: "1 / -1" } }}
            />
            <TextField
              multiline
              minRows={4}
              label="Solução / paliativo / passo a passo"
              value={form.solution}
              onChange={(e) => setForm({ ...form, solution: e.target.value })}
              sx={{ gridColumn: { md: "1 / -1" } }}
            />
            <Box component="details" sx={{ gridColumn: { md: "1 / -1" } }}>
              <Typography component="summary" sx={{ cursor: "pointer", fontWeight: 700, color: "primary.main" }}>
                Causa, paliativo e detalhes técnicos
              </Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 1.5, mt: 2 }}>
                {(
                  [
                    ["cause", "Causa"],
                    ["workaround", "Paliativo"],
                    ["technicalSolution", "Solução técnica"],
                    ["comment", "Comentário interno"],
                  ] as const
                ).map(([field, label]) => (
                  <TextField
                    key={field}
                    multiline
                    minRows={2}
                    label={label}
                    value={form[field]}
                    onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                  />
                ))}
              </Box>
            </Box>
            <TextField
              label="Ticket Movidesk"
              value={form.movideskTicket}
              onChange={(e) => setForm({ ...form, movideskTicket: e.target.value })}
              onBlur={() => {
                if (!origin) void syncReference("ticket", form.movideskTicket);
              }}
              helperText="Ao informar o número, os dados sincronizados são carregados."
            />
            <TextField
              disabled={!!origin}
              label="Correção / Evolução / APOIO"
              value={form.azureWorkItem}
              onChange={(e) => setForm({ ...form, azureWorkItem: e.target.value })}
              onBlur={() => void syncReference("workItem", form.azureWorkItem)}
              helperText="Ao informar a tarefa, o título, Considerações de Desenvolvimento e Descrição Solução Paliativa são sincronizados quando preenchidos."
            />
            <TextField
              label="Versão"
              value={form.version}
              onChange={(e) => setForm({ ...form, version: e.target.value })}
            />
            <TextField
              label="Tags"
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
            />
            <TextField
              select
              label="Status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {Object.entries(statusLabel).map(([v, l]) => (
                <MenuItem key={v} value={v}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Criticidade"
              value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value })}
            >
              {["BAIXA", "MEDIA", "ALTA", "CRITICA"].map((v) => (
                <MenuItem key={v} value={v}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <FormControlLabel
              control={
                <Switch checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} />
              }
              label="Fixar no topo do quadro"
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancelar</Button>
          <Button
            variant="contained"
            disabled={saving || !form.title || !form.symptom || !form.solution}
            onClick={() => void save()}
          >
            {saving ? "Salvando..." : "Publicar atualização"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
