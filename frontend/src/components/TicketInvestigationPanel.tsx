import { useId, useState } from "react";
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Divider, MenuItem, Stack, Tab, Tabs, TextField, Typography,
} from "@mui/material";
import { ArrowForwardOutlined, OpenInNewOutlined, PictureAsPdfOutlined } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { DetailDrawer } from "./DetailDrawer";
import { ExecutiveSection } from "./ExecutiveSection";
import { GuidedInvestigation } from "./GuidedInvestigation";

type InvestigationSection = "diagnosis" | "cases" | "links" | "references" | "record";

type SimilarCase = {
  movideskId: number; subject: string; client: string | null; status: string; createdDate: string;
  score: number; sameClient: boolean; strong: boolean; matchedTerms: string[]; itemService: string | null;
  cause: string | null; registeredVersion: string | null; deliveredVersion: string | null; reasons: string[];
  signals: Array<{ key: string; label: string; weight: number; matched: boolean; detail?: string | null }>;
};

type LinkedTask = {
  id: number; title: string; workItemType: string; state: string; direct: boolean; linkedTicketIds: number[]; path: string;
  registeredVersion: string | null; deliveredVersion: string | null;
};

export type TicketInvestigationData = {
  ticket: {
    movideskId: number; subject: string; client: string | null; status: string; category: string | null;
    cause: string | null; causeDetail: string | null; owner: string | null; urgency: string | null; createdDate: string;
    taskNumber: number | null; registeredVersion: string | null; deliveredVersion: string | null;
  };
  summary: {
    similarCases: number; relatedWorkItems: number; directWorkItems: number; technicalEvidence: number;
    rules: number; service: string | null; version: string | null; missingTask: boolean;
  };
  quality: { score: number; checks: { client: boolean; category: boolean; owner: boolean; service: boolean } };
  similar: SimilarCase[];
  workItems: LinkedTask[];
  timeline: Array<{ date: string; kind: string; title: string; source: string; status?: string; path: string; version?: string | null }>;
  evidence: Array<{ id: number; title: string; path?: string | null; mapName?: string | null; score: number; kind: string; matchedTerms: string[] }>;
  ruleItems: Array<{ id: number; name?: string; processName?: string; folderPath?: string; documentation?: string | null }>;
  knownProblems: Array<{ id: number; title: string; status: string; symptom: string; workaround?: string | null; version?: string | null }>;
  knownProblemCandidate: { eligible: boolean; path: string; rationale: string };
  referencesUnavailable: string[];
  diagnosticPlan: Array<{ key: string; title: string; detail: string; section: InvestigationSection; status: "ready" | "attention" | "neutral" }>;
  intelligence: {
    clientHistory: {
      totalTickets: number; serviceCases: number;
      periodStart: string; periodEnd: string;
      monthly: Array<{ month: string; total: number; partial: boolean }>;
    } | null;
    recurrence: { strongCases: number; clients: number };
    signals: Array<{ severity: "info" | "warning"; title: string; detail: string }>;
  };
};

const dateOnly = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const monthLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "short", year: "2-digit" });
const stepActions = {
  cases: "Conferir casos semelhantes", links: "Ver vínculos e histórico",
  references: "Consultar referências", record: "Abrir registro técnico",
};

function Facts({ values }: { values: Array<[string, string | null | undefined]> }) {
  return <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.4 }}>
    {values.map(([label, value]) => <Box key={label} sx={{ minWidth: 0 }}>
      <Typography component="dt" variant="caption" color="text.secondary">{label}</Typography>
      <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 700, overflowWrap: "anywhere" }}>{value || "Não informado"}</Typography>
    </Box>)}
  </Box>;
}

