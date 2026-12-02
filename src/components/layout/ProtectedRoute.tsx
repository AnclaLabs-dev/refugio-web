import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { RefugioLogo } from "../ui/RefugioLogo";
import type { ReactNode } from "react";

interface ProtectedRouteProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Cargando sesión"
        className="min-h-svh bg-page text-ink"
      >
        <aside
          aria-hidden="true"
          className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-surface/80 p-5 lg:flex"
        >
          <RefugioLogo asLink={false} size="sm" textClassName="text-2xl font-extrabold" />
          <div className="mt-8 space-y-2 animate-pulse">
            {[1, 2, 3, 4, 5, 6, 7].map((item) => (
              <div
                key={item}
                className="h-11 w-full rounded-xl bg-surface-soft"
              />
            ))}
          </div>
        </aside>

        <div className="min-w-0 lg:pl-64">
          <header
            aria-hidden="true"
            className="border-b border-line bg-surface/80"
          >
            <div className="mx-auto flex h-17 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
              <div className="h-7 w-44 animate-pulse rounded-lg bg-surface-soft" />
              <div className="flex items-center gap-3 animate-pulse">
                <div className="size-9 rounded-full bg-surface-soft" />
                <div className="hidden h-5 w-24 rounded bg-surface-soft sm:block" />
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="size-5 animate-spin rounded-full border-2 border-brand-soft border-t-brand" />
                <p className="text-sm font-medium text-muted">Cargando sesión…</p>
              </div>

              <div aria-hidden="true" className="space-y-6 animate-pulse">
                <div className="h-32 w-full rounded-2xl bg-surface-soft" />
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {[1, 2, 3, 4].map((card) => (
                    <div
                      key={card}
                      className="min-h-28 rounded-xl border border-line bg-surface p-4 space-y-3"
                    >
                      <div className="h-4 w-16 rounded bg-surface-soft" />
                      <div className="h-6 w-24 rounded bg-surface-soft" />
                      <div className="h-3 w-20 rounded bg-surface-soft" />
                    </div>
                  ))}
                </div>
                <div className="h-64 w-full rounded-2xl border border-line bg-surface p-5" />
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!user) {
    // Redirige al login guardando la ruta previa en el state por si queremos volver luego de loguear
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
