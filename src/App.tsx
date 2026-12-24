import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/core/auth";
import { BrandingProvider } from "@/core/branding";
import { FeedbackProvider, Spinner } from "@/core/ui";
import { Layout } from "@/core/Layout";
import { RequirePermission } from "@/core/guards";
import { api } from "@/core/api";
import { webModules } from "@/modules";
import { LoginPage } from "@/pages/LoginPage";
import { SetupPage } from "@/pages/SetupPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { ChangePasswordGate } from "@/pages/ChangePasswordGate";

function Shell() {
  const { me, loading } = useAuth();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);

  useEffect(() => {
    api.get<{ needsSetup: boolean }>("/auth/setup").then((r) => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false));
  }, []);

  if (loading || needsSetup === null) return <Spinner />;
  if (needsSetup && !me) return <SetupPage onDone={() => setNeedsSetup(false)} />;
  if (!me) return <LoginPage />;
  if (me.mustChangePassword) return <ChangePasswordGate />;
  if (me.campuses.length === 0 && !me.isSuperadmin) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-600">
        Seu usuário ainda não tem acesso a nenhuma sede. Peça ao administrador para atribuir um perfil.
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        {webModules.flatMap((m) =>
          m.routes.map((r) => (
            <Route
              key={`${m.id}:${r.path}`}
              path={r.path}
              element={<RequirePermission permission={r.permission}>{r.element}</RequirePermission>}
            />
          )),
        )}
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <FeedbackProvider>
        <AuthProvider>
          <BrandingProvider>
            <Shell />
          </BrandingProvider>
        </AuthProvider>
      </FeedbackProvider>
    </BrowserRouter>
  );
}
