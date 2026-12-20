import { Redirect, Route, Switch } from "wouter";
import { Provider } from "./components/provider";
import { AgentFeedback } from "@runablehq/website-runtime";
import { useSession } from "./queries/session";
import { MeProvider } from "./components/me";
import { Layout } from "./components/layout";
import { Spinner } from "./components/status";
import LoginPage from "./pages/login";
import CalendarPage from "./pages/calendar";
import ClientsPage from "./pages/clients";
import ReportPage from "./pages/report";
import DatabasePage from "./pages/database";
import UsersPage from "./pages/users";
import DashboardPage from "./pages/dashboard";
import ChatPage from "./pages/chat";
import ScriptPage from "./pages/script";
import SimulatorsPage from "./pages/simulators";
import CampaignsPage from "./pages/campaigns";

function Gate() {
  const session = useSession();
  if (session.isLoading)
    return (
      <div className="grid min-h-screen place-items-center text-primary">
        <Spinner className="size-6" />
      </div>
    );
  if (session.isError && !session.data)
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center text-sm text-muted-foreground">
        Não foi possível ligar ao servidor. Verifique a ligação e recarregue a página.
      </div>
    );
  const data = session.data!;
  if (!data.user) return <LoginPage needsSetup={data.needsSetup} />;
  const me = data.user;
  return (
    <MeProvider value={me}>
      <Layout>
        <Switch>
          <Route path="/dashboard">{me.role === "admin" ? <DashboardPage /> : <Redirect to="/calendario" />}</Route>
          <Route path="/calendario" component={CalendarPage} />
          <Route path="/clientes" component={ClientsPage} />
          <Route path="/report" component={ReportPage} />
          <Route path="/script" component={ScriptPage} />
          <Route path="/simuladores" component={SimulatorsPage} />
          <Route path="/campanhas" component={CampaignsPage} />
          <Route path="/chat" component={ChatPage} />
          <Route path="/base-de-dados">{me.role === "admin" ? <DatabasePage /> : <Redirect to="/calendario" />}</Route>
          <Route path="/utilizadores">{me.role === "admin" ? <UsersPage /> : <Redirect to="/calendario" />}</Route>
          <Route>
            <Redirect to={me.role === "admin" ? "/dashboard" : "/calendario"} replace />
          </Route>
        </Switch>
      </Layout>
    </MeProvider>
  );
}

function App() {
  return (
    <Provider>
      <Gate />
      {/* Do not remove — off by default, activated by parent iframe via postMessage */}
      {import.meta.env.DEV && <AgentFeedback />}
    </Provider>
  );
}

export default App;
