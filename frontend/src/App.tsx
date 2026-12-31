import { ImplementationSearch } from "./components/ImplementationSearch";
import {
  Alert,
  Button,
  Stack,
  Box,
  CircularProgress,
  Typography,
} from "@mui/material";

import {
  lazy,
  Suspense,
  useEffect,
  useState,
} from "react";
import type { ReactNode } from "react";

import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from "react-router-dom";

import {
  Sidebar,
} from "./components/Sidebar";
import { GlobalTopBar } from "./components/GlobalTopBar";
import { HubUsageTracker } from "./components/HubUsageTracker";
import { ReleaseHighlights } from "./components/ReleaseHighlights";
import { isBackendUnavailable } from "./services/api";
import { SyncStatus } from "./components/WorkspaceShortcuts";
import { NotificationCenter } from "./components/NotificationCenter";
import { canAccessRoutine, canConfigureImplementation, isImplementationWorkspace } from "./utils/routineAccess";

import {
  ProtectedRoute,
} from "./components/ProtectedRoute";

import {
  AuthProvider,
  useAuth,
} from "./context/AuthContext";

import {
  FiltersProvider,
} from "./context/FiltersContext";

const ImplementationSettings = lazy(() => import("./pages/implementation/ImplementationSettings"));
const Implementation = lazy(() => import("./pages/implementation/Implementation"));
const Analysts = lazy(() => import("./pages/Analysts").then((module) => ({ default: module.Analysts })));
const Clients = lazy(() => import("./pages/Clients").then((module) => ({ default: module.Clients })));
const About = lazy(() => import("./pages/About").then((module) => ({ default: module.About })));
const Profile = lazy(() => import("./pages/Profile").then((module) => ({ default: module.Profile })));
const Login = lazy(() => import("./pages/Login").then((module) => ({ default: module.Login })));

const AzureWorkItems = lazy(() => import("./pages/AzureWorkItems").then((module) => ({ default: module.AzureWorkItems })));
const Versions = lazy(() => import("./pages/Versions").then((module) => ({ default: module.Versions })));
const Settings = lazy(() => import("./pages/Settings").then((module) => ({ default: module.Settings })));
const Reports = lazy(() => import("./pages/Reports").then((module) => ({ default: module.Reports })));
const Services = lazy(() => import("./pages/Services").then((module) => ({ default: module.Services })));
const Knowledge = lazy(() => import("./pages/Knowledge").then((module) => ({ default: module.Knowledge })));
const Chat = lazy(() => import("./pages/Chat").then((module) => ({ default: module.Chat })));
const Investigation = lazy(() => import("./pages/Investigation").then((module) => ({ default: module.Investigation })));
const KnownProblems = lazy(() => import("./pages/KnownProblems").then((module) => ({ default: module.KnownProblems })));
const ManagementIntelligence = lazy(() => import("./pages/ManagementIntelligence").then((module) => ({ default: module.ManagementIntelligence })));
const AnalysisAssistant = lazy(() => import("./pages/AnalysisAssistant").then((module) => ({ default: module.AnalysisAssistant })));
const OperationalOverview = lazy(() => import("./pages/OperationalOverview").then((module) => ({ default: module.OperationalOverview })));
const SupportIndicators = lazy(() => import("./pages/indicators"));
function IndicatorsRoute({ legacy = false }: { legacy?: boolean }) {
  const [query, setQuery] = useSearchParams();
  const { hash } = useLocation();
  if (legacy) {
    const params = new URLSearchParams(query);
    params.set("secao", "operacao");
    return <Navigate replace to={{ pathname: "/visao-operacional/indicadores", search: params.toString(), hash }} />;
  }
  return <SupportIndicators section={query.get("secao")} onSection={section => {
    const next = new URLSearchParams(query);
    if (section) next.set("secao", section);
    else next.delete("secao");
    setQuery(next, { replace: true });
  }} />;
}
const OperationsHub = lazy(() => import("./pages/OperationsHub").then((module) => ({ default: module.OperationsHub })));
const RiskPendingHub = lazy(() => import("./pages/RiskPendingHub").then((module) => ({ default: module.RiskPendingHub })));

