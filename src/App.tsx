import { lazy, Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleNotch } from "@phosphor-icons/react";
import { apiFetch, type User } from "@/lib/api";

const AuthScreen = lazy(() =>
  import("@/components/auth-screen").then((m) => ({ default: m.AuthScreen }))
);
const MailDashboard = lazy(() =>
  import("@/components/mail-dashboard").then((m) => ({
    default: m.MailDashboard,
  }))
);

function FullscreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <CircleNotch className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();

  const authQuery = useQuery({
    queryKey: ["auth-status"],
    queryFn: () =>
      apiFetch<{ appName: string; needsSetup: boolean; user: User | null }>(
        "/api/auth/status"
      ),
    retry: false,
  });

  if (authQuery.isLoading) {
    return <FullscreenLoader />;
  }

  if (authQuery.isError || !authQuery.data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-sm text-muted-foreground">
        Unable to connect to Worker API. Check D1 migrations and try refreshing.
      </div>
    );
  }

  const { appName, needsSetup, user } = authQuery.data;

  return (
    <Suspense fallback={<FullscreenLoader />}>
      {!user ? (
        <AuthScreen
          appName={appName}
          needsSetup={needsSetup}
          onAuthenticated={() => {
            queryClient.invalidateQueries({ queryKey: ["auth-status"] });
          }}
        />
      ) : (
        <MailDashboard
          appName={appName}
          user={user}
          onLoggedOut={() => {
            queryClient.clear();
            queryClient.invalidateQueries({ queryKey: ["auth-status"] });
          }}
        />
      )}
    </Suspense>
  );
}

export default App;
