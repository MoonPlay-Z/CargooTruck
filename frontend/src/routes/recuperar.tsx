import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthShell } from "@/components/app/AuthShell";

export const Route = createFileRoute("/recuperar")({
  head: () => ({ meta: [{ title: "Recuperar contraseña — Sin Retorno Vacío" }] }),
  component: Recuperar,
});

function Recuperar() {
  return (
    <AuthShell
      title="Recuperar contraseña"
      subtitle="Esta función aún no está disponible en el backend."
    >
      <p
        role="status"
        className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
      >
        Todavía no existe un endpoint para solicitar enlaces de recuperación. No se ha enviado
        ningún correo.
      </p>
      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </AuthShell>
  );
}