const warmTaskRoute = () => void import("./pages/AzureWorkItems");

import {
  aliareColors,
} from "./theme/theme";

function LegacyRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}

const workspacePadding = { xs: 1.5, sm: 2, md: 2.5, lg: 3, xl: 4 } as const;

/* =========================================================
   LAYOUT AUTENTICADO
========================================================= */

function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  useEffect(() => {
    // Prepare the task screen during idle time without competing with the
    // initial page render and its first API requests.
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(warmTaskRoute, { timeout: 2_500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(warmTaskRoute, 1_000);
    return () => window.clearTimeout(id);
  }, []);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);
  const [backendUnavailable, setBackendUnavailable] = useState(isBackendUnavailable);
  const [controlsContainer, setControlsContainer] = useState<HTMLDivElement | null>(null);
  const location = useLocation();
  const isChat = location.pathname === "/chat";
  const fixedWorkspace = isChat || location.pathname === "/visao-operacional/indicadores";
  useEffect(() => {
    const routineTitles: Record<string, string> = {
      "/": "Página inicial",
      "/tickets": "Tickets",
      "/chat": "Chat",
      "/coordenacao": "Central da Coordenação",
      "/servicos": "Serviços SIMER",
      "/lideranca-tecnica": "Central de Liderança",
      "/investigacao": "Central de Investigação",
      "/problemas-conhecidos": "Problemas Conhecidos",
      "/inteligencia": "Central de Gestão & Inteligência",
      "/gestao-inteligencia": "Central de Gestão & Inteligência",
      "/gestao-inteligencia/inteligencia": "Gestão · Inteligência",
      "/gestao-inteligencia/coordenacao": "Gestão · Coordenação",
      "/gestao-inteligencia/lideranca": "Gestão · Liderança Técnica",
      "/implantacao": "Central de Implantação",
      "/analistas": "Analistas",
      "/visao-operacional/indicadores": "Indicadores do Suporte",
      "/clientes": "Clientes",
      "/desempenho": "Desempenho",
      "/atencao": "Pontos de Atenção",
      "/correcoes": "Painel de Tasks de Correções",
      "/evolucoes": "Evoluções",
      "/apoios": "Apoios",
      "/versoes": "Versões",
      "/conhecimento": "Base de Conhecimento",
      "/importar": "Configurações · Dados & Sincronizações",
      "/relatorios": "Relatórios",
      "/minha-operacao": "Minha Operação",
      "/qualidade-dados": "Qualidade dos dados",
      "/usuarios": "Usuários",
      "/configuracoes": "Configurações",
      "/sobre": "Sobre",
      "/perfil": "Perfil",
    };
    document.title = `${routineTitles[location.pathname] ?? "Início"} | HUB SUPORTE SIMER`;
  }, [location.pathname]);
  useEffect(() => {
    const unavailable = () => setBackendUnavailable(true);
    const available = () => setBackendUnavailable(false);
    const forbidden = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setForbiddenMessage(detail?.message || "Você não possui permissão para acessar esta rotina. Procure um administrador para solicitar a liberação do acesso.");
      window.setTimeout(() => setForbiddenMessage(null), 7000);
    };
    window.addEventListener("techlead-hub:backend-unavailable", unavailable);
    window.addEventListener("techlead-hub:backend-available", available);
    window.addEventListener("techlead-hub:forbidden", forbidden);
    setBackendUnavailable(isBackendUnavailable());
    return () => {
      window.removeEventListener("techlead-hub:backend-unavailable", unavailable);
      window.removeEventListener("techlead-hub:backend-available", available);
      window.removeEventListener("techlead-hub:forbidden", forbidden);
    };
  }, []);
  return (
    <ProtectedRoute>
      <FiltersProvider>
        <Box
          sx={{
            display: "flex",
            width: "100%",
            minWidth: 0,
            maxWidth: "100vw",
            minHeight: "100vh",
            height: fixedWorkspace ? "100dvh" : "auto",
            overflow: fixedWorkspace ? "hidden" : "visible",
            backgroundColor: "background.default",
          }}
        >
          <Sidebar controlsContainer={controlsContainer} />
          <ReleaseHighlights />

          <Box
            component="main"
            sx={{
              flexGrow: 1,
              minWidth: 0,
              maxWidth: "100%",
              minHeight: fixedWorkspace ? 0 : "100vh",
              height: fixedWorkspace ? "100dvh" : "auto",
              display: isChat ? "flex" : "block",
              flexDirection: "column",
              boxSizing: "border-box",
              overflowY: isChat ? "hidden" : fixedWorkspace ? "auto" : undefined,
              backgroundColor: "background.default",
              color: "text.primary",
              transition: "background-color .2s ease, color .2s ease",
              overflowX: "hidden",

              px: 0,

              py: isChat ? 0 : {
                xs: 1.5,
                sm: 2,
                md: 2.5,
                lg: 3,
                xl: 3.5,
              },
            }}
          >
            <Box sx={{ px: workspacePadding, pt: isChat ? { xs: 1.5, sm: 2 } : 0, mb: { xs: 1.5, md: 2 }, minWidth: 0, flexShrink: 0 }}>
              <GlobalTopBar controlsRef={setControlsContainer} />
              {!fixedWorkspace && location.pathname !== "/implantacao" && <SyncStatus />}
            </Box>
            {backendUnavailable && (
              <Alert severity="error" variant="outlined"
                sx={{ mx: workspacePadding, mb: 1.25, flexShrink: 0 }}>
                <b>Backend indisponível.</b>{" "}Algumas informações podem não carregar até a comunicação com a API ser restabelecida.
              </Alert>
            )}
            {forbiddenMessage && <Alert severity="warning" sx={{ mx: workspacePadding, mb: 1.25, flexShrink: 0 }} onClose={() => setForbiddenMessage(null)}>{forbiddenMessage}</Alert>}
            <Box
              className="techlead-page-surface futuristic-page"
              sx={{
                width: "100%",
                maxWidth: "100%",
                px: isChat ? 0 : workspacePadding,
                pb: isChat ? 0 : { xs: 3, md: 4 },
                minHeight: isChat ? 0 : "calc(100vh - 96px)",
                flex: isChat ? "1 1 0" : undefined,
                overflow: isChat ? "hidden" : "visible",
                boxSizing: "border-box",
                position: "relative",
                "& > *": { position: "relative", zIndex: 1 },
                "& .MuiCard-root": { contain: "layout paint", minWidth: 0 },
                "& .MuiPaper-root": { minWidth: 0 },
                "& .MuiCard-root .MuiCardContent-root": { minWidth: 0 },
                "& .MuiCard-root [role='button'], & .MuiPaper-root [role='button']": { cursor: "pointer" },
                "& .MuiCard-root:has([role='button']):hover": (theme) => ({
                  borderColor: theme.palette.mode === "dark" ? "rgba(24,199,122,.28)" : "rgba(16,148,91,.18)",
                }),
                "& .MuiCardContent-root": { minWidth: 0 },
                "& .MuiCard-root + .MuiCard-root": { scrollMarginTop: 96 },
                "& .MuiPagination-root": { maxWidth: "100%", overflowX: "auto", scrollbarWidth: "thin" },
                "& .MuiPagination-ul": { flexWrap: "nowrap", width: "max-content", minWidth: "100%" },
                "& .MuiButton-root .MuiButton-startIcon, & .MuiButton-root .MuiButton-endIcon": { flexShrink: 0 },
                "& .MuiIconButton-root": { flexShrink: 0 },
                "& .MuiTypography-root": { textWrap: "pretty" },
                "& h1, & h2, & h3, & h4, & h5, & h6": { textWrap: "balance" },
                "& .MuiCard-root:focus-within": (theme) => ({
                  borderColor: theme.palette.mode === "dark" ? "rgba(24,199,122,.24)" : "rgba(16,148,91,.18)",
                }),
                "& .MuiCard-root[role='button'], & .MuiCardActionArea-root": {
                  cursor: "pointer",
                },
                "& .MuiCard-root[role='button']:hover, & .MuiCard-root:has(.MuiCardActionArea-root):hover": {
                  transform: "translateY(-2px)",
                },
                "& .MuiCard-root[role='button']:active, & .MuiCardActionArea-root:active": {
                  transform: "translateY(0)",
                },
                "& .MuiAlert-root": { contain: "paint" },
                "& .recharts-wrapper, & .recharts-surface": {
                  textRendering: "geometricPrecision",
                  shapeRendering: "geometricPrecision",
                  outline: "none !important",
                },
                "& .recharts-wrapper *:focus, & .recharts-surface *:focus": { outline: "none !important" },
                "& .recharts-surface": {
                  overflow: "visible",
                },
                "& .recharts-cartesian-axis-tick-value": {
                  fill: "currentColor",
                  fontFamily: "Inter, Segoe UI, Roboto, Arial, sans-serif",
                  fontWeight: 650,
                  fontSize: "11px",
                  letterSpacing: ".005em",
                },
                "& .recharts-cartesian-grid line": (theme) => ({
                  stroke: theme.palette.mode === "dark" ? "rgba(157,176,199,.20)" : "rgba(71,85,105,.14)",
                  strokeDasharray: "3 5",
                }),
                "& .recharts-legend-item-text": (theme) => ({
                  color: `${theme.palette.text.secondary} !important`,
                  fontWeight: 700,
                  fontSize: "12px",
                }),
                "& .recharts-default-tooltip": (theme) => ({
                  background: `${theme.palette.background.paper} !important`,
                  border: `1px solid ${theme.palette.divider} !important`,
                  borderRadius: "12px !important",
                  boxShadow: theme.palette.mode === "dark" ? "0 14px 34px rgba(0,0,0,.32)" : "0 12px 30px rgba(15,23,42,.12)",
                  color: `${theme.palette.text.primary} !important`,
                  backdropFilter: "blur(14px)",
                }),
                "& .recharts-tooltip-label": {
                  fontWeight: "800 !important",
                  marginBottom: "4px !important",
                },
                "& .recharts-sector, & .recharts-rectangle, & .recharts-curve": {
                  transition: "opacity .16s ease, filter .16s ease",
                },
                "& .recharts-sector:hover, & .recharts-rectangle:hover": {
                  filter: "brightness(1.08) drop-shadow(0 5px 10px rgba(0,0,0,.16))",
                },
                "& .recharts-tooltip-wrapper": { zIndex: 4, outline: "none" },
                "& .recharts-label, & .recharts-text": { paintOrder: "stroke", strokeWidth: 0 },
                "@media (max-width: 700px)": {
                  "& .recharts-cartesian-axis-tick-value": { fontSize: "10px" },
                  "& .MuiCardContent-root": { padding: "16px" },
                },
                "@media (prefers-reduced-motion: reduce)": {
                  "& *, & *::before, & *::after": { transitionDuration: "0.01ms !important", animationDuration: "0.01ms !important", animationIterationCount: "1 !important", scrollBehavior: "auto !important" },
                },
                "& .recharts-line-curve, & .recharts-area-curve": {
                  strokeLinecap: "round",
                  strokeLinejoin: "round",
                },
                "& .recharts-bar-rectangle path": {
                  shapeRendering: "geometricPrecision",
                },
                "& .recharts-cartesian-axis-line, & .recharts-cartesian-axis-tick-line": (theme) => ({
                  stroke: theme.palette.mode === "dark" ? "rgba(157,176,199,.24)" : "rgba(71,85,105,.18)",
                }),
                "& .recharts-reference-line line": (theme) => ({
                  strokeOpacity: theme.palette.mode === "dark" ? .65 : .5,
                }),
                "& .MuiTableRow-root": { transition: "background-color .14s ease, box-shadow .14s ease" },
                "& .MuiChip-root": { maxWidth: "100%" },
                "& .MuiChip-label": { overflow: "hidden", textOverflow: "ellipsis" },
                "& .MuiCardContent-root > .MuiStack-root": { maxWidth: "100%" },
                "& .MuiAlert-root, & .MuiAlert-message": { minWidth: 0 },
                "& .MuiStack-root": { minWidth: 0 },
                "& .MuiFormControl-root, & .MuiAutocomplete-root, & .MuiTextField-root": { maxWidth: "100%" },
                "& .MuiAlert-message": { minWidth: 0 },
                "& .MuiDrawer-paper": { scrollbarGutter: "stable" },
                "& .MuiSkeleton-root": { transform: "none" },
                "& .MuiInputBase-root, & .MuiButton-root, & .MuiChip-root": {
                  transition: "border-color .16s ease, background-color .16s ease, box-shadow .16s ease, transform .16s ease",
                },
              }}
            >
              {children}
            </Box>
          </Box>
        </Box>
      </FiltersProvider>
    </ProtectedRoute>
  );
}