function TaskRows({ tasks }: { tasks: LinkedTask[] }) {
  return <Stack spacing={1.1} divider={<Divider />}>
    {tasks.map(task => <Stack key={task.id} spacing={.45}>
      <Typography variant="body2" sx={{ fontWeight: 750 }}>#{task.id} · {task.title}</Typography>
      <Typography variant="caption" color="text.secondary">{task.workItemType} · {task.state}</Typography>
      {!task.direct && <Typography variant="caption" color="text.secondary">Vinculada a {task.linkedTicketIds.map(id => `#${id}`).join(", ")}</Typography>}
      <Stack direction="row" useFlexGap spacing={.55} sx={{ flexWrap: "wrap" }}>
        {task.registeredVersion && <Chip size="small" variant="outlined" label={`Versão registrada ${task.registeredVersion}`} />}
        {task.deliveredVersion && <Chip size="small" variant="outlined" color="info" label={`Versão de entrega ${task.deliveredVersion}`} />}
      </Stack>
      <Button component={Link} to={task.path} size="small" sx={{ alignSelf: "flex-start", px: 0 }}>Abrir tarefa #{task.id}</Button>
    </Stack>)}
  </Stack>;
}

export function TicketInvestigationPanel({ data, onReport, onInvestigate }: {
  data: TicketInvestigationData; onReport: () => void; onInvestigate: (id: number) => void;
}) {
  const id = useId();
  const [section, setSection] = useState<InvestigationSection>("diagnosis");
  const [scope, setScope] = useState("all");
  const [inspected, setInspected] = useState<SimilarCase | null>(null);
  const { ticket, summary, diagnosticPlan, intelligence } = data;
  const knownProblems = data.knownProblems ?? [];
  const direct = data.workItems.filter(item => item.direct);
  const related = data.workItems.filter(item => !item.direct);
  const [next, ...remainingSteps] = diagnosticPlan;
  const visibleCases = data.similar.filter(item => scope === "all" || (scope === "same" && item.sameClient)
    || (scope === "other" && !item.sameClient) || (scope === "strong" && item.strong));
  const ticketPath = `/operacao/tickets?movidesk=${ticket.movideskId}`;
  const history = intelligence.clientHistory;
  const months = history?.monthly.slice(-6) ?? [];
  const largestMonth = Math.max(1, ...months.map(month => month.total));
  const sections: Array<{ key: InvestigationSection; label: string }> = [
    { key: "diagnosis", label: "Diagnóstico" }, { key: "cases", label: `Casos semelhantes (${data.similar.length})` },
    { key: "links", label: "Azure e histórico" }, { key: "references", label: "Referências" },
    { key: "record", label: "Registro técnico" },
  ];
  const panel = (key: InvestigationSection) => ({
    role: "tabpanel", id: `${id}-panel-${key}`, "aria-labelledby": `${id}-tab-${key}`, hidden: section !== key,
  });

  return <Stack spacing={1.6} sx={{ minWidth: 0 }}>
    <ExecutiveSection appearance="neutral" accent="#3972bd" title={`#${ticket.movideskId} · ${ticket.subject}`}
      subtitle={[ticket.client, ticket.owner, ticket.createdDate ? `Aberto em ${dateOnly.format(new Date(ticket.createdDate))}` : null].filter(Boolean).join(" · ")}
      action={<Stack direction="row" spacing={.7} useFlexGap sx={{ flexWrap: "wrap" }}>
        <Button component={Link} to={ticketPath} size="small" variant="outlined" startIcon={<OpenInNewOutlined />}>Abrir atendimento</Button>
        <Button size="small" variant="outlined" startIcon={<PictureAsPdfOutlined />} onClick={onReport}>Emitir relatório</Button>
      </Stack>}
    >
      <Stack direction="row" useFlexGap spacing={.65} sx={{ flexWrap: "wrap", mb: next ? 1.35 : 0 }}>
        <Chip label={ticket.status} color="info" size="small" variant="outlined" />
        {ticket.urgency && <Chip label={ticket.urgency} size="small" variant="outlined" />}
        {summary.service && <Chip label={summary.service} size="small" variant="outlined" />}
      </Stack>
      {next && <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, alignItems: { sm: "center" },
        justifyContent: "space-between", gap: 1, p: 1.4, border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "action.hover" }}>
        <Box>
          <Typography variant="caption" color="text.secondary">Próxima verificação</Typography>
          <Typography sx={{ fontWeight: 850 }}>{next.title}</Typography>
          <Typography variant="body2" color="text.secondary">{next.detail}</Typography>
        </Box>
        {next.section === "diagnosis"
          ? <Button component={Link} to={ticketPath} sx={{ flexShrink: 0 }} endIcon={<ArrowForwardOutlined />}>Revisar atendimento</Button>
          : <Button onClick={() => setSection(next.section)} sx={{ flexShrink: 0 }} endIcon={<ArrowForwardOutlined />}>Abrir etapa</Button>}
      </Box>}
    </ExecutiveSection>

    <Card variant="outlined">
      <Tabs value={section} onChange={(_, value: InvestigationSection) => setSection(value)} aria-label="Etapas do dossiê"
        variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ px: { xs: .5, sm: 1 }, borderBottom: "1px solid", borderColor: "divider" }}>
        {sections.map(item => <Tab key={item.key} id={`${id}-tab-${item.key}`} aria-controls={`${id}-panel-${item.key}`}
          label={item.label} value={item.key} sx={{ whiteSpace: "nowrap", textTransform: "none", fontWeight: 750 }} />)}
      </Tabs>
      <CardContent sx={{ p: { xs: 1.6, sm: 2.2 } }}>
        <Box {...panel("diagnosis")}>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: remainingSteps.length ? "minmax(0, .95fr) minmax(0, 1.05fr)" : "1fr" }, gap: 2.25 }}>
            <Stack spacing={1.4}>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>Contexto registrado</Typography>
              <Facts values={[
                ["Cliente", ticket.client], ["Responsável", ticket.owner], ["Categoria", ticket.category],
                ["Serviço", summary.service], ["Causa", ticket.cause], ["Versão registrada", ticket.registeredVersion],
                ["Versão de entrega no atendimento", ticket.deliveredVersion], ["Tarefa informada no Movidesk", ticket.taskNumber ? `#${ticket.taskNumber}` : null],
              ]} />
              {ticket.causeDetail && <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>Detalhe da causa · {ticket.causeDetail}</Typography>}
              <Typography variant="caption" color="text.secondary">{Object.values(data.quality.checks).filter(Boolean).length} de 4 campos de contexto preenchidos</Typography>
            </Stack>
            {remainingSteps.length > 0 && <Stack spacing={1.1}>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>Outras verificações</Typography>
              {remainingSteps.map(step => <Box key={step.key} sx={{ border: "1px solid", borderColor: step.status === "attention" ? "warning.main" : "divider", borderRadius: 2, px: 1.25, py: .85 }}>
                <Typography variant="body2" sx={{ fontWeight: 800 }}>{step.title}</Typography>
                <Typography variant="body2" color="text.secondary">{step.detail}</Typography>
                {step.section !== "diagnosis" && <Button size="small" onClick={() => setSection(step.section)} sx={{ px: 0 }}>{stepActions[step.section]}</Button>}
              </Box>)}
            </Stack>}
          </Box>
        </Box>

        <Box {...panel("cases")}>
          <Stack spacing={1.35}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 850 }}>Casos semelhantes</Typography>
                <Typography variant="body2" color="text.secondary">Compare o assunto, o serviço e o vínculo de cada caso.</Typography>
              </Box>
              <TextField select size="small" label="Filtrar casos" value={scope} onChange={event => setScope(event.target.value)} sx={{ minWidth: { sm: 210 } }}>
                <MenuItem value="all">Todos os casos</MenuItem><MenuItem value="strong">Mais próximos</MenuItem>
                <MenuItem value="same">Mesmo cliente</MenuItem><MenuItem value="other">Outros clientes</MenuItem>
              </TextField>
            </Stack>
            <Typography variant="caption" color="text.secondary">{visibleCases.length} de {data.similar.length} casos · {intelligence.recurrence.strongCases} com maior aderência</Typography>
            {intelligence.signals.map(signal => <Alert key={signal.title} severity={signal.severity}><strong>{signal.title}.</strong> {signal.detail}</Alert>)}
            {visibleCases.length ? visibleCases.map(item => <Card key={item.movideskId} variant="outlined">
              <CardActionArea onClick={() => setInspected(item)} sx={{ px: 1.4, py: 1.1 }}>
                <Stack spacing={.45} sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800 }}>#{item.movideskId} · {item.subject}</Typography>
                  <Typography variant="caption" color="text.secondary">{[item.client, item.status, item.createdDate ? dateOnly.format(new Date(item.createdDate)) : null].filter(Boolean).join(" · ")}</Typography>
                  <Stack direction="row" useFlexGap spacing={.65} sx={{ flexWrap: "wrap" }}>
                    {item.strong && <Chip label="Caso próximo" size="small" variant="outlined" color="info" />}
                    {item.matchedTerms.length > 0 && <Chip label={item.matchedTerms.slice(0, 5).join(", ")} size="small" variant="outlined" />}
                    {!item.matchedTerms.length && <Chip label="Tarefa em comum" size="small" variant="outlined" />}
                  </Stack>
                </Stack>
              </CardActionArea>
            </Card>) : <Alert severity="info">{data.similar.length ? "Nenhum caso no filtro selecionado." : "Nenhum caso com termos relevantes ou tarefa em comum no recorte pesquisado."}</Alert>}
            {history && <Box sx={{ mt: 1.2, borderTop: "1px solid", borderColor: "divider", pt: 1.4 }}>
              <Typography sx={{ fontWeight: 850 }}>Histórico mensal do cliente</Typography>
              <Typography variant="body2" color="text.secondary">
                {history.totalTickets} atendimentos entre {dateOnly.format(new Date(history.periodStart))} e {dateOnly.format(new Date(history.periodEnd))}
                {summary.service && ` · ${history.serviceCases} no mesmo serviço`}
              </Typography>
              <Stack spacing={.55} sx={{ mt: .9 }}>
                {months.map(month => <Box key={month.month} sx={{ display: "grid", gridTemplateColumns: "minmax(0, 9rem) minmax(0, 1fr) 2rem", gap: .85, alignItems: "center" }}>
                  <Typography variant="caption">{monthLabel.format(new Date(`${month.month}-01T00:00:00Z`))}{month.partial ? " · parcial" : ""}</Typography>
                  <Box sx={{ height: 6, bgcolor: "action.selected", borderRadius: 1 }} aria-hidden>
                    <Box sx={{ width: `${month.total / largestMonth * 100}%`, height: 6, borderRadius: 1, bgcolor: "info.main" }} />
                  </Box>
                  <Typography variant="caption" sx={{ textAlign: "right" }}>{month.total}</Typography>
                </Box>)}
              </Stack>
            </Box>}
          </Stack>
        </Box>

        <Box {...panel("links")}>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2.2 }}>
            <Stack spacing={1.3}>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>Tarefas deste atendimento</Typography>
              {summary.missingTask && <Alert severity="warning">A tarefa #{ticket.taskNumber} informada no Movidesk ficou fora do recorte Azure sincronizado.</Alert>}
              {direct.length ? <TaskRows tasks={direct} /> : <Typography variant="body2" color="text.secondary">Nenhuma tarefa com vínculo localizado no Azure.</Typography>}
              {related.length > 0 && <>
                <Divider /><Typography sx={{ fontWeight: 850 }}>Tarefas de casos semelhantes</Typography><TaskRows tasks={related} />
              </>}
            </Stack>
            <Stack spacing={1.1}>
              <Typography variant="h6" sx={{ fontWeight: 850 }}>Linha do tempo do atendimento</Typography>
              {data.timeline.map((event, index) => <Box key={`${event.path}-${event.kind}-${event.date}-${index}`}
                sx={{ borderLeft: "2px solid", borderColor: event.source === "Azure DevOps" ? "info.main" : "primary.main", pl: 1.25, pb: .4 }}>
                <Typography component={Link} to={event.path} variant="body2" sx={{ color: "text.primary", fontWeight: 800, textDecorationColor: "divider" }}>{event.title}</Typography>
                <Typography variant="caption" color="text.secondary">{dateTime.format(new Date(event.date))} · {event.source}{event.status ? ` · ${event.status}` : ""}</Typography>
                {event.version && <Typography variant="body2" color="text.secondary">Versão de entrega · {event.version}</Typography>}
              </Box>)}
            </Stack>
          </Box>
        </Box>

        <Box {...panel("references")}>
          <Stack spacing={1.6}>
            {data.referencesUnavailable.length > 0 && <Alert severity="warning">Fontes indisponíveis nesta consulta: {data.referencesUnavailable.join(", ")}.</Alert>}
            <Typography variant="h6" sx={{ fontWeight: 850 }}>Problemas conhecidos vinculados</Typography>
            {knownProblems.length ? knownProblems.map(problem => <Box key={problem.id} sx={{ p: 1.25, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
              <Typography sx={{ fontWeight: 800 }}>#{problem.id} · {problem.title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{problem.symptom}</Typography>
              {problem.workaround && <Typography variant="body2" sx={{ mt: .5, overflowWrap: "anywhere" }}>Contorno registrado · {problem.workaround}</Typography>}
              <Button component={Link} to={`/problemas-conhecidos?problem=${problem.id}`} size="small" sx={{ px: 0, mt: .35 }}>Abrir problema conhecido</Button>
            </Box>) : <Typography variant="body2" color="text.secondary">Nenhum problema conhecido vinculado ao atendimento ou às suas tarefas.</Typography>}
            {data.knownProblemCandidate?.eligible && <Alert severity="info"
              action={<Button component={Link} to={data.knownProblemCandidate.path} size="small" color="inherit">Consultar quadro</Button>}>{data.knownProblemCandidate.rationale}</Alert>}
            <Divider />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
              <Stack spacing={1}>
                <Typography sx={{ fontWeight: 850 }}>Mapa SIMER</Typography>
                {data.evidence.length ? data.evidence.map(item => <Box key={item.id}>
                  <Typography variant="body2" sx={{ fontWeight: 750 }}>{item.title}</Typography>
                  <Typography variant="caption" color="text.secondary">{[item.mapName, item.path].filter(Boolean).join(" → ")}</Typography>
                  {item.matchedTerms.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>Termos em comum · {item.matchedTerms.join(", ")}</Typography>}
                </Box>) : <Typography variant="body2" color="text.secondary">Nenhum caminho técnico relacionado ao contexto.</Typography>}
              </Stack>
              <Stack spacing={1}>
                <Typography sx={{ fontWeight: 850 }}>Regras do Sistema</Typography>
                {data.ruleItems.length ? data.ruleItems.map((item, index) => <Box key={item.id ?? index}>
                  <Typography variant="body2" sx={{ fontWeight: 750 }}>{item.name || "Regra relacionada"}</Typography>
                  <Typography variant="caption" color="text.secondary">{[item.processName, item.folderPath].filter(Boolean).join(" · ")}</Typography>
                  {item.documentation && <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{item.documentation.length > 280 ? `${item.documentation.slice(0, 279)}…` : item.documentation}</Typography>}
                </Box>) : <Typography variant="body2" color="text.secondary">Nenhuma regra relacionada ao contexto.</Typography>}
              </Stack>
            </Box>
          </Stack>
        </Box>

        <Box {...panel("record")}>
          <GuidedInvestigation subject={`#${ticket.movideskId} · ${ticket.subject}`} context={data} />
        </Box>
      </CardContent>
    </Card>

    <DetailDrawer open={Boolean(inspected)} onClose={() => setInspected(null)} eyebrow="Caso semelhante"
      title={inspected ? `#${inspected.movideskId} · ${inspected.subject}` : "Caso semelhante"} subtitle={inspected?.client}
      actions={inspected && <>
        <Button size="small" variant="contained" onClick={() => { setInspected(null); onInvestigate(inspected.movideskId); }}>Investigar este caso</Button>
        <Button size="small" variant="outlined" component={Link} to={`/operacao/tickets?movidesk=${inspected.movideskId}`}>Abrir atendimento</Button>
      </>}>
      {inspected && <Stack spacing={1.5}>
        <Facts values={[
          ["Situação", inspected.status], ["Serviço", inspected.itemService], ["Causa registrada", inspected.cause],
          ["Versão registrada", inspected.registeredVersion], ["Versão de entrega", inspected.deliveredVersion],
        ]} />
        <Divider />
        <Typography sx={{ fontWeight: 850 }}>Por que este caso apareceu</Typography>
        {inspected.signals.filter(signal => signal.matched).map(signal => <Box key={signal.key}>
          <Typography variant="body2" sx={{ fontWeight: 750 }}>{signal.label}</Typography>
          {signal.detail && <Typography variant="body2" color="text.secondary">{signal.detail}</Typography>}
        </Box>)}
      </Stack>}
    </DetailDrawer>
  </Stack>;
}
