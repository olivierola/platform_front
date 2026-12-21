import { lazy } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ProtectedRoute } from "./ProtectedRoute";
import { PlaneLanding } from "./PlaneLanding";

/**
 * Front allégé : la connexion, le choix de l'organisation et du projet, puis le
 * tableau de service (Cyberpo) où l'on crée et pilote les agents. Tout le reste
 * (site, administration, Cyberlogie, Cyberbuild) n'existe pas ici.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyPage<M extends Record<string, any>>(load: () => Promise<M>, name: keyof M & string) {
  return lazy(() => load().then((m) => ({ default: m[name] as React.ComponentType })));
}

const LoginPage = lazyPage(() => import("@/features/auth/Login"), "LoginPage");
const SignupPage = lazyPage(() => import("@/features/auth/Signup"), "SignupPage");
const AuthOnboardingPage = lazyPage(() => import("@/features/auth/Onboarding"), "OnboardingPage");
const WelcomeJourneyPage = lazyPage(() => import("@/features/journey/WelcomeJourney"), "WelcomeJourneyPage");
const AcceptInvitePage = lazyPage(() => import("@/features/auth/AcceptInvite"), "AcceptInvitePage");
const OrganisationsPage = lazyPage(() => import("@/features/orgs/Organisations"), "OrganisationsPage");
const ProjectsPage = lazyPage(() => import("@/features/orgs/Projects"), "ProjectsPage");
const ProjectGenesisPage = lazyPage(() => import("@/features/genesis/ProjectGenesis"), "ProjectGenesisPage");
const McpOAuthCallbackPage = lazyPage(() => import("@/features/internal-agents/McpServers"), "McpOAuthCallbackPage");
const ConnectorOAuthCallbackPage = lazyPage(() => import("@/features/custom-connectors/OAuthCallback"), "ConnectorOAuthCallbackPage");
const ServiceDashboardPage = lazyPage(() => import("@/features/service-dashboards/ServiceDashboardShell"), "ServiceDashboardPage");

function guarded(el: React.ReactElement) {
  return <ProtectedRoute>{el}</ProtectedRoute>;
}

export const router = createBrowserRouter([
  { path: "/", element: <Navigate to="/orgs" replace /> },

  // Connexion
  { path: "/login", element: <LoginPage /> },
  { path: "/signup", element: <SignupPage /> },
  { path: "/onboarding", element: <AuthOnboardingPage /> },
  { path: "/welcome", element: <WelcomeJourneyPage /> },
  { path: "/accept-invite", element: <AcceptInvitePage /> },

  // Organisation et projet
  { path: "/orgs", element: guarded(<OrganisationsPage />) },
  { path: "/orgs/:workspaceSlug/new", element: guarded(<ProjectGenesisPage />) },
  { path: "/orgs/:workspaceSlug/projects", element: guarded(<ProjectsPage />) },

  // Retours OAuth des outils connectés aux agents (fenêtres popup).
  { path: "/mcp/callback", element: <ErrorBoundary><McpOAuthCallbackPage /></ErrorBoundary> },
  { path: "/connectors/callback", element: <ErrorBoundary><ConnectorOAuthCallbackPage /></ErrorBoundary> },

  // Le tableau de service (Cyberpo)
  {
    path: "/app/:workspaceSlug/:projectSlug/service/:dashboardId/:tab?/:sub?/:leaf?",
    element: guarded(<ServiceDashboardPage />),
  },
  // Toute autre adresse d'un projet ouvre son tableau de service.
  { path: "/app/:workspaceSlug/:projectSlug", element: guarded(<PlaneLanding />) },
  { path: "/app/:workspaceSlug/:projectSlug/*", element: guarded(<PlaneLanding />) },

  { path: "*", element: <Navigate to="/" replace /> },
]);