/* =========================================================
   ROTA EXCLUSIVA ADMIN
========================================================= */

function RoutineAccess({ permission, children }: { permission: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center" }}><CircularProgress size={30} sx={{ color: aliareColors.green }} /></Box>;
  if (!user) return <Navigate to="/login" replace />;
  if (canAccessRoutine(user, permission)) return children;
  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", p: 3, bgcolor: "background.default" }}>
      <Box sx={{ width: "100%", maxWidth: 560 }}>
        <Alert severity="warning" variant="outlined" sx={{ borderRadius: 3, alignItems: "flex-start" }}>
          <Typography sx={{ fontWeight: 850, mb: .5 }}>Acesso não autorizado</Typography>
          <Typography variant="body2">
            Você não possui permissão para acessar esta rotina. Procure um administrador para solicitar a liberação do acesso.
          </Typography>
        </Alert>
        <Box sx={{ mt: 2 }}>
          <a href="/" style={{ color: "inherit", fontWeight: 700 }}>Voltar para o início</a>
        </Box>
      </Box>
    </Box>
  );
}

function AdminOnly({
  children,
}: {
  children: ReactNode;
}) {
  const {
    user,
    loading,
  } =
    useAuth();

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
        }}
      >
        <CircularProgress
          size={30}
          sx={{
            color: aliareColors.green,
          }}
        />

        <Typography
          variant="body2"
          color="text.secondary"
        >
          Validando acesso...
        </Typography>
      </Box>
    );
  }

  if (
    !user ||
    user.role !== "ADMIN"
  ) {
    return (
      <Navigate
        to="/"
        replace
      />
    );
  }

  return children;
}

