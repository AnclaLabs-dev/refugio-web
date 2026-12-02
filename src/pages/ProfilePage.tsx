import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { AppLayout } from "../components/layout/AppLayout";
import { UserAvatar } from "../components/ui/UserAvatar";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { ApiError } from "../services/api";
import { getMe, updateUserAlias, updateUserName, type BackendUser } from "../services/user";

const COOLDOWN_HOURS = 24;
const COOLDOWN_MS = COOLDOWN_HOURS * 60 * 60 * 1000;

function getCooldownRemaining(updatedAtStr: string | null): {
  inCooldown: boolean;
  remainingHours: number;
  remainingMinutes: number;
} {
  if (!updatedAtStr) return { inCooldown: false, remainingHours: 0, remainingMinutes: 0 };
  const lastTime = new Date(updatedAtStr).getTime();
  if (isNaN(lastTime)) return { inCooldown: false, remainingHours: 0, remainingMinutes: 0 };
  const diff = Date.now() - lastTime;
  if (diff >= COOLDOWN_MS) {
    return { inCooldown: false, remainingHours: 0, remainingMinutes: 0 };
  }
  const remainingMs = COOLDOWN_MS - diff;
  const remainingHours = Math.floor(remainingMs / (1000 * 60 * 60));
  const remainingMinutes = Math.ceil((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
  return { inCooldown: true, remainingHours, remainingMinutes };
}

export default function ProfilePage() {
  useDocumentTitle(
    "Mi Perfil | Refugio",
    "Administrá tus datos personales, alias de billetera y configuración de cuenta en Refugio.",
  );

  const { user, firebaseUser, logout, updateProfileName } = useAuth();
  const navigate = useNavigate();

  const [backendUser, setBackendUser] = useState<BackendUser | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  // Edición de nombre conectada a PATCH /me y AuthContext
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState<string | null>(null);

  // Alias para recargas a la billetera (independiente del nombre con cooldown de 24hs)
  const [alias, setAlias] = useState<string>("");
  const [aliasUpdatedAt, setAliasUpdatedAt] = useState<string | null>(null);
  const [isEditingAlias, setIsEditingAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState("");
  const [savingAlias, setSavingAlias] = useState(false);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [aliasSuccess, setAliasSuccess] = useState<string | null>(null);
  const [copiedAlias, setCopiedAlias] = useState(false);
  const [showAliasConfirmModal, setShowAliasConfirmModal] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchUserProfile() {
      setLoadingProfile(true);
      setProfileError(null);

      try {
        const data = await getMe(controller.signal);
        if (!controller.signal.aborted) {
          setBackendUser(data);
          setNameInput(data.name || "");

          // El backend (PostgreSQL) es la única fuente de verdad para alias y cooldown
          setAlias(data.alias || "");
          setAliasInput(data.alias || "");
          setAliasUpdatedAt(data.alias_updated_at ?? null);

          // Limpieza de claves heredadas en localStorage de versiones anteriores
          const uidKey = data.firebase_uid || user?.uid;
          if (uidKey) {
            try {
              localStorage.removeItem(`refugio_alias_${uidKey}`);
              localStorage.removeItem(`refugio_alias_updated_at_${uidKey}`);
            } catch {
              // Ignorar restricciones de acceso a localStorage
            }
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setProfileError("No pudimos consultar los datos del servidor. Mostrando información de sesión.");
          setBackendUser(null);
          setAlias("");
          setAliasInput("");
          setAliasUpdatedAt(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingProfile(false);
        }
      }
    }

    void fetchUserProfile();

    return () => controller.abort();
  }, [user?.uid]);

  const displayName = backendUser?.name || user?.displayName || "Usuario de Refugio";
  const email = backendUser?.email || user?.email || "Sin correo registrado";

  const rawCreationDate = backendUser?.created_at || firebaseUser?.metadata.creationTime;
  const creationDate = rawCreationDate
    ? new Date(rawCreationDate).toLocaleDateString("es-AR", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "Reciente";

  const handleCopyAlias = async () => {
    if (!alias) return;
    try {
      await navigator.clipboard.writeText(alias);
      setCopiedAlias(true);
      setTimeout(() => setCopiedAlias(false), 2000);
    } catch {
      // Fallback silencioso si el portapapeles está bloqueado
    }
  };

  const handleStartEditAlias = () => {
    if (loadingProfile || !backendUser) {
      return;
    }
    const cooldown = getCooldownRemaining(aliasUpdatedAt);
    if (cooldown.inCooldown) {
      setAliasError(`Solo podés modificar tu alias una vez cada 24 horas. Próximo cambio disponible en ${cooldown.remainingHours}h ${cooldown.remainingMinutes}m.`);
      return;
    }
    setAliasInput(alias);
    setIsEditingAlias(true);
    setAliasError(null);
  };

  const handleRequestSaveAlias = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = aliasInput.trim().toLowerCase();
    const aliasRegex = /^[a-z0-9]+(\.[a-z0-9]+)*$/;

    const cooldown = getCooldownRemaining(aliasUpdatedAt);
    if (cooldown.inCooldown) {
      setAliasError(`Modificación bloqueada por cooldown. Disponible en ${cooldown.remainingHours}h ${cooldown.remainingMinutes}m.`);
      return;
    }

    if (clean === alias) {
      setAliasError("El nuevo alias debe ser diferente al actual");
      return;
    }

    if (clean.length < 3 || clean.length > 30) {
      setAliasError("El alias debe tener entre 3 y 30 caracteres");
      return;
    }
    if (!aliasRegex.test(clean)) {
      setAliasError("El alias solo puede tener letras minúsculas, números y puntos (sin puntos consecutivos)");
      return;
    }

    setAliasError(null);
    setShowAliasConfirmModal(true);
  };

  const confirmSaveAlias = async () => {
    const clean = aliasInput.trim().toLowerCase();
    setSavingAlias(true);
    setAliasError(null);
    setAliasSuccess(null);

    try {
      const updated = await updateUserAlias(clean);
      setBackendUser(updated);
      setAlias(updated.alias);
      setAliasInput(updated.alias);
      setAliasUpdatedAt(updated.alias_updated_at ?? null);
      setAliasSuccess("¡Alias actualizado con éxito! Próximo cambio habilitado en 24 horas.");
      setIsEditingAlias(false);
      setShowAliasConfirmModal(false);
      setTimeout(() => setAliasSuccess(null), 5000);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "No pudimos guardar el alias. Intentá nuevamente.";
      setAliasError(message);
      setShowAliasConfirmModal(false);

      // Si el backend rechaza por cooldown (422), sincronizamos el estado real desde el servidor
      if (err instanceof ApiError && err.status === 422) {
        try {
          const fresh = await getMe();
          setBackendUser(fresh);
          setAlias(fresh.alias);
          setAliasInput(fresh.alias);
          setAliasUpdatedAt(fresh.alias_updated_at ?? null);
          setIsEditingAlias(false);
        } catch {
          // Mantener el mensaje de error devuelto por el servidor
        }
      }
    } finally {
      setSavingAlias(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNameError("El nombre no puede estar vacío");
      return;
    }

    setSavingName(true);
    setNameError(null);
    setNameSuccess(null);

    try {
      const updated = await updateUserName(trimmed);
      setBackendUser(updated);
      await updateProfileName(trimmed);
      setNameSuccess("¡Nombre actualizado correctamente!");
      setIsEditingName(false);
      setTimeout(() => setNameSuccess(null), 4000);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "No pudimos actualizar tu nombre");
    } finally {
      setSavingName(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      setLogoutError("No pudimos cerrar sesión. Intentá nuevamente.");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto min-w-0 max-w-5xl space-y-6">
        {/* Encabezado con navegación de retorno */}
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Mi Perfil
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              Datos personales y credenciales sincronizadas con el servidor.
            </p>
          </div>

          <Link to="/dashboard" className="shrink-0 self-start">
            <Button
              type="button"
              variant="secondary"
              className="!py-2 !px-4 text-xs sm:text-sm font-semibold rounded-xl"
            >
              ← Volver a mi Billetera
            </Button>
          </Link>
        </header>

        {/* Notificación de error o éxito al guardar */}
        {profileError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-800">
            {profileError}
          </div>
        )}
        {nameSuccess && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800 flex items-center justify-between">
            <span>✓ {nameSuccess}</span>
            <button
              type="button"
              onClick={() => setNameSuccess(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold ml-2"
            >
              ✕
            </button>
          </div>
        )}
        {aliasSuccess && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800 flex items-center justify-between">
            <span>✓ {aliasSuccess}</span>
            <button
              type="button"
              onClick={() => setAliasSuccess(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Tarjeta de Identidad y Foto de Perfil */}
        <section
          aria-labelledby="profile-summary-title"
          className="relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
            {/* Avatar generado automáticamente con iniciales */}
            <div className="relative group shrink-0">
              <UserAvatar
                name={displayName}
                email={email}
                size="xl"
              />
              <span
                title="Generado automáticamente con tus iniciales"
                className="absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-full bg-surface border-2 border-line text-xs shadow-2xs"
              >
                ✨
              </span>
            </div>

            <div className="flex-1 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h2
                  id="profile-summary-title"
                  className="text-xl sm:text-2xl font-black text-ink tracking-tight truncate max-w-full"
                >
                  {displayName}
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {loadingProfile ? "Sincronizando…" : "Cuenta Sincronizada"}
                </span>
              </div>

              <p className="text-sm font-medium text-muted truncate">
                {email}
              </p>

              <p className="text-xs text-muted/80 max-w-lg leading-relaxed pt-1">
                Foto de perfil generada a partir de tus iniciales y sincronizada con tu cuenta en el backend.
              </p>
            </div>
          </div>
        </section>

        {/* Bloque de Información Personal (Conectado a PostgreSQL) */}
        <section
          aria-labelledby="personal-data-title"
          className="rounded-2xl border border-line bg-surface p-5 shadow-xs space-y-5 sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-line pb-4">
            <div>
              <h3
                id="personal-data-title"
                className="text-base font-bold text-ink"
              >
                Datos personales y de acceso
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Datos de usuario en tiempo real desde la base de datos (PostgreSQL)
              </p>
            </div>
            <span className="rounded-lg bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-muted border border-line">
              PostgreSQL · Railway
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Campo: Nombre completo (con edición PATCH /me) */}
            <div className="space-y-1.5 rounded-xl border border-line bg-page/50 p-3.5 sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted">
                  Nombre y apellido
                </span>
                {!isEditingName && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameInput(displayName);
                      setIsEditingName(true);
                      setNameError(null);
                    }}
                    className="text-xs font-bold text-brand hover:underline cursor-pointer"
                  >
                    Editar nombre
                  </button>
                )}
              </div>

              {isEditingName ? (
                <form onSubmit={handleSaveName} className="space-y-3 pt-1">
                  <Input
                    label="Nuevo nombre"
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={100}
                    placeholder="Tu nombre completo"
                    required
                    disabled={savingName}
                  />
                  {nameError && (
                    <p className="text-xs font-semibold text-danger">{nameError}</p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      className="!py-1.5 !px-3 text-xs font-bold rounded-lg"
                      loading={savingName}
                      loadingText="Guardando…"
                    >
                      Guardar cambios
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="!py-1.5 !px-3 text-xs font-semibold rounded-lg"
                      disabled={savingName}
                      onClick={() => {
                        setIsEditingName(false);
                        setNameError(null);
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="text-sm font-bold text-ink truncate">
                  {displayName}
                </p>
              )}
            </div>

            {/* Campo: Correo electrónico */}
            <div className="space-y-1.5 rounded-xl border border-line bg-page/50 p-3.5">
              <span className="text-xs font-semibold text-muted">
                Correo electrónico registrado
              </span>
              <p className="text-sm font-bold text-ink truncate">
                {email}
              </p>
            </div>

            {/* Campo: Fecha de alta */}
            <div className="space-y-1.5 rounded-xl border border-line bg-page/50 p-3.5">
              <span className="text-xs font-semibold text-muted">
                Miembro de Refugio desde
              </span>
              <p className="text-sm font-bold text-ink">
                {creationDate}
              </p>
            </div>

            {/* Campo: Alias de la cuenta (para transferencias entre cuentas con cooldown de 24hs) */}
            {(() => {
              const cooldown = getCooldownRemaining(aliasUpdatedAt);
              const editAliasDisabled = cooldown.inCooldown || loadingProfile || !backendUser;
              return (
                <div className="space-y-2.5 rounded-xl border border-brand/20 bg-brand-soft/30 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-ink">
                        Alias de tu Billetera
                      </span>
                      <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                        Para recibir transferencias
                      </span>
                      {cooldown.inCooldown && (
                        <span className="rounded-md bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 text-[10px] font-bold">
                          🔒 1 cambio cada 24 hs
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={!alias}
                        onClick={() => {
                          void handleCopyAlias();
                        }}
                        className={
                          !alias
                            ? "text-xs font-semibold text-muted/60 cursor-not-allowed"
                            : "text-xs font-bold text-brand hover:underline cursor-pointer"
                        }
                      >
                        {copiedAlias ? "✓ ¡Copiado!" : "Copiar alias"}
                      </button>
                      {!isEditingAlias && (
                        <button
                          type="button"
                          onClick={handleStartEditAlias}
                          disabled={editAliasDisabled}
                          title={
                            cooldown.inCooldown
                              ? `Podrás volver a cambiar tu alias en ${cooldown.remainingHours}h ${cooldown.remainingMinutes}m`
                              : loadingProfile
                                ? "Sincronizando perfil…"
                                : !backendUser
                                  ? "No disponible sin conexión al servidor"
                                  : "Editar alias"
                          }
                          className={
                            editAliasDisabled
                              ? "text-xs font-semibold text-muted/60 cursor-not-allowed"
                              : "text-xs font-bold text-ink hover:text-brand hover:underline cursor-pointer"
                          }
                        >
                          Editar alias
                        </button>
                      )}
                    </div>
                  </div>

                  {cooldown.inCooldown && !isEditingAlias && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-surface/80 border border-line px-2.5 py-1 text-[11px] font-medium text-muted">
                      <span>⏳</span>
                      <span>
                        Alias protegido: próximo cambio disponible en{" "}
                        <strong>{cooldown.remainingHours}h {cooldown.remainingMinutes}m</strong> (límite de 1 cambio por día).
                      </span>
                    </div>
                  )}

                  {isEditingAlias ? (
                    <form onSubmit={handleRequestSaveAlias} className="space-y-3 pt-1">
                      <Input
                        label="Nuevo alias"
                        type="text"
                        value={aliasInput}
                        onChange={(e) => setAliasInput(e.target.value)}
                        maxLength={30}
                        placeholder="ej. tu.alias.refugio"
                        required
                        disabled={savingAlias}
                      />
                      <p className="text-[11px] text-muted">
                        De 3 a 30 caracteres. Solo letras minúsculas, números y puntos.
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="submit"
                          variant="primary"
                          className="!py-1.5 !px-3 text-xs font-bold rounded-lg"
                          loading={savingAlias}
                          loadingText="Verificando…"
                        >
                          Guardar alias
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="!py-1.5 !px-3 text-xs font-semibold rounded-lg"
                          disabled={savingAlias}
                          onClick={() => {
                            setIsEditingAlias(false);
                            setAliasError(null);
                          }}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <span className="font-mono text-base font-extrabold text-brand tracking-wide">
                        {loadingProfile
                          ? "Cargando alias…"
                          : alias || "No disponible sin conexión al servidor"}
                      </span>
                      <p className="text-xs text-muted">
                        Compartí este alias para recibir transferencias de otras cuentas de Refugio.
                      </p>
                    </div>
                  )}

                  {aliasError && (
                    <p role="alert" className="text-xs font-semibold text-danger">
                      {aliasError}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Campo: Tipo de entorno */}
            <div className="space-y-1.5 rounded-xl border border-line bg-page/50 p-3.5 sm:col-span-2">
              <span className="text-xs font-semibold text-muted">
                Modalidad de la cuenta
              </span>
              <p className="text-sm font-bold text-brand">
                Simulador Financiero 100% de Práctica · Fondos ficticios
              </p>
            </div>
          </div>
        </section>

        {/* Zona de salida */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          {logoutError && (
            <p role="alert" className="text-xs font-semibold text-danger">
              {logoutError}
            </p>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                void handleLogout();
              }}
              loading={loggingOut}
              loadingText="Saliendo…"
              className="text-xs sm:text-sm font-semibold text-danger hover:bg-danger-surface"
            >
              Cerrar sesión de mi cuenta
            </Button>
          </div>
        </div>

        {/* Modal de confirmación para cambio de alias */}
        {showAliasConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal/40 backdrop-blur-xs">
            <div className="w-full max-w-md bg-surface rounded-2xl border border-line p-6 shadow-xl space-y-4">
              <div className="flex items-center gap-3 text-amber-600">
                <span className="text-2xl">⚠️</span>
                <h3 className="text-base sm:text-lg font-bold text-ink">
                  ¿Confirmar nuevo alias de billetera?
                </h3>
              </div>

              <div className="space-y-2 text-xs sm:text-sm text-ink/80 leading-relaxed">
                <p>
                  Vas a cambiar tu alias actual ({alias}) por:{" "}
                  <strong className="font-mono text-brand font-extrabold text-sm sm:text-base">
                    {aliasInput.trim().toLowerCase()}
                  </strong>
                </p>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                  <p className="font-bold">Información importante:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    <li>Tu alias anterior quedará liberado.</li>
                    <li>Quienes utilicen tu alias anterior ya no podrán transferirte ni recargarte.</li>
                    <li>Por seguridad, <strong>no podrás volver a modificarlo durante las próximas 24 horas</strong>.</li>
                  </ul>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="!py-2 !px-4 text-xs font-semibold rounded-xl"
                  disabled={savingAlias}
                  onClick={() => setShowAliasConfirmModal(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  className="!py-2 !px-4 text-xs font-bold rounded-xl"
                  loading={savingAlias}
                  loadingText="Cambiando alias…"
                  onClick={() => {
                    void confirmSaveAlias();
                  }}
                >
                  Confirmar y aplicar
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