/* =========================================================
   APP
========================================================= */

function App() {
  return <BrowserRouter><AuthProvider><HubRoutes /></AuthProvider></BrowserRouter>;
}

function HubRoutes() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const restricted = user && isImplementationWorkspace(user);
  const leadAnalytics = restricted && canConfigureImplementation(user);
  useEffect(() => {
    if (restricted) document.title = (location.pathname==="/clientes" ? "Clientes" : location.pathname==="/relatorios" ? "Relatórios" : "Implantação")+" | HUB SUPORTE SIMER";
  }, [restricted,location.pathname]);
  if (restricted) return <ProtectedRoute><FiltersProvider>
    <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100dvh", height: location.pathname === "/chat" ? "100dvh" : "auto" }}>
      <Box component="nav" aria-label="Implantação" sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: .5, px: 1.5, py: 1,
        "& > a.MuiButton-root":{fontSize:13,minWidth:0,px:1,textTransform:"none"},
        borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", displayPrint: "none" }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 900, mr: 2 }}>HUB SIMER</Typography>
        <ImplementationSearch key={user.id} />
        <Button component={Link} to="/implantacao">Central de Implantação</Button>
        {leadAnalytics && <>
          <Button component={Link} to="/clientes" variant={location.pathname==="/clientes"?"outlined":"text"}>Clientes</Button>
          <Button component={Link} to="/relatorios" variant={location.pathname==="/relatorios"?"outlined":"text"}>Relatórios</Button>
        </>}
        {canConfigureImplementation(user) && <Button component={Link} to="/configuracoes#implantacao">Configurações</Button>}
        <Button component={Link} to="/chat">Chat</Button>
        <Button component={Link} to="/conhecimento">Conhecimento</Button>
        <Button component={Link} to="/sobre">Sobre e atualizações</Button>
        <Box sx={{ ml: "auto" }} />
        <GlobalTopBar compact/>
        <NotificationCenter key={user.id} inbox={null} implementation />
        <Stack direction="row" sx={{alignItems:"center",minWidth:0}}>
          <Button component={Link} to="/perfil" size="small" sx={{maxWidth:150}}><Typography noWrap variant="inherit">{user.name}</Typography></Button>
          <Button size="small" color="inherit" onClick={() => void logout()}>Sair</Button>
        </Stack>
      </Box>
      <Box component="main" sx={{ p: { xs: 1, sm: 2, lg: 3 }, mx: "auto", width: "100%", maxWidth: 1760, minHeight: 0, flex: 1 }}>
        <ReleaseHighlights />
        <Suspense fallback={<CircularProgress />}><Routes>
          {canConfigureImplementation(user) && <Route path="/configuracoes" element={<Stack spacing={2}>
            <Typography variant="h5" sx={{fontWeight:800}}>Configurações da Central de Implantação</Typography>
            <ImplementationSettings key={user.id} />
          </Stack>} />}
          {leadAnalytics && <Route path="/clientes" element={<Clients />} />}
          {leadAnalytics && <Route path="/relatorios" element={<Reports />} />}
          <Route path="/implantacao" element={<Implementation key={JSON.stringify([user.id, user.permissions])} />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/perfil" element={<Profile />} />
          <Route path="/conhecimento" element={<Knowledge />} />
          <Route path="/sobre" element={<About />} />
          <Route path="*" element={<Navigate to="/implantacao" replace />} />
        </Routes></Suspense>
      </Box>
    </Box>
  </FiltersProvider></ProtectedRoute>;
  return <>
        <HubUsageTracker />
        <Suspense fallback={<Box sx={{ minHeight: "calc(100vh - 96px)", px: { xs: 1.5, md: 3 }, pt: 2 }}><Box sx={{ width: "34%", minWidth: 220, height: 18, borderRadius: 1, bgcolor: "action.hover", mb: 1.25 }} /><Box sx={{ width: "58%", height: 12, borderRadius: 1, bgcolor: "action.hover", mb: 2 }} /><Box sx={{ height: 220, borderRadius: 3, bgcolor: "action.hover" }} /></Box>}>
        <Routes>
          <Route
            path="/login"
            element={
              <Login />
            }
          />

          <Route
            path="/"
            element={
              <Navigate to="/visao-operacional" replace />
            }
          />

          <Route
            path="/tickets"
            element={
              <LegacyRedirect to="/operacao/tickets" />
            }
          />

          <Route path="/inicio" element={<Navigate to="/visao-operacional" replace />} />
          <Route path="/analise-atendimento" element={<RoutineAccess permission="tickets"><AuthenticatedLayout><AnalysisAssistant /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/visao-operacional" element={<RoutineAccess permission="dashboard"><AuthenticatedLayout><OperationalOverview /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/visao-operacional/indicadores" element={<RoutineAccess permission="management"><AuthenticatedLayout><IndicatorsRoute /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/visao-operacional/resultados-equipe" element={<RoutineAccess permission="management"><IndicatorsRoute legacy /></RoutineAccess>} />
          <Route path="/visao-operacional/desempenho" element={<RoutineAccess permission="performance"><AuthenticatedLayout><OperationalOverview /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/operacao/tickets" element={<RoutineAccess permission="tickets"><AuthenticatedLayout><OperationsHub /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/operacao/minha-operacao" element={<RoutineAccess permission="my-operation"><AuthenticatedLayout><OperationsHub /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/pendencias-riscos" element={<RoutineAccess permission="attention"><AuthenticatedLayout><RiskPendingHub /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/pendencias-riscos/qualidade" element={<RoutineAccess permission="data-quality"><AuthenticatedLayout><RiskPendingHub /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/implantacao" element={<RoutineAccess permission="implementation"><AuthenticatedLayout><Implementation key={user?.role} /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/chat" element={<AuthenticatedLayout><Chat /></AuthenticatedLayout>} />
          <Route path="/coordenacao" element={<Navigate to="/gestao-inteligencia/coordenacao" replace />} />
          <Route path="/servicos" element={<RoutineAccess permission="services"><AuthenticatedLayout><Services /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/lideranca-tecnica" element={<Navigate to="/gestao-inteligencia/lideranca" replace />} />
          <Route path="/mapa-simer" element={<Navigate to="/investigacao" replace />} />
          <Route path="/investigacao" element={<AuthenticatedLayout><Investigation /></AuthenticatedLayout>} />
          <Route path="/problemas-conhecidos" element={<RoutineAccess permission="known-problems"><AuthenticatedLayout><KnownProblems /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/inteligencia" element={<Navigate to="/gestao-inteligencia/inteligencia" replace />} />
          <Route path="/gestao-inteligencia" element={<RoutineAccess permission="management"><AuthenticatedLayout><ManagementIntelligence /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/gestao-inteligencia/inteligencia" element={<RoutineAccess permission="management"><AuthenticatedLayout><ManagementIntelligence /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/gestao-inteligencia/coordenacao" element={<RoutineAccess permission="coordination"><AuthenticatedLayout><ManagementIntelligence /></AuthenticatedLayout></RoutineAccess>} />
          <Route path="/gestao-inteligencia/lideranca" element={<RoutineAccess permission="technical-leadership"><AuthenticatedLayout><ManagementIntelligence /></AuthenticatedLayout></RoutineAccess>} />

          <Route
            path="/analistas"
            element={
              <RoutineAccess permission="analysts"><AuthenticatedLayout><Analysts /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/clientes"
            element={
              <RoutineAccess permission="clients"><AuthenticatedLayout><Clients /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/desempenho"
            element={
              <LegacyRedirect to="/visao-operacional/desempenho" />
            }
          />

          <Route
            path="/atencao"
            element={
              <LegacyRedirect to="/pendencias-riscos" />
            }
          />

          {/* =================================================
              DESENVOLVIMENTO
          ================================================= */}

          <Route
            path="/correcoes"
            element={
              <RoutineAccess permission="corrections"><AuthenticatedLayout><AzureWorkItems type="Correção Clientes" /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/evolucoes"
            element={
              <RoutineAccess permission="evolutions"><AuthenticatedLayout><AzureWorkItems type="Evolução" /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/apoios"
            element={
              <RoutineAccess permission="support"><AuthenticatedLayout><AzureWorkItems type="APOIO" /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/versoes"
            element={
              <RoutineAccess permission="versions"><AuthenticatedLayout><Versions /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/conhecimento"
            element={<RoutineAccess permission="knowledge"><AuthenticatedLayout><Knowledge /></AuthenticatedLayout></RoutineAccess>}
          />

          <Route path="/importar" element={<Navigate to="/configuracoes#dados" replace />} />

          <Route
            path="/relatorios"
            element={
              <RoutineAccess permission="reports"><AuthenticatedLayout><Reports /></AuthenticatedLayout></RoutineAccess>
            }
          />

          <Route
            path="/minha-operacao"
            element={<LegacyRedirect to="/operacao/minha-operacao" />}
          />

          <Route
            path="/qualidade-dados"
            element={<LegacyRedirect to="/pendencias-riscos/qualidade" />}
          />

          {/* =================================================
              ADMINISTRAÇÃO
          ================================================= */}

          <Route
            path="/usuarios"
            element={
              <AdminOnly>
                <AuthenticatedLayout>
                  <Navigate to="/configuracoes#equipe" replace />
                </AuthenticatedLayout>
              </AdminOnly>
            }
          />

          <Route
            path="/configuracoes"
            element={
              <AuthenticatedLayout>
                <Settings />
              </AuthenticatedLayout>
            }
          />

          <Route
            path="/sobre"
            element={
              <AuthenticatedLayout>
                <About />
              </AuthenticatedLayout>
            }
          />

          <Route
            path="/perfil"
            element={
              <AuthenticatedLayout>
                <Profile />
              </AuthenticatedLayout>
            }
          />

          <Route
            path="*"
            element={
              <Navigate
                to="/"
                replace
              />
            }
          />
        </Routes>
        </Suspense>
  </>;
}

export default App;
